import type { AgentJobsApi } from "../api/jobs.js";
import { StructuredLogger } from "../config/settings.js";
import type { AgentJobPayload, LocalQueueJobRecord } from "../shared/types.js";
import type { LocalQueueService } from "./local-queue.js";

export type ExecutePayloadHandler = (
  payload: AgentJobPayload,
) => Promise<Record<string, unknown>>;

export class QueueJobProcessor {
  private readonly logger: StructuredLogger;

  constructor(
    private readonly queue: LocalQueueService,
    private readonly executePayload: ExecutePayloadHandler,
    private readonly jobsApi: AgentJobsApi | null,
    private readonly getAgentToken: () => string | null,
    logDir: string,
  ) {
    this.logger = new StructuredLogger(logDir, "QueueJobProcessor");
  }

  public async processNextEligibleJob(): Promise<boolean> {
    const claimed: LocalQueueJobRecord | null = this.queue.claimNextJob();
    if (!claimed) {
      return false;
    }

    let payload: AgentJobPayload;
    try {
      payload = JSON.parse(claimed.payloadJson) as AgentJobPayload;
    } catch (err) {
      const msg = `Invalid JSON in queued job ${claimed.jobId}: ${
        err instanceof Error ? err.message : String(err)
      }`;
      this.queue.failAttempt(claimed.jobId, msg);
      return true;
    }

    const token = this.getAgentToken();
    if (this.jobsApi && token) {
      try {
        await this.jobsApi.reportJobStarted(
          token,
          claimed.jobId,
          claimed.attempts,
        );
      } catch (startErr) {
        this.logger.warn("Failed reporting job start to backend", {
          jobId: claimed.jobId,
          error:
            startErr instanceof Error ? startErr.message : String(startErr),
        });
      }
    }

    try {
      const summary = await this.executePayload(payload);
      const completedRecord = this.queue.completeJob(claimed.jobId);

      if (this.jobsApi && token) {
        try {
          await this.jobsApi.reportJobCompleted(
            token,
            claimed.jobId,
            completedRecord.attempts,
            summary,
          );
        } catch (completeErr) {
          this.logger.warn("Failed reporting job completion to backend", {
            jobId: claimed.jobId,
            error:
              completeErr instanceof Error
                ? completeErr.message
                : String(completeErr),
          });
        }
      }
    } catch (execErr) {
      const errorMessage =
        execErr instanceof Error ? execErr.message : String(execErr);
      const failedRecord = this.queue.failAttempt(claimed.jobId, errorMessage);
      const retryable = failedRecord.status !== "FAILED";

      if (this.jobsApi && token) {
        try {
          await this.jobsApi.reportJobFailed(
            token,
            claimed.jobId,
            failedRecord.attempts,
            errorMessage,
            retryable,
          );
        } catch (failReportErr) {
          this.logger.warn("Failed reporting job failure to backend", {
            jobId: claimed.jobId,
            error:
              failReportErr instanceof Error
                ? failReportErr.message
                : String(failReportErr),
          });
        }
      }
    }

    return true;
  }
}
