import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { logger } from "../../shared/logger";
import { DiscoveredDevice } from "../../shared/types";

const execFileAsync = promisify(execFile);

// Common thermal printer USB Vendor IDs (Epson, Star, Bixolon, Citizen, Rongta/Xprinter)
const KNOWN_THERMAL_VENDORS = new Set([
  "0x04b8",
  "0x0519",
  "0x1504",
  "0x1d90",
  "0x0483",
  "0x0fe6",
]);

interface MacUsbNode {
  _name?: string;
  vendor_id?: string;
  product_id?: string;
  manufacturer?: string;
  serial_num?: string;
  _items?: MacUsbNode[];
}

function flattenMacUsb(nodes: MacUsbNode[]): MacUsbNode[] {
  const result: MacUsbNode[] = [];
  for (const node of nodes) {
    result.push(node);
    if (Array.isArray(node._items)) {
      result.push(...flattenMacUsb(node._items));
    }
  }
  return result;
}

export async function discoverUsbPrinters(): Promise<DiscoveredDevice[]> {
  try {
    if (process.platform === "darwin") {
      const { stdout } = await execFileAsync(
        "system_profiler",
        ["SPUSBDataType", "-json"],
        { timeout: 5000 },
      );
      const parsed = JSON.parse(stdout) as { SPUSBDataType?: MacUsbNode[] };
      const nodes = flattenMacUsb(parsed.SPUSBDataType ?? []);
      const devices: DiscoveredDevice[] = [];

      for (const node of nodes) {
        const name = node._name ?? "";
        const vendorPrefix = (node.vendor_id ?? "").split(" ")[0].toLowerCase();
        const looksLikePrinter =
          /printer|pos|epson|star|bixolon|citizen|xprinter|thermal/i.test(
            name,
          ) || KNOWN_THERMAL_VENDORS.has(vendorPrefix);

        if (!looksLikePrinter) continue;

        const vid = vendorPrefix || "unknown";
        const pid = (node.product_id ?? "unknown").split(" ")[0].toLowerCase();
        const serial = node.serial_num ?? "noserial";

        devices.push({
          deviceId: `usb:${vid}:${pid}:${serial}`,
          name: name || `USB Printer (${vid}:${pid})`,
          connectionType: "USB",
          address: `usb://${vid}/${pid}`,
          manufacturer: node.manufacturer,
          model: name,
          available: true,
          capabilities: {
            escposLikely: KNOWN_THERMAL_VENDORS.has(vid),
            cashDrawerKickLikely: KNOWN_THERMAL_VENDORS.has(vid),
            paperWidthsMm: [58, 80],
          },
        });
      }
      return devices;
    }

    if (process.platform === "win32") {
      const { stdout } = await execFileAsync(
        "powershell",
        [
          "-NoProfile",
          "-Command",
          "Get-PnpDevice -Class Printer -Status OK | Select-Object FriendlyName,InstanceId,Manufacturer | ConvertTo-Json -Compress",
        ],
        { timeout: 5000 },
      );
      if (!stdout.trim()) return [];
      const raw = JSON.parse(stdout) as
        | { FriendlyName?: string; InstanceId?: string; Manufacturer?: string }
        | Array<{
            FriendlyName?: string;
            InstanceId?: string;
            Manufacturer?: string;
          }>;
      const list = Array.isArray(raw) ? raw : [raw];

      return list
        .filter((d) => d.InstanceId)
        .map((d) => ({
          deviceId: `usb:${d.InstanceId}`,
          name: d.FriendlyName || "USB Printer",
          connectionType: "USB" as const,
          address: d.InstanceId!,
          manufacturer: d.Manufacturer,
          available: true,
          capabilities: {
            escposLikely:
              /epson|star|bixolon|citizen|pos|thermal|xprinter/i.test(
                d.FriendlyName ?? "",
              ),
            cashDrawerKickLikely: false,
            paperWidthsMm: [58, 80],
          },
        }));
    }
  } catch (err) {
    logger.warn("discovery", "USB discovery failed", {
      error: err instanceof Error ? err.message : String(err),
    });
  }
  return [];
}
