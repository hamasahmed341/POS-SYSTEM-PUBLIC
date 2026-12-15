import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { logger } from "../../shared/logger";
import { DiscoveredDevice } from "../../shared/types";

const execFileAsync = promisify(execFile);

export async function discoverOsQueuePrinters(): Promise<DiscoveredDevice[]> {
  try {
    if (process.platform === "darwin") {
      const { stdout } = await execFileAsync("lpstat", ["-p"], {
        timeout: 4000,
      });
      const devices: DiscoveredDevice[] = [];

      for (const line of stdout.split("\n")) {
        const match = /^printer\s+(\S+)\s+(.+)$/i.exec(line.trim());
        if (!match) continue;
        const queueName = match[1];
        const statusText = match[2];

        devices.push({
          deviceId: `os_queue:${queueName}`,
          name: queueName.replace(/_/g, " "),
          connectionType: "OS_QUEUE",
          address: queueName,
          available: !/disabled/i.test(statusText),
          capabilities: {
            escposLikely: false,
            cashDrawerKickLikely: false,
            paperWidthsMm: [80],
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
          "Get-Printer | Select-Object Name,DriverName,PortName,PrinterStatus | ConvertTo-Json -Compress",
        ],
        { timeout: 5000 },
      );
      if (!stdout.trim()) return [];
      const raw = JSON.parse(stdout) as
        | { Name?: string; DriverName?: string; PortName?: string }
        | Array<{ Name?: string; DriverName?: string; PortName?: string }>;
      const list = Array.isArray(raw) ? raw : [raw];

      return list
        .filter((p) => p.Name)
        .map((p) => ({
          deviceId: `os_queue:${p.Name}`,
          name: p.Name!,
          connectionType: "OS_QUEUE" as const,
          address: p.Name!,
          model: p.DriverName,
          available: true,
          capabilities: {
            escposLikely: false,
            cashDrawerKickLikely: false,
            paperWidthsMm: [80],
          },
        }));
    }
  } catch (err) {
    // lpstat returns exit code 1 when no printers are configured on macOS
    logger.debug("discovery", "OS queue discovery returned no printers", {
      error: err instanceof Error ? err.message : String(err),
    });
  }
  return [];
}
