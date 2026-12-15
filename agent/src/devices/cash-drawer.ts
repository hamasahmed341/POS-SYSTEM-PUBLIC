import Database from "better-sqlite3";
import { logger } from "../shared/logger";
import {
  CashDrawerResult,
  DiscoveredDevice,
  DrawerOpenReason,
  DrawerPulseConfig,
} from "../shared/types";
import { EscPosCashDrawerAdapter } from "./cash-drawer/escpos-cash-drawer";
import { PrinterManager } from "./printer";

export interface OpenDrawerRequest {
  jobId?: string;
  deviceId?: string;
  authorized: boolean;
  actorId?: string;
  reason: DrawerOpenReason;
  pulse?: Partial<DrawerPulseConfig>;
}

export class CashDrawerManager {
  constructor(
    private readonly db: Database.Database,
    private readonly printerManager: PrinterManager,
  ) {}

  private writeAuditLog(entry: {
    jobId?: string;
    deviceId: string;
    actorId?: string;
    reason: string;
    authorized: boolean;
    outcome: "OPENED" | "DENIED" | "FAILED";
    details?: string;
  }): void {
    this.db
      .prepare(
        `INSERT INTO cash_drawer_audit_logs
         (job_id, device_id, actor_id, reason, authorized, outcome, details, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        entry.jobId ?? null,
        entry.deviceId,
        entry.actorId ?? null,
        entry.reason,
        entry.authorized ? 1 : 0,
        entry.outcome,
        entry.details ?? null,
        new Date().toISOString(),
      );
  }

  isDrawerEnabled(): boolean {
    const row = this.db
      .prepare(
        "SELECT value FROM agent_config WHERE key = 'cash_drawer_enabled'",
      )
      .get() as { value: string } | undefined;
    return row ? row.value !== "false" : true;
  }

  async openDrawer(
    devices: DiscoveredDevice[],
    req: OpenDrawerRequest,
  ): Promise<CashDrawerResult> {
    const targetDeviceId =
      req.deviceId || this.printerManager.getSelectedPrinterId() || "unknown";

    if (!req.authorized || !this.isDrawerEnabled()) {
      const msg = !req.authorized
        ? "Unauthorized cash drawer command rejected"
        : "Cash drawer control is disabled in agent settings";
      this.writeAuditLog({
        jobId: req.jobId,
        deviceId: targetDeviceId,
        actorId: req.actorId,
        reason: req.reason,
        authorized: req.authorized,
        outcome: "DENIED",
        details: msg,
      });
      logger.warn("cash-drawer", msg, {
        deviceId: targetDeviceId,
        reason: req.reason,
      });
      return {
        success: false,
        deviceId: targetDeviceId,
        message: msg,
        timestamp: new Date().toISOString(),
      };
    }

    const device = devices.find((d) => d.deviceId === targetDeviceId);
    if (!device) {
      const msg = `Printer not found for cash drawer kick: ${targetDeviceId}`;
      this.writeAuditLog({
        jobId: req.jobId,
        deviceId: targetDeviceId,
        actorId: req.actorId,
        reason: req.reason,
        authorized: true,
        outcome: "FAILED",
        details: msg,
      });
      return {
        success: false,
        deviceId: targetDeviceId,
        message: msg,
        timestamp: new Date().toISOString(),
      };
    }

    if (!device.capabilities.cashDrawerKickLikely) {
      const msg = `Incompatible device '${device.name}': cash drawer kick not supported`;
      this.writeAuditLog({
        jobId: req.jobId,
        deviceId: device.deviceId,
        actorId: req.actorId,
        reason: req.reason,
        authorized: true,
        outcome: "FAILED",
        details: msg,
      });
      return {
        success: false,
        deviceId: device.deviceId,
        message: msg,
        timestamp: new Date().toISOString(),
      };
    }

    try {
      const printerAdapter = this.printerManager.resolveAdapter(device);
      const drawerAdapter = new EscPosCashDrawerAdapter(printerAdapter);
      await drawerAdapter.openDrawer(req.pulse);

      const msg = `Cash drawer kick sent via ${device.name}`;
      this.writeAuditLog({
        jobId: req.jobId,
        deviceId: device.deviceId,
        actorId: req.actorId,
        reason: req.reason,
        authorized: true,
        outcome: "OPENED",
        details: msg,
      });
      logger.info("cash-drawer", msg, {
        deviceId: device.deviceId,
        reason: req.reason,
      });

      return {
        success: true,
        deviceId: device.deviceId,
        message: msg,
        timestamp: new Date().toISOString(),
      };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      this.writeAuditLog({
        jobId: req.jobId,
        deviceId: device.deviceId,
        actorId: req.actorId,
        reason: req.reason,
        authorized: true,
        outcome: "FAILED",
        details: msg,
      });
      logger.error("cash-drawer", "Cash drawer kick failed", {
        deviceId: device.deviceId,
        error: msg,
      });
      return {
        success: false,
        deviceId: device.deviceId,
        message: msg,
        timestamp: new Date().toISOString(),
      };
    }
  }

  async testDrawer(
    devices: DiscoveredDevice[],
    targetDeviceId?: string,
  ): Promise<CashDrawerResult> {
    return this.openDrawer(devices, {
      deviceId: targetDeviceId,
      authorized: true,
      actorId: "local-operator",
      reason: "MANUAL_TEST",
    });
  }
}
