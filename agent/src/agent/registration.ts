import type { AgentDevicesApi } from "../api/devices.js";
import { StructuredLogger } from "../config/settings.js";
import type { CredentialStore } from "../security/credentials.js";
import type { AgentCredentialsRecord } from "../shared/types.js";

export class AgentRegistrationService {
  private readonly logger: StructuredLogger;

  constructor(
    private readonly credentials: CredentialStore,
    private readonly devicesApi: AgentDevicesApi,
    logDir: string,
  ) {
    this.logger = new StructuredLogger(logDir, "AgentRegistration");
  }

  public async pairWithCode(
    pairingCode: string,
  ): Promise<AgentCredentialsRecord> {
    const trimmedCode = pairingCode.trim();
    if (!trimmedCode) {
      throw new Error("Pairing code is required");
    }

    const registered =
      await this.devicesApi.registerWithPairingCode(trimmedCode);

    const deviceId = registered.deviceId ?? registered.id;
    const agentToken = registered.agentToken ?? registered.token;

    if (!deviceId || !agentToken) {
      throw new Error(
        "Backend registration response missing deviceId or agentToken",
      );
    }

    const record: AgentCredentialsRecord = {
      deviceId,
      agentToken,
      ...(registered.bridgeToken
        ? { bridgeToken: registered.bridgeToken }
        : {}),
      tenantId: registered.tenantId,
      storeId: registered.storeId,
      terminalId: registered.terminalId,
      pairedAt: registered.pairedAt ?? new Date().toISOString(),
    };

    this.credentials.saveCredentials(record);
    this.logger.info("Paired hardware agent with POS backend", {
      deviceId: record.deviceId,
      tenantId: record.tenantId,
      storeId: record.storeId,
      terminalId: record.terminalId,
    });

    return record;
  }
}
