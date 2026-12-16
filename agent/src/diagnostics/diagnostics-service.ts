import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { StructuredLogger } from "../config/settings.js";
import type { DeviceDiscoveryService } from "../devices/discovery/device-discovery-service.js";
import type { LocalQueueService } from "../queue/local-queue.js";
import { AGENT_NAME, AGENT_VERSION } from "../shared/constants.js";
import type {
  AgentStatusSnapshot,
  DiscoveredDevice,
  LocalJobHistoryEntry,
  QueueCounts,
} from "../shared/types.js";

export interface DiagnosticsBundle {
  generatedAt: string;
  agentName: string;
  agentVersion: string;
  host: {
    platform: NodeJS.Platform;
    release: string;
    arch: string;
    hostname: string;
    uptimeSec: number;
  };
  paths: {
    dataDir: string;
    logDir: string;
    logFile: string;
  };
  status: AgentStatusSnapshot;
  queueCounts: QueueCounts;
  selectedPrinterId: string | null;
  discoveredDevices: DiscoveredDevice[];
  recentHistory: LocalJobHistoryEntry[];
  recentLogs: string[];
}

export class DiagnosticsService {
  private readonly logger: StructuredLogger;

  constructor(
    private readonly dataDir: string,
    private readonly logDir: string,
    private readonly queue: LocalQueueService,
    private readonly discovery: DeviceDiscoveryService,
  ) {
    this.logger = new StructuredLogger(logDir, "Diagnostics");
  }

  public readRecentLogLines(maxLines = 50): string[] {
    const logFile = path.join(this.logDir, `${AGENT_NAME}.jsonl`);
    try {
      if (!fs.existsSync(logFile)) return [];
      const content = fs.readFileSync(logFile, "utf8");
      const lines = content
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter((line) => line.length > 0);
      return lines.slice(-maxLines);
    } catch {
      return [];
    }
  }

  public buildBundle(
    statusSnapshot: AgentStatusSnapshot,
    historyLimit = 30,
    logLimit = 50,
  ): DiagnosticsBundle {
    return {
      generatedAt: new Date().toISOString(),
      agentName: AGENT_NAME,
      agentVersion: AGENT_VERSION,
      host: {
        platform: process.platform,
        release: os.release(),
        arch: process.arch,
        hostname: os.hostname(),
        uptimeSec: Math.floor(os.uptime()),
      },
      paths: {
        dataDir: this.dataDir,
        logDir: this.logDir,
        logFile: path.join(this.logDir, `${AGENT_NAME}.jsonl`),
      },
      status: statusSnapshot,
      queueCounts: this.queue.getCounts(),
      selectedPrinterId: this.discovery.getSelectedPrinterId(),
      discoveredDevices: this.discovery.getDiscoveredDevices(),
      recentHistory: this.queue.listJobHistory(historyLimit),
      recentLogs: this.readRecentLogLines(logLimit),
    };
  }

  public exportBundleToFile(statusSnapshot: AgentStatusSnapshot): string {
    const bundle = this.buildBundle(statusSnapshot);
    const outPath = path.join(this.logDir, `diagnostics-${Date.now()}.json`);
    fs.writeFileSync(outPath, JSON.stringify(bundle, null, 2), "utf8");
    this.logger.info("Exported agent diagnostics bundle", { outPath });
    return outPath;
  }
}
