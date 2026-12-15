import * as assert from "node:assert/strict";
import * as http from "node:http";
import { AddressInfo } from "node:net";
import { describe, it } from "node:test";
import { SecureLocalBridge } from "../../src/agent/local-bridge";
import { OfflineSyncService } from "../../src/agent/offline-sync";
import { SqliteDatabase } from "../../src/database/sqlite";
import { CashDrawerManager } from "../../src/devices/cash-drawer";
import { DeviceDiscoveryService } from "../../src/devices/discovery";
import { PrinterManager } from "../../src/devices/printer";
import { PrintJobProcessor } from "../../src/printing/print-job";
import { LocalQueue } from "../../src/queue/local-queue";
import { DeviceCredentials } from "../../src/security/device-credentials";

describe("Offline Operation & SecureLocalBridge (Phase 7)", () => {
  it("processes jobs offline, persists results, and syncs after reconnection", async () => {
    const db = new SqliteDatabase(":memory:");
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

    await discovery.discoverAll(true);

    // Enqueue & process while backend is completely offline
    queue.enqueue({
      jobId: "offline-job-1",
      terminalId: "term-1",
      type: "OPEN_CASH_DRAWER",
      payload: { authorized: true, reason: "SALE_CASH" },
    });

    const report = await processor.processNextPendingJob();
    assert.equal(report?.status, "COMPLETED");
    assert.equal(queue.getJobById("offline-job-1")?.syncedToBackend, false);

    // Now backend comes online
    let syncedHit = false;
    const server = http.createServer((req, res) => {
      if (req.url === "/api/hardware-agent/jobs/offline-job-1/complete") {
        syncedHit = true;
      }
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ ok: true }));
    });
    await new Promise<void>((resolve) =>
      server.listen(0, "127.0.0.1", resolve),
    );
    const port = (server.address() as AddressInfo).port;

    const creds: DeviceCredentials = {
      agentId: "agent-1",
      deviceToken: "tok-1",
      tenantId: "t-1",
      storeId: "s-1",
      terminalId: "term-1",
      backendUrl: `http://127.0.0.1:${port}`,
      pairedAt: new Date().toISOString(),
    };

    const syncService = new OfflineSyncService(db.db, () => {});
    const syncRes = await syncService.syncUnsyncedResults(creds);
    assert.equal(syncRes.synced, 1);
    assert.equal(syncRes.remaining, 0);
    assert.equal(syncedHit, true);
    assert.equal(queue.getJobById("offline-job-1")?.syncedToBackend, true);

    db.close();
    server.close();
  });

  it("enforces Origin and Bearer token on SecureLocalBridge", async () => {
    const db = new SqliteDatabase(":memory:");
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
    await discovery.discoverAll(true);

    const creds: DeviceCredentials = {
      agentId: "agent-1",
      deviceToken: "bridge-secret",
      tenantId: "t-1",
      storeId: "s-1",
      terminalId: "term-1",
      backendUrl: "https://pos.example.com",
      pairedAt: new Date().toISOString(),
    };

    const bridge = new SecureLocalBridge(queue, processor, () => creds);
    const port = await bridge.start(0);

    // 1. Disallowed Origin -> 403
    const badOrigin = await fetch(`http://127.0.0.1:${port}/local/jobs`, {
      method: "POST",
      headers: {
        Origin: "https://evil.com",
        Authorization: "Bearer bridge-secret",
      },
      body: "{}",
    });
    assert.equal(badOrigin.status, 403);

    // 2. Valid Origin + Valid Token -> 200 & persisted/processed
    const okRes = await fetch(`http://127.0.0.1:${port}/local/jobs`, {
      method: "POST",
      headers: {
        Origin: "https://pos.example.com",
        Authorization: "Bearer bridge-secret",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        jobId: "bridge-job-1",
        terminalId: "term-1",
        type: "OPEN_CASH_DRAWER",
        payload: { authorized: true, reason: "SALE_CASH" },
      }),
    });
    assert.equal(okRes.status, 200);
    assert.equal(queue.getJobById("bridge-job-1")?.status, "COMPLETED");

    await bridge.stop();
    db.close();
  });
});
