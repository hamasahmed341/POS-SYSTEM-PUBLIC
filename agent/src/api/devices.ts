import os from "node:os";
import { AGENT_NAME, AGENT_VERSION } from "../shared/constants.js";
import type {
  AgentStatusSnapshot,
  DiscoveredDevice,
  RegisterAgentRequest,
  RegisterAgentResponse,
} from "../shared/types.js";
import type { PosBackendClient } from "./client.js";

export class AgentDevicesApi {
  constructor(private readonly client: PosBackendClient) {}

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

    return this.client.request<RegisterAgentResponse>({
      method: "POST",
      path: "/api/hardware-agents/register",
      body: payload,
    });
  }

  public async sendHeartbeat(
    agentToken: string,
    snapshot: AgentStatusSnapshot,
    deviceId?: string,
  ): Promise<void> {
    await this.client.request<unknown>({
      method: "POST",
      path: "/api/hardware-agents/heartbeat",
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
