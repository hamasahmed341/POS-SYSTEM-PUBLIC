import { safeStorage } from "electron";
import { AgentDatabase } from "./db";

export class CredentialStore {
    constructor(private readonly db: AgentDatabase) { }

    isAvailable(): boolean {
        return safeStorage.isEncryptionAvailable();
    }

    save(credential: string): void {
        if (!this.isAvailable()) {
            throw new Error(
                "Secure credential storage is unavailable on this device."
            );
        }

        const encrypted = safeStorage.encryptString(credential);
        this.db.saveEncryptedCredential(encrypted);
    }

    get(): string | null {
        const encrypted = this.db.getEncryptedCredential();

        if (!encrypted) {
            return null;
        }

        if (!this.isAvailable()) {
            throw new Error(
                "Secure credential storage is unavailable."
            );
        }

        return safeStorage.decryptString(encrypted);
    }

    clear(): void {
        this.db.clearCredential();
    }
}