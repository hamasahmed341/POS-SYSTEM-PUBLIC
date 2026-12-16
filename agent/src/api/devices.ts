import os from "node:os";
import { AGENT_NAME, AGENT_VERSION } from "../shared/constants.js";
import type {
  AgentStatusSnapshot,
  DiscoveredDevice,
  RegisterAgentRequest,
  RegisterAgentResponse,
} from "../shared/types.js";
import type { PosBackendClient } from "./client.js";

export interface DevicesApiPaths {
  registerPath: string;
  heartbeatPath: string;
}

export class AgentDevicesApi {
  private readonly registerPath: string;
  private readonly heartbeatPath: string;

  constructor(
    private readonly client: PosBackendClient,
    paths?: Partial<DevicesApiPaths>,
  ) {
    this.registerPath =
      paths?.registerPath?.trim() ||
      process.env.POS_AGENT_REGISTER_PATH?.trim() ||
      "/api/hardware-agents/register";
    this.heartbeatPath =
      paths?.heartbeatPath?.trim() ||
      process.env.POS_AGENT_HEARTBEAT_PATH?.trim() ||
      "/api/hardware-agents/heartbeat";
  }

  public async registerWithPairingCode(
    pairingCode: string,
  ): Promise<RegisterAgentResponse> {
    const payload: RegisterAgentRequest = {
      pairingCode,
      agentName: AGENT_NAME,
      agentVersion: AGENT_VERSION,
      platform: process.platform,
      hostname: os.hostname(),
    };

    const raw = await this.client.request<
      | RegisterAgentResponse
      | { data?: RegisterAgentResponse; agent?: RegisterAgentResponse }
    >({
      method: "POST",
      path: this.registerPath,
      body: payload,
    });

    if ("data" in raw && raw.data && typeof raw.data === "object") {
      return raw.data;
    }
    if ("agent" in raw && raw.agent && typeof raw.agent === "object") {
      return raw.agent;
    }
    return raw as RegisterAgentResponse;
  }

  public async sendHeartbeat(
    agentToken: string,
    snapshot: AgentStatusSnapshot,
    deviceId?: string,
  ): Promise<void> {
    await this.client.request<unknown>({
      method: "POST",
      path: this.heartbeatPath,
      bearerToken: agentToken,
      body: {
        deviceId: deviceId ?? snapshot.selectedPrinterId ?? snapshot.agentName,
        agentName: snapshot.agentName,
        agentVersion: snapshot.agentVersion,
        status: snapshot.connectionStatus,
        pendingJobsCount: snapshot.pendingJobsCount,
        failedJobsCount: snapshot.failedJobsCount,
        uncertainJobsCount: snapshot.uncertainJobsCount,
        pendingSyncReportsCount: snapshot.pendingSyncReportsCount,
        timestamp: new Date().toISOString(),
      },
    });
  }

  public async registerDiscoveredDevices(
    agentToken: string,
    devices: DiscoveredDevice[],
  ): Promise<void> {
    await this.client.request<unknown>({
      method: "POST",
      path: "/api/hardware-agents/devices/register",
      bearerToken: agentToken,
      body: {
        devices,
        reportedAt: new Date().toISOString(),
      },
    });
  }
}
