import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, it } from "node:test";
import { PosBackendClient } from "../src/api/client.js";
import { AgentDevicesApi } from "../src/api/devices.js";
import { AgentJobsApi } from "../src/api/jobs.js";
import { MockPrinterAdapter } from "../src/devices/printers/mock-printer.js";
import { ReceiptPrintService } from "../src/printing/print-service.js";
import { LocalQueueService } from "../src/queue/local-queue.js";
import { CredentialStore } from "../src/security/credentials.js";
import type { AgentJobPayload } from "../src/shared/types.js";

interface RecordedCall {
  method: string;
  url: string;
  authHeader: string | undefined;
  body: unknown;
}

function makeTempDirs(): {
  dataDir: string;
  logDir: string;
  cleanup: () => void;
} {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), "pos-agent-phase10-e2e-"));
  return {
    dataDir: path.join(base, "data"),
    logDir: path.join(base, "logs"),
    cleanup: () => fs.rmSync(base, { recursive: true, force: true }),
  };
}

describe("Phase 10 — POS Backend Integration & Live Pairing E2E", () => {
  let server: http.Server;
  let baseUrl: string;
  let temp: { dataDir: string; logDir: string; cleanup: () => void };
  let calls: RecordedCall[];
  let jobsToDispatch: AgentJobPayload[];

  const expectedToken = "device-token-e2e-secret";

  beforeEach(async () => {
    temp = makeTempDirs();
    calls = [];
    jobsToDispatch = [];

    server = http.createServer((req, res) => {
      const chunks: Buffer[] = [];
      req.on("data", (chunk) => chunks.push(Buffer.from(chunk)));
      req.on("end", () => {
        const rawBody = Buffer.concat(chunks).toString("utf8");
        let parsedBody: unknown = null;
        if (rawBody.trim()) {
          try {
            parsedBody = JSON.parse(rawBody) as unknown;
          } catch {
            parsedBody = rawBody;
          }
        }

        const method = req.method ?? "GET";
        const url = req.url ?? "/";
        const authHeader = req.headers.authorization;

        calls.push({ method, url, authHeader, body: parsedBody });

        if (method === "POST" && url === "/api/hardware-agents/register") {
          const code =
            parsedBody &&
            typeof parsedBody === "object" &&
            "pairingCode" in parsedBody &&
            typeof (parsedBody as { pairingCode?: unknown }).pairingCode ===
              "string"
              ? (parsedBody as { pairingCode: string }).pairingCode.trim()
              : "";

          if (!code) {
            res.writeHead(400, { "Content-Type": "application/json" });
            res.end(JSON.stringify({ error: "pairingCode required" }));
            return;
          }

          res.writeHead(200, { "Content-Type": "application/json" });
          res.end(
            JSON.stringify({
              deviceId: "dev-e2e-001",
              agentToken: expectedToken,
              tenantId: "tenant-e2e-001",
              storeId: "store-e2e-001",
              terminalId: "term-e2e-001",
              pairedAt: new Date().toISOString(),
            }),
          );
          return;
        }

        if (authHeader !== `Bearer ${expectedToken}`) {
          res.writeHead(401, { "Content-Type": "application/json" });
          res.end(JSON.stringify({ error: "Unauthorized" }));
          return;
        }

        if (method === "GET" && url.startsWith("/api/hardware-agents/jobs")) {
          const batch = [...jobsToDispatch];
          jobsToDispatch = [];
          res.writeHead(200, { "Content-Type": "application/json" });
          res.end(JSON.stringify({ jobs: batch }));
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

  it("pairs agent, polls and acknowledges a job, prints locally, and reports completion", async () => {
    const queue = new LocalQueueService(temp.dataDir, temp.logDir);
    const credStore = new CredentialStore(queue.getDatabase(), temp.logDir);
    const client = new PosBackendClient(baseUrl, temp.logDir);
    const devicesApi = new AgentDevicesApi(client);
    const jobsApi = new AgentJobsApi(client);
    const printService = new ReceiptPrintService(temp.logDir);
    const printer = new MockPrinterAdapter();

    try {
      // 1. Pair with backend
      const paired = await devicesApi.registerWithPairingCode("PAIR-E2E-123");
      assert.equal(paired.deviceId, "dev-e2e-001");
      assert.equal(paired.agentToken, expectedToken);

      credStore.saveCredentials({
        deviceId: paired.deviceId,
        agentToken: paired.agentToken,
        tenantId: paired.tenantId,
        storeId: paired.storeId,
        terminalId: paired.terminalId,
        pairedAt: paired.pairedAt ?? new Date().toISOString(),
      });

      const stored = credStore.getCredentials();
      assert.ok(stored);
      assert.equal(stored.terminalId, "term-e2e-001");

      // 2. Dispatch a print job from the mock POS backend and poll it
      const jobId = "e2e-print-job-001";
      const receiptJob: AgentJobPayload = {
        jobId,
        type: "PRINT_RECEIPT",
        terminalId: stored.terminalId,
        paperWidthMm: 80,
        receipt: {
          receiptNo: "POS-E2E-0001",
          storeName: "E2E Store",
          date: new Date().toISOString(),
          currency: "PKR",
          items: [
            {
              name: "Espresso",
              quantity: "1",
              unitPrice: "450.00",
              total: "450.00",
            },
          ],
          subtotal: "450.00",
          discount: "0.00",
          tax: "0.00",
          total: "450.00",
          paymentMethod: "CASH",
          paidAmount: "500.00",
        },
        createdAt: new Date().toISOString(),
      };
      jobsToDispatch = [receiptJob];

      const polled = await jobsApi.pollJobs(stored.agentToken, 10);
      assert.equal(polled.length, 1);

      // 3. Persist durably in SQLite BEFORE acknowledging
      const enqueued = queue.enqueueJob(receiptJob);
      assert.equal(enqueued.inserted, true);
      await jobsApi.acknowledgeJob(stored.agentToken, jobId);

      // 4. Claim, report start, execute locally, mark completed, and report completion
      const claimed = queue.claimNextJob();
      assert.ok(claimed);
      assert.equal(claimed.jobId, jobId);
      assert.equal(claimed.status, "PROCESSING");

      await jobsApi.reportJobStarted(
        stored.agentToken,
        jobId,
        claimed.attempts,
      );

      const parsedPayload = JSON.parse(claimed.payloadJson) as AgentJobPayload;
      const printResult = await printService.executePrintJob(
        parsedPayload,
        printer,
      );
      assert.equal(printResult.success, true);

      queue.completeJob(jobId);
      await jobsApi.reportJobCompleted(
        stored.agentToken,
        jobId,
        claimed.attempts,
        {
          deviceId: printResult.deviceId,
          paperWidthMm: printResult.paperWidthMm,
          bytesWritten: printResult.bytesWritten,
          executedAt: printResult.executedAt,
        },
      );

      const finalJob = queue.getJob(jobId);
      assert.equal(finalJob?.status, "COMPLETED");
      assert.ok(printer.device.deviceId.length > 0);

      // Verify backend received the lifecycle calls in order
      const routes = calls
        .filter(
          (c) =>
            c.url !== "/api/hardware-agents/register" &&
            !c.url.startsWith("/api/hardware-agents/jobs?"),
        )
        .map((c) => `${c.method} ${c.url}`);

      assert.deepEqual(routes, [
        `POST /api/hardware-agents/jobs/${jobId}/acknowledge`,
        `POST /api/hardware-agents/jobs/${jobId}/start`,
        `POST /api/hardware-agents/jobs/${jobId}/complete`,
      ]);
    } finally {
      queue.close();
    }
  });
});
