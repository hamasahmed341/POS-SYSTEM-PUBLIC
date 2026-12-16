import { SerialPort } from "serialport";
import type { StructuredLogger } from "../../config/settings.js";
import type { DiscoveredDevice } from "../../shared/types.js";

export class SerialDeviceDiscovery {
  constructor(private readonly logger: StructuredLogger) {}

  public async discover(): Promise<DiscoveredDevice[]> {
    try {
      const ports = await SerialPort.list();
      return ports.map((port) => {
        const manufacturer = port.manufacturer ?? null;
        const model = port.productId ? `PID:${port.productId}` : null;
        const label = manufacturer
          ? `${port.path} (${manufacturer})`
          : port.path;

        return {
          deviceId: `serial:${port.path}`,
          deviceName: label,
          connectionType: "SERIAL",
          manufacturer,
          model,
          available: true,
          address: port.path,
          capabilities: {
            protocol: "UNKNOWN",
            supportsEscpos: false, // Requires protocol/printer selection rather than blind assumption
            supportsCashDrawerKick: false,
            supportsBarcode: false,
            supportsQrCode: false,
            supportsPaperCut: false,
            paperWidthsMm: [58, 80],
          },
        };
      });
    } catch (err) {
      this.logger.warn("Serial port discovery encountered an error", {
        error: err instanceof Error ? err.message : String(err),
      });
      return [];
    }
  }
}
