import os from "node:os";
import type { AgentDevicesApi } from "../api/devices.js";
import { StructuredLogger } from "../config/settings.js";
import type { CredentialStore } from "../security/credentials.js";
import { AGENT_NAME, AGENT_VERSION } from "../shared/constants.js";
import type { AgentCredentialsRecord } from "../shared/types.js";

export class AgentRegistrationService {
  private readonly logger: StructuredLogger;

  constructor(
    private readonly credentialsStore: CredentialStore,
    private readonly devicesApi: AgentDevicesApi | null,
    logDir: string,
  ) {
    this.logger = new StructuredLogger(logDir, "AgentRegistration");
  }

  public getCurrentCredentials(): AgentCredentialsRecord | null {
    return this.credentialsStore.getCredentials();
  }

  public async pairWithCode(
    pairingCode: string,
  ): Promise<AgentCredentialsRecord> {
    const cleanCode = pairingCode.trim();
    if (!cleanCode) {
      throw new Error("Pairing code is required to pair hardware agent");
    }

    if (!this.devicesApi) {
      throw new Error(
        "POS_BACKEND_URL is not configured; cannot register agent with backend",
      );
    }

    const registered = await this.devicesApi.registerAgent({
      pairingCode: cleanCode,
      agentName: AGENT_NAME,
      agentVersion: AGENT_VERSION,
      platform: process.platform,
      hostname: os.hostname(),
    });

    const record: AgentCredentialsRecord = {
      deviceId: registered.deviceId,
      agentToken: registered.agentToken,
      tenantId: registered.tenantId,
      storeId: registered.storeId,
      terminalId: registered.terminalId,
      pairedAt: registered.pairedAt ?? new Date().toISOString(),
    };

    this.credentialsStore.saveCredentials(record);
    this.logger.info("Paired hardware agent with POS terminal", {
      deviceId: record.deviceId,
      tenantId: record.tenantId,
      storeId: record.storeId,
      terminalId: record.terminalId,
    });

    return record;
  }

  public unpair(): void {
    this.credentialsStore.clearCredentials();
  }
}
