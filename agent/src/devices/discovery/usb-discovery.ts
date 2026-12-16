import { getDeviceList, type usb } from "usb";
import type { StructuredLogger } from "../../config/settings.js";
import type { DiscoveredDevice } from "../../shared/types.js";

function hasPrinterInterfaceClass(device: usb.Device): boolean {
  try {
    const configDesc = device.configDescriptor;
    if (!configDesc) return false;
    for (const ifaceGroup of configDesc.interfaces) {
      for (const iface of ifaceGroup) {
        // USB Printer class = 0x07
        if (iface.bInterfaceClass === 7) {
          return true;
        }
      }
    }
    return false;
  } catch {
    return false;
  }
}

export class UsbDeviceDiscovery {
  constructor(private readonly logger: StructuredLogger) {}

  public async discover(): Promise<DiscoveredDevice[]> {
    try {
      const devices = getDeviceList();
      const results: DiscoveredDevice[] = [];

      for (const dev of devices) {
        const vid = dev.deviceDescriptor.idVendor;
        const pid = dev.deviceDescriptor.idProduct;
        const vidHex = vid.toString(16).padStart(4, "0");
        const pidHex = pid.toString(16).padStart(4, "0");
        const isPrinterClass = hasPrinterInterfaceClass(dev);

        // Only report USB devices that expose a USB Printer interface class (0x07)
        // or known printer descriptors; never assume arbitrary hubs/peripherals are ESC/POS.
        if (!isPrinterClass) {
          continue;
        }

        const deviceId = `usb:${vidHex}:${pidHex}:bus${dev.busNumber}:addr${dev.deviceAddress}`;
        results.push({
          deviceId,
          deviceName: `USB Printer (${vidHex}:${pidHex})`,
          connectionType: "USB",
          manufacturer: null,
          model: `${vidHex}:${pidHex}`,
          available: true,
          capabilities: {
            protocol: "UNKNOWN",
            supportsEscpos: false, // Must be verified/configured; do not assume every USB printer is ESC/POS
            supportsCashDrawerKick: false,
            supportsBarcode: false,
            supportsQrCode: false,
            supportsPaperCut: false,
            paperWidthsMm: [58, 80],
          },
        });
      }

      return results;
    } catch (err) {
      this.logger.warn("USB device discovery encountered an error", {
        error: err instanceof Error ? err.message : String(err),
      });
      return [];
    }
  }
}
