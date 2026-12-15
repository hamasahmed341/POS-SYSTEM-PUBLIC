import { logger } from "../../shared/logger";
import { DiscoveredDevice } from "../../shared/types";
import { PrinterAdapter } from "./printer.interface";

export const MOCK_PRINTER_DEVICE: DiscoveredDevice = {
  deviceId: "mock:thermal-80mm",
  name: "Mock Thermal Printer (80mm)",
  connectionType: "MOCK",
  address: "mock://thermal-80mm",
  manufacturer: "POS-Agent",
  model: "Virtual-ESC-POS",
  available: true,
  capabilities: {
    escposLikely: true,
    cashDrawerKickLikely: true,
    paperWidthsMm: [58, 80],
  },
};

export class MockPrinterAdapter implements PrinterAdapter {
  public readonly device: DiscoveredDevice = MOCK_PRINTER_DEVICE;

  async printRaw(data: Buffer): Promise<void> {
    const printablePreview = data
      .toString("utf8")
      .replace(/[^\x20-\x7E\n]/g, "")
      .trim();

    logger.info("mock-printer", "Simulated raw print output", {
      deviceId: this.device.deviceId,
      bytes: data.length,
      preview: printablePreview.slice(0, 300),
    });
  }
}