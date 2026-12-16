import type Database from "better-sqlite3";
import { assertValidJobTransition } from "../../queue/job-state.js";
import {
  canRetryAutomatically,
  computeNextRetryIso,
} from "../../queue/retry.js";
import type {
  AgentJobPayload,
  LocalQueueJobRecord,
  QueueCounts,
} from "../../shared/types.js";

interface RawJobRow {
  jobId: string;
  payload: string;
  status: LocalQueueJobRecord["status"];
  attempts: number;
  receivedAt: string;
  startedAt: string | null;
  completedAt: string | null;
  lastError: string | null;
  nextRetryAt: string | null;
  updatedAt: string;
}

function mapRow(row: RawJobRow): LocalQueueJobRecord {
  return {
    jobId: row.jobId,
    payloadJson: row.payload,
    status: row.status,
    attempts: row.attempts,
    receivedAt: row.receivedAt,
    startedAt: row.startedAt,
    completedAt: row.completedAt,
    lastError: row.lastError,
    nextRetryAt: row.nextRetryAt,
    updatedAt: row.updatedAt,
  };
}

export class JobRepository {
  constructor(private readonly db: Database.Database) {}

  public recordAuditEvent(
    jobId: string,
    eventType: string,
    detail?: string,
  ): void {
    const now = new Date().toISOString();
    this.db
      .prepare(
        `INSERT INTO job_audit_events (jobId, eventType, detail, createdAt)
         VALUES (?, ?, ?, ?)`,
      )
      .run(jobId, eventType, detail ?? null, now);
  }

  public enqueueJob(payload: AgentJobPayload): {
    inserted: boolean;
    job: LocalQueueJobRecord;
  } {
    const now = new Date().toISOString();
    const serialized = JSON.stringify(payload);

    const existing = this.db
      .prepare("SELECT * FROM local_print_jobs WHERE jobId = ?")
      .get(payload.jobId) as RawJobRow | undefined;

    if (existing) {
      this.recordAuditEvent(
        payload.jobId,
        "DUPLICATE_ENQUEUE_IGNORED",
        "Idempotent jobId match",
      );
      return { inserted: false, job: mapRow(existing) };
    }

    const tx = this.db.transaction(() => {
      this.db
        .prepare(
          `INSERT INTO local_print_jobs (
             jobId, payload, status, attempts, receivedAt, startedAt, completedAt, lastError, nextRetryAt, updatedAt
           ) VALUES (?, ?, 'RECEIVED', 0, ?, NULL, NULL, NULL, NULL, ?)`,
        )
        .run(payload.jobId, serialized, now, now);

      this.recordAuditEvent(
        payload.jobId,
        "ENQUEUED_LOCAL",
        `type=${payload.type}`,
      );
    });

    tx();

    const created = this.getById(payload.jobId);
    if (!created) {
      throw new Error(`Failed to read back enqueued job ${payload.jobId}`);
    }
    return { inserted: true, job: created };
  }

  public getById(jobId: string): LocalQueueJobRecord | null {
    const row = this.db
      .prepare("SELECT * FROM local_print_jobs WHERE jobId = ?")
      .get(jobId) as RawJobRow | undefined;
    return row ? mapRow(row) : null;
  }

  public listByStatus(
    status: LocalQueueJobRecord["status"],
    limit = 50,
  ): LocalQueueJobRecord[] {
    const rows = this.db
      .prepare(
        `SELECT * FROM local_print_jobs
         WHERE status = ?
         ORDER BY updatedAt DESC
         LIMIT ?`,
      )
      .all(status, limit) as RawJobRow[];
    return rows.map(mapRow);
  }

  public claimNextEligibleJob(
    nowIso = new Date().toISOString(),
  ): LocalQueueJobRecord | null {
    const claimTx = this.db.transaction(
      (currentIso: string): LocalQueueJobRecord | null => {
        const candidate = this.db
          .prepare(
            `SELECT * FROM local_print_jobs
           WHERE status = 'RECEIVED'
             AND (nextRetryAt IS NULL OR nextRetryAt <= ?)
           ORDER BY receivedAt ASC
           LIMIT 1`,
          )
          .get(currentIso) as RawJobRow | undefined;

        if (!candidate) {
          return null;
        }

        assertValidJobTransition(
          candidate.jobId,
          candidate.status,
          "PROCESSING",
        );
        const nextAttempt = candidate.attempts + 1;

        this.db
          .prepare(
            `UPDATE local_print_jobs
           SET status = 'PROCESSING',
               attempts = ?,
               startedAt = ?,
               lastError = NULL,
               nextRetryAt = NULL,
               updatedAt = ?
           WHERE jobId = ? AND status = 'RECEIVED'`,
          )
          .run(nextAttempt, currentIso, currentIso, candidate.jobId);

        this.recordAuditEvent(
          candidate.jobId,
          "STARTED_PROCESSING",
          `attempt=${nextAttempt}`,
        );

        const updated = this.db
          .prepare("SELECT * FROM local_print_jobs WHERE jobId = ?")
          .get(candidate.jobId) as RawJobRow;
        return mapRow(updated);
      },
    );

    return claimTx(nowIso);
  }

