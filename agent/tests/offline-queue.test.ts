import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import { ConnectionStateMachine } from "../src/agent/connection.js";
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
    path.join(os.tmpdir(), "pos-agent-offline-test-"),
  );
  const dataDir = path.join(base, "data");
  const logDir = path.join(base, "logs");
  return {
    dataDir,
    logDir,
    cleanup: () => fs.rmSync(base, { recursive: true, force: true }),
  };
}

describe("Phase 7 — Offline Queue Execution & Job History", () => {
  it("processes queued receipt jobs while offline and queues completion sync reports in SQLite", async () => {
    const { dataDir, logDir, cleanup } = makeTempDirs();
    try {
      const queue = new LocalQueueService(dataDir, logDir);
      const conn = new ConnectionStateMachine("OFFLINE", logDir);
      const printService = new ReceiptPrintService(logDir);
      const mockAdapter = new MockPrinterAdapter();

      const processor = new JobProcessor(
        {
          queue,
          printService,
          resolvePrinterAdapter: async () => mockAdapter,
          resolveCashDrawerAdapter: async () => {
            throw new Error("Drawer not used in this test");
          },
          jobsApi: null,
          getAgentToken: () => "tok-offline-test",
          isBackendOnline: () => conn.getStatus() === "ONLINE",
          onBackendSuccess: () => conn.recordBackendSuccess("test"),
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
              source: "TEST",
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
        {
          jobId: "offline-job-101",
          type: "PRINT_RECEIPT",
          paperWidthMm: 80,
          receipt: {
            receiptNo: "POS-OFF-101",
            storeName: "Offline Test Shop",
            date: new Date().toISOString(),
            currency: "PKR",
            items: [
              {
                name: "Item 1",
                quantity: "1",
                unitPrice: "250.00",
                total: "250.00",
              },
            ],
            subtotal: "250.00",
            discount: "0.00",
            tax: "0.00",
            total: "250.00",
            paymentMethod: "CASH",
            paidAmount: "250.00",
          },
        },
        "OFFLINE_TEST",
      );

      const processedCount = await processor.drainLocalQueue();
      assert.equal(processedCount, 1);

      const job = queue.getJob("offline-job-101");
      assert.ok(job);
      assert.equal(job.status, "COMPLETED");

      const pendingReports = queue.getPendingSyncReports();
      assert.equal(
        pendingReports.some(
          (r) => r.jobId === "offline-job-101" && r.eventType === "COMPLETE",
        ),
        true,
      );

      const history = queue.listJobHistory(20, "offline-job-101");
      assert.equal(
        history.some((h) => h.status === "COMPLETED"),
        true,
      );

      queue.close();
    } finally {
      cleanup();
    }
  });
});
