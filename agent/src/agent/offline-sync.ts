import Database from "better-sqlite3";
import { BackendAuthRevokedError, PosApiClient } from "../api/client";
import { DeviceCredentials } from "../security/device-credentials";
import { logger } from "../shared/logger";

interface UnsyncedJobRow {
  job_id: string;
  status: "COMPLETED" | "FAILED";
  attempts: number;
  completed_at: string | null;
  last_error: string | null;
  uncertain_physical_outcome: number;
}

export class OfflineSyncService {
  constructor(
    private readonly db: Database.Database,
    private readonly onRevoked: () => void,
  ) {}

  async syncUnsyncedResults(
    creds: DeviceCredentials,
  ): Promise<{ synced: number; remaining: number }> {
    const rows = this.db
      .prepare(
        `SELECT job_id, status, attempts, completed_at, last_error, uncertain_physical_outcome
         FROM print_jobs
         WHERE synced_to_backend = 0 AND status IN ('COMPLETED', 'FAILED')
         ORDER BY received_at ASC
         LIMIT 25`,
      )
      .all() as UnsyncedJobRow[];

    if (rows.length === 0) {
      return { synced: 0, remaining: 0 };
    }

    const client = new PosApiClient(
      creds.backendUrl,
      creds.agentId,
      creds.deviceToken,
    );
    let synced = 0;

    for (const row of rows) {
      try {
        if (row.status === "COMPLETED") {
          await client.request(
            "POST",
            `/api/hardware-agent/jobs/${encodeURIComponent(row.job_id)}/complete`,
            {
              completedAt: row.completed_at ?? new Date().toISOString(),
              attempt: row.attempts,
              offlineSynced: true,
            },
            { idempotencyKey: `complete-${row.job_id}-${row.attempts}` },
          );
        } else {
          await client.request(
            "POST",
            `/api/hardware-agent/jobs/${encodeURIComponent(row.job_id)}/fail`,
            {
              failedAt: new Date().toISOString(),
              attempt: row.attempts,
              error: row.last_error ?? "Local execution failed",
              uncertainPhysicalOutcome: row.uncertain_physical_outcome === 1,
              offlineSynced: true,
            },
            { idempotencyKey: `fail-${row.job_id}-${row.attempts}` },
          );
        }

        this.db
          .prepare(
            "UPDATE print_jobs SET synced_to_backend = 1 WHERE job_id = ?",
          )
          .run(row.job_id);
        synced++;
      } catch (err) {
        if (err instanceof BackendAuthRevokedError) {
          this.onRevoked();
          break;
        }
        logger.debug(
          "offline-sync",
          "Deferred sync for job; backend still unreachable",
          {
            jobId: row.job_id,
            error: err instanceof Error ? err.message : String(err),
          },
        );
        break;
      }
    }

    const countRow = this.db
      .prepare(
        "SELECT COUNT(*) as c FROM print_jobs WHERE synced_to_backend = 0 AND status IN ('COMPLETED', 'FAILED')",
      )
      .get() as { c: number };

    if (synced > 0) {
      logger.info("offline-sync", "Synced offline job results to POS backend", {
        synced,
        remaining: countRow.c,
      });
    }

    return { synced, remaining: countRow.c };
  }
}
