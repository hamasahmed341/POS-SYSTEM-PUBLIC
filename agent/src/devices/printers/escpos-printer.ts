import type { DiscoveredDevice, TestPrintResult } from "../../shared/types.js";
import type { PrinterAdapter } from "./printer.interface.js";

export class EscposPrinterAdapter implements PrinterAdapter {
  constructor(public readonly device: DiscoveredDevice) {}

  public async checkAvailability(): Promise<boolean> {
    return this.device.available;
  }

  public async sendRawBytes(_data: Buffer): Promise<void> {
    if (!this.device.available) {
      throw new Error(
        `ESC/POS device ${this.device.deviceId} is currently unavailable`,
      );
    }
    throw new Error(
      `Direct ${this.device.connectionType} raw byte output for ${this.device.deviceId} is not yet active in Phase 3; use a MOCK or NETWORK printer or select an OS queue`,
    );
  }

  public async printTestPage(_testNote?: string): Promise<TestPrintResult> {
    throw new Error(
      `Direct ${this.device.connectionType} test print is not yet active for ${this.device.deviceId} in Phase 3`,
    );
  }
}
