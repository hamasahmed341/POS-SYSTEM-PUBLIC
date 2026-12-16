import { execFile } from "node:child_process";
import { promisify } from "node:util";
import type { StructuredLogger } from "../../config/settings.js";
import type { DiscoveredDevice } from "../../shared/types.js";

const execFileAsync = promisify(execFile);

export class OsPrinterDiscovery {
  constructor(private readonly logger: StructuredLogger) {}

  public async discover(): Promise<DiscoveredDevice[]> {
    try {
      if (process.platform === "win32") {
        const { stdout } = await execFileAsync(
          "powershell.exe",
          [
            "-NoProfile",
            "-Command",
            "Get-Printer | Select-Object Name,DriverName,PrinterStatus | ConvertTo-Json -Compress",
          ],
          { timeout: 5_000 },
        );

        const trimmed = stdout.trim();
        if (!trimmed) return [];

        const parsed = JSON.parse(trimmed) as
          | Array<{
              Name?: string;
              DriverName?: string;
              PrinterStatus?: string | number;
            }>
          | {
              Name?: string;
              DriverName?: string;
              PrinterStatus?: string | number;
            };

        const items = Array.isArray(parsed) ? parsed : [parsed];
        return items
          .filter(
            (
              item,
            ): item is {
              Name: string;
              DriverName?: string;
              PrinterStatus?: string | number;
            } =>
              Boolean(
                item &&
                typeof item.Name === "string" &&
                item.Name.trim().length > 0,
              ),
          )
          .map((item) => ({
            deviceId: `os:${item.Name.trim()}`,
            deviceName: item.Name.trim(),
            connectionType: "OS_QUEUE" as const,
            manufacturer: null,
            model: item.DriverName ?? null,
            available:
              String(item.PrinterStatus ?? "").toLowerCase() !== "offline",
            capabilities: {
              protocol: "OS_SPOOLER" as const,
              supportsEscpos: false,
              supportsCashDrawerKick: false,
              supportsBarcode: false,
              supportsQrCode: false,
              supportsPaperCut: false,
              paperWidthsMm: [58, 80],
            },
          }));
      }

      const { stdout } = await execFileAsync("lpstat", ["-p"], {
        timeout: 5_000,
      });
      const lines = stdout
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter((line) => line.startsWith("printer "));

      return lines.map((line) => {
        const parts = line.split(/\s+/);
        const queueName = parts[1] ?? line;
        const lower = line.toLowerCase();
        const available =
          !lower.includes("disabled") && !lower.includes("offline");

        return {
          deviceId: `os:${queueName}`,
          deviceName: queueName,
          connectionType: "OS_QUEUE" as const,
          manufacturer: null,
          model: "CUPS / OS Queue",
          available,
          capabilities: {
            protocol: "OS_SPOOLER" as const,
            supportsEscpos: false,
            supportsCashDrawerKick: false,
            supportsBarcode: false,
            supportsQrCode: false,
            supportsPaperCut: false,
            paperWidthsMm: [58, 80],
          },
        };
      });
    } catch (err) {
      this.logger.warn("OS printer queue discovery encountered an error", {
        error: err instanceof Error ? err.message : String(err),
      });
      return [];
    }
  }
}
