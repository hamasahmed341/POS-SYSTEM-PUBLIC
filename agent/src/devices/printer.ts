import Database from "better-sqlite3";
import { execFile } from "node:child_process";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { promisify } from "node:util";
import { logger } from "../shared/logger";
import { DiscoveredDevice, TestPrintResult } from "../shared/types";
import {
  MOCK_PRINTER_DEVICE,
  MockPrinterAdapter,
} from "./printers/mock-printer";
import { NetworkPrinterAdapter } from "./printers/network-printer";
import { PrinterAdapter } from "./printers/printer.interface";

const execFileAsync = promisify(execFile);

class OsQueuePrinterAdapter implements PrinterAdapter {
  constructor(public readonly device: DiscoveredDevice) {}

  async printRaw(data: Buffer): Promise<void> {
    if (process.platform === "darwin") {
      const tmpFile = path.join(os.tmpdir(), `pos-test-${Date.now()}.bin`);
      fs.writeFileSync(tmpFile, data);
      try {
        await execFileAsync("lp", [
          "-d",
          this.device.address,
          "-o",
          "raw",
          tmpFile,
        ]);
      } finally {
        fs.rmSync(tmpFile, { force: true });
      }
      return;
    }
    throw new Error(
      "Raw OS queue printing on this OS will be handled in Phase 4 adapter",
    );
  }
}

export class PrinterManager {
  constructor(private readonly db: Database.Database) {}

  getSelectedPrinterId(): string | null {
    const row = this.db
      .prepare(
        "SELECT value FROM agent_config WHERE key = 'selected_printer_id'",
      )
      .get() as { value: string } | undefined;
    return row ? row.value : MOCK_PRINTER_DEVICE.deviceId;
  }

  setSelectedPrinterId(deviceId: string): string {
    const now = new Date().toISOString();
    this.db
      .prepare(
        `INSERT INTO agent_config (key, value, updated_at)
         VALUES ('selected_printer_id', ?, ?)
         ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
      )
      .run(deviceId, now);
    logger.info("printer", "Default printer updated", { deviceId });
    return deviceId;
  }

  resolveAdapter(device: DiscoveredDevice): PrinterAdapter {
    switch (device.connectionType) {
      case "MOCK":
        return new MockPrinterAdapter();
      case "NETWORK":
        return new NetworkPrinterAdapter(device);
      case "OS_QUEUE":
        return new OsQueuePrinterAdapter(device);
      default:
        throw new Error(
          `Direct raw printing for ${device.connectionType} is not yet enabled; select Mock or Network printer for Phase 3 test print`,
        );
    }
  }

  async runTestPrint(
    devices: DiscoveredDevice[],
    targetDeviceId?: string,
  ): Promise<TestPrintResult> {
    const deviceId =
      targetDeviceId ||
      this.getSelectedPrinterId() ||
      MOCK_PRINTER_DEVICE.deviceId;
    const device = devices.find((d) => d.deviceId === deviceId);

    if (!device) {
      return {
        success: false,
        deviceId,
        message: `Printer not found: ${deviceId}`,
        timestamp: new Date().toISOString(),
      };
    }

    const escInit = Buffer.from([0x1b, 0x40]); // ESC @
    const body = Buffer.from(
      [
        "================================",
        "       POS HARDWARE AGENT       ",
        "          TEST PRINT            ",
        "================================",
        `Printer : ${device.name}`,
        `Type    : ${device.connectionType}`,
        `Time    : ${new Date().toISOString()}`,
        "Status  : OK",
        "\n\n\n",
      ].join("\n"),
      "utf8",
    );
    const escCut = Buffer.from([0x1d, 0x56, 0x00]); // GS V 0
    const payload = Buffer.concat([escInit, body, escCut]);

    try {
      const adapter = this.resolveAdapter(device);
      await adapter.printRaw(payload);
      return {
        success: true,
        deviceId,
        message: `Test print sent to ${device.name}`,
        timestamp: new Date().toISOString(),
      };
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      logger.error("printer", "Test print failed", {
        deviceId,
        error: message,
      });
      return {
        success: false,
        deviceId,
        message,
        timestamp: new Date().toISOString(),
      };
    }
  }
}
