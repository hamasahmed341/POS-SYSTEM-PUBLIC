import Database from "better-sqlite3";
import { logger } from "../shared/logger";
import { DiscoveredDevice } from "../shared/types";
import { discoverNetworkPrinters } from "./discovery/network-discovery";
import { discoverOsQueuePrinters } from "./discovery/os-queue-discovery";
import { discoverSerialPrinters } from "./discovery/serial-discovery";
import { discoverUsbPrinters } from "./discovery/usb-discovery";
import { MOCK_PRINTER_DEVICE } from "./printers/mock-printer";

export class DeviceDiscoveryService {
  private lastDiscovered: DiscoveredDevice[] = [];

  constructor(private readonly db: Database.Database) {}

  private getConfiguredNetworkEndpoints(): Array<{
    host: string;
    port?: number;
    name?: string;
  }> {
    const row = this.db
      .prepare("SELECT value FROM agent_config WHERE key = 'network_printers'")
      .get() as { value: string } | undefined;
    if (!row) return [];
    try {
      return JSON.parse(row.value) as Array<{
        host: string;
        port?: number;
        name?: string;
      }>;
    } catch {
      return [];
    }
  }

  async discoverAll(includeMock: boolean = true): Promise<DiscoveredDevice[]> {
    const [usb, serial, network, osQueues] = await Promise.all([
      discoverUsbPrinters(),
      discoverSerialPrinters(),
      discoverNetworkPrinters(this.getConfiguredNetworkEndpoints()),
      discoverOsQueuePrinters(),
    ]);

    const devices: DiscoveredDevice[] = [
      ...usb,
      ...serial,
      ...network,
      ...osQueues,
    ];
    if (includeMock) {
      devices.push(MOCK_PRINTER_DEVICE);
    }

    this.lastDiscovered = devices;
    logger.info("discovery", "Completed hardware discovery", {
      count: devices.length,
    });
    return devices;
  }

  getCachedDevices(): DiscoveredDevice[] {
    return this.lastDiscovered;
  }
}
