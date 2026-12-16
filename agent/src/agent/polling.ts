import type { AgentJobsApi } from "../api/jobs.js";
import { StructuredLogger } from "../config/settings.js";
import type { LocalQueueService } from "../queue/local-queue.js";
import type { AgentJobPayload, BackendPolledJob } from "../shared/types.js";

export type ProcessNextQueueJobFn = () => Promise<boolean>;

export class AgentPollingService {
  private readonly logger: StructuredLogger;
  private timer: NodeJS.Timeout | null = null;
  private lastPollAt: string | null = null;
  private inFlight = false;
  private running = false;
  private currentIntervalMs = 0;

  constructor(
    private readonly jobsApi: AgentJobsApi | null,
    private readonly queue: LocalQueueService,
    private readonly getCredentials: () => {
      agentToken: string;
      terminalId: string;
    } | null,
    private readonly processNextQueueJob: ProcessNextQueueJobFn,
    private readonly onSyncError: (err: unknown) => void,
    private readonly idleIntervalMs: number,
    private readonly activeIntervalMs: number,
    logDir: string,
  ) {
    this.logger = new StructuredLogger(logDir, "AgentPolling");
    this.currentIntervalMs = idleIntervalMs;
  }

  public getLastPollAt(): string | null {
    return this.lastPollAt;
  }

  private hasPendingWork(): boolean {
    const counts = this.queue.getCounts();
    return counts.received > 0 || counts.processing > 0;
  }

  private scheduleNext(delayMs: number): void {
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    if (!this.running) return;

    this.currentIntervalMs = delayMs;
    this.timer = setTimeout(() => {
      void this.runCycleAndReschedule();
    }, delayMs);
    this.timer.unref();
  }

  private normalizeJobPayload(raw: BackendPolledJob): AgentJobPayload {
    const base =
      raw.payload && typeof raw.payload === "object" ? raw.payload : raw;
    return {
      ...base,
      jobId: base.jobId ?? raw.jobId,
      type: base.type ?? raw.type,
      terminalId: base.terminalId ?? raw.terminalId,
      paperWidthMm: base.paperWidthMm ?? raw.paperWidthMm,
      drawerPin: base.drawerPin ?? raw.drawerPin,
      pulseOnMs: base.pulseOnMs ?? raw.pulseOnMs,
      pulseOffMs: base.pulseOffMs ?? raw.pulseOffMs,
      receipt: base.receipt ?? raw.receipt,
      createdAt: base.createdAt ?? raw.createdAt ?? new Date().toISOString(),
    };
  }

  public async pollAndDrainOnce(options?: {
    skipRemotePoll?: boolean;
  }): Promise<number> {
    if (this.inFlight) {
      return 0;
    }

    this.inFlight = true;
    let importedCount = 0;

    try {
      const creds = this.getCredentials();
      if (!options?.skipRemotePoll && this.jobsApi && creds) {
        try {
          const polled = await this.jobsApi.pollJobs(creds.agentToken, 10);
          this.lastPollAt = new Date().toISOString();

          for (const item of polled) {
            const payload = this.normalizeJobPayload(item);
            if (!payload.jobId || !payload.type) {
              this.logger.warn("Skipping malformed job polled from backend", {
                item,
              });
              continue;
            }

            // Persist durably in SQLite before acknowledging receipt to backend
            this.queue.enqueueJob(payload);
            importedCount += 1;

            try {
              await this.jobsApi.acknowledgeJob(
                creds.agentToken,
                payload.jobId,
              );
            } catch (ackErr) {
              this.logger.warn(
                "Failed acknowledging job to backend; local queue retains job",
                {
                  jobId: payload.jobId,
                  error:
                    ackErr instanceof Error ? ackErr.message : String(ackErr),
                },
              );
            }
          }
        } catch (pollErr) {
          this.onSyncError(pollErr);
        }
      }

      // Drain eligible jobs in local queue
      while (true) {
        const worked = await this.processNextQueueJob();
        if (!worked) break;
      }

      return importedCount;
    } finally {
      this.inFlight = false;
    }
  }

  private async runCycleAndReschedule(): Promise<void> {
    if (!this.running) return;

    const hadLocalWorkBefore = this.hasPendingWork();
    const imported = await this.pollAndDrainOnce({
      // When idle and no local queue items exist, only check remote cloud on the idle schedule
      skipRemotePoll:
        !hadLocalWorkBefore && this.currentIntervalMs < this.idleIntervalMs,
    });

    const hasRemainingWork = this.hasPendingWork() || imported > 0;
    const nextDelay = hasRemainingWork
      ? this.activeIntervalMs
      : this.idleIntervalMs;
    this.scheduleNext(nextDelay);
  }

  public start(idleIntervalMs?: number, activeIntervalMs?: number): void {
    this.stop();
    this.running = true;
    const effectiveIdle = idleIntervalMs ?? this.idleIntervalMs;
    const effectiveActive = activeIntervalMs ?? this.activeIntervalMs;

    // On startup, drain any existing local queue items first without forcing a cloud hit if idle
    const hadLocalWork = this.hasPendingWork();
    void (async () => {
      if (hadLocalWork) {
        await this.pollAndDrainOnce({ skipRemotePoll: true });
      }
      const initialDelay = this.hasPendingWork()
        ? effectiveActive
        : effectiveIdle;
      this.scheduleNext(initialDelay);
    })();
  }

  public stop(): void {
    this.running = false;
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
  }
}
