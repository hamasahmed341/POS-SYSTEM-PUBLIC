import * as assert from "node:assert/strict";
import { describe, it } from "node:test";
import { SqliteDatabase } from "../../src/database/sqlite";
import { DeviceDiscoveryService } from "../../src/devices/discovery";
import { PrinterManager } from "../../src/devices/printer";
import { PrintJobProcessor } from "../../src/printing/print-job";
import { encodeReceiptEscPos } from "../../src/printing/receipt-encoder";
import { LocalQueue } from "../../src/queue/local-queue";
import { PrintStatusReport, ReceiptPayload } from "../../src/shared/types";

const SAMPLE_RECEIPT: ReceiptPayload = {
  receiptNo: "POS-2026-00001",
  storeName: "Islamabad Superstore",
  storeAddress: "G-7 Markaz, Islamabad",
  date: "2026-12-14T10:00:00.000Z",
  currency: "PKR",
  items: [
    {
      name: "Basmati Rice 5kg",
      quantity: "2",
      unitPrice: "1500.00",
      total: "3000.00",
    },
    {
      name: "Cooking Oil 1L",
      quantity: "1",
      unitPrice: "550.00",
      total: "550.00",
    },
  ],
  subtotal: "3550.00",
  discount: "50.00",
  tax: "0.00",
  total: "3500.00",
  paymentMethod: "CASH",
  paidAmount: "4000.00",
  changeAmount: "500.00",
  footer: "Thank you for shopping!",
  barcodeValue: "POS202600001",
  qrValue: "https://fbr.gov.pk/verify/POS-2026-00001",
};

describe("ReceiptEncoder & PrintJobProcessor", () => {
  it("encodes 58mm and 80mm ESC/POS receipts with init, QR, barcode, and cut", () => {
    const buf58 = encodeReceiptEscPos(SAMPLE_RECEIPT, { paperWidthMm: 58 });
    const buf80 = encodeReceiptEscPos(SAMPLE_RECEIPT, { paperWidthMm: 80 });

    assert.equal(buf58[0], 0x1b);
    assert.equal(buf58[1], 0x40);
    assert.equal(buf80[0], 0x1b);
    assert.equal(buf80[1], 0x40);

    assert.deepEqual(buf80.subarray(-4), Buffer.from([0x1d, 0x56, 0x42, 0x00]));
    assert.ok(buf80.toString("utf8").includes("Islamabad Superstore"));
    assert.ok(buf80.toString("utf8").includes("POS-2026-00001"));
  });

  it("processes a queued PRINT_RECEIPT job and emits COMPLETED status report", async () => {
    const db = new SqliteDatabase(":memory:");
    const queue = new LocalQueue(db.db);
    const discovery = new DeviceDiscoveryService(db.db);
    const printerManager = new PrinterManager(db.db);

    await discovery.discoverAll(true);

    const reports: PrintStatusReport[] = [];
    const processor = new PrintJobProcessor(
      queue,
      discovery,
      printerManager,
      undefined,
      (r) => reports.push(r),
    );

    queue.enqueue({
      jobId: "job-receipt-1",
      terminalId: "term-1",
      type: "PRINT_RECEIPT",
      payload: { receipt: SAMPLE_RECEIPT },
    });

    const result = await processor.processNextPendingJob();
    assert.ok(result);
    assert.equal(result.status, "COMPLETED");
    assert.equal(reports.length, 1);
    assert.equal(queue.getJobById("job-receipt-1")?.status, "COMPLETED");
    db.close();
  });
});
