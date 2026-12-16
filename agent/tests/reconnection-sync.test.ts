import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import { ConnectionStateMachine } from "../src/agent/connection.js";
import type { AgentJobsApi } from "../src/api/jobs.js";
import { MockPrinterAdapter } from "../src/devices/printers/mock-printer.js";
import { ReceiptPrintService } from "../src/printing/print-service.js";
import { JobProcessor } from "../src/queue/job-processor.js";
import { LocalQueueService } from "../src/queue/local-queue.js";

function makeTempDirs(): {
  dataDir: string;
  logDir: string;
  cleanup: () => void;
} {
  const base = fs.mkdtempSync(
    path.join(os.tmpdir(), "pos-agent-reconnect-test-"),
  );
  const dataDir = path.join(base, "data");
  const logDir = path.join(base, "logs");
  return {
    dataDir,
    logDir,
    cleanup: () => fs.rmSync(base, { recursive: true, force: true }),
  };
}

describe("Phase 7 — Reconnection Result Syncing", () => {
  it("replays locally queued job reports once backend connectivity returns", async () => {
    const { dataDir, logDir, cleanup } = makeTempDirs();
    try {
      const queue = new LocalQueueService(dataDir, logDir);
      const conn = new ConnectionStateMachine("OFFLINE", logDir);
      const printService = new ReceiptPrintService(logDir);
      const mockAdapter = new MockPrinterAdapter();

      let online = false;
      const receivedCompleteJobIds: string[] = [];

      const fakeJobsApi = {
        pollJobs: async () => [],
        acknowledgeJob: async () => undefined,
        reportJobStarted: async () => {
          if (!online) throw new Error("Network unreachable");
        },
        reportJobCompleted: async (_token: string, jobId: string) => {
          if (!online) throw new Error("Network unreachable");
          receivedCompleteJobIds.push(jobId);
        },
        reportJobFailed: async () => {
          if (!online) throw new Error("Network unreachable");
        },
      } as unknown as AgentJobsApi;

      const processor = new JobProcessor(
        {
          queue,
          printService,
          resolvePrinterAdapter: async () => mockAdapter,
          resolveCashDrawerAdapter: async () => {
            throw new Error("Unused");
          },
          jobsApi: fakeJobsApi,
          getAgentToken: () => "agent-secret-token",
          isBackendOnline: () => online,
          onBackendSuccess: () => conn.recordBackendSuccess("reconnected"),
          onBackendFailure: (reason, err) =>
            conn.recordBackendFailure(
              reason,
              err instanceof Error ? err.message : String(err),
              queue.getPendingSyncReportsCount() > 0,
            ),
          recordHistorySynced: (jobId, eventType) => {
            queue.recordHistory({
              jobId,
              jobType: "SYNC_REPORT",
              source: "RECONNECTION_SYNC",
              status: "SYNCED",
              attempts: 1,
              syncStatus: "SYNCED",
              detail: eventType,
            });
          },
        },
        logDir,
      );

      queue.enqueueJob(
        { jobId: "job-reconnect-1", type: "TEST_PRINT" },
        "OFFLINE_TEST",
      );
      await processor.drainLocalQueue();

      assert.equal(queue.getPendingSyncReportsCount() > 0, true);
      assert.equal(receivedCompleteJobIds.length, 0);

      online = true;
      await processor.replayPendingSyncReports();

      assert.equal(queue.getPendingSyncReportsCount(), 0);
      assert.equal(receivedCompleteJobIds.includes("job-reconnect-1"), true);
      assert.equal(conn.getStatus(), "ONLINE");

      queue.close();
    } finally {
      cleanup();
    }
  });
});
