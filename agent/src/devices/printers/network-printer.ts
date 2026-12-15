import * as net from "node:net";
import { DiscoveredDevice } from "../../shared/types";
import { PrinterAdapter } from "./printer.interface";

export class NetworkPrinterAdapter implements PrinterAdapter {
  constructor(
    public readonly device: DiscoveredDevice,
    private readonly timeoutMs: number = 3000,
  ) {}

  async printRaw(data: Buffer): Promise<void> {
    const [host, portStr] = this.device.address.split(":");
    const port = Number(portStr) || 9100;

    await new Promise<void>((resolve, reject) => {
      const socket = new net.Socket();
      let settled = false;

      const finish = (err?: Error) => {
        if (settled) return;
        settled = true;
        socket.destroy();
        if (err) reject(err);
        else resolve();
      };

      socket.setTimeout(this.timeoutMs);
      socket.on("timeout", () =>
        finish(new Error(`TCP print timeout connecting to ${host}:${port}`)),
      );
      socket.on("error", (err) => finish(err));

      socket.connect(port, host, () => {
        socket.write(data, (writeErr) => {
          if (writeErr) {
            finish(writeErr);
            return;
          }
          socket.end(() => finish());
        });
      });
    });
  }
}
