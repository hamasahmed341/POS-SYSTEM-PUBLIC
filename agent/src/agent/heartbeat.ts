import type { AgentDevicesApi } from "../api/devices.js";
import { StructuredLogger } from "../config/settings.js";
import type { AgentStatusSnapshot } from "../shared/types.js";

export class AgentHeartbeatService {
  private readonly logger: StructuredLogger;
  private timer: NodeJS.Timeout | null = null;
  private lastHeartbeatAt: string | null = null;
  private consecutiveFailures = 0;

  constructor(
    private readonly devicesApi: AgentDevicesApi | null,
    private readonly getCredentials: () => {
      deviceId: string;
      agentToken: string;
    } | null,
    private readonly getSnapshot: () => AgentStatusSnapshot,
    private readonly onStateChange: (healthy: boolean) => void,
    logDir: string,
  ) {
    this.logger = new StructuredLogger(logDir, "AgentHeartbeat");
  }

  public getLastHeartbeatAt(): string | null {
    return this.lastHeartbeatAt;
  }

  public async sendOnce(): Promise<boolean> {
    const creds = this.getCredentials();
    if (!this.devicesApi || !creds) {
      return false;
    }

    try {
      await this.devicesApi.sendHeartbeat(creds.agentToken, this.getSnapshot());
      this.lastHeartbeatAt = new Date().toISOString();
      this.consecutiveFailures = 0;
      this.onStateChange(true);
      this.logger.debug("Heartbeat acknowledged by POS backend", {
        deviceId: creds.deviceId,
        lastHeartbeatAt: this.lastHeartbeatAt,
      });
      return true;
    } catch (err) {
      this.consecutiveFailures += 1;
      this.onStateChange(false);
      this.logger.warn("Heartbeat to POS backend failed", {
        deviceId: creds.deviceId,
        consecutiveFailures: this.consecutiveFailures,
        error: err instanceof Error ? err.message : String(err),
      });
      return false;
    }
  }

  public start(intervalMs: number): void {
    this.stop();
    if (!this.devicesApi) return;

    void this.sendOnce();
    this.timer = setInterval(() => {
      void this.sendOnce();
    }, intervalMs);
    this.timer.unref();
  }

  public stop(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }
}
