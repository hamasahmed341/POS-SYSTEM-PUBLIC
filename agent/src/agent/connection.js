import { StructuredLogger } from "../config/settings.js";
export class ConnectionStateMachine {
    logger;
    status;
    lastChangedAt;
    lastOnlineAt = null;
    lastError = null;
    consecutiveFailures = 0;
    constructor(initialStatus, logDir) {
        this.logger = new StructuredLogger(logDir, "ConnectionState");
        this.status = initialStatus;
        this.lastChangedAt = new Date().toISOString();
    }
    getStatus() {
        return this.status;
    }
    getSnapshot() {
        return {
            status: this.status,
            lastChangedAt: this.lastChangedAt,
            lastOnlineAt: this.lastOnlineAt,
            lastError: this.lastError,
            consecutiveFailures: this.consecutiveFailures,
        };
    }
    transitionTo(nextStatus, reason, errorMessage) {
        const now = new Date().toISOString();
        if (errorMessage) {
            this.lastError = errorMessage;
        }
        if (nextStatus === "ONLINE") {
            this.consecutiveFailures = 0;
            this.lastOnlineAt = now;
            this.lastError = null;
        }
        else if (nextStatus === "OFFLINE" || nextStatus === "DEGRADED") {
            this.consecutiveFailures += 1;
        }
        if (this.status === nextStatus) {
            return false;
        }
        const previous = this.status;
        this.status = nextStatus;
        this.lastChangedAt = now;
        this.logger.info("Agent connection state transitioned", {
            from: previous,
            to: nextStatus,
            reason,
            consecutiveFailures: this.consecutiveFailures,
            lastOnlineAt: this.lastOnlineAt,
            error: errorMessage ?? null,
        });
        return true;
    }
    recordBackendSuccess(reason = "backend_reachable") {
        this.transitionTo("ONLINE", reason);
    }
    recordBackendFailure(reason, errorMessage, hasPendingSyncWork) {
        const targetStatus = this.consecutiveFailures >= 1 || hasPendingSyncWork
            ? "OFFLINE"
            : "DEGRADED";
        this.transitionTo(targetStatus, reason, errorMessage);
    }
    markUnpaired(reason = "agent_unpaired") {
        this.consecutiveFailures = 0;
        this.lastError = null;
        this.transitionTo("UNPAIRED", reason);
    }
}
