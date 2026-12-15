import * as assert from "node:assert/strict";
import { describe, it } from "node:test";
import { SqliteDatabase } from "../../src/database/sqlite";
import { CashDrawerManager } from "../../src/devices/cash-drawer";
import { buildEscPosDrawerKickCommand } from "../../src/devices/cash-drawer/escpos-cash-drawer";
import { DeviceDiscoveryService } from "../../src/devices/discovery";
import { PrinterManager } from "../../src/devices/printer";
import { PrintJobProcessor } from "../../src/printing/print-job";
import { LocalQueue } from "../../src/queue/local-queue";
import { DiscoveredDevice } from "../../src/shared/types";

describe("CashDrawerManager & ESC/POS Drawer Kick", () => {
  it("builds valid ESC p pulse command bytes", () => {
    const cmd = buildEscPosDrawerKickCommand({
      pin: 2,
      onTimeMs: 100,
      offTimeMs: 100,
    });
    assert.deepEqual(cmd, Buffer.from([0x1b, 0x70, 0x00, 50, 50]));
  });

  it("rejects unauthorized drawer commands and incompatible devices with audit logs", async () => {
    const db = new SqliteDatabase(":memory:");
    const discovery = new DeviceDiscoveryService(db.db);
    const printerManager = new PrinterManager(db.db);
    const drawerManager = new CashDrawerManager(db.db, printerManager);

    const incompatible: DiscoveredDevice = {
      deviceId: "os_queue:office-laser",
      name: "Office Laser Printer",
      connectionType: "OS_QUEUE",
      address: "office-laser",
      available: true,
      capabilities: {
        escposLikely: false,
        cashDrawerKickLikely: false,
        paperWidthsMm: [80],
      },
    };

    const devices = [...(await discovery.discoverAll(true)), incompatible];

    const unauth = await drawerManager.openDrawer(devices, {
      authorized: false,
      reason: "SALE_CASH",
    });
    assert.equal(unauth.success, false);

    const incompatRes = await drawerManager.openDrawer(devices, {
      deviceId: incompatible.deviceId,
      authorized: true,
      reason: "SALE_CASH",
    });
    assert.equal(incompatRes.success, false);

    const logs = db.db
      .prepare("SELECT outcome FROM cash_drawer_audit_logs")
      .all() as Array<{
      outcome: string;
    }>;
    assert.deepEqual(
      logs.map((l) => l.outcome),
      ["DENIED", "FAILED"],
    );
    db.close();
  });

  it("processes authorized OPEN_CASH_DRAWER job via PrintJobProcessor", async () => {
    const db = new SqliteDatabase(":memory:");
    const queue = new LocalQueue(db.db);
    const discovery = new DeviceDiscoveryService(db.db);
    const printerManager = new PrinterManager(db.db);
    const drawerManager = new CashDrawerManager(db.db, printerManager);

    await discovery.discoverAll(true);
    const processor = new PrintJobProcessor(
      queue,
      discovery,
      printerManager,
      drawerManager,
    );

    queue.enqueue({
      jobId: "job-drawer-1",
      terminalId: "term-1",
      type: "OPEN_CASH_DRAWER",
      payload: { authorized: true, actorId: "cashier-1", reason: "SALE_CASH" },
    });

    const report = await processor.processNextPendingJob();
    assert.equal(report?.status, "COMPLETED");
    db.close();
  });
});
