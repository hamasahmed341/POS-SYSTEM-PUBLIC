import type { AgentJobsApi } from "../api/jobs.js";
import { StructuredLogger } from "../config/settings.js";
import type { CashDrawerAdapter } from "../devices/cash-drawer/cash-drawer.interface.js";
import type { PrinterAdapter } from "../devices/printers/printer.interface.js";
import type { ReceiptPrintService } from "../printing/print-service.js";
import type {
  AgentJobPayload,
  LocalQueueJobRecord,
  PrintExecutionResult,
  ReceiptPaperWidthMm,
} from "../shared/types.js";
import type { LocalQueueService } from "./local-queue.js";

export interface JobExecutionDependencies {
  queue: LocalQueueService;
  printService: ReceiptPrintService;
  resolvePrinterAdapter: (deviceId?: string) => Promise<PrinterAdapter>;
  resolveCashDrawerAdapter: (deviceId?: string) => Promise<CashDrawerAdapter>;
  jobsApi: AgentJobsApi | null;
  getAgentToken: () => string | null;
  isBackendOnline: () => boolean;
  onBackendSuccess: () => void;
  onBackendFailure: (reason: string, err: unknown) => void;
  recordHistorySynced: (jobId: string, eventType: string) => void;
}

export class JobProcessor {
  private readonly logger: StructuredLogger;

  constructor(
    private readonly deps: JobExecutionDependencies,
    logDir: string,
  ) {
    this.logger = new StructuredLogger(logDir, "JobProcessor");
  }

  public async dispatchOrQueueReport(
    jobId: string,
    eventType: "ACKNOWLEDGE" | "START" | "COMPLETE" | "FAIL",
    payload: Record<string, unknown>,
  ): Promise<void> {
    const token = this.deps.getAgentToken();
    if (!this.deps.jobsApi || !token || !this.deps.isBackendOnline()) {
      this.deps.queue.enqueueSyncReport(jobId, eventType, payload);
      return;
    }

    try {
      await this.sendReportDirect(
        this.deps.jobsApi,
        token,
        jobId,
        eventType,
        payload,
      );
      this.deps.onBackendSuccess();
    } catch (err) {
      this.deps.onBackendFailure(`report_${eventType.toLowerCase()}`, err);
      this.deps.queue.enqueueSyncReport(jobId, eventType, payload);
    }
  }

  private async sendReportDirect(
    jobsApi: AgentJobsApi,
    token: string,
    jobId: string,
    eventType: "ACKNOWLEDGE" | "START" | "COMPLETE" | "FAIL",
    payload: Record<string, unknown>,
  ): Promise<void> {
    if (eventType === "ACKNOWLEDGE") {
      await jobsApi.acknowledgeJob(token, jobId);
      return;
    }
    if (eventType === "START") {
      const attempt = typeof payload.attempt === "number" ? payload.attempt : 1;
      await jobsApi.reportJobStarted(token, jobId, attempt);
      return;
    }
    if (eventType === "COMPLETE") {
      const attempt = typeof payload.attempt === "number" ? payload.attempt : 1;
      const resultSummary =
        typeof payload.result === "object" && payload.result !== null
          ? (payload.result as Record<string, unknown>)
          : {};
      await jobsApi.reportJobCompleted(token, jobId, attempt, resultSummary);
      return;
    }
    const attempt = typeof payload.attempt === "number" ? payload.attempt : 1;
    const errorMsg =
      typeof payload.error === "string" ? payload.error : "Job failed";
    const retryable =
      typeof payload.retryable === "boolean" ? payload.retryable : false;
    await jobsApi.reportJobFailed(token, jobId, attempt, errorMsg, retryable);
  }

