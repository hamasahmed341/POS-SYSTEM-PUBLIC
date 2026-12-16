import type Database from "better-sqlite3";
import { StructuredLogger } from "../config/settings.js";
import {
  openSqliteDatabase,
  type SqliteConnection,
} from "../database/sqlite.js";
import { JobRepository } from "../database/repositories/job-repository.js";
import { runMigrationV3 } from "../database/migrations/003_offline_sync_and_history.js";
import { MAX_SYNC_REPORT_ATTEMPTS } from "../shared/constants.js";
import type {
  AgentJobPayload,
  LocalJobHistoryEntry,
  LocalQueueJobRecord,
  PendingSyncReportRecord,
  QueueCounts,
  SyncReportEventType,
} from "../shared/types.js";

interface RawSyncReportRow {
  id: number;
  jobId: string;
  eventType: SyncReportEventType;
  payloadJson: string;
  status: PendingSyncReportRecord["status"];
  attempts: number;
  lastError: string | null;
  createdAt: string;
  syncedAt: string | null;
}

export class LocalQueueService {
  private readonly sqlite: SqliteConnection;
  private readonly repository: JobRepository;
  private readonly logger: StructuredLogger;

  constructor(dataDir: string, logDir: string) {
    this.logger = new StructuredLogger(logDir, "LocalQueue");
    this.sqlite = openSqliteDatabase(dataDir, this.logger);
    runMigrationV3(this.sqlite.db, this.logger);
    this.repository = new JobRepository(this.sqlite.db);
  }

  public getDatabase(): Database.Database {
    return this.sqlite.db;
  }

