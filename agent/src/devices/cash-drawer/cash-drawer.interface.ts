import type { DiscoveredDevice } from "../../shared/types.js";

export type CashDrawerPin = 2 | 5;

export interface CashDrawerPulseConfig {
  pin?: CashDrawerPin;
  onTimeMs?: number;
  offTimeMs?: number;
}

export interface CashDrawerOpenResult {
  success: boolean;
  jobId?: string;
  deviceId: string;
  deviceName: string;
  connectionType: DiscoveredDevice["connectionType"];
  pin: CashDrawerPin;
  pulseOnMs: number;
  pulseOffMs: number;
  openedAt: string;
  message: string;
}

export interface CashDrawerAdapter {
  readonly device: DiscoveredDevice;
  canOpenDrawer(): boolean;
  openDrawer(
    config?: CashDrawerPulseConfig,
    jobId?: string,
  ): Promise<CashDrawerOpenResult>;
}
