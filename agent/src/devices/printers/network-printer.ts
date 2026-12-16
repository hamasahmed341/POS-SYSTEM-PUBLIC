import net from "node:net";
import type { DiscoveredDevice, TestPrintResult } from "../../shared/types.js";
import type { PrinterAdapter } from "./printer.interface.js";

export class NetworkPrinterAdapter implements PrinterAdapter {
  private readonly host: string;
  private readonly port: number;
  private readonly timeoutMs: number;

  constructor(
    public readonly device: DiscoveredDevice,
    options?: { timeoutMs?: number },
  ) {
    if (!device.address || !device.port) {
      throw new Error(
        `Network printer ${device.deviceId} is missing address or port`,
      );
    }
    this.host = device.address;
    this.port = device.port;
    this.timeoutMs = options?.timeoutMs ?? 3_000;
  }

  public async checkAvailability(): Promise<boolean> {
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
      socket.connect(this.port, this.host);
    });
  }

  public async sendRawBytes(data: Buffer): Promise<void> {
    await new Promise<void>((resolve, reject) => {
      const socket = new net.Socket();
      let settled = false;

      const fail = (err: Error) => {
        if (settled) return;
        settled = true;
        socket.destroy();
        reject(err);
      };

      socket.setTimeout(this.timeoutMs);
      socket.once("timeout", () =>
        fail(
          new Error(
            `Timed out connecting to network printer ${this.host}:${this.port}`,
          ),
        ),
      );
      socket.once("error", (err) =>
        fail(
          new Error(
            `Network printer error (${this.host}:${this.port}): ${err.message}`,
          ),
        ),
      );

      socket.connect(this.port, this.host, () => {
        socket.write(data, (writeErr) => {
          if (writeErr) {
            fail(
              new Error(
                `Failed writing to ${this.host}:${this.port}: ${writeErr.message}`,
              ),
            );
            return;
          }
          socket.end(() => {
            if (!settled) {
              settled = true;
              resolve();
            }
          });
        });
      });
    });
  }

  public async printTestPage(
    testNote = "Phase 3 Network Printer Test Print",
  ): Promise<TestPrintResult> {
    // ESC @ (initialize) + test text + line feeds + partial cut (GS V 66 0)
    const escInit = Buffer.from([0x1b, 0x40]);
    const body = Buffer.from(
      `POS HARDWARE AGENT - TEST PRINT\nDevice: ${this.device.deviceName}\nTarget: ${this.host}:${this.port}\nNote: ${testNote}\n\n\n`,
      "utf8",
    );
    const cut = Buffer.from([0x1d, 0x56, 0x42, 0x00]);
    const payload = Buffer.concat([escInit, body, cut]);

    await this.sendRawBytes(payload);

    return {
      success: true,
      deviceId: this.device.deviceId,
      deviceName: this.device.deviceName,
      connectionType: this.device.connectionType,
      printedAt: new Date().toISOString(),
      message: `Sent test print payload (${payload.length} bytes) to ${this.host}:${this.port}`,
    };
  }
}
