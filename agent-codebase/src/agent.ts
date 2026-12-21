import { AgentDatabase } from "./db";
import { CredentialStore } from "./creds";
import { AgentApi } from "./api";

const POLL_INTERVAL_MS = 12_000;
const MIN_BACKOFF_MS = 2_000;
const MAX_BACKOFF_MS = 60_000;
const CLAIM_BATCH_SIZE = 10;

export interface AgentState {
    paired: boolean;
    paused: boolean;
    serverUrl: string | null;
    pendingJobs: number;
    lastPollAt: string | null;
    lastError: string | null;
}

export class AgentRuntime {
    private running = false;
    private paused = false;
    private timer: ReturnType<typeof setTimeout> | null = null;
    private backoffMs = MIN_BACKOFF_MS;
    private lastPollAt: string | null = null;
    private lastError: string | null = null;

    constructor(
        private readonly db: AgentDatabase,
        private readonly credentials: CredentialStore
    ) {
        this.paused = db.getSetting("paused") === "true";
    }

    async pair(
        serverUrl: string,
        pairingCode: string
    ): Promise<void> {
        const api = new AgentApi(serverUrl);

        const credential = await api.completePairing(pairingCode);

        // Credential is encrypted before being written to SQLite.
        this.credentials.save(credential);

        this.db.setSetting(
            "serverUrl",
            serverUrl.replace(/\/+$/, "")
        );

        this.lastError = null;
        this.backoffMs = MIN_BACKOFF_MS;

        this.start();
    }

    start(): void {
        if (this.running) {
            return;
        }

        this.running = true;
        this.schedule(0);
    }

    stop(): void {
        this.running = false;

        if (this.timer) {
            clearTimeout(this.timer);
            this.timer = null;
        }
    }

    setPaused(paused: boolean): void {
        this.paused = paused;
        this.db.setSetting("paused", String(paused));

        if (paused) {
            if (this.timer) {
                clearTimeout(this.timer);
                this.timer = null;
            }

            return;
        }

        if (this.running) {
            this.schedule(0);
        }
    }

    getState(): AgentState {
        return {
            paired: this.db.hasCredential(),
            paused: this.paused,
            serverUrl: this.db.getSetting("serverUrl"),
            pendingJobs: this.db.getClaimedJobCount(),
            lastPollAt: this.lastPollAt,
            lastError: this.lastError
        };
    }

    private schedule(delayMs: number): void {
        if (!this.running || this.paused) {
            return;
        }

        if (this.timer) {
            clearTimeout(this.timer);
        }

        this.timer = setTimeout(() => {
            void this.poll();
        }, delayMs);
    }

    private async poll(): Promise<void> {
        if (!this.running || this.paused) {
            return;
        }

        try {
            const serverUrl = this.db.getSetting("serverUrl");
            const credential = this.credentials.get();

            if (!serverUrl || !credential) {
                return;
            }

            const api = new AgentApi(serverUrl);

            const result = await api.claimJobs(
                credential,
                CLAIM_BATCH_SIZE
            );

            // Persist the complete batch before any later processing.
            this.db.saveClaimedJobs(result.jobs);

            this.lastPollAt = new Date().toISOString();
            this.lastError = null;
            this.backoffMs = MIN_BACKOFF_MS;

            this.schedule(POLL_INTERVAL_MS);
        } catch (error) {
            this.lastError =
                error instanceof Error
                    ? error.message
                    : "Unknown polling error.";

            const jitter = Math.random() * 1_000;
            const delay = Math.min(
                this.backoffMs + jitter,
                MAX_BACKOFF_MS
            );

            this.backoffMs = Math.min(
                this.backoffMs * 2,
                MAX_BACKOFF_MS
            );

            this.schedule(delay);
        }
    }
}