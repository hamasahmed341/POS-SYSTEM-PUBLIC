import type { AgentJobsApi } from "../api/jobs.js";
import { StructuredLogger } from "../config/settings.js";
import type { LocalQueueService } from "../queue/local-queue.js";
import type { JobProcessor } from "../queue/job-processor.js";
import type { AgentJobPayload } from "../shared/types.js";

export interface PollingLoopConfig {
  idlePollIntervalMs: number;
  activePollIntervalMs: number;
}

export class AgentPollingService {
  private readonly logger: StructuredLogger;
  private timer: NodeJS.Timeout | null = null;
  private running = false;
  private tickInFlight = false;

  constructor(
    private readonly queue: LocalQueueService,
    private readonly processor: JobProcessor,
    private readonly jobsApi: AgentJobsApi | null,
    private readonly getAgentToken: () => string | null,
    private readonly isPaired: () => boolean,
    private readonly isBackendOnline: () => boolean,
    private readonly onBackendSuccess: () => void,
    private readonly onBackendFailure: (reason: string, err: unknown) => void,
    private readonly config: PollingLoopConfig,
    logDir: string,
  ) {
    this.logger = new StructuredLogger(logDir, "AgentPolling");
  }

  private computeNextDelayMs(): number {
    const counts = this.queue.getCounts();
    const hasLocalWork =
      counts.received > 0 ||
      counts.processing > 0 ||
      counts.pendingSyncReports > 0;
    return hasLocalWork
      ? this.config.activePollIntervalMs
      : this.config.idlePollIntervalMs;
  }

  private scheduleNext(delayMs: number): void {
    if (!this.running) return;
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    this.timer = setTimeout(() => {
      void this.runTick();
    }, delayMs);
    this.timer.unref();
  }

  public async runTick(): Promise<void> {
    if (this.tickInFlight) {
      return;
    }
    this.tickInFlight = true;

    try {
      // 1. Always process locally persisted jobs even when offline
      await this.processor.drainLocalQueue();

      // 2. If paired and backend API is configured, attempt cloud poll + pending sync replay
      const token = this.getAgentToken();
      if (this.isPaired() && this.jobsApi && token) {
        const currentlyOnline = this.isBackendOnline();
        try {
          const polledJobs = await this.jobsApi.pollJobs(token, 10);
          this.onBackendSuccess();

          for (const polled of polledJobs) {
            const jobId = polled.jobId ?? polled.id;
            if (!jobId) continue;

            const normalizedPayload: AgentJobPayload = {
              ...(polled.payload ?? {}),
              jobId,
              type: polled.type,
              ...(polled.terminalId ? { terminalId: polled.terminalId } : {}),
              ...(polled.storeId ? { storeId: polled.storeId } : {}),
              ...(polled.paperWidthMm
                ? { paperWidthMm: polled.paperWidthMm }
                : {}),
              ...(polled.receipt ? { receipt: polled.receipt } : {}),
              ...(polled.drawer ? { drawer: polled.drawer } : {}),
              createdAt:
                polled.createdAt ??
                polled.payload?.createdAt ??
                new Date().toISOString(),
            };

            this.queue.enqueueJob(normalizedPayload, "CLOUD_POLL");
            await this.processor.dispatchOrQueueReport(jobId, "ACKNOWLEDGE", {
              jobId,
              acknowledgedAt: new Date().toISOString(),
            });
          }

          await this.processor.drainLocalQueue();
          await this.processor.replayPendingSyncReports();
        } catch (err) {
          const hasPendingReports = this.queue.getPendingSyncReportsCount() > 0;
          this.onBackendFailure("cloud_poll_or_sync", err);
          this.logger.debug(
            "Backend poll skipped/failed; continuing local offline processing",
            {
              wasOnline: currentlyOnline,
              hasPendingReports,
              error: err instanceof Error ? err.message : String(err),
            },
          );
        }
      }
    } finally {
      this.tickInFlight = false;
      this.scheduleNext(this.computeNextDelayMs());
    }
  }

  public start(): void {
    this.stop();
    this.running = true;
    this.scheduleNext(100);
  }

  public stop(): void {
    this.running = false;
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
  }
}