  public async replayPendingSyncReports(batchSize = 25): Promise<number> {
    const token = this.deps.getAgentToken();
    if (!this.deps.jobsApi || !token) {
      return 0;
    }

    const pending = this.deps.queue.getPendingSyncReports(batchSize);
    if (pending.length === 0) {
      return 0;
    }

    let syncedCount = 0;
    for (const report of pending) {
      let parsedPayload: Record<string, unknown> = {};
      try {
        parsedPayload = JSON.parse(report.payloadJson) as Record<
          string,
          unknown
        >;
      } catch {
        parsedPayload = {};
      }

      try {
        await this.sendReportDirect(
          this.deps.jobsApi,
          token,
          report.jobId,
          report.eventType,
          parsedPayload,
        );
        this.deps.queue.markSyncReportSynced(report.id);
        this.deps.recordHistorySynced(report.jobId, report.eventType);
        syncedCount += 1;
        this.deps.onBackendSuccess();
      } catch (err) {
        const errMsg = err instanceof Error ? err.message : String(err);
        this.deps.queue.markSyncReportFailed(report.id, errMsg);
        this.deps.onBackendFailure("replay_pending_sync_report", err);
        this.logger.warn("Paused sync replay due to backend error", {
          reportId: report.id,
          jobId: report.jobId,
          eventType: report.eventType,
          error: errMsg,
        });
        break;
      }
    }

    if (syncedCount > 0) {
      this.logger.info("Replayed offline job sync reports to POS backend", {
        syncedCount,
        remainingCount: this.deps.queue.getPendingSyncReportsCount(),
      });
    }

    return syncedCount;
  }

  public async processSingleJob(record: LocalQueueJobRecord): Promise<boolean> {
    const payload = JSON.parse(record.payloadJson) as AgentJobPayload;
    const attempt = record.attempts;

    await this.dispatchOrQueueReport(record.jobId, "START", {
      jobId: record.jobId,
      attempt,
      startedAt: record.startedAt ?? new Date().toISOString(),
    });

    try {
      if (payload.type === "OPEN_CASH_DRAWER") {
        const drawerAdapter = await this.deps.resolveCashDrawerAdapter();
        const drawerResult = await drawerAdapter.openDrawer(
          payload.drawer,
          record.jobId,
        );
        if (!drawerResult.success) {
          throw new Error(drawerResult.message || "Cash drawer open failed");
        }

        const completedJob = this.deps.queue.completeJob(
          record.jobId,
          drawerResult.message,
        );
        await this.dispatchOrQueueReport(record.jobId, "COMPLETE", {
          jobId: record.jobId,
          attempt: completedJob.attempts,
          completedAt: completedJob.completedAt ?? new Date().toISOString(),
          result: {
            jobType: payload.type,
            deviceId: drawerResult.deviceId,
            pin: drawerResult.pin,
            message: drawerResult.message,
          },
        });
        return true;
      }

      const printerAdapter = await this.deps.resolvePrinterAdapter();
      const paperWidth: ReceiptPaperWidthMm =
        payload.paperWidthMm === 58 ? 58 : 80;
      const execResult: PrintExecutionResult =
        await this.deps.printService.executePrintJob(
          { ...payload, paperWidthMm: paperWidth },
          printerAdapter,
        );

      if (!execResult.success) {
        throw new Error(
          execResult.message || "Print execution returned unsuccessful",
        );
      }

      const completedJob = this.deps.queue.completeJob(
        record.jobId,
        execResult.message,
      );
      await this.dispatchOrQueueReport(record.jobId, "COMPLETE", {
        jobId: record.jobId,
        attempt: completedJob.attempts,
        completedAt: completedJob.completedAt ?? new Date().toISOString(),
        result: {
          jobType: payload.type,
          deviceId: execResult.deviceId,
          paperWidthMm: execResult.paperWidthMm,
          bytesWritten: execResult.bytesWritten,
          message: execResult.message,
        },
      });
      return true;
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : String(err);
      const updatedJob = this.deps.queue.failAttempt(
        record.jobId,
        errorMessage,
      );
      const isTerminalFailure = updatedJob.status === "FAILED";

      if (isTerminalFailure) {
        await this.dispatchOrQueueReport(record.jobId, "FAIL", {
          jobId: record.jobId,
          attempt: updatedJob.attempts,
          error: errorMessage,
          retryable: false,
          failedAt: new Date().toISOString(),
        });
      }

      this.logger.warn("Local job execution encountered error", {
        jobId: record.jobId,
        type: payload.type,
        attempt: updatedJob.attempts,
        localStatus: updatedJob.status,
        error: errorMessage,
      });

      return false;
    }
  }

  public async drainLocalQueue(maxJobsPerTick = 20): Promise<number> {
    let processedCount = 0;
    for (let i = 0; i < maxJobsPerTick; i += 1) {
      const nextJob = this.deps.queue.claimNextJob();
      if (!nextJob) {
        break;
      }
      await this.processSingleJob(nextJob);
      processedCount += 1;
    }
    return processedCount;
  }
}
