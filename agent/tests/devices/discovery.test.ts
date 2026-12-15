import * as assert from "node:assert/strict";
import { describe, it } from "node:test";
import { SqliteDatabase } from "../../src/database/sqlite";
import { DeviceDiscoveryService } from "../../src/devices/discovery";
import { PrinterManager } from "../../src/devices/printer";

describe("DeviceDiscovery & PrinterManager", () => {
  it("discovers mock printer and persists selected printer in SQLite", async () => {
    const db = new SqliteDatabase(":memory:");
    const discovery = new DeviceDiscoveryService(db.db);
    const manager = new PrinterManager(db.db);

    const devices = await discovery.discoverAll(true);
    const mock = devices.find((d) => d.connectionType === "MOCK");
    assert.ok(mock);

    manager.setSelectedPrinterId(mock.deviceId);
    assert.equal(manager.getSelectedPrinterId(), "mock:thermal-80mm");

    const result = await manager.runTestPrint(devices);
    assert.equal(result.success, true);
    db.close();
  });
});
