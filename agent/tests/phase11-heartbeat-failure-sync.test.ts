import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, it } from "node:test";
import { ConnectionStateMachine } from "../src/agent/connection.js";
import { AgentHeartbeatService } from "../src/agent/heartbeat.js";
import { PosBackendClient } from "../src/api/client.js";
import { AgentDevicesApi } from "../src/api/devices.js";
import { AgentJobsApi } from "../src/api/jobs.js";
import type { PrinterAdapter } from "../src/devices/printers/printer.interface.js";
import { ReceiptPrintService } from "../src/printing/print-service.js";
import { JobProcessor } from "../src/queue/job-processor.js";
import { LocalQueueService } from "../src/queue/local-queue.js";
import { MAX_JOB_ATTEMPTS } from "../src/shared/constants.js";
import type { AgentJobPayload } from "../src/shared/types.js";

interface RecordedRequest {
  method: string;
  url: string;
  auth: string | undefined;
  body: unknown;
}

function makeTempDirs(): {
  dataDir: string;
  logDir: string;
  cleanup: () => void;
} {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), "pos-agent-phase11-"));
  return {
    dataDir: path.join(base, "data"),
    logDir: path.join(base, "logs"),
    cleanup: () => fs.rmSync(base, { recursive: true, force: true }),
  };
}

