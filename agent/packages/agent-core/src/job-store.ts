import Database from 'better-sqlite3';

export type JobStatus = 'RECEIVED' | 'PROCESSING' | 'SUCCEEDED' | 'FAILED' | 'UNKNOWN';

export class JobStore {
  private db: Database.Database;

  constructor(filename: string) {
    this.db = new Database(filename);
    this.db.pragma('journal_mode = WAL');
    this.db.pragma('foreign_keys = ON');
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS print_jobs (
        job_id TEXT PRIMARY KEY,
        command_type TEXT NOT NULL,
        status TEXT NOT NULL,
        payload_json TEXT NOT NULL,
        result_message TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_print_jobs_created_at ON print_jobs(created_at DESC);
    `);
  }

  receive(jobId: string, commandType: string, payload: unknown): boolean {
    const now = new Date().toISOString();
    const result = this.db.prepare(`
      INSERT OR IGNORE INTO print_jobs (job_id, command_type, status, payload_json, created_at, updated_at)
      VALUES (?, ?, 'RECEIVED', ?, ?, ?)
    `).run(jobId, commandType, JSON.stringify(payload), now, now);
    return result.changes === 1;
  }

  setStatus(jobId: string, status: JobStatus, message?: string): void {
    this.db.prepare(`UPDATE print_jobs SET status = ?, result_message = ?, updated_at = ? WHERE job_id = ?`)
      .run(status, message ?? null, new Date().toISOString(), jobId);
  }

  close(): void { this.db.close(); }
}
