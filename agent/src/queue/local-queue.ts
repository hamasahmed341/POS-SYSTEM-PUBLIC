import type Database from "better-sqlite3";
import { StructuredLogger } from "../config/settings.js";
import {
  openSqliteDatabase,
  type SqliteConnection,
} from "../database/sqlite.js";
import { JobRepository } from "../database/repositories/job-repository.js";
import type {
  AgentJobPayload,
  LocalQueueJobRecord,
  QueueCounts,
} from "../shared/types.js";

export class LocalQueueService {
  private readonly sqlite: SqliteConnection;
  private readonly repository: JobRepository;
  private readonly logger: StructuredLogger;

  constructor(dataDir: string, logDir: string) {
    this.logger = new StructuredLogger(logDir, "LocalQueue");
    this.sqlite = openSqliteDatabase(dataDir, this.logger);
    this.repository = new JobRepository(this.sqlite.db);
  }

  public getDatabase(): Database.Database {
    return this.sqlite.db;
  }

  public recoverOnStartup(): number {
    const recoveredCount = this.repository.recoverInterruptedJobs();
    if (recoveredCount > 0) {
      this.logger.warn(
        "Recovered interrupted PROCESSING jobs as UNCERTAIN on startup",
        {
          recoveredCount,
        },
      );
    }
    return recoveredCount;
  }

  public enqueueJob(payload: AgentJobPayload): {
    inserted: boolean;
    job: LocalQueueJobRecord;
  } {
    const result = this.repository.enqueueJob(payload);
    this.logger.info("Job enqueued in local SQLite queue", {
      jobId: payload.jobId,
      type: payload.type,
      inserted: result.inserted,
      status: result.job.status,
    });
    return result;
  }

  public claimNextJob(nowIso?: string): LocalQueueJobRecord | null {
    return this.repository.claimNextEligibleJob(nowIso);
  }

  public completeJob(jobId: string): LocalQueueJobRecord {
    const updated = this.repository.markCompleted(jobId);
    this.logger.info("Local job marked COMPLETED", {
      jobId,
      attempts: updated.attempts,
    });
    return updated;
  }

  public failAttempt(jobId: string, errorMessage: string): LocalQueueJobRecord {
    const updated = this.repository.markAttemptFailed(jobId, errorMessage);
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
    return this.repository.getCounts();
  }

  public close(): void {
    this.sqlite.close();
  }
}
