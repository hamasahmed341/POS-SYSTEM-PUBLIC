import { StructuredLogger } from "../config/settings.js";
import { openSqliteDatabase, } from "../database/sqlite.js";
import { JobRepository } from "../database/repositories/job-repository.js";
import { runMigrationV3 } from "../database/migrations/003_offline_sync_and_history.js";
import { MAX_SYNC_REPORT_ATTEMPTS } from "../shared/constants.js";
export class LocalQueueService {
    sqlite;
    repository;
    logger;
    constructor(dataDir, logDir) {
        this.logger = new StructuredLogger(logDir, "LocalQueue");
        this.sqlite = openSqliteDatabase(dataDir, this.logger);
        runMigrationV3(this.sqlite.db, this.logger);
        this.repository = new JobRepository(this.sqlite.db);
    }
    getDatabase() {
        return this.sqlite.db;
    }
    recordHistory(entry) {
        const now = new Date().toISOString();
        this.sqlite.db
            .prepare(`INSERT INTO local_job_history
           (jobId, jobType, source, status, attempts, syncStatus, detail, recordedAt)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`)
            .run(entry.jobId, entry.jobType, entry.source, entry.status, entry.attempts, entry.syncStatus, entry.detail ?? null, now);
    }
    listJobHistory(limit = 50, jobId) {
        if (jobId && jobId.trim().length > 0) {
            return this.sqlite.db
                .prepare(`SELECT id, jobId, jobType, source, status, attempts, syncStatus, detail, recordedAt
           FROM local_job_history
           WHERE jobId = ?
           ORDER BY id DESC
           LIMIT ?`)
                .all(jobId.trim(), limit);
        }
        return this.sqlite.db
            .prepare(`SELECT id, jobId, jobType, source, status, attempts, syncStatus, detail, recordedAt
         FROM local_job_history
         ORDER BY id DESC
         LIMIT ?`)
            .all(limit);
    }
    enqueueSyncReport(jobId, eventType, payload) {
        const now = new Date().toISOString();
        const info = this.sqlite.db
            .prepare(`INSERT INTO pending_sync_reports
           (jobId, eventType, payloadJson, status, attempts, lastError, createdAt, syncedAt)
         VALUES (?, ?, ?, 'PENDING', 0, NULL, ?, NULL)`)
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
    getPendingSyncReports(limit = 50) {
        const rows = this.sqlite.db
            .prepare(`SELECT id, jobId, eventType, payloadJson, status, attempts, lastError, createdAt, syncedAt
         FROM pending_sync_reports
         WHERE status = 'PENDING'
         ORDER BY id ASC
         LIMIT ?`)
            .all(limit);
        return rows.map((r) => ({ ...r }));
    }
    getPendingSyncReportsCount() {
        const row = this.sqlite.db
            .prepare("SELECT COUNT(*) as count FROM pending_sync_reports WHERE status = 'PENDING'")
            .get();
        return row?.count ?? 0;
    }
    markSyncReportSynced(reportId) {
        const now = new Date().toISOString();
        this.sqlite.db
            .prepare(`UPDATE pending_sync_reports
         SET status = 'SYNCED', syncedAt = ?, lastError = NULL
         WHERE id = ?`)
            .run(now, reportId);
    }
    markSyncReportFailed(reportId, errorMessage, maxAttempts = MAX_SYNC_REPORT_ATTEMPTS) {
        const current = this.sqlite.db
            .prepare(`SELECT id, jobId, eventType, payloadJson, status, attempts, lastError, createdAt, syncedAt
         FROM pending_sync_reports
         WHERE id = ?`)
            .get(reportId);
        if (!current)
            return null;
        const nextAttempts = current.attempts + 1;
        const nextStatus = nextAttempts >= maxAttempts ? "DEAD_LETTER" : "PENDING";
        this.sqlite.db
            .prepare(`UPDATE pending_sync_reports
         SET attempts = ?, status = ?, lastError = ?
         WHERE id = ?`)
            .run(nextAttempts, nextStatus, errorMessage, reportId);
        return {
            ...current,
            attempts: nextAttempts,
            status: nextStatus,
            lastError: errorMessage,
        };
    }
    recoverOnStartup() {
        const uncertainBefore = this.repository.listByStatus("UNCERTAIN", 200);
        const recoveredCount = this.repository.recoverInterruptedJobs();
        if (recoveredCount > 0) {
            const uncertainAfter = this.repository.listByStatus("UNCERTAIN", recoveredCount);
            for (const job of uncertainAfter) {
                this.recordHistory({
                    jobId: job.jobId,
                    jobType: this.extractJobType(job.payloadJson),
                    source: "STARTUP_RECOVERY",
                    status: "UNCERTAIN",
                    attempts: job.attempts,
                    syncStatus: "QUEUED_FOR_SYNC",
                    detail: job.lastError ?? "Interrupted during PROCESSING before restart",
                });
            }
            this.logger.warn("Recovered interrupted PROCESSING jobs as UNCERTAIN on startup", {
                recoveredCount,
            });
        }
        else if (uncertainBefore.length > 0) {
            this.logger.info("Existing UNCERTAIN jobs preserved across restart", {
                uncertainCount: uncertainBefore.length,
            });
        }
        return recoveredCount;
    }
    extractJobType(payloadJson) {
        try {
            const parsed = JSON.parse(payloadJson);
            return typeof parsed.type === "string" ? parsed.type : "UNKNOWN";
        }
        catch {
            return "UNKNOWN";
        }
    }
    enqueueJob(payload, source = "LOCAL_QUEUE") {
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
    claimNextJob(nowIso) {
        return this.repository.claimNextEligibleJob(nowIso);
    }
    completeJob(jobId, detail) {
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
    failAttempt(jobId, errorMessage) {
        const updated = this.repository.markAttemptFailed(jobId, errorMessage);
        this.recordHistory({
            jobId,
            jobType: this.extractJobType(updated.payloadJson),
            source: "JOB_PROCESSOR",
            status: updated.status,
            attempts: updated.attempts,
            syncStatus: updated.status === "FAILED"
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
    retryOrReprintJob(jobId) {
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
    getJob(jobId) {
        return this.repository.getById(jobId);
    }
    listJobsByStatus(status, limit = 50) {
        return this.repository.listByStatus(status, limit);
    }
    getCounts() {
        const base = this.repository.getCounts();
        return {
            ...base,
            pendingSyncReports: this.getPendingSyncReportsCount(),
        };
    }
    close() {
        this.sqlite.close();
    }
}
