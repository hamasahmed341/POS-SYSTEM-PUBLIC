import * as assert from "node:assert/strict";
import * as http from "node:http";
import { AddressInfo } from "node:net";
import { describe, it } from "node:test";
import { HeartbeatService } from "../../src/agent/heartbeat";
import { JobPollingService } from "../../src/agent/polling";
import { AgentRegistrationService } from "../../src/agent/registration";
import { SqliteDatabase } from "../../src/database/sqlite";
import { CashDrawerManager } from "../../src/devices/cash-drawer";
import { DeviceDiscoveryService } from "../../src/devices/discovery";
import { PrinterManager } from "../../src/devices/printer";
import { PrintJobProcessor } from "../../src/printing/print-job";
import { LocalQueue } from "../../src/queue/local-queue";
import { DeviceCredentialStore } from "../../src/security/device-credentials";
import { validateIncomingJob } from "../../src/security/validation";
import { ConnectionState } from "../../src/shared/types";

describe("POS Backend Integration (Phase 6)", () => {
  it("pairs with code, sends heartbeat, polls job, prints, and reports completion", async () => {
    const events: string[] = [];
    let revoked = false;

    const server = http.createServer((req, res) => {
      const chunks: Buffer[] = [];
      req.on("data", (c) => chunks.push(c));
      req.on("end", () => {
        const bodyStr = Buffer.concat(chunks).toString("utf8");
        const body = bodyStr ? JSON.parse(bodyStr) : {};
        events.push(`${req.method} ${req.url}`);

        if (
          req.url === "/api/hardware-agent/register" &&
          req.method === "POST"
        ) {
          assert.equal(body.pairingCode, "PAIR-1234");
          res.writeHead(200, { "Content-Type": "application/json" });
          res.end(
            JSON.stringify({
              agentId: "agent-1",
              deviceToken: "tok-secret-1",
              tenantId: "tenant-1",
              storeId: "store-1",
              terminalId: "term-1",
            }),
          );
          return;
        }

        if (revoked || req.headers.authorization !== "Bearer tok-secret-1") {
          res.writeHead(401);
          res.end("Unauthorized");
          return;
        }

        if (req.url === "/api/hardware-agent/heartbeat") {
          res.writeHead(200, { "Content-Type": "application/json" });
          res.end(JSON.stringify({ ok: true }));
          return;
        }

        if (req.url?.startsWith("/api/hardware-agent/jobs?")) {
          res.writeHead(200, { "Content-Type": "application/json" });
          res.end(
            JSON.stringify({
              jobs: [
                {
                  jobId: "remote-job-1",
                  terminalId: "term-1",
                  type: "PRINT_RECEIPT",
                  payload: {
                    receipt: {
                      receiptNo: "POS-2026-00999",
                      storeName: "Test Store",
                      date: "2026-12-15T10:00:00.000Z",
                      currency: "PKR",
                      items: [
                        {
                          name: "Item 1",
                          quantity: "1",
                          unitPrice: "100.00",
                          total: "100.00",
                        },
                      ],
                      subtotal: "100.00",
                      discount: "0.00",
                      tax: "0.00",
                      total: "100.00",
                      paymentMethod: "CASH",
                      paidAmount: "100.00",
                    },
                  },
                },
              ],
            }),
          );
          return;
        }

        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ ok: true }));
      });
    });

    await new Promise<void>((resolve) =>
      server.listen(0, "127.0.0.1", resolve),
    );
    const port = (server.address() as AddressInfo).port;
    const baseUrl = `http://127.0.0.1:${port}`;

    const db = new SqliteDatabase(":memory:");
    const credStore = new DeviceCredentialStore(db.db);
    const queue = new LocalQueue(db.db);
    const discovery = new DeviceDiscoveryService(db.db);
    const printerManager = new PrinterManager(db.db);
    const drawerManager = new CashDrawerManager(db.db, printerManager);
    const processor = new PrintJobProcessor(
      queue,
      discovery,
      printerManager,
      drawerManager,
    );

    let connState: ConnectionState = "UNPAIRED";
    const reg = new AgentRegistrationService(credStore, "0.1.0");
    const creds = await reg.pairWithCode(baseUrl, "PAIR-1234");
    assert.equal(credStore.load()?.deviceToken, "tok-secret-1");

    const hb = new HeartbeatService(
      "0.1.0",
      (s) => {
        connState = s;
      },
      () => credStore.clear(),
    );
    const hbOk = await hb.sendOnce(creds, {
      selectedPrinterId: null,
      pendingLocalJobs: 0,
    });
    assert.equal(hbOk, true);
    assert.equal(connState, "ONLINE");

    const poller = new JobPollingService(
      db.db,
      queue,
      processor,
      (s) => {
        connState = s;
      },
      () => credStore.clear(),
    );
    const res = await poller.pollAndProcessOnce(creds);
    assert.equal(res.fetched, 1);
    assert.equal(res.processed, 1);

    const storedJob = queue.getJobById("remote-job-1");
    assert.equal(storedJob?.status, "COMPLETED");
    assert.equal(storedJob?.syncedToBackend, true);

    assert.ok(
      events.includes(
        "POST /api/hardware-agent/jobs/remote-job-1/acknowledge",
      ),
    );
    assert.ok(
      events.includes("POST /api/hardware-agent/jobs/remote-job-1/complete"),
    );

    // Verify revocation clears credentials
    revoked = true;
    const hbRevoked = await hb.sendOnce(creds, {
      selectedPrinterId: null,
      pendingLocalJobs: 0,
    });
    assert.equal(hbRevoked, false);
    assert.equal(connState, "UNPAIRED");
    assert.equal(credStore.load(), null);

    db.close();
    server.close();
  });

  it("rejects disallowed job types in payload validation", () => {
    assert.throws(() =>
      validateIncomingJob({
        jobId: "bad-1",
        terminalId: "term-1",
        type: "EXEC_SHELL",
        payload: {},
      }),
    );
  });
});