describe("Phase 11 — Heartbeat & Failed Job Backend Reporting", () => {
  let server: http.Server;
  let baseUrl: string;
  let temp: { dataDir: string; logDir: string; cleanup: () => void };
  let requests: RecordedRequest[];

  const token = "phase11-agent-token";

  beforeEach(async () => {
    temp = makeTempDirs();
    requests = [];

    server = http.createServer((req, res) => {
      const chunks: Buffer[] = [];
      req.on("data", (chunk) => chunks.push(Buffer.from(chunk)));
      req.on("end", () => {
        const raw = Buffer.concat(chunks).toString("utf8");
        let parsed: unknown = null;
        if (raw.trim()) {
          try {
            parsed = JSON.parse(raw) as unknown;
          } catch {
            parsed = raw;
          }
        }

        const method = req.method ?? "GET";
        const url = req.url ?? "/";
        const auth = req.headers.authorization;
        requests.push({ method, url, auth, body: parsed });

        if (auth !== `Bearer ${token}`) {
          res.writeHead(401, { "Content-Type": "application/json" });
          res.end(JSON.stringify({ error: "Unauthorized" }));
          return;
        }

        if (method === "POST" && url === "/api/hardware-agents/heartbeat") {
          res.writeHead(200, { "Content-Type": "application/json" });
          res.end(JSON.stringify({ ok: true }));
          return;
        }

        if (
          method === "POST" &&
          /^\/api\/hardware-agents\/jobs\/[^/]+\/(acknowledge|start|complete|fail)$/.test(
            url,
          )
        ) {
          res.writeHead(200, { "Content-Type": "application/json" });
          res.end(JSON.stringify({ ok: true }));
          return;
        }

        res.writeHead(404, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ error: "Not found" }));
      });
    });

    await new Promise<void>((resolve) => {
      server.listen(0, "127.0.0.1", () => resolve());
    });
    const addr = server.address();
    assert.ok(addr && typeof addr === "object");
    baseUrl = `http://127.0.0.1:${addr.port}`;
  });

  afterEach(async () => {
    await new Promise<void>((resolve, reject) => {
      server.close((err) => (err ? reject(err) : resolve()));
    });
    temp.cleanup();
  });

  it("sends heartbeat, reports failed hardware execution, and updates outbox report status", async () => {
    const queue = new LocalQueueService(temp.dataDir, temp.logDir);
    const conn = new ConnectionStateMachine("ONLINE", temp.logDir);
    const client = new PosBackendClient(baseUrl, temp.logDir);
    const devicesApi = new AgentDevicesApi(client);
    const jobsApi = new AgentJobsApi(client);
    const printService = new ReceiptPrintService(temp.logDir);

    const failingAdapter: PrinterAdapter = {
      device: {
        deviceId: "net:192.168.1.99:9100",
        deviceName: "Offline Thermal Printer",
        connectionType: "NETWORK",
        manufacturer: null,
        model: "TCP:9100",
        available: false,
        address: "192.168.1.99",
        port: 9100,
        capabilities: {
          protocol: "ESCPOS",
          supportsEscpos: true,
          supportsCashDrawerKick: true,
          supportsBarcode: true,
          supportsQrCode: true,
          supportsPaperCut: true,
          paperWidthsMm: [58, 80],
        },
      },
      checkAvailability: async () => false,
      sendRawBytes: async () => {
        throw new Error("Connection timed out to 192.168.1.99:9100");
      },
      printTestPage: async () => {
        throw new Error("Connection timed out to 192.168.1.99:9100");
      },
    };

    try {
      const startedAt = new Date().toISOString();
      const heartbeat = new AgentHeartbeatService(
        devicesApi,
        () => ({ deviceId: "dev-phase11", agentToken: token }),
        () => ({
          agentName: "pos-hardware-agent",
          agentVersion: "0.1.0",
          pid: process.pid,
          startedAt,
          connectionStatus: conn.getStatus(),
          lastConnectionChangeAt: startedAt,
          lastOnlineAt: startedAt,
          lastError: null,
          paired: true,
          tenantId: "tenant-phase11",
          storeId: "store-phase11",
          terminalId: "term-phase11",
          selectedPrinterId: failingAdapter.device.deviceId,
          discoveredDevicesCount: 1,
          pendingJobsCount: 1,
          failedJobsCount: 0,
          uncertainJobsCount: 0,
          pendingSyncReportsCount: queue.getPendingSyncReportsCount(),
          bridgeListening: false,
        }),
        (healthy) => {
          if (healthy) conn.recordBackendSuccess("heartbeat");
        },
        temp.logDir,
      );

      const hbOk = await heartbeat.sendOnce();
      assert.equal(hbOk, true);
      assert.ok(heartbeat.getLastHeartbeatAt());

      const processor = new JobProcessor(
        {
          queue,
          printService,
          resolvePrinterAdapter: async () => failingAdapter,
          resolveCashDrawerAdapter: async () => {
            throw new Error("Drawer not used");
          },
          jobsApi,
          getAgentToken: () => token,
          isBackendOnline: () => true,
          onBackendSuccess: () => conn.recordBackendSuccess("job_report"),
          onBackendFailure: (reason, err) =>
            conn.recordBackendFailure(
              reason,
              err instanceof Error ? err.message : String(err),
              queue.getPendingSyncReportsCount() > 0,
            ),
          recordHistorySynced: (syncedJobId, eventType) => {
            queue.recordHistory({
              jobId: syncedJobId,
              jobType: "PRINT_RECEIPT",
              source: "JOB_PROCESSOR",
              status: "COMPLETED",
              attempts: 1,
              syncStatus: `SYNCED_${eventType}`,
              detail: `Synced ${eventType} for ${syncedJobId}`,
            });
          },
        },
        temp.logDir,
      );

      const jobId = "phase11-fail-job-1";
      const jobPayload: AgentJobPayload = {
        jobId,
        type: "PRINT_RECEIPT",
        paperWidthMm: 80,
        receipt: {
          receiptNo: "POS-P11-001",
          storeName: "Phase 11 Shop",
          date: new Date().toISOString(),
          currency: "PKR",
          items: [
            {
              name: "Latte",
              quantity: "1",
              unitPrice: "600.00",
              total: "600.00",
            },
          ],
          subtotal: "600.00",
          discount: "0.00",
          tax: "0.00",
          total: "600.00",
          paymentMethod: "CASH",
          paidAmount: "600.00",
        },
      };

      queue.enqueueJob(jobPayload, "PHASE11_TEST");
      await processor.drainLocalQueue();

      // Exhaust remaining automatic retries so the job reaches terminal FAILED and reports /fail
      const futureIso = new Date(Date.now() + 10 * 60_000).toISOString();
      for (let attempt = 2; attempt <= MAX_JOB_ATTEMPTS; attempt += 1) {
        const nextJob = queue.claimNextJob(futureIso);
        assert.ok(nextJob, `Expected retry attempt ${attempt} to be claimable`);
        await processor.processSingleJob(nextJob);
      }

      assert.equal(queue.getJob(jobId)?.status, "FAILED");

      const urls = requests.map((r) => `${r.method} ${r.url}`);
      assert.ok(urls.includes("POST /api/hardware-agents/heartbeat"));
      assert.ok(urls.includes(`POST /api/hardware-agents/jobs/${jobId}/start`));
      assert.ok(urls.includes(`POST /api/hardware-agents/jobs/${jobId}/fail`));

      // Verify outbox sync report lifecycle methods
      const errorMsg = "Connection timed out to 192.168.1.99:9100";
      const outboxItem = queue.enqueueSyncReport(jobId, "FAIL", {
        attempt: 1,
        error: errorMsg,
        retryable: true,
      });
      assert.equal(queue.getPendingSyncReportsCount(), 1);

      try {
        await jobsApi.reportJobFailed(token, jobId, 1, errorMsg, true);
        queue.markSyncReportSynced(outboxItem.id);
      } catch (err) {
        queue.markSyncReportFailed(
          outboxItem.id,
          err instanceof Error ? err.message : String(err),
        );
      }
      assert.equal(queue.getPendingSyncReportsCount(), 0);
    } finally {
      queue.close();
    }
  });
});
