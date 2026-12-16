import readline from "node:readline";
import { AgentManager } from "./agent/agent-manager.js";
import { loadAgentConfig, StructuredLogger } from "./config/settings.js";
import type { AgentJobPayload } from "./shared/types.js";

async function main(): Promise<void> {
  const config = loadAgentConfig();
  const logger = new StructuredLogger(config.logDir, "Main");
  const manager = new AgentManager();

  const args = process.argv.slice(2);
  const command = args[0] ?? "serve";

  if (command === "ping") {
    process.stdout.write(
      `${JSON.stringify({ ok: true, version: config.agentVersion, timestamp: new Date().toISOString() })}\n`
    );
    await manager.stop("ping_complete");
    return;
  }

  await manager.start();

  if (command === "enqueue-test") {
    const jobId = args[1] ?? `job-${Date.now()}`;
    const samplePayload: AgentJobPayload = {
      jobId,
      type: "TEST_PRINT",
      createdAt: new Date().toISOString(),
    };
    const enqueued = manager.getQueueService().enqueueJob(samplePayload);
    process.stdout.write(
      `${JSON.stringify({
        inserted: enqueued.inserted,
        job: enqueued.job,
        status: manager.getStatusSnapshot(),
      })}\n`
    );
    await manager.stop("enqueue_test_complete");
    return;
  }

  if (command === "status") {
    process.stdout.write(`${JSON.stringify(manager.getStatusSnapshot())}\n`);
    await manager.stop("status_command_complete");
    return;
  }

  const rl = readline.createInterface({
    input: process.stdin,
    crlfDelay: Infinity,
  });

  rl.on("line", (line) => {
    const trimmed = line.trim();
    if (!trimmed) return;

    try {
      const msg = JSON.parse(trimmed) as { id?: string; command?: string };
      if (msg.command === "get_status") {
        process.stdout.write(
          `${JSON.stringify({
            id: msg.id ?? null,
            type: "status",
            payload: manager.getStatusSnapshot(),
          })}\n`
        );
      } else if (msg.command === "shutdown") {
        void shutdown("ipc_shutdown");
      } else {
        logger.warn("Received unsupported IPC command", { command: msg.command ?? "unknown" });
      }
    } catch (err) {
      logger.warn("Malformed IPC line received on stdin", {
        error: err instanceof Error ? err.message : String(err),
      });
    }
  });

  const shutdown = async (signal: string): Promise<void> => {
    await manager.stop(signal);
    rl.close();
    process.exit(0);
  };

  process.on("SIGINT", () => {
    void shutdown("SIGINT");
  });
  process.on("SIGTERM", () => {
    void shutdown("SIGTERM");
  });
}

void main().catch((err) => {
  process.stderr.write(
    `${JSON.stringify({
      timestamp: new Date().toISOString(),
      level: "error",
      component: "Main",
      message: "Fatal error in hardware agent process",
      error: err instanceof Error ? err.message : String(err),
    })}\n`
  );
  process.exit(1);
});