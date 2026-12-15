import * as http from "node:http";
import { AddressInfo } from "node:net";
import { PrintJobProcessor } from "../printing/print-job";
import { LocalQueue } from "../queue/local-queue";
import { DeviceCredentials } from "../security/device-credentials";
import {
  MAX_JOB_PAYLOAD_BYTES,
  validateIncomingJob,
} from "../security/validation";
import { logger } from "../shared/logger";

export const DEFAULT_LOCAL_BRIDGE_PORT = 17890;

export class SecureLocalBridge {
  private server: http.Server | null = null;
  private boundPort: number | null = null;
  private readonly requestTimestamps: number[] = [];

  constructor(
    private readonly queue: LocalQueue,
    private readonly processor: PrintJobProcessor,
    private readonly getCredentials: () => DeviceCredentials | null,
    private readonly allowedOrigins: string[] = [],
  ) {}

  private isOriginAllowed(
    origin: string | undefined,
    creds: DeviceCredentials,
  ): boolean {
    if (!origin) return false;
    try {
      const backendOrigin = new URL(creds.backendUrl).origin;
      const allowlist = new Set([backendOrigin, ...this.allowedOrigins]);
      return allowlist.has(origin);
    } catch {
      return false;
    }
  }

  private isRateLimited(): boolean {
    const now = Date.now();
    const windowStart = now - 60_000;
    while (
      this.requestTimestamps.length > 0 &&
      this.requestTimestamps[0] < windowStart
    ) {
      this.requestTimestamps.shift();
    }
    if (this.requestTimestamps.length >= 60) {
      return true;
    }
    this.requestTimestamps.push(now);
    return false;
  }

  async start(port: number = DEFAULT_LOCAL_BRIDGE_PORT): Promise<number> {
    if (this.server) return this.boundPort ?? port;

    this.server = http.createServer((req, res) => {
      void this.handleRequest(req, res);
    });

    await new Promise<void>((resolve, reject) => {
      this.server!.once("error", reject);
      this.server!.listen(port, "127.0.0.1", () => resolve());
    });

    this.boundPort = (this.server.address() as AddressInfo).port;
    logger.info("local-bridge", "Secure local bridge listening on loopback", {
      host: "127.0.0.1",
      port: this.boundPort,
    });
    return this.boundPort;
  }

  async stop(): Promise<void> {
    if (!this.server) return;
    await new Promise<void>((resolve) => this.server!.close(() => resolve()));
    this.server = null;
    this.boundPort = null;
    logger.info("local-bridge", "Secure local bridge stopped");
  }

  getPort(): number | null {
    return this.boundPort;
  }

  private async handleRequest(
    req: http.IncomingMessage,
    res: http.ServerResponse,
  ): Promise<void> {
    const creds = this.getCredentials();
    if (!creds) {
      res.writeHead(503, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: "Agent is not paired" }));
      return;
    }

    const origin = req.headers.origin;
    if (!this.isOriginAllowed(origin, creds)) {
      res.writeHead(403, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: "Origin not allowed" }));
      return;
    }

    res.setHeader("Access-Control-Allow-Origin", origin!);
    res.setHeader(
      "Access-Control-Allow-Headers",
      "Authorization, Content-Type, X-Terminal-Id",
    );
    res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");

    if (req.method === "OPTIONS") {
      res.writeHead(204);
      res.end();
      return;
    }

    if (this.isRateLimited()) {
      res.writeHead(429, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: "Rate limit exceeded" }));
      return;
    }

    const auth = req.headers.authorization;
    if (auth !== `Bearer ${creds.deviceToken}`) {
      res.writeHead(401, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: "Invalid bridge credentials" }));
      return;
    }

    if (req.url !== "/local/jobs" || req.method !== "POST") {
      res.writeHead(404, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: "Not found" }));
      return;
    }

    const chunks: Buffer[] = [];
    let totalBytes = 0;

    req.on("data", (chunk: Buffer) => {
      totalBytes += chunk.length;
      if (totalBytes <= MAX_JOB_PAYLOAD_BYTES + 4096) {
        chunks.push(chunk);
      } else {
        req.destroy();
      }
    });

    req.on("end", async () => {
      try {
        if (totalBytes > MAX_JOB_PAYLOAD_BYTES + 4096) {
          res.writeHead(413, { "Content-Type": "application/json" });
          res.end(JSON.stringify({ error: "Payload too large" }));
          return;
        }

        const parsed = JSON.parse(Buffer.concat(chunks).toString("utf8"));
        const valid = validateIncomingJob(parsed);

        if (valid.terminalId !== creds.terminalId) {
          res.writeHead(403, { "Content-Type": "application/json" });
          res.end(JSON.stringify({ error: "Terminal mismatch" }));
          return;
        }

        const { job, inserted } = this.queue.enqueue({
          jobId: valid.jobId,
          idempotencyKey: valid.idempotencyKey,
          terminalId: valid.terminalId,
          type: valid.type,
          payload: valid.payload,
        });

        const report = await this.processor.processNextPendingJob();
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(
          JSON.stringify({
            accepted: true,
            inserted,
            jobId: job.jobId,
            report,
          }),
        );
      } catch (err) {
        res.writeHead(400, { "Content-Type": "application/json" });
        res.end(
          JSON.stringify({
            error: err instanceof Error ? err.message : "Invalid request",
          }),
        );
      }
    });
  }
}
