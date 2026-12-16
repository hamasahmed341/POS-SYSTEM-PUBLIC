import type {
  AgentStatusSnapshot,
  DiscoveredDevice,
  RegisterAgentRequest,
  RegisterAgentResponse,
} from "../shared/types.js";
import type { PosBackendClient } from "./client.js";

export class AgentDevicesApi {
  constructor(private readonly client: PosBackendClient) {}

  public async registerAgent(
    payload: RegisterAgentRequest,
  ): Promise<RegisterAgentResponse> {
    return this.client.request<RegisterAgentResponse>({
      method: "POST",
      path: "/api/hardware-agents/register",
      body: payload,
    });
  }

  public async sendHeartbeat(
    agentToken: string,
    snapshot: AgentStatusSnapshot,
  ): Promise<{ ok?: boolean }> {
    return this.client.request<{ ok?: boolean }>({
      method: "POST",
      path: "/api/hardware-agents/heartbeat",
      bearerToken: agentToken,
      body: {
        deviceId: snapshot.deviceId,
        terminalId: snapshot.terminalId,
        storeId: snapshot.storeId,
        agentVersion: snapshot.agentVersion,
        connectionStatus: snapshot.connectionStatus,
        selectedPrinterId: snapshot.selectedPrinterId,
        discoveredDevicesCount: snapshot.discoveredDevicesCount,
        pendingJobsCount: snapshot.pendingJobsCount,
        failedJobsCount: snapshot.failedJobsCount,
        uncertainJobsCount: snapshot.uncertainJobsCount,
        timestamp: new Date().toISOString(),
      },
    });
  }

  public async syncDiscoveredDevices(
    agentToken: string,
    deviceId: string,
    terminalId: string,
    selectedPrinterId: string | null,
    devices: DiscoveredDevice[],
  ): Promise<{ ok?: boolean }> {
    return this.client.request<{ ok?: boolean }>({
      method: "POST",
      path: "/api/hardware-agents/devices/register",
      bearerToken: agentToken,
      body: {
        deviceId,
        terminalId,
        selectedPrinterId,
        devices,
        reportedAt: new Date().toISOString(),
      },
    });
  }
}
