import Database from "better-sqlite3";
import * as crypto from "node:crypto";
import * as os from "node:os";
import { logger } from "../shared/logger";

export interface DeviceCredentials {
  agentId: string;
  deviceToken: string;
  tenantId: string;
  storeId: string;
  terminalId: string;
  storeName?: string;
  terminalName?: string;
  backendUrl: string;
  pairedAt: string;
}

const CREDENTIALS_CONFIG_KEY = "device_credentials_enc";
const SALT_CONFIG_KEY = "device_key_salt";

export class DeviceCredentialStore {
  constructor(private readonly db: Database.Database) {}

  private getOrCreateSalt(): Buffer {
    const row = this.db
      .prepare("SELECT value FROM agent_config WHERE key = ?")
      .get(SALT_CONFIG_KEY) as { value: string } | undefined;

    if (row) {
      return Buffer.from(row.value, "hex");
    }

    const salt = crypto.randomBytes(16);
    this.db
      .prepare(
        "INSERT INTO agent_config (key, value, updated_at) VALUES (?, ?, ?)",
      )
      .run(SALT_CONFIG_KEY, salt.toString("hex"), new Date().toISOString());
    return salt;
  }

  private deriveMachineKey(): Buffer {
    const salt = this.getOrCreateSalt();
    const machineSecret = `${os.hostname()}:${os.userInfo().username}:${os.platform()}:${os.arch()}`;
    return crypto.scryptSync(machineSecret, salt, 32);
  }

  save(creds: DeviceCredentials): void {
    const key = this.deriveMachineKey();
    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
    const plaintext = Buffer.from(JSON.stringify(creds), "utf8");
    const encrypted = Buffer.concat([cipher.update(plaintext), cipher.final()]);
    const tag = cipher.getAuthTag();

    const envelope = JSON.stringify({
      iv: iv.toString("hex"),
      tag: tag.toString("hex"),
      data: encrypted.toString("hex"),
    });

    this.db
      .prepare(
        `INSERT INTO agent_config (key, value, updated_at)
         VALUES (?, ?, ?)
         ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
      )
      .run(CREDENTIALS_CONFIG_KEY, envelope, new Date().toISOString());

    logger.info("security", "Device credentials securely stored", {
      agentId: creds.agentId,
      terminalId: creds.terminalId,
      storeId: creds.storeId,
    });
  }

  load(): DeviceCredentials | null {
    const row = this.db
      .prepare("SELECT value FROM agent_config WHERE key = ?")
      .get(CREDENTIALS_CONFIG_KEY) as { value: string } | undefined;

    if (!row) return null;

    try {
      const envelope = JSON.parse(row.value) as {
        iv: string;
        tag: string;
        data: string;
      };
      const key = this.deriveMachineKey();
      const decipher = crypto.createDecipheriv(
        "aes-256-gcm",
        key,
        Buffer.from(envelope.iv, "hex"),
      );
      decipher.setAuthTag(Buffer.from(envelope.tag, "hex"));
      const decrypted = Buffer.concat([
        decipher.update(Buffer.from(envelope.data, "hex")),
        decipher.final(),
      ]);
      return JSON.parse(decrypted.toString("utf8")) as DeviceCredentials;
    } catch (err) {
      logger.error("security", "Failed to decrypt stored device credentials", {
        error: err instanceof Error ? err.message : String(err),
      });
      return null;
    }
  }

  clear(): void {
    this.db
      .prepare("DELETE FROM agent_config WHERE key = ?")
      .run(CREDENTIALS_CONFIG_KEY);
    logger.warn("security", "Device credentials cleared");
  }
}
