import { DrawerPulseConfig } from "../../shared/types";
import { PrinterAdapter } from "../printers/printer.interface";
import {
  CashDrawerAdapter,
  DEFAULT_DRAWER_PULSE,
} from "./cash-drawer.interface";

export function buildEscPosDrawerKickCommand(
  pulse: Partial<DrawerPulseConfig> = {},
): Buffer {
  const pin = pulse.pin ?? DEFAULT_DRAWER_PULSE.pin;
  const onTimeMs = pulse.onTimeMs ?? DEFAULT_DRAWER_PULSE.onTimeMs;
  const offTimeMs = pulse.offTimeMs ?? DEFAULT_DRAWER_PULSE.offTimeMs;

  // ESC p m t1 t2 (t1/t2 in 2ms increments, clamped 1..255)
  const m = pin === 5 ? 0x01 : 0x00;
  const t1 = Math.max(1, Math.min(255, Math.round(onTimeMs / 2)));
  const t2 = Math.max(1, Math.min(255, Math.round(offTimeMs / 2)));

  return Buffer.from([0x1b, 0x70, m, t1, t2]);
}

export class EscPosCashDrawerAdapter implements CashDrawerAdapter {
  constructor(private readonly printerAdapter: PrinterAdapter) {}

  async openDrawer(pulse: Partial<DrawerPulseConfig> = {}): Promise<void> {
    if (!this.printerAdapter.device.capabilities.cashDrawerKickLikely) {
      throw new Error(
        `Printer '${this.printerAdapter.device.name}' does not support ESC/POS cash drawer kick`,
      );
    }
    const command = buildEscPosDrawerKickCommand(pulse);
    await this.printerAdapter.printRaw(command);
  }
}
