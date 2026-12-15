import * as net from "node:net";
import { DiscoveredDevice } from "../../shared/types";

async function probeTcpPort(
  host: string,
  port: number,
  timeoutMs: number,
): Promise<boolean> {
  return new Promise((resolve) => {
    const socket = new net.Socket();
    let done = false;

    const finish = (ok: boolean) => {
      if (done) return;
      done = true;
      socket.destroy();
      resolve(ok);
    };

    socket.setTimeout(timeoutMs);
    socket.on("connect", () => finish(true));
    socket.on("timeout", () => finish(false));
    socket.on("error", () => finish(false));
    socket.connect(port, host);
  });
}

export async function discoverNetworkPrinters(
  configuredEndpoints: Array<{
    host: string;
    port?: number;
    name?: string;
  }> = [],
): Promise<DiscoveredDevice[]> {
  const results: DiscoveredDevice[] = [];

  for (const endpoint of configuredEndpoints) {
    const port = endpoint.port ?? 9100;
    const reachable = await probeTcpPort(endpoint.host, port, 500);
    results.push({
      deviceId: `network:${endpoint.host}:${port}`,
      name: endpoint.name || `Network Printer (${endpoint.host}:${port})`,
      connectionType: "NETWORK",
      address: `${endpoint.host}:${port}`,
      available: reachable,
      capabilities: {
        escposLikely: true,
        cashDrawerKickLikely: true,
        paperWidthsMm: [80, 58],
      },
    });
  }

  return results;
}
