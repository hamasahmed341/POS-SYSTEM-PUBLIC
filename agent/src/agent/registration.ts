import * as os from "node:os";
import { PosApiClient } from "../api/client";
import {
  DeviceCredentials,
  DeviceCredentialStore,
} from "../security/device-credentials";
import { logger } from "../shared/logger";
import { DiscoveredDevice } from "../shared/types";

export interface RegisterAgentResponse {
  agentId: string;
  deviceToken: string;
  tenantId: string;
  storeId: string;
  terminalId: string;
  storeName?: string;
  terminalName?: string;
}

export class AgentRegistrationService {
  constructor(
    private readonly credentialStore: DeviceCredentialStore,
    private readonly agentVersion: string,
  ) {}

  async pairWithCode(
    backendUrl: string,
    pairingCode: string,
  ): Promise<DeviceCredentials> {
    const cleanCode = pairingCode.trim();
    if (!cleanCode) {
      throw new Error("Pairing code is required");
    }

    const client = new PosApiClient(backendUrl);
    const res = await client.request<RegisterAgentResponse>(
      "POST",
      "/api/hardware-agent/register",
      {
        pairingCode: cleanCode,
        deviceName: os.hostname(),
        os: process.platform,
        arch: process.arch,
        version: this.agentVersion,
      },
      { requireAuth: false, idempotencyKey: `pair-${cleanCode}` },
    );

    const creds: DeviceCredentials = {
      agentId: res.agentId,
      deviceToken: res.deviceToken,
      tenantId: res.tenantId,
      storeId: res.storeId,
      terminalId: res.terminalId,
      storeName: res.storeName,
      terminalName: res.terminalName,
      backendUrl: backendUrl.replace(/\/+$/, ""),
      pairedAt: new Date().toISOString(),
    };

    this.credentialStore.save(creds);
    logger.info("registration", "Agent paired with terminal successfully", {
      agentId: creds.agentId,
      terminalId: creds.terminalId,
    });
    return creds;
  }

  async syncDevices(
    creds: DeviceCredentials,
    devices: DiscoveredDevice[],
  ): Promise<void> {
    const client = new PosApiClient(
      creds.backendUrl,
      creds.agentId,
      creds.deviceToken,
    );
    await client.request(
      "POST",
      "/api/hardware-agent/devices/register",
      {
        terminalId: creds.terminalId,
        devices: devices.map((d) => ({
          identifier: d.deviceId,
          name: d.name,
          connectionType: d.connectionType,
          available: d.available,
          capabilities: d.capabilities,
        })),
      },
      { requireAuth: true },
    );
  }
}
