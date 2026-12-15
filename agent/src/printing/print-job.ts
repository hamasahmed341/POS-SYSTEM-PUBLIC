import { CashDrawerManager } from "../devices/cash-drawer";
import { DeviceDiscoveryService } from "../devices/discovery";
import { PrinterManager } from "../devices/printer";
import { LocalQueue } from "../queue/local-queue";
import { logger } from "../shared/logger";
import {
  OpenCashDrawerJobPayload,
  PrintReceiptJobPayload,
  PrintStatusReport,
  ReceiptPayload,
} from "../shared/types";
import { encodeReceiptEscPos } from "./receipt-encoder";

export type PrintStatusListener = (report: PrintStatusReport) => void;

export class PrintJobProcessor {
  constructor(
    private readonly queue: LocalQueue,
    private readonly discovery: DeviceDiscoveryService,
    private readonly printerManager: PrinterManager,
    private readonly cashDrawerManager?: CashDrawerManager,
    private readonly onStatusReport?: PrintStatusListener,
  ) {}

  async processNextPendingJob(): Promise<PrintStatusReport | null> {
    const job = this.queue.claimNextJob();
    if (!job) return null;

    const processingJob = this.queue.markProcessing(job.jobId);
    let deviceId = this.printerManager.getSelectedPrinterId() ?? "unknown";

    try {
      const devices =
        this.discovery.getCachedDevices().length > 0
          ? this.discovery.getCachedDevices()
          : await this.discovery.discoverAll(true);

      if (job.type === "OPEN_CASH_DRAWER") {
        if (!this.cashDrawerManager) {
          throw new Error("CashDrawerManager is not configured");
        }
        const parsed = JSON.parse(job.payload) as OpenCashDrawerJobPayload;
        const result = await this.cashDrawerManager.openDrawer(devices, {
          jobId: job.jobId,
          deviceId: parsed.printerId,
          authorized: parsed.authorized === true,
          actorId: parsed.actorId,
          reason: parsed.reason ?? "SALE_CASH",
          pulse: parsed.pulse,
        });
        deviceId = result.deviceId;
        if (!result.success) {
          throw new Error(result.message);
        }
      } else if (job.type === "PRINT_RECEIPT") {
        const parsed = JSON.parse(job.payload) as
          | PrintReceiptJobPayload
          | { receipt?: ReceiptPayload };
        const receipt = parsed.receipt;
        if (!receipt || !receipt.receiptNo || !Array.isArray(receipt.items)) {
          throw new Error(
            "Invalid PRINT_RECEIPT payload: missing receipt fields",
          );
        }

        const targetId =
          ("printerId" in parsed && parsed.printerId) || deviceId;
        deviceId = targetId;

        const device = devices.find((d) => d.deviceId === targetId);
        if (!device) {
          throw new Error(`Target printer not found: ${targetId}`);
        }

        const escposBytes = encodeReceiptEscPos(receipt, {
          paperWidthMm:
            receipt.paperWidthMm ??
            (device.capabilities.paperWidthsMm.includes(80) ? 80 : 58),
          supportsLogo: device.capabilities.escposLikely,
          supportsBarcode: device.capabilities.escposLikely,
          supportsQr: device.capabilities.escposLikely,
          supportsCut: device.capabilities.escposLikely,
        });

        const adapter = this.printerManager.resolveAdapter(device);
        await adapter.printRaw(escposBytes);
      } else {
        throw new Error(`Unsupported job type: ${job.type}`);
      }

      this.queue.markCompleted(job.jobId);
      const report: PrintStatusReport = {
        jobId: job.jobId,
        status: "COMPLETED",
        attempt: processingJob.attempts,
        deviceId,
        timestamp: new Date().toISOString(),
      };
      this.onStatusReport?.(report);
      return report;
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      this.queue.markFailed(job.jobId, message, false);

      const report: PrintStatusReport = {
        jobId: job.jobId,
        status: "FAILED",
        attempt: processingJob.attempts,
        deviceId,
        error: message,
        uncertainPhysicalOutcome: false,
        timestamp: new Date().toISOString(),
      };
      this.onStatusReport?.(report);
      logger.error("print-job", "Job processing failed", {
        jobId: job.jobId,
        type: job.type,
        deviceId,
        error: message,
      });
      return report;
    }
  }
}
