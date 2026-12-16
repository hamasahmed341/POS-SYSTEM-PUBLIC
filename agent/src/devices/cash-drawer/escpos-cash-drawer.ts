import { StructuredLogger } from "../../config/settings.js";
import type { PrinterAdapter } from "../printers/printer.interface.js";
import type { DiscoveredDevice } from "../../shared/types.js";
import type {
  CashDrawerAdapter,
  CashDrawerOpenResult,
  CashDrawerPin,
  CashDrawerPulseConfig,
} from "./cash-drawer.interface.js";

function clampPulseUnits(
  ms: number | undefined,
  fallbackMs: number,
): { ms: number; units: number } {
  const effectiveMs =
    typeof ms === "number" && Number.isFinite(ms) && ms > 0 ? ms : fallbackMs;
  // ESC/POS t1 and t2 are in 2ms units (1..255 => 2ms..510ms)
  const units = Math.max(1, Math.min(255, Math.round(effectiveMs / 2)));
  return {
    ms: units * 2,
    units,
  };
}

export function buildEscposCashDrawerKickBuffer(
  config?: CashDrawerPulseConfig,
): {
  buffer: Buffer;
  pin: CashDrawerPin;
  pulseOnMs: number;
  pulseOffMs: number;
} {
  const pin: CashDrawerPin = config?.pin === 5 ? 5 : 2;
  const pinCommandByte = pin === 5 ? 0x01 : 0x00; // ESC p m t1 t2: m=0 -> pin 2, m=1 -> pin 5
  const onPulse = clampPulseUnits(config?.onTimeMs, 100);
  const offPulse = clampPulseUnits(config?.offTimeMs, 100);

  // ESC p <m> <t1> <t2>
  const buffer = Buffer.from([
    0x1b,
    0x70,
    pinCommandByte,
    onPulse.units,
    offPulse.units,
  ]);

  return {
    buffer,
    pin,
    pulseOnMs: onPulse.ms,
    pulseOffMs: offPulse.ms,
  };
}

export class EscposCashDrawerAdapter implements CashDrawerAdapter {
  private readonly logger: StructuredLogger;

  public readonly device: DiscoveredDevice;

  constructor(
    private readonly printerAdapter: PrinterAdapter,
    logDir: string,
  ) {
    this.device = printerAdapter.device;
    this.logger = new StructuredLogger(logDir, "CashDrawer");
  }

  public canOpenDrawer(): boolean {
    return (
      this.device.available &&
      this.device.capabilities.supportsEscpos &&
      this.device.capabilities.supportsCashDrawerKick
    );
  }

  public async openDrawer(
    config?: CashDrawerPulseConfig,
    jobId?: string,
  ): Promise<CashDrawerOpenResult> {
    const isAvailable = await this.printerAdapter.checkAvailability();
    if (!isAvailable || !this.device.available) {
      throw new Error(
        `Cannot open cash drawer: printer "${this.device.deviceName}" (${this.device.deviceId}) is unavailable`,
      );
    }

    if (
      !this.device.capabilities.supportsEscpos ||
      !this.device.capabilities.supportsCashDrawerKick
    ) {
      throw new Error(
        `Cannot open cash drawer: device "${this.device.deviceName}" (${this.device.deviceId}) does not support ESC/POS cash drawer kick`,
      );
    }

    const { buffer, pin, pulseOnMs, pulseOffMs } =
      buildEscposCashDrawerKickBuffer(config);
    await this.printerAdapter.sendRawBytes(buffer);

    const openedAt = new Date().toISOString();
    const result: CashDrawerOpenResult = {
      success: true,
      ...(jobId ? { jobId } : {}),
      deviceId: this.device.deviceId,
      deviceName: this.device.deviceName,
      connectionType: this.device.connectionType,
      pin,
      pulseOnMs,
      pulseOffMs,
      openedAt,
      message: `Sent ESC/POS cash drawer kick pulse (pin ${pin}, ${pulseOnMs}ms/${pulseOffMs}ms) via ${this.device.deviceName}`,
    };

    this.logger.info("Cash drawer kick command sent", {
      jobId: jobId ?? null,
      deviceId: this.device.deviceId,
      connectionType: this.device.connectionType,
      pin,
      pulseOnMs,
      pulseOffMs,
    });

    return result;
  }
}
