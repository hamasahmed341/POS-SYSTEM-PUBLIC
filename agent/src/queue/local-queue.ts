import Database from "better-sqlite3";
import { logger } from "../shared/logger";
import { JobStatus, JobType, QueuedJob, QueueStats } from "../shared/types";
import { assertTransition } from "./job-state";
import { calculateNextRetryAt, DEFAULT_RETRY_POLICY, isJobAutoRetryable } from "./retry";

export interface EnqueueJobInput {
  jobId: string;
  idempotencyKey?: string;
  terminalId: string;
  type: JobType;
  payload: unknown;
  maxAttempts?: number;
}

interface RawJobRow {
  job_id: string;
  idempotency_key: string;
  terminal_id: string;
  type: string;
  payload: string;
  status: string;
  attempts: number;
  max_attempts: number;
  uncertain_physical_outcome: number;
  received_at: string;
  started_at: string | null;
  completed_at: string | null;
  next_retry_at: string | null;
  last_error: string | null;
  synced_to_backend: number;
}

function mapRow(row: RawJobRow): QueuedJob {
  return {
    jobId: row.job_id,
    idempotencyKey: row.idempotency_key,
    terminalId: row.terminal_id,
    type: row.type as JobType,
    payload: row.payload,
    status: row.status as JobStatus,
    attempts: row.attempts,
    maxAttempts: row.max_attempts,
    uncertainPhysicalOutcome: row.uncertain_physical_outcome === 1,
    receivedAt: row.received_at,
    startedAt: row.started_at,
    completedAt: row.completed_at,
    nextRetryAt: row.next_retry_at,
    lastError: row.last_error,
    syncedToBackend: row.synced_to_backend === 1,
  };
}

export class LocalQueue {
  constructor(private readonly db: Database.Database) {}

  private recordEvent(jobId: string, eventType: string, details?: string): void {
    this.db
      .prepare(
        "INSERT INTO job_events (job_id, event_type, details, created_at) VALUES (?, ?, ?, ?)"
      )
      .run(jobId, eventType, details ?? null, new Date().toISOString());
  }

  enqueue(input: EnqueueJobInput): { job: QueuedJob; inserted: boolean } {
    const idempotencyKey = input.idempotencyKey ?? input.jobId;
    const now = new Date().toISOString();
    const payloadStr =
      typeof input.payload === "string" ? input.payload : JSON.stringify(input.payload);
    const maxAttempts = input.maxAttempts ?? DEFAULT_RETRY_POLICY.defaultMaxAttempts;

    const tx = this.db.transaction(() => {
      const existing = this.db
        .prepare("SELECT * FROM print_jobs WHERE job_id = ? OR idempotency_key = ?")
        .get(input.jobId, idempotencyKey) as RawJobRow | undefined;

      if (existing) {
        return { job: mapRow(existing), inserted: false };
      }

      this.db
        .prepare(
          `INSERT INTO print_jobs (
            job_id, idempotency_key, terminal_id, type, payload,
            status, attempts, max_attempts, uncertain_physical_outcome,
            received_at, synced_to_backend
          ) VALUES (?, ?, ?, ?, ?, 'PENDING', 0, ?, 0, ?, 0)`
        )
        .run(
          input.jobId,
          idempotencyKey,
          input.terminalId,
          input.type,
          payloadStr,
          maxAttempts,
          now
        );

      this.recordEvent(input.jobId, "ENQUEUED", `type=${input.type}`);
      const insertedRow = this.db
        .prepare("SELECT * FROM print_jobs WHERE job_id = ?")
        .get(input.jobId) as RawJobRow;

      return { job: mapRow(insertedRow), inserted: true };
    });

    return tx.immediate();
  }

