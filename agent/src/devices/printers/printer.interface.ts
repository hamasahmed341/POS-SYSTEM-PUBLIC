import type { DiscoveredDevice, TestPrintResult } from "../../shared/types.js";

export interface PrinterAdapter {
  readonly device: DiscoveredDevice;
  checkAvailability(): Promise<boolean>;
  sendRawBytes(data: Buffer): Promise<void>;
  printTestPage(testNote?: string): Promise<TestPrintResult>;
}
