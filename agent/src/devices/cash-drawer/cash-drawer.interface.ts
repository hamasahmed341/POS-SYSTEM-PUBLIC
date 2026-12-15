import { DrawerPulseConfig } from "../../shared/types";

export const DEFAULT_DRAWER_PULSE: DrawerPulseConfig = {
  pin: 2,
  onTimeMs: 100,
  offTimeMs: 100,
};

export interface CashDrawerAdapter {
  openDrawer(pulse?: Partial<DrawerPulseConfig>): Promise<void>;
}
