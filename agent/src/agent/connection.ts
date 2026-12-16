import { StructuredLogger } from "../config/settings.js";
import type { AgentConnectionStatus } from "../shared/types.js";

export interface ConnectionStateSnapshot {
  status: AgentConnectionStatus;
  lastChangedAt: string;
  lastOnlineAt: string | null;
  lastError: string | null;
  consecutiveFailures: number;
}

export class ConnectionStateMachine {
  private readonly logger: StructuredLogger;
  private status: AgentConnectionStatus;
  private lastChangedAt: string;
  private lastOnlineAt: string | null = null;
  private lastError: string | null = null;
  private consecutiveFailures = 0;

  constructor(initialStatus: AgentConnectionStatus, logDir: string) {
    this.logger = new StructuredLogger(logDir, "ConnectionState");
    this.status = initialStatus;
    this.lastChangedAt = new Date().toISOString();
  }

  public getStatus(): AgentConnectionStatus {
    return this.status;
  }

  public getSnapshot(): ConnectionStateSnapshot {
    return {
      status: this.status,
      lastChangedAt: this.lastChangedAt,
      lastOnlineAt: this.lastOnlineAt,
      lastError: this.lastError,
      consecutiveFailures: this.consecutiveFailures,
    };
  }

  public transitionTo(
    nextStatus: AgentConnectionStatus,
    reason: string,
    errorMessage?: string,
  ): boolean {
    const now = new Date().toISOString();
    if (errorMessage) {
      this.lastError = errorMessage;
    }

    if (nextStatus === "ONLINE") {
      this.consecutiveFailures = 0;
      this.lastOnlineAt = now;
      this.lastError = null;
    } else if (nextStatus === "OFFLINE" || nextStatus === "DEGRADED") {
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

  public recordBackendSuccess(reason = "backend_reachable"): void {
    this.transitionTo("ONLINE", reason);
  }

  public recordBackendFailure(
    reason: string,
    errorMessage: string,
    hasPendingSyncWork: boolean,
  ): void {
    const targetStatus: AgentConnectionStatus =
      this.consecutiveFailures >= 1 || hasPendingSyncWork
        ? "OFFLINE"
        : "DEGRADED";
    this.transitionTo(targetStatus, reason, errorMessage);
  }

  public markUnpaired(reason = "agent_unpaired"): void {
    this.consecutiveFailures = 0;
    this.lastError = null;
    this.transitionTo("UNPAIRED", reason);
  }
}
