import type Database from "better-sqlite3";
import { StructuredLogger } from "../../config/settings.js";
import type { DiscoveredDevice, TestPrintResult } from "../../shared/types.js";
import { EscposPrinterAdapter } from "../printers/escpos-printer.js";
import { MockPrinterAdapter } from "../printers/mock-printer.js";
import { NetworkPrinterAdapter } from "../printers/network-printer.js";
import type { PrinterAdapter } from "../printers/printer.interface.js";
import { WindowsOrOsQueuePrinterAdapter } from "../printers/windows-printer.js";
import {
  NetworkPrinterDiscovery,
  type NetworkPrinterTarget,
} from "./network-discovery.js";
import { OsPrinterDiscovery } from "./os-printer-discovery.js";
import { SerialDeviceDiscovery } from "./serial-discovery.js";
import { UsbDeviceDiscovery } from "./usb-discovery.js";

const SELECTED_PRINTER_KEY = "selected_printer_id";
const NETWORK_TARGETS_KEY = "network_printer_targets";

export class DeviceDiscoveryService {
  private readonly logger: StructuredLogger;
  private readonly usbDiscovery: UsbDeviceDiscovery;
  private readonly serialDiscovery: SerialDeviceDiscovery;
  private readonly networkDiscovery: NetworkPrinterDiscovery;
  private readonly osDiscovery: OsPrinterDiscovery;
  private readonly mockAdapter: MockPrinterAdapter;
  private discoveredCache: DiscoveredDevice[] = [];

  constructor(
    private readonly db: Database.Database,
    logDir: string,
  ) {
    this.logger = new StructuredLogger(logDir, "DeviceDiscovery");
    this.usbDiscovery = new UsbDeviceDiscovery(this.logger);
    this.serialDiscovery = new SerialDeviceDiscovery(this.logger);
    this.networkDiscovery = new NetworkPrinterDiscovery(this.logger);
    this.osDiscovery = new OsPrinterDiscovery(this.logger);
    this.mockAdapter = new MockPrinterAdapter();
    this.discoveredCache = [this.mockAdapter.device];
  }

  private getSetting(key: string): string | null {
    const row = this.db
      .prepare("SELECT value FROM agent_settings WHERE key = ?")
      .get(key) as { value: string } | undefined;
    return row ? row.value : null;
  }

  private setSetting(key: string, value: string): void {
    const now = new Date().toISOString();
    this.db
      .prepare(
        `INSERT INTO agent_settings (key, value, updatedAt)
         VALUES (?, ?, ?)
         ON CONFLICT(key) DO UPDATE SET value = excluded.value, updatedAt = excluded.updatedAt`,
      )
      .run(key, value, now);
  }

  public getConfiguredNetworkTargets(): NetworkPrinterTarget[] {
    const raw = this.getSetting(NETWORK_TARGETS_KEY);
    if (!raw) return [];
    try {
      const parsed = JSON.parse(raw) as NetworkPrinterTarget[];
      return Array.isArray(parsed)
        ? parsed.filter(
            (t) => typeof t.host === "string" && typeof t.port === "number",
          )
        : [];
    } catch {
      return [];
    }
  }

  public setConfiguredNetworkTargets(targets: NetworkPrinterTarget[]): void {
    this.setSetting(NETWORK_TARGETS_KEY, JSON.stringify(targets));
  }

  public getSelectedPrinterId(): string | null {
    return this.getSetting(SELECTED_PRINTER_KEY);
  }

  public selectPrinter(deviceId: string): DiscoveredDevice {
    const match = this.discoveredCache.find((d) => d.deviceId === deviceId);
    if (!match) {
      throw new Error(
        `Device "${deviceId}" is not in discovered devices. Run discovery first.`,
      );
    }
    this.setSetting(SELECTED_PRINTER_KEY, deviceId);
    this.logger.info("Selected default printer", {
      deviceId: match.deviceId,
      deviceName: match.deviceName,
      connectionType: match.connectionType,
    });
    return match;
  }

  public async discoverAll(includeMock = true): Promise<DiscoveredDevice[]> {
    const targets = this.getConfiguredNetworkTargets();

    const [usbDevices, serialDevices, networkDevices, osDevices] =
      await Promise.all([
        this.usbDiscovery.discover(),
        this.serialDiscovery.discover(),
        this.networkDiscovery.discover(targets),
        this.osDiscovery.discover(),
      ]);

    const combined: DiscoveredDevice[] = [
      ...(includeMock ? [this.mockAdapter.device] : []),
      ...usbDevices,
      ...serialDevices,
      ...networkDevices,
      ...osDevices,
    ];

    this.discoveredCache = combined;
    this.logger.info("Completed hardware device discovery", {
      totalCount: combined.length,
      usbCount: usbDevices.length,
      serialCount: serialDevices.length,
      networkCount: networkDevices.length,
      osQueueCount: osDevices.length,
      includeMock,
    });

    return combined;
  }

  public getDiscoveredDevices(): DiscoveredDevice[] {
    return [...this.discoveredCache];
  }

  private resolveAdapter(device: DiscoveredDevice): PrinterAdapter {
    if (
      device.connectionType === "MOCK" ||
      device.deviceId === this.mockAdapter.device.deviceId
    ) {
      return this.mockAdapter;
    }
    if (device.connectionType === "NETWORK") {
      return new NetworkPrinterAdapter(device);
    }
    if (device.connectionType === "OS_QUEUE") {
      return new WindowsOrOsQueuePrinterAdapter(device);
    }
    return new EscposPrinterAdapter(device);
  }

  public async resolvePrinterAdapter(
    targetDeviceId?: string,
  ): Promise<PrinterAdapter> {
    if (this.discoveredCache.length === 0) {
      await this.discoverAll(true);
    }

    const effectiveId =
      targetDeviceId ??
      this.getSelectedPrinterId() ??
      this.mockAdapter.device.deviceId;
    const device = this.discoveredCache.find((d) => d.deviceId === effectiveId);

    if (!device) {
      throw new Error(
        `Target printer "${effectiveId}" not found among discovered devices`,
      );
    }

    return this.resolveAdapter(device);
  }

  public async runTestPrint(
    targetDeviceId?: string,
    note?: string,
  ): Promise<TestPrintResult> {
    const adapter = await this.resolvePrinterAdapter(targetDeviceId);
    const result = await adapter.printTestPage(note);
    this.logger.info("Executed printer test print", {
      deviceId: result.deviceId,
      connectionType: result.connectionType,
      success: result.success,
    });
    return result;
  }
}
