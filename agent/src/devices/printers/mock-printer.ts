import type { DiscoveredDevice, TestPrintResult } from "../../shared/types.js";
import type { PrinterAdapter } from "./printer.interface.js";

export interface RecordedPrintOutput {
  timestamp: string;
  bytesLength: number;
  kind: "RAW" | "TEST_PRINT";
  detail: string;
}

export class MockPrinterAdapter implements PrinterAdapter {
  public readonly device: DiscoveredDevice;
  public readonly recordedOutputs: RecordedPrintOutput[] = [];

  constructor(
    deviceId = "mock-thermal-80mm",
    deviceName = "Mock ESC/POS Printer (80mm)",
  ) {
    this.device = {
      deviceId,
      deviceName,
      connectionType: "MOCK",
      manufacturer: "POS-Agent-Sim",
      model: "Virtual-ESC-POS-80",
      available: true,
      capabilities: {
        protocol: "MOCK",
        supportsEscpos: true,
        supportsCashDrawerKick: true,
        supportsBarcode: true,
        supportsQrCode: true,
        supportsPaperCut: true,
        paperWidthsMm: [58, 80],
      },
    };
  }

  public async checkAvailability(): Promise<boolean> {
    return true;
  }

  public async sendRawBytes(data: Buffer): Promise<void> {
    this.recordedOutputs.push({
      timestamp: new Date().toISOString(),
      bytesLength: data.length,
      kind: "RAW",
      detail: `Sent ${data.length} raw bytes to mock printer`,
    });
  }

  public async printTestPage(
    testNote = "Phase 3 Hardware Discovery Test Print",
  ): Promise<TestPrintResult> {
    const sampleBuffer = Buffer.from(
      `TEST PRINT\nDevice: ${this.device.deviceName}\nNote: ${testNote}\n`,
      "utf8",
    );
    await this.sendRawBytes(sampleBuffer);

    const printedAt = new Date().toISOString();
    this.recordedOutputs.push({
      timestamp: printedAt,
      bytesLength: sampleBuffer.length,
      kind: "TEST_PRINT",
      detail: testNote,
    });

    return {
      success: true,
      deviceId: this.device.deviceId,
      deviceName: this.device.deviceName,
      connectionType: this.device.connectionType,
      printedAt,
      message: `Mock test print recorded (${sampleBuffer.length} bytes): ${testNote}`,
    };
  }
}
