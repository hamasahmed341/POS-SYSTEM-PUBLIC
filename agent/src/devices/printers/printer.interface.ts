import { DiscoveredDevice } from "../../shared/types";

export interface PrinterAdapter {
  readonly device: DiscoveredDevice;
  printRaw(data: Buffer): Promise<void>;
}