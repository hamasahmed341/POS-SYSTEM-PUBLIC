import type Database from "better-sqlite3";
import { StructuredLogger } from "../config/settings.js";
import type { AgentCredentialsRecord } from "../shared/types.js";

const CREDENTIALS_KEY = "agent_credentials";

export class CredentialStore {
  private readonly logger: StructuredLogger;

  constructor(
    private readonly db: Database.Database,
    logDir: string,
  ) {
    this.logger = new StructuredLogger(logDir, "CredentialStore");
  }

  public getCredentials(): AgentCredentialsRecord | null {
    const row = this.db
      .prepare("SELECT value FROM agent_settings WHERE key = ?")
      .get(CREDENTIALS_KEY) as { value: string } | undefined;

    if (!row?.value) {
      return null;
    }

    try {
      const parsed = JSON.parse(row.value) as Partial<AgentCredentialsRecord>;
      if (
        typeof parsed.deviceId === "string" &&
        parsed.deviceId.length > 0 &&
        typeof parsed.agentToken === "string" &&
        parsed.agentToken.length > 0 &&
        typeof parsed.tenantId === "string" &&
        typeof parsed.storeId === "string" &&
        typeof parsed.terminalId === "string"
      ) {
        return {
          deviceId: parsed.deviceId,
          agentToken: parsed.agentToken,
          tenantId: parsed.tenantId,
          storeId: parsed.storeId,
          terminalId: parsed.terminalId,
          pairedAt:
            typeof parsed.pairedAt === "string"
              ? parsed.pairedAt
              : new Date().toISOString(),
        };
      }
      return null;
    } catch (err) {
      this.logger.warn("Failed parsing stored agent credentials", {
        error: err instanceof Error ? err.message : String(err),
      });
      return null;
    }
  }

  public saveCredentials(record: AgentCredentialsRecord): void {
    const now = new Date().toISOString();
    this.db
      .prepare(
        `INSERT INTO agent_settings (key, value, updatedAt)
         VALUES (?, ?, ?)
         ON CONFLICT(key) DO UPDATE SET value = excluded.value, updatedAt = excluded.updatedAt`,
      )
      .run(CREDENTIALS_KEY, JSON.stringify(record), now);

    this.logger.info("Saved paired hardware agent credentials", {
      deviceId: record.deviceId,
      tenantId: record.tenantId,
      storeId: record.storeId,
      terminalId: record.terminalId,
      pairedAt: record.pairedAt,
    });
  }

  public clearCredentials(): void {
    this.db
      .prepare("DELETE FROM agent_settings WHERE key = ?")
      .run(CREDENTIALS_KEY);
    this.logger.warn("Cleared stored hardware agent credentials");
  }
}
