#!/usr/bin/env node
import readline from "node:readline";
import { AgentManager } from "./agent/agent-manager.js";
import { loadAgentConfig, StructuredLogger } from "./config/settings.js";
import type { CashDrawerPin } from "./devices/cash-drawer/cash-drawer.interface.js";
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

  if (command === "pair") {
    const code = args[1] ?? "";
    const paired = await manager.pairAgent(code);
    process.stdout.write(
      `${JSON.stringify({
        paired: true,
        deviceId: paired.deviceId,
        tenantId: paired.tenantId,
        storeId: paired.storeId,
        terminalId: paired.terminalId,
        pairedAt: paired.pairedAt,
      })}\n`,
    );
    await manager.stop("pair_complete");
    return;
  }

  if (command === "unpair") {
    manager.unpairAgent();
    process.stdout.write(
      `${JSON.stringify({ unpaired: true, status: manager.getStatusSnapshot() })}\n`,
    );
    await manager.stop("unpair_complete");
    return;
  }

  if (command === "sync-once") {
    const syncResult = await manager.syncOnce();
    process.stdout.write(
      `${JSON.stringify({
        syncResult,
        status: manager.getStatusSnapshot(),
      })}\n`,
    );
    await manager.stop("sync_once_complete");
    return;
  }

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
      })}\n`,
    );
    await manager.stop("enqueue_test_complete");
    return;
  }

  if (command === "discover") {
    const includeMock = args[1] !== "--no-mock";
    const devices = await manager.discoverDevices(includeMock);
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
    const deviceId = args[1];
    if (!deviceId) {
      throw new Error("Usage: select-printer <deviceId>");
    }
    const selected = manager.selectPrinter(deviceId);
    process.stdout.write(`${JSON.stringify({ selected })}\n`);
    await manager.stop("select_printer_complete");
    return;
  }

  if (command === "test-print") {
    const deviceId = args[1];
    const note = args[2];
    const result = await manager.runTestPrint(deviceId, note);
    process.stdout.write(`${JSON.stringify({ result })}\n`);
    await manager.stop("test_print_complete");
    return;
  }

  if (command === "print-sample") {
    const rawWidth = args[1] === "58" ? 58 : 80;
    const deviceId = args[2];
    const result = await manager.printSampleReceipt(rawWidth, deviceId);
    process.stdout.write(`${JSON.stringify({ result })}\n`);
    await manager.stop("print_sample_complete");
    return;
  }

  if (command === "open-drawer") {
    const deviceId = args[1];
    const pin: CashDrawerPin = args[2] === "5" ? 5 : 2;
    const result = await manager.openCashDrawer(deviceId, { pin });
    process.stdout.write(`${JSON.stringify({ result })}\n`);
    await manager.stop("open_drawer_complete");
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

    void (async () => {
      try {
        const msg = JSON.parse(trimmed) as {
          id?: string;
          command?: string;
          pairingCode?: string;
          deviceId?: string;
          includeMock?: boolean;
          note?: string;
          paperWidthMm?: ReceiptPaperWidthMm;
          pin?: CashDrawerPin;
          onTimeMs?: number;
          offTimeMs?: number;
        };

        if (msg.command === "get_status") {
          process.stdout.write(
            `${JSON.stringify({
              id: msg.id ?? null,
              type: "status",
              payload: manager.getStatusSnapshot(),
            })}\n`,
          );
        } else if (msg.command === "pair_agent" && msg.pairingCode) {
          const paired = await manager.pairAgent(msg.pairingCode);
          process.stdout.write(
            `${JSON.stringify({
              id: msg.id ?? null,
              type: "paired",
              payload: paired,
            })}\n`,
          );
        } else if (msg.command === "unpair_agent") {
          manager.unpairAgent();
          process.stdout.write(
            `${JSON.stringify({
              id: msg.id ?? null,
              type: "unpaired",
              payload: manager.getStatusSnapshot(),
            })}\n`,
          );
        } else if (msg.command === "sync_once") {
          const syncRes = await manager.syncOnce();
          process.stdout.write(
            `${JSON.stringify({
              id: msg.id ?? null,
              type: "sync_once",
              payload: syncRes,
            })}\n`,
          );
        } else if (msg.command === "discover_devices") {
          const devices = await manager.discoverDevices(
            msg.includeMock ?? true,
          );
          process.stdout.write(
            `${JSON.stringify({
              id: msg.id ?? null,
              type: "devices",
              payload: devices,
            })}\n`,
          );
        } else if (msg.command === "select_printer" && msg.deviceId) {
          const selected = manager.selectPrinter(msg.deviceId);
          process.stdout.write(
            `${JSON.stringify({
              id: msg.id ?? null,
              type: "selected_printer",
              payload: selected,
            })}\n`,
          );
        } else if (msg.command === "test_print") {
          const result = await manager.runTestPrint(msg.deviceId, msg.note);
          process.stdout.write(
            `${JSON.stringify({
              id: msg.id ?? null,
              type: "test_print",
              payload: result,
            })}\n`,
          );
        } else if (msg.command === "print_sample_receipt") {
          const width: ReceiptPaperWidthMm = msg.paperWidthMm === 58 ? 58 : 80;
          const result = await manager.printSampleReceipt(width, msg.deviceId);
          process.stdout.write(
            `${JSON.stringify({
              id: msg.id ?? null,
              type: "print_sample_receipt",
              payload: result,
            })}\n`,
          );
        } else if (msg.command === "open_cash_drawer") {
          const result = await manager.openCashDrawer(msg.deviceId, {
            pin: msg.pin,
            onTimeMs: msg.onTimeMs,
            offTimeMs: msg.offTimeMs,
          });
          process.stdout.write(
            `${JSON.stringify({
              id: msg.id ?? null,
              type: "open_cash_drawer",
              payload: result,
            })}\n`,
          );
        } else if (msg.command === "shutdown") {
          await shutdown("ipc_shutdown");
        } else {
          logger.warn("Received unsupported IPC command", {
            command: msg.command ?? "unknown",
          });
        }
      } catch (err) {
        logger.warn("Error handling IPC command", {
          error: err instanceof Error ? err.message : String(err),
        });
      }
    })();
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
