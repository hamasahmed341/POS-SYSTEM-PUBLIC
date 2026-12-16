import net from "node:net";
import type { StructuredLogger } from "../../config/settings.js";
import type { DiscoveredDevice } from "../../shared/types.js";

export interface NetworkPrinterTarget {
  host: string;
  port: number;
  name?: string;
}

export class NetworkPrinterDiscovery {
  constructor(
    private readonly logger: StructuredLogger,
    private readonly timeoutMs = 1_500,
  ) {}

  private probeTcp(host: string, port: number): Promise<boolean> {
    return new Promise<boolean>((resolve) => {
      const socket = new net.Socket();
      let settled = false;

      const finish = (reachable: boolean) => {
        if (settled) return;
        settled = true;
        socket.destroy();
        resolve(reachable);
      };

      socket.setTimeout(this.timeoutMs);
      socket.once("connect", () => finish(true));
      socket.once("timeout", () => finish(false));
      socket.once("error", () => finish(false));
      socket.connect(port, host);
    });
  }

  public async discover(
    targets: NetworkPrinterTarget[],
  ): Promise<DiscoveredDevice[]> {
    if (targets.length === 0) {
      return [];
    }

    const devices: DiscoveredDevice[] = [];
    for (const target of targets) {
      const reachable = await this.probeTcp(target.host, target.port);
      if (!reachable) {
        this.logger.debug("Configured network printer target unreachable", {
          host: target.host,
          port: target.port,
        });
        continue;
      }

      const displayName = target.name?.trim()
        ? `${target.name.trim()} (${target.host}:${target.port})`
        : `Network Printer (${target.host}:${target.port})`;

      devices.push({
        deviceId: `net:${target.host}:${target.port}`,
        deviceName: displayName,
        connectionType: "NETWORK",
        manufacturer: null,
        model: `TCP:${target.port}`,
        available: true,
        address: target.host,
        port: target.port,
        capabilities: {
          protocol: target.port === 9100 ? "ESCPOS" : "RAW_TCP",
          supportsEscpos: target.port === 9100,
          supportsCashDrawerKick: target.port === 9100,
          supportsBarcode: target.port === 9100,
          supportsQrCode: target.port === 9100,
          supportsPaperCut: target.port === 9100,
          paperWidthsMm: [58, 80],
        },
      });
    }

    return devices;
  }
}
