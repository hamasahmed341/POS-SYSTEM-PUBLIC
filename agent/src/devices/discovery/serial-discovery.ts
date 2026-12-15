import { execFile } from "node:child_process";
import * as fs from "node:fs";
import { promisify } from "node:util";
import { logger } from "../../shared/logger";
import { DiscoveredDevice } from "../../shared/types";

const execFileAsync = promisify(execFile);

export async function discoverSerialPrinters(): Promise<DiscoveredDevice[]> {
  try {
    if (process.platform === "darwin") {
      const entries = fs.readdirSync("/dev");
      return entries
        .filter(
          (name) =>
            name.startsWith("cu.") &&
            !name.includes("Bluetooth-Incoming-Port") &&
            !name.includes("debug-console"),
        )
        .map((name) => ({
          deviceId: `serial:/dev/${name}`,
          name: `Serial Port (${name})`,
          connectionType: "SERIAL" as const,
          address: `/dev/${name}`,
          available: true,
          capabilities: {
            escposLikely: /usbserial|usbmodem|PL2303|CH340|FTDI/i.test(name),
            cashDrawerKickLikely: true,
            paperWidthsMm: [58, 80],
          },
        }));
    }

    if (process.platform === "win32") {
      const { stdout } = await execFileAsync(
        "powershell",
        [
          "-NoProfile",
          "-Command",
          "[System.IO.Ports.SerialPort]::GetPortNames() | ConvertTo-Json -Compress",
        ],
        { timeout: 4000 },
      );
      if (!stdout.trim()) return [];
      const raw = JSON.parse(stdout) as string | string[];
      const ports = Array.isArray(raw) ? raw : [raw];
      return ports.map((port) => ({
        deviceId: `serial:${port}`,
        name: `Serial Port (${port})`,
        connectionType: "SERIAL" as const,
        address: port,
        available: true,
        capabilities: {
          escposLikely: true,
          cashDrawerKickLikely: true,
          paperWidthsMm: [58, 80],
        },
      }));
    }
  } catch (err) {
    logger.warn("discovery", "Serial discovery failed", {
      error: err instanceof Error ? err.message : String(err),
    });
  }
  return [];
}