  claimNextJob(nowIso: string = new Date().toISOString()): QueuedJob | null {
    const tx = this.db.transaction(() => {
      const candidate = this.db
        .prepare(
          `SELECT * FROM print_jobs
           WHERE (
             status = 'PENDING'
             OR (
               status = 'FAILED'
               AND uncertain_physical_outcome = 0
               AND attempts < max_attempts
               AND (next_retry_at IS NULL OR next_retry_at <= ?)
             )
           )
           ORDER BY received_at ASC
           LIMIT 1`
        )
        .get(nowIso) as RawJobRow | undefined;

      if (!candidate) {
        return null;
      }

      assertTransition(candidate.job_id, candidate.status as JobStatus, "CLAIMED");

      this.db
        .prepare("UPDATE print_jobs SET status = 'CLAIMED', next_retry_at = NULL WHERE job_id = ?")
        .run(candidate.job_id);

      this.recordEvent(candidate.job_id, "CLAIMED");

      const updated = this.db
        .prepare("SELECT * FROM print_jobs WHERE job_id = ?")
        .get(candidate.job_id) as RawJobRow;
      return mapRow(updated);
    });

    return tx.immediate();
  }

  markProcessing(jobId: string): QueuedJob {
    const tx = this.db.transaction(() => {
      const row = this.getRawJobOrThrow(jobId);
      assertTransition(jobId, row.status as JobStatus, "PROCESSING");

      const now = new Date().toISOString();
      const nextAttempts = row.attempts + 1;

      this.db
        .prepare(
          `UPDATE print_jobs
           SET status = 'PROCESSING', attempts = ?, started_at = ?
           WHERE job_id = ?`
        )
        .run(nextAttempts, now, jobId);

      this.recordEvent(jobId, "PROCESSING_STARTED", `attempt=${nextAttempts}`);
      return mapRow(this.getRawJobOrThrow(jobId));
    });

    return tx.immediate();
  }

  markCompleted(jobId: string): QueuedJob {
    const tx = this.db.transaction(() => {
      const row = this.getRawJobOrThrow(jobId);
      assertTransition(jobId, row.status as JobStatus, "COMPLETED");

      const now = new Date().toISOString();
      this.db
        .prepare(
          `UPDATE print_jobs
           SET status = 'COMPLETED', completed_at = ?, last_error = NULL, next_retry_at = NULL
           WHERE job_id = ?`
        )
        .run(now, jobId);

      this.recordEvent(jobId, "COMPLETED");
      return mapRow(this.getRawJobOrThrow(jobId));
    });

    return tx.immediate();
  }

  markFailed(
    jobId: string,
    errorMessage: string,
    uncertainPhysicalOutcome: boolean = false
  ): QueuedJob {
    const tx = this.db.transaction(() => {
      const row = this.getRawJobOrThrow(jobId);
      assertTransition(jobId, row.status as JobStatus, "FAILED");

      const retryable = isJobAutoRetryable(
        row.attempts,
        row.max_attempts,
        uncertainPhysicalOutcome
      );
      const nextRetryAt = retryable ? calculateNextRetryAt(row.attempts) : null;

      this.db
        .prepare(
          `UPDATE print_jobs
           SET status = 'FAILED',
               uncertain_physical_outcome = ?,
               next_retry_at = ?,
               last_error = ?
           WHERE job_id = ?`
        )
        .run(uncertainPhysicalOutcome ? 1 : 0, nextRetryAt, errorMessage, jobId);

      this.recordEvent(
        jobId,
        "FAILED",
        `uncertain=${uncertainPhysicalOutcome}; retryable=${retryable}; error=${errorMessage}`
      );
      return mapRow(this.getRawJobOrThrow(jobId));
    });

    return tx.immediate();
  }

  /**
   * Startup crash recovery:
   * - CLAIMED jobs never reached hardware -> safely return to PENDING.
   * - PROCESSING jobs may have already printed physically -> mark FAILED with uncertainPhysicalOutcome=true
   *   so operator can inspect and manually trigger a reprint instead of blind duplicate printing.
   */
  recoverInterruptedJobs(): { requeuedClaimed: number; flaggedUncertain: number } {
    const tx = this.db.transaction(() => {
      const claimedRows = this.db
        .prepare("SELECT job_id FROM print_jobs WHERE status = 'CLAIMED'")
        .all() as Array<{ job_id: string }>;

      for (const { job_id } of claimedRows) {
        this.db.prepare("UPDATE print_jobs SET status = 'PENDING' WHERE job_id = ?").run(job_id);
        this.recordEvent(job_id, "RECOVERED_TO_PENDING", "Interrupted while CLAIMED");
      }

      const processingRows = this.db
        .prepare("SELECT job_id FROM print_jobs WHERE status = 'PROCESSING'")
        .all() as Array<{ job_id: string }>;

      const recoveryErr =
        "Agent restarted while job was PROCESSING; physical print outcome is uncertain";
      for (const { job_id } of processingRows) {
        this.db
          .prepare(
            `UPDATE print_jobs
             SET status = 'FAILED',
                 uncertain_physical_outcome = 1,
                 next_retry_at = NULL,
                 last_error = ?
             WHERE job_id = ?`
          )
          .run(recoveryErr, job_id);
        this.recordEvent(job_id, "RECOVERED_UNCERTAIN", recoveryErr);
      }

      return {
        requeuedClaimed: claimedRows.length,
        flaggedUncertain: processingRows.length,
      };
    });

    const result = tx.immediate();
    if (result.requeuedClaimed > 0 || result.flaggedUncertain > 0) {
      logger.warn("queue", "Recovered interrupted jobs after startup", result);
    }
    return result;
  }

  manualRetry(jobId: string): QueuedJob {
    const tx = this.db.transaction(() => {
      const row = this.getRawJobOrThrow(jobId);
      assertTransition(jobId, row.status as JobStatus, "PENDING");

      this.db
        .prepare(
          `UPDATE print_jobs
           SET status = 'PENDING',
               uncertain_physical_outcome = 0,
               next_retry_at = NULL,
               max_attempts = max_attempts + 1
           WHERE job_id = ?`
        )
        .run(jobId);

      this.recordEvent(jobId, "MANUAL_RETRY_REQUESTED");
      return mapRow(this.getRawJobOrThrow(jobId));
    });

    return tx.immediate();
  }

  getJobById(jobId: string): QueuedJob | null {
    const row = this.db
      .prepare("SELECT * FROM print_jobs WHERE job_id = ?")
      .get(jobId) as RawJobRow | undefined;
    return row ? mapRow(row) : null;
  }

  listFailedJobs(limit: number = 50): QueuedJob[] {
    const rows = this.db
      .prepare(
        `SELECT * FROM print_jobs
         WHERE status = 'FAILED'
         ORDER BY received_at DESC
         LIMIT ?`
      )
      .all(limit) as RawJobRow[];
    return rows.map(mapRow);
  }

  getStats(): QueueStats {
    const rows = this.db
      .prepare(
        `SELECT status, uncertain_physical_outcome, COUNT(*) as count
         FROM print_jobs
         GROUP BY status, uncertain_physical_outcome`
      )
      .all() as Array<{ status: JobStatus; uncertain_physical_outcome: number; count: number }>;

    const stats: QueueStats = {
      pending: 0,
      claimed: 0,
      processing: 0,
      completed: 0,
      failed: 0,
      uncertain: 0,
    };

    for (const r of rows) {
      if (r.status === "PENDING") stats.pending += r.count;
      else if (r.status === "CLAIMED") stats.claimed += r.count;
      else if (r.status === "PROCESSING") stats.processing += r.count;
      else if (r.status === "COMPLETED") stats.completed += r.count;
      else if (r.status === "FAILED") {
        stats.failed += r.count;
        if (r.uncertain_physical_outcome === 1) {
          stats.uncertain += r.count;
        }
      }
    }

    return stats;
  }

  private getRawJobOrThrow(jobId: string): RawJobRow {
    const row = this.db
      .prepare("SELECT * FROM print_jobs WHERE job_id = ?")
      .get(jobId) as RawJobRow | undefined;
    if (!row) {
      throw new Error(`Job not found in local queue: ${jobId}`);
    }
    return row;
  }
}