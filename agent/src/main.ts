#!/usr/bin/env node
import readline from "node:readline";
import { AgentManager } from "./agent/agent-manager.js";
import { loadAgentConfig, StructuredLogger } from "./config/settings.js";
import type { AgentJobPayload, ReceiptPaperWidthMm } from "./shared/types.js";

async function main(): Promise<void> {
  const config = loadAgentConfig();
  const logger = new StructuredLogger(config.logDir, "Main");
  const manager = new AgentManager();

  const args = process.argv.slice(2);
  const command = args[0] ?? "serve";

  if (command === "ping") {
    process.stdout.write(
      `${JSON.stringify({ ok: true, version: config.agentVersion, timestamp: new Date().toISOString() })}\n`,
    );
    await manager.stop("ping_complete");
    return;
  }

  await manager.start();

  if (command === "discover") {
    const devices = await manager.discoverDevices();
    process.stdout.write(
      `${JSON.stringify({
        selectedPrinterId: manager.getDiscoveryService().getSelectedPrinterId(),
        devices,
      })}\n`,
    );
    await manager.stop("discover_complete");
    return;
  }

  if (command === "select-printer") {
    const deviceId = args[1] ?? "";
    const selected = manager.selectPrinter(deviceId);
    process.stdout.write(
      `${JSON.stringify({
        ok: true,
        selectedPrinter: selected,
        status: manager.getStatusSnapshot(),
      })}\n`,
    );
    await manager.stop("select_printer_complete");
    return;
  }

  if (command === "test-print") {
    const deviceId = args[1];
    const result = await manager.runTestPrint(deviceId);
    process.stdout.write(`${JSON.stringify({ result })}\n`);
    await manager.stop("test_print_complete");
    return;
  }

  if (command === "print-sample") {
    const widthArg = args[1] === "58" ? 58 : 80;
    const deviceId = args[2];
    const result = await manager.printSampleReceipt(
      widthArg as ReceiptPaperWidthMm,
      deviceId,
    );
    process.stdout.write(`${JSON.stringify({ result })}\n`);
    await manager.stop("print_sample_complete");
    return;
  }

  if (command === "pair") {
    const code = args[1] ?? "";
    const paired = await manager.pairWithCode(code);
    process.stdout.write(
      `${JSON.stringify({ paired, status: manager.getStatusSnapshot() })}\n`,
    );
    await manager.stop("pair_complete");
    return;
  }

  if (command === "unpair") {
    manager.unpair();
    process.stdout.write(
      `${JSON.stringify({ unpaired: true, status: manager.getStatusSnapshot() })}\n`,
    );
    await manager.stop("unpair_complete");
    return;
  }

  if (command === "sync-once") {
    await manager.syncOnce();
    process.stdout.write(
      `${JSON.stringify({ synced: true, status: manager.getStatusSnapshot() })}\n`,
    );
    await manager.stop("sync_once_complete");
    return;
  }

  if (command === "retry-job") {
    const jobId = args[1] ?? "";
    if (!jobId.trim()) {
      throw new Error("jobId is required for retry-job");
    }
    const updated = manager.retryOrReprintJob(jobId.trim());
    process.stdout.write(`${JSON.stringify({ ok: true, job: updated })}\n`);
    await manager.stop("retry_job_complete");
    return;
  }

  if (command === "history") {
    const limit = args[1] ? Number.parseInt(args[1], 10) || 25 : 25;
    const jobId = args[2];
    process.stdout.write(
      `${JSON.stringify({ history: manager.getJobHistory(limit, jobId) })}\n`,
    );
    await manager.stop("history_complete");
    return;
  }

  if (command === "diagnostics") {
    const shouldExport = args[1] === "--export";
    const bundle = manager.getDiagnosticsBundle();
    const exportedPath = shouldExport
      ? manager.exportDiagnosticsBundle()
      : null;
    process.stdout.write(
      `${JSON.stringify({ ok: true, exportedPath, diagnostics: bundle })}\n`,
    );
    await manager.stop("diagnostics_complete");
    return;
  }

  if (command === "enqueue-test") {
    const jobId = args[1] ?? `job-${Date.now()}`;
    const samplePayload: AgentJobPayload = {
      jobId,
      type: "TEST_PRINT",
      createdAt: new Date().toISOString(),
    };
    const enqueued = manager
      .getQueueService()
      .enqueueJob(samplePayload, "CLI_ENQUEUE_TEST");
    process.stdout.write(
      `${JSON.stringify({
        inserted: enqueued.inserted,
        job: enqueued.job,
        status: manager.getStatusSnapshot(),
      })}\n`,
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
      const msg = JSON.parse(trimmed) as {
        id?: string;
        command?: string;
        jobId?: string;
      };
      if (msg.command === "get_status") {
        process.stdout.write(
          `${JSON.stringify({
            id: msg.id ?? null,
            type: "status",
            payload: manager.getStatusSnapshot(),
          })}\n`,
        );
      } else if (msg.command === "get_history") {
        process.stdout.write(
          `${JSON.stringify({
            id: msg.id ?? null,
            type: "history",
            payload: manager.getJobHistory(50),
          })}\n`,
        );
      } else if (msg.command === "get_diagnostics") {
        process.stdout.write(
          `${JSON.stringify({
            id: msg.id ?? null,
            type: "diagnostics",
            payload: manager.getDiagnosticsBundle(),
          })}\n`,
        );
      } else if (msg.command === "sync_once") {
        void manager.syncOnce().then(() => {
          process.stdout.write(
            `${JSON.stringify({
              id: msg.id ?? null,
              type: "sync_once_result",
              payload: manager.getStatusSnapshot(),
            })}\n`,
          );
        });
      } else if (msg.command === "shutdown") {
        void shutdown("ipc_shutdown");
      } else {
        logger.warn("Received unsupported IPC command", {
          command: msg.command ?? "unknown",
        });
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
    })}\n`,
  );
  process.exit(1);
});