  public recordHistory(entry: {
    jobId: string;
    jobType: string;
    source: string;
    status: string;
    attempts: number;
    syncStatus: string;
    detail?: string | null;
  }): void {
    const now = new Date().toISOString();
    this.sqlite.db
      .prepare(
        `INSERT INTO local_job_history
           (jobId, jobType, source, status, attempts, syncStatus, detail, recordedAt)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        entry.jobId,
        entry.jobType,
        entry.source,
        entry.status,
        entry.attempts,
        entry.syncStatus,
        entry.detail ?? null,
        now,
      );
  }

  public listJobHistory(limit = 50, jobId?: string): LocalJobHistoryEntry[] {
    if (jobId && jobId.trim().length > 0) {
      return this.sqlite.db
        .prepare(
          `SELECT id, jobId, jobType, source, status, attempts, syncStatus, detail, recordedAt
           FROM local_job_history
           WHERE jobId = ?
           ORDER BY id DESC
           LIMIT ?`,
        )
        .all(jobId.trim(), limit) as LocalJobHistoryEntry[];
    }

    return this.sqlite.db
      .prepare(
        `SELECT id, jobId, jobType, source, status, attempts, syncStatus, detail, recordedAt
         FROM local_job_history
         ORDER BY id DESC
         LIMIT ?`,
      )
      .all(limit) as LocalJobHistoryEntry[];
  }

  public enqueueSyncReport(
    jobId: string,
    eventType: SyncReportEventType,
    payload: Record<string, unknown>,
  ): PendingSyncReportRecord {
    const now = new Date().toISOString();
    const info = this.sqlite.db
      .prepare(
        `INSERT INTO pending_sync_reports
           (jobId, eventType, payloadJson, status, attempts, lastError, createdAt, syncedAt)
         VALUES (?, ?, ?, 'PENDING', 0, NULL, ?, NULL)`,
      )
      .run(jobId, eventType, JSON.stringify(payload), now);

    const id = Number(info.lastInsertRowid);
    this.logger.info("Queued backend job report in SQLite for sync", {
      reportId: id,
      jobId,
      eventType,
    });

    return {
      id,
      jobId,
      eventType,
      payloadJson: JSON.stringify(payload),
      status: "PENDING",
      attempts: 0,
      lastError: null,
      createdAt: now,
      syncedAt: null,
    };
  }

  public getPendingSyncReports(limit = 50): PendingSyncReportRecord[] {
    const rows = this.sqlite.db
      .prepare(
        `SELECT id, jobId, eventType, payloadJson, status, attempts, lastError, createdAt, syncedAt
         FROM pending_sync_reports
         WHERE status = 'PENDING'
         ORDER BY id ASC
         LIMIT ?`,
      )
      .all(limit) as RawSyncReportRow[];

    return rows.map((r) => ({ ...r }));
  }

  public getPendingSyncReportsCount(): number {
    const row = this.sqlite.db
      .prepare(
        "SELECT COUNT(*) as count FROM pending_sync_reports WHERE status = 'PENDING'",
      )
      .get() as { count: number };
    return row?.count ?? 0;
  }

  public markSyncReportSynced(reportId: number): void {
    const now = new Date().toISOString();
    this.sqlite.db
      .prepare(
        `UPDATE pending_sync_reports
         SET status = 'SYNCED', syncedAt = ?, lastError = NULL
         WHERE id = ?`,
      )
      .run(now, reportId);
  }

  public markSyncReportFailed(
    reportId: number,
    errorMessage: string,
    maxAttempts = MAX_SYNC_REPORT_ATTEMPTS,
  ): PendingSyncReportRecord | null {
    const current = this.sqlite.db
      .prepare(
        `SELECT id, jobId, eventType, payloadJson, status, attempts, lastError, createdAt, syncedAt
         FROM pending_sync_reports
         WHERE id = ?`,
      )
      .get(reportId) as RawSyncReportRow | undefined;

    if (!current) return null;

    const nextAttempts = current.attempts + 1;
    const nextStatus: PendingSyncReportRecord["status"] =
      nextAttempts >= maxAttempts ? "DEAD_LETTER" : "PENDING";

    this.sqlite.db
      .prepare(
        `UPDATE pending_sync_reports
         SET attempts = ?, status = ?, lastError = ?
         WHERE id = ?`,
      )
      .run(nextAttempts, nextStatus, errorMessage, reportId);

    return {
      ...current,
      attempts: nextAttempts,
      status: nextStatus,
      lastError: errorMessage,
    };
  }

  public recoverOnStartup(): number {
    const uncertainBefore = this.repository.listByStatus("UNCERTAIN", 200);
    const recoveredCount = this.repository.recoverInterruptedJobs();

    if (recoveredCount > 0) {
      const uncertainAfter = this.repository.listByStatus(
        "UNCERTAIN",
        recoveredCount,
      );
      for (const job of uncertainAfter) {
        this.recordHistory({
          jobId: job.jobId,
          jobType: this.extractJobType(job.payloadJson),
          source: "STARTUP_RECOVERY",
          status: "UNCERTAIN",
          attempts: job.attempts,
          syncStatus: "QUEUED_FOR_SYNC",
          detail:
            job.lastError ?? "Interrupted during PROCESSING before restart",
        });
      }
      this.logger.warn(
        "Recovered interrupted PROCESSING jobs as UNCERTAIN on startup",
        {
          recoveredCount,
        },
      );
    } else if (uncertainBefore.length > 0) {
      this.logger.info("Existing UNCERTAIN jobs preserved across restart", {
        uncertainCount: uncertainBefore.length,
      });
    }

    return recoveredCount;
  }

  private extractJobType(payloadJson: string): string {
    try {
      const parsed = JSON.parse(payloadJson) as { type?: string };
      return typeof parsed.type === "string" ? parsed.type : "UNKNOWN";
    } catch {
      return "UNKNOWN";
    }
  }

  public enqueueJob(
    payload: AgentJobPayload,
    source = "LOCAL_QUEUE",
  ): { inserted: boolean; job: LocalQueueJobRecord } {
    const result = this.repository.enqueueJob(payload);
    this.recordHistory({
      jobId: payload.jobId,
      jobType: payload.type,
      source,
      status: result.job.status,
      attempts: result.job.attempts,
      syncStatus: result.inserted ? "PENDING_EXECUTION" : "DUPLICATE_IGNORED",
      detail: result.inserted
        ? "Persisted in SQLite"
        : "Idempotent jobId already exists",
    });
    this.logger.info("Job enqueued in local SQLite queue", {
      jobId: payload.jobId,
      type: payload.type,
      source,
      inserted: result.inserted,
      status: result.job.status,
    });
    return result;
  }

  public claimNextJob(nowIso?: string): LocalQueueJobRecord | null {
    return this.repository.claimNextEligibleJob(nowIso);
  }

  public completeJob(jobId: string, detail?: string): LocalQueueJobRecord {
    const updated = this.repository.markCompleted(jobId);
    this.recordHistory({
      jobId,
      jobType: this.extractJobType(updated.payloadJson),
      source: "JOB_PROCESSOR",
      status: "COMPLETED",
      attempts: updated.attempts,
      syncStatus: "PENDING_BACKEND_SYNC",
      detail: detail ?? "Completed locally",
    });
    this.logger.info("Local job marked COMPLETED", {
      jobId,
      attempts: updated.attempts,
    });
    return updated;
  }

  public failAttempt(jobId: string, errorMessage: string): LocalQueueJobRecord {
    const updated = this.repository.markAttemptFailed(jobId, errorMessage);
    this.recordHistory({
      jobId,
      jobType: this.extractJobType(updated.payloadJson),
      source: "JOB_PROCESSOR",
      status: updated.status,
      attempts: updated.attempts,
      syncStatus:
        updated.status === "FAILED"
          ? "PENDING_BACKEND_SYNC"
          : "RETRY_SCHEDULED",
      detail: errorMessage,
    });
    this.logger.warn("Local job attempt failed", {
      jobId,
      attempts: updated.attempts,
      status: updated.status,
      nextRetryAt: updated.nextRetryAt,
      error: errorMessage,
    });
    return updated;
  }

  public retryOrReprintJob(jobId: string): LocalQueueJobRecord {
    const updated = this.repository.scheduleManualRetryOrReprint(jobId);
    this.recordHistory({
      jobId,
      jobType: this.extractJobType(updated.payloadJson),
      source: "MANUAL_ACTION",
      status: updated.status,
      attempts: updated.attempts,
      syncStatus: "PENDING_EXECUTION",
      detail: "Queued for manual retry or reprint",
    });
    this.logger.info("Job queued for manual retry/reprint", {
      jobId,
      status: updated.status,
      attempts: updated.attempts,
    });
    return updated;
  }

  public getJob(jobId: string): LocalQueueJobRecord | null {
    return this.repository.getById(jobId);
  }

  public listJobsByStatus(
    status: LocalQueueJobRecord["status"],
    limit = 50,
  ): LocalQueueJobRecord[] {
    return this.repository.listByStatus(status, limit);
  }

  public getCounts(): QueueCounts {
    const base = this.repository.getCounts();
    return {
      ...base,
      pendingSyncReports: this.getPendingSyncReportsCount(),
    };
  }

  public close(): void {
    this.sqlite.close();
  }
}
