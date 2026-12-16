import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import { LocalQueueService } from "../src/queue/local-queue.js";

function makeTempDirs(): {
  dataDir: string;
  logDir: string;
  cleanup: () => void;
} {
  const base = fs.mkdtempSync(
    path.join(os.tmpdir(), "pos-agent-restart-test-"),
  );
  const dataDir = path.join(base, "data");
  const logDir = path.join(base, "logs");
  return {
    dataDir,
    logDir,
    cleanup: () => fs.rmSync(base, { recursive: true, force: true }),
  };
}

describe("Phase 7 — Restart Recovery", () => {
  it("marks interrupted PROCESSING jobs as UNCERTAIN and preserves RECEIVED jobs across restart", () => {
    const { dataDir, logDir, cleanup } = makeTempDirs();
    try {
      const q1 = new LocalQueueService(dataDir, logDir);
      q1.enqueueJob({ jobId: "job-mid-print", type: "PRINT_RECEIPT" }, "TEST");
      q1.enqueueJob({ jobId: "job-still-waiting", type: "TEST_PRINT" }, "TEST");

      const claimed = q1.claimNextJob();
      assert.ok(claimed);
      assert.equal(claimed.jobId, "job-mid-print");
      assert.equal(claimed.status, "PROCESSING");
      q1.close();

      // Simulate restart
      const q2 = new LocalQueueService(dataDir, logDir);
      const recovered = q2.recoverOnStartup();
      assert.equal(recovered, 1);

      const midPrintAfter = q2.getJob("job-mid-print");
      const waitingAfter = q2.getJob("job-still-waiting");

      assert.equal(midPrintAfter?.status, "UNCERTAIN");
      assert.equal(waitingAfter?.status, "RECEIVED");
      assert.equal(q2.getCounts().uncertain, 1);
      assert.equal(q2.getCounts().received, 1);

      q2.close();
    } finally {
      cleanup();
    }
  });
});
