import * as assert from "node:assert/strict";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { describe, it } from "node:test";
import { SqliteDatabase } from "../../src/database/sqlite";
import { canTransition } from "../../src/queue/job-state";
import { LocalQueue } from "../../src/queue/local-queue";

function createTempDbPath(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "pos-agent-test-"));
  return path.join(dir, "test-agent.db");
}

describe("LocalQueue & SQLite Persistence", () => {
  it("enqueues idempotently and persists across database restarts", () => {
    const dbPath = createTempDbPath();
    const db1 = new SqliteDatabase(dbPath);
    const q1 = new LocalQueue(db1.db);

    const first = q1.enqueue({
      jobId: "job-001",
      terminalId: "term-1",
      type: "PRINT_RECEIPT",
      payload: { receiptNo: "POS-2026-00001" },
    });
    assert.equal(first.inserted, true);
    assert.equal(first.job.status, "PENDING");

    const duplicate = q1.enqueue({
      jobId: "job-001",
      terminalId: "term-1",
      type: "PRINT_RECEIPT",
      payload: { receiptNo: "POS-2026-00001" },
    });
    assert.equal(duplicate.inserted, false);
    db1.close();

    // Simulate process restart
    const db2 = new SqliteDatabase(dbPath);
    const q2 = new LocalQueue(db2.db);
    const persisted = q2.getJobById("job-001");
    assert.ok(persisted);
    assert.equal(persisted.status, "PENDING");
    db2.close();
  });

  it("handles CLAIMED -> PROCESSING -> COMPLETED lifecycle", () => {
    const db = new SqliteDatabase(":memory:");
    const q = new LocalQueue(db.db);

    q.enqueue({
      jobId: "job-002",
      terminalId: "term-1",
      type: "PRINT_RECEIPT",
      payload: { receiptNo: "POS-2026-00002" },
    });

    const claimed = q.claimNextJob();
    assert.ok(claimed);
    assert.equal(claimed.status, "CLAIMED");

    const processing = q.markProcessing("job-002");
    assert.equal(processing.status, "PROCESSING");
    assert.equal(processing.attempts, 1);

    const completed = q.markCompleted("job-002");
    assert.equal(completed.status, "COMPLETED");
    assert.ok(completed.completedAt);
    assert.equal(canTransition("COMPLETED", "PENDING"), false);
    db.close();
  });

  it("schedules retry for non-uncertain failures and blocks auto-retry for uncertain crash recovery", () => {
    const dbPath = createTempDbPath();
    const db1 = new SqliteDatabase(dbPath);
    const q1 = new LocalQueue(db1.db);

    q1.enqueue({
      jobId: "job-claimed",
      terminalId: "term-1",
      type: "PRINT_RECEIPT",
      payload: {},
    });
    q1.claimNextJob();

    q1.enqueue({
      jobId: "job-processing",
      terminalId: "term-1",
      type: "PRINT_RECEIPT",
      payload: {},
    });
    q1.claimNextJob();
    q1.markProcessing("job-processing");
    db1.close();

    // Simulate crash & restart recovery
    const db2 = new SqliteDatabase(dbPath);
    const q2 = new LocalQueue(db2.db);
    const recovery = q2.recoverInterruptedJobs();
    assert.equal(recovery.requeuedClaimed, 1);
    assert.equal(recovery.flaggedUncertain, 1);

    const claimedRecovered = q2.getJobById("job-claimed");
    assert.equal(claimedRecovered?.status, "PENDING");

    const processingRecovered = q2.getJobById("job-processing");
    assert.equal(processingRecovered?.status, "FAILED");
    assert.equal(processingRecovered?.uncertainPhysicalOutcome, true);

    // Uncertain job must NOT be auto-claimed
    const next1 = q2.claimNextJob();
    assert.equal(next1?.jobId, "job-claimed");
    const next2 = q2.claimNextJob();
    assert.equal(next2, null);

    // Operator can explicitly trigger manual retry
    const retried = q2.manualRetry("job-processing");
    assert.equal(retried.status, "PENDING");
    assert.equal(retried.uncertainPhysicalOutcome, false);
    db2.close();
  });
});