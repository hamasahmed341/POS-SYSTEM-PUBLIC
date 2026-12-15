import Database from "better-sqlite3";
import { BackendAuthRevokedError, PosApiClient } from "../api/client";
import { PrintJobProcessor } from "../printing/print-job";
import { LocalQueue } from "../queue/local-queue";
import { DeviceCredentials } from "../security/device-credentials";
import { validateIncomingJob } from "../security/validation";
import { logger } from "../shared/logger";
import { ConnectionState } from "../shared/types";

export class JobPollingService {
  private isPolling = false;

  constructor(
    private readonly db: Database.Database,
    private readonly queue: LocalQueue,
    private readonly processor: PrintJobProcessor,
    private readonly onConnectionChange: (state: ConnectionState) => void,
    private readonly onRevoked: () => void,
  ) {}

  async pollAndProcessOnce(
    creds: DeviceCredentials,
  ): Promise<{ fetched: number; processed: number }> {
    if (this.isPolling) return { fetched: 0, processed: 0 };
    this.isPolling = true;

    const client = new PosApiClient(
      creds.backendUrl,
      creds.agentId,
      creds.deviceToken,
    );
    let fetched = 0;
    let processed = 0;

    try {
      const res = await client.request<{ jobs?: unknown[] }>(
        "GET",
        "/api/hardware-agent/jobs?limit=10",
      );

      const rawJobs = Array.isArray(res.jobs) ? res.jobs : [];
      this.onConnectionChange("ONLINE");

      for (const rawJob of rawJobs) {
        try {
          const valid = validateIncomingJob(rawJob);
          const { inserted } = this.queue.enqueue({
            jobId: valid.jobId,
            idempotencyKey: valid.idempotencyKey,
            terminalId: valid.terminalId,
            type: valid.type,
            payload: valid.payload,
          });
          if (inserted) fetched++;

          // Acknowledge durable local persistence in SQLite
          await client.request(
            "POST",
            `/api/hardware-agent/jobs/${encodeURIComponent(valid.jobId)}/acknowledge`,
            { receivedAt: new Date().toISOString() },
            { idempotencyKey: `ack-${valid.jobId}` },
          );
        } catch (jobErr) {
          logger.warn("polling", "Rejected or failed to enqueue incoming job", {
            error: jobErr instanceof Error ? jobErr.message : String(jobErr),
          });
        }
      }

      // Process locally queued jobs and report results
      while (true) {
        const report = await this.processor.processNextPendingJob();
        if (!report) break;
        processed++;

        try {
          if (report.status === "COMPLETED") {
            await client.request(
              "POST",
              `/api/hardware-agent/jobs/${encodeURIComponent(report.jobId)}/complete`,
              {
                completedAt: report.timestamp,
                attempt: report.attempt,
                printerId: report.deviceId,
              },
              { idempotencyKey: `complete-${report.jobId}-${report.attempt}` },
            );
          } else {
            await client.request(
              "POST",
              `/api/hardware-agent/jobs/${encodeURIComponent(report.jobId)}/fail`,
              {
                failedAt: report.timestamp,
                attempt: report.attempt,
                error: report.error ?? "Unknown error",
                uncertainPhysicalOutcome:
                  report.uncertainPhysicalOutcome ?? false,
              },
              { idempotencyKey: `fail-${report.jobId}-${report.attempt}` },
            );
          }

          this.db
            .prepare(
              "UPDATE print_jobs SET synced_to_backend = 1 WHERE job_id = ?",
            )
            .run(report.jobId);
        } catch (syncErr) {
          if (syncErr instanceof BackendAuthRevokedError) throw syncErr;
          logger.warn(
            "polling",
            "Result saved locally; backend sync deferred (offline)",
            {
              jobId: report.jobId,
              error:
                syncErr instanceof Error ? syncErr.message : String(syncErr),
            },
          );
          this.onConnectionChange("OFFLINE");
        }
      }

      return { fetched, processed };
    } catch (err) {
      if (err instanceof BackendAuthRevokedError) {
        this.onRevoked();
        this.onConnectionChange("UNPAIRED");
        return { fetched, processed };
      }
      this.onConnectionChange("OFFLINE");
      logger.debug("polling", "Job poll skipped (backend unreachable)", {
        error: err instanceof Error ? err.message : String(err),
      });
      return { fetched, processed };
    } finally {
      this.isPolling = false;
    }
  }
}
