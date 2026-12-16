import { execFile } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import type { DiscoveredDevice, TestPrintResult } from "../../shared/types.js";
import type { PrinterAdapter } from "./printer.interface.js";

const execFileAsync = promisify(execFile);

export class WindowsOrOsQueuePrinterAdapter implements PrinterAdapter {
  constructor(public readonly device: DiscoveredDevice) {}

  public async checkAvailability(): Promise<boolean> {
    return this.device.available;
  }

  public async sendRawBytes(_data: Buffer): Promise<void> {
    throw new Error(
      `OS spooler queue ${this.device.deviceName} does not accept unformatted ESC/POS raw bytes directly; use text/test print or a dedicated ESC/POS transport`,
    );
  }

  public async printTestPage(
    testNote = "Phase 3 OS Queue Test Print",
  ): Promise<TestPrintResult> {
    if (!this.device.available) {
      throw new Error(`Printer queue ${this.device.deviceName} is unavailable`);
    }

    const tempFile = path.join(os.tmpdir(), `pos-agent-test-${Date.now()}.txt`);
    const content = [
      "POS HARDWARE AGENT - TEST PRINT",
      `Queue: ${this.device.deviceName}`,
      `Timestamp: ${new Date().toISOString()}`,
      `Note: ${testNote}`,
      "",
    ].join(os.EOL);

    fs.writeFileSync(tempFile, content, "utf8");

    try {
      if (process.platform === "win32") {
        const escapedQueue = this.device.deviceName.replace(/'/g, "''");
        const escapedFile = tempFile.replace(/'/g, "''");
        await execFileAsync(
          "powershell.exe",
          [
            "-NoProfile",
            "-Command",
            `Get-Content -Raw -Path '${escapedFile}' | Out-Printer -Name '${escapedQueue}'`,
          ],
          { timeout: 10_000 },
        );
      } else {
        await execFileAsync("lp", ["-d", this.device.deviceName, tempFile], {
          timeout: 10_000,
        });
      }
    } finally {
      try {
        fs.unlinkSync(tempFile);
      } catch {
        // Ignore cleanup failure
      }
    }

    return {
      success: true,
      deviceId: this.device.deviceId,
      deviceName: this.device.deviceName,
      connectionType: this.device.connectionType,
      printedAt: new Date().toISOString(),
      message: `Submitted test print job to OS queue "${this.device.deviceName}"`,
    };
  }
}
