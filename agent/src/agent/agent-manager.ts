import { loadAgentConfig, StructuredLogger } from "../config/settings.js";
import { AGENT_NAME } from "../shared/constants.js";
import type {
  AgentConnectionStatus,
  AgentRuntimeConfig,
  AgentStatusSnapshot,
} from "../shared/types.js";

export class AgentManager {
  private readonly config: AgentRuntimeConfig;
  private readonly logger: StructuredLogger;
  private readonly startedAt: string;
  private status: AgentConnectionStatus = "UNPAIRED";
  private running = false;

  constructor() {
    this.config = loadAgentConfig();
    this.logger = new StructuredLogger(this.config.logDir, "AgentManager");
    this.startedAt = new Date().toISOString();
  }

  public async start(): Promise<void> {
    if (this.running) {
      this.logger.warn("Agent start called while already running");
      return;
    }

    this.running = true;
    this.status = this.config.backendBaseUrl ? "CONNECTING" : "UNPAIRED";

    this.logger.info("POS Hardware Agent starting", {
      agentName: AGENT_NAME,
      version: this.config.agentVersion,
      pid: process.pid,
      platform: process.platform,
      dataDir: this.config.dataDir,
      hasBackendUrl: Boolean(this.config.backendBaseUrl),
      status: this.status,
    });
  }

  public async stop(reason: string): Promise<void> {
    if (!this.running) {
      return;
    }

    this.logger.info("POS Hardware Agent stopping", {
      reason,
      pid: process.pid,
    });
    this.running = false;
  }

  public getStatusSnapshot(): AgentStatusSnapshot {
    return {
      agentName: AGENT_NAME,
      agentVersion: this.config.agentVersion,
      pid: process.pid,
      startedAt: this.startedAt,
      connectionStatus: this.status,
      paired: false,
      storeId: null,
      terminalId: null,
      pendingJobsCount: 0,
      failedJobsCount: 0,
    };
  }
}