  public markCompleted(jobId: string): LocalQueueJobRecord {
    const current = this.getById(jobId);
    if (!current) {
      throw new Error(`Job not found: ${jobId}`);
    }
    assertValidJobTransition(jobId, current.status, "COMPLETED");

    const now = new Date().toISOString();
    const tx = this.db.transaction(() => {
      this.db
        .prepare(
          `UPDATE local_print_jobs
           SET status = 'COMPLETED',
               completedAt = ?,
               lastError = NULL,
               nextRetryAt = NULL,
               updatedAt = ?
           WHERE jobId = ?`,
        )
        .run(now, now, jobId);

      this.recordAuditEvent(jobId, "COMPLETED", `attempts=${current.attempts}`);
    });
    tx();

    return this.getById(jobId)!;
  }

  public markAttemptFailed(
    jobId: string,
    errorMessage: string,
  ): LocalQueueJobRecord {
    const current = this.getById(jobId);
    if (!current) {
      throw new Error(`Job not found: ${jobId}`);
    }
    assertValidJobTransition(jobId, current.status, "FAILED");

    const now = new Date();
    const nowIso = now.toISOString();
    const willAutoRetry = canRetryAutomatically(current.attempts);
    const nextRetryAt = willAutoRetry
      ? computeNextRetryIso(current.attempts, now)
      : null;

    const tx = this.db.transaction(() => {
      this.db
        .prepare(
          `UPDATE local_print_jobs
           SET status = ?,
               lastError = ?,
               nextRetryAt = ?,
               updatedAt = ?
           WHERE jobId = ?`,
        )
        .run(
          willAutoRetry ? "RECEIVED" : "FAILED",
          errorMessage,
          nextRetryAt,
          nowIso,
          jobId,
        );

      this.recordAuditEvent(
        jobId,
        willAutoRetry ? "SCHEDULED_RETRY" : "FAILED_TERMINAL",
        `attempts=${current.attempts}; nextRetryAt=${nextRetryAt ?? "none"}; error=${errorMessage}`,
      );
    });
    tx();

    return this.getById(jobId)!;
  }

  public recoverInterruptedJobs(): number {
    const rows = this.db
      .prepare("SELECT * FROM local_print_jobs WHERE status = 'PROCESSING'")
      .all() as RawJobRow[];

    if (rows.length === 0) {
      return 0;
    }

    const now = new Date().toISOString();
    const tx = this.db.transaction(() => {
      for (const row of rows) {
        assertValidJobTransition(row.jobId, row.status, "UNCERTAIN");
        this.db
          .prepare(
            `UPDATE local_print_jobs
             SET status = 'UNCERTAIN',
                 lastError = COALESCE(lastError, 'Agent restarted while job was in PROCESSING state'),
                 updatedAt = ?
             WHERE jobId = ?`,
          )
          .run(now, row.jobId);

        this.recordAuditEvent(
          row.jobId,
          "MARKED_UNCERTAIN_ON_RESTART",
          "Interrupted during PROCESSING; manual inspection or reprint required",
        );
      }
    });

    tx();
    return rows.length;
  }

  public scheduleManualRetryOrReprint(jobId: string): LocalQueueJobRecord {
    const current = this.getById(jobId);
    if (!current) {
      throw new Error(`Job not found: ${jobId}`);
    }
    assertValidJobTransition(jobId, current.status, "RECEIVED");

    const now = new Date().toISOString();
    const tx = this.db.transaction(() => {
      this.db
        .prepare(
          `UPDATE local_print_jobs
           SET status = 'RECEIVED',
               nextRetryAt = ?,
               lastError = NULL,
               updatedAt = ?
           WHERE jobId = ?`,
        )
        .run(now, now, jobId);

      this.recordAuditEvent(
        jobId,
        current.status === "COMPLETED"
          ? "MANUAL_REPRINT_QUEUED"
          : "MANUAL_RETRY_QUEUED",
        `previousStatus=${current.status}; previousAttempts=${current.attempts}`,
      );
    });

    tx();
    return this.getById(jobId)!;
  }

  public getCounts(): QueueCounts {
    const rows = this.db
      .prepare(
        `SELECT status, COUNT(*) as count
         FROM local_print_jobs
         GROUP BY status`,
      )
      .all() as Array<{ status: LocalQueueJobRecord["status"]; count: number }>;

    let pendingSyncReports = 0;
    try {
      const syncRow = this.db
        .prepare(
          "SELECT COUNT(*) as count FROM pending_sync_reports WHERE status = 'PENDING'",
        )
        .get() as { count: number } | undefined;
      pendingSyncReports = syncRow?.count ?? 0;
    } catch {
      pendingSyncReports = 0;
    }

    const counts: QueueCounts = {
      received: 0,
      processing: 0,
      completed: 0,
      failed: 0,
      uncertain: 0,
      pendingSyncReports,
    };

    for (const row of rows) {
      if (row.status === "RECEIVED") counts.received = row.count;
      else if (row.status === "PROCESSING") counts.processing = row.count;
      else if (row.status === "COMPLETED") counts.completed = row.count;
      else if (row.status === "FAILED") counts.failed = row.count;
      else if (row.status === "UNCERTAIN") counts.uncertain = row.count;
    }

    return counts;
  }
}
