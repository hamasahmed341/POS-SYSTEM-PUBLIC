import { ReceiptLogoRaster, ReceiptPayload } from "../shared/types";

export interface ReceiptEncodeOptions {
  paperWidthMm?: 58 | 80;
  supportsLogo?: boolean;
  supportsBarcode?: boolean;
  supportsQr?: boolean;
  supportsCut?: boolean;
}

const ESC = 0x1b;
const GS = 0x1d;

function colsForWidth(widthMm: 58 | 80): number {
  return widthMm === 58 ? 32 : 48;
}

function padLine(left: string, right: string, totalCols: number): string {
  const cleanLeft = left.trim();
  const cleanRight = right.trim();
  const maxLeft = Math.max(1, totalCols - cleanRight.length - 1);
  const clippedLeft =
    cleanLeft.length > maxLeft ? cleanLeft.slice(0, maxLeft) : cleanLeft;
  const spaces = Math.max(1, totalCols - clippedLeft.length - cleanRight.length);
  return `${clippedLeft}${" ".repeat(spaces)}${cleanRight}`;
}

function encodeRasterLogo(logo: ReceiptLogoRaster): Buffer {
  const raw = Buffer.from(logo.dataBase64, "base64");
  const expected = logo.widthBytes * logo.heightDots;
  if (raw.length === 0 || raw.length !== expected) {
    return Buffer.alloc(0);
  }
  const xL = logo.widthBytes & 0xff;
  const xH = (logo.widthBytes >> 8) & 0xff;
  const yL = logo.heightDots & 0xff;
  const yH = (logo.heightDots >> 8) & 0xff;
  const header = Buffer.from([GS, 0x76, 0x30, 0x00, xL, xH, yL, yH]);
  return Buffer.concat([header, raw, Buffer.from("\n", "ascii")]);
}

function encodeCode128Barcode(value: string): Buffer {
  const safe = value.replace(/[^\x20-\x7e]/g, "").slice(0, 32);
  if (!safe) return Buffer.alloc(0);
  const data = Buffer.from(`{B${safe}`, "ascii");
  return Buffer.concat([
    Buffer.from([GS, 0x68, 60, GS, 0x77, 2, GS, 0x48, 2]),
    Buffer.from([GS, 0x6b, 73, data.length]),
    data,
    Buffer.from("\n", "ascii"),
  ]);
}

function encodeQrCode(value: string): Buffer {
  const data = Buffer.from(value, "utf8");
  if (data.length === 0 || data.length > 700) return Buffer.alloc(0);
  const storeLen = data.length + 3;
  const pL = storeLen & 0xff;
  const pH = (storeLen >> 8) & 0xff;

  return Buffer.concat([
    Buffer.from([GS, 0x28, 0x6b, 4, 0, 0x31, 0x41, 50, 0]),
    Buffer.from([GS, 0x28, 0x6b, 3, 0, 0x31, 0x43, 6]),
    Buffer.from([GS, 0x28, 0x6b, 3, 0, 0x31, 0x45, 49]),
    Buffer.from([GS, 0x28, 0x6b, pL, pH, 0x31, 0x50, 0x30]),
    data,
    Buffer.from([GS, 0x28, 0x6b, 3, 0, 0x31, 0x51, 0x30]),
    Buffer.from("\n", "ascii"),
  ]);
}

export function encodeReceiptEscPos(
  receipt: ReceiptPayload,
  opts: ReceiptEncodeOptions = {}
): Buffer {
  const paperWidthMm: 58 | 80 = opts.paperWidthMm ?? receipt.paperWidthMm ?? 80;
  const cols = colsForWidth(paperWidthMm);
  const divider = "-".repeat(cols);

  const chunks: Buffer[] = [];
  const pushBytes = (...bytes: number[]) => chunks.push(Buffer.from(bytes));
  const pushText = (text: string) => chunks.push(Buffer.from(`${text}\n`, "utf8"));

  pushBytes(ESC, 0x40);
  pushBytes(ESC, 0x61, 0x01);

  if (opts.supportsLogo !== false && receipt.logoRaster) {
    const logoBuf = encodeRasterLogo(receipt.logoRaster);
    if (logoBuf.length > 0) chunks.push(logoBuf);
  }

  pushBytes(ESC, 0x45, 0x01, GS, 0x21, 0x11);
  pushText(receipt.storeName);
  pushBytes(GS, 0x21, 0x00, ESC, 0x45, 0x00);

  if (receipt.storeAddress) pushText(receipt.storeAddress);
  if (receipt.storePhone) pushText(`Tel: ${receipt.storePhone}`);

  // Conditional NTN / STRN in header when FBR or PRA is active
  const fiscal = receipt.fiscal;
  const hasFiscal = Boolean(fiscal && fiscal.authority !== "NONE");
  if (hasFiscal && fiscal?.ntn) pushText(`NTN: ${fiscal.ntn}`);
  if (hasFiscal && fiscal?.strn) pushText(`STRN: ${fiscal.strn}`);

  pushBytes(ESC, 0x61, 0x00);
  pushText(divider);
  pushText(padLine("Receipt:", receipt.receiptNo, cols));
  pushText(padLine("Date:", new Date(receipt.date).toLocaleString("en-PK"), cols));
  if (receipt.cashierName) {
    pushText(padLine("Cashier:", receipt.cashierName, cols));
  }
  pushText(divider);

  for (const item of receipt.items) {
    pushText(item.name.slice(0, cols));
    const qtyPrice = `  ${item.quantity} x ${item.unitPrice}`;
    const lineTotal = `${receipt.currency} ${item.total}`;
    pushText(padLine(qtyPrice, lineTotal, cols));
  }

  pushText(divider);
  pushText(padLine("Subtotal", `${receipt.currency} ${receipt.subtotal}`, cols));
  if (Number(receipt.discount) > 0) {
    pushText(padLine("Discount", `-${receipt.currency} ${receipt.discount}`, cols));
  }
  if (Number(receipt.tax) > 0) {
    pushText(padLine("Tax / GST", `${receipt.currency} ${receipt.tax}`, cols));
  }

  pushBytes(ESC, 0x45, 0x01);
  pushText(padLine("TOTAL", `${receipt.currency} ${receipt.total}`, cols));
  pushBytes(ESC, 0x45, 0x00);

  pushText(divider);
  pushText(padLine(`Paid (${receipt.paymentMethod})`, `${receipt.currency} ${receipt.paidAmount}`, cols));
  if (receipt.changeAmount && Number(receipt.changeAmount) > 0) {
    pushText(padLine("Change", `${receipt.currency} ${receipt.changeAmount}`, cols));
  }

  // Conditional FBR / PRA Fiscal Block
  if (hasFiscal && fiscal) {
    pushText(divider);
    pushBytes(ESC, 0x61, 0x01, ESC, 0x45, 0x01);
    pushText(`${fiscal.authority} FISCAL INVOICE`);
    pushBytes(ESC, 0x45, 0x00, ESC, 0x61, 0x00);
    if (fiscal.posId) {
      pushText(padLine(`${fiscal.authority} POSID:`, fiscal.posId, cols));
    }
    if (fiscal.fiscalInvoiceNo) {
      pushText(padLine(`${fiscal.authority} Inv #:`, fiscal.fiscalInvoiceNo, cols));
    }
  }

  pushBytes(ESC, 0x61, 0x01);
  pushText("");

  if (opts.supportsBarcode !== false && receipt.barcodeValue) {
    const bc = encodeCode128Barcode(receipt.barcodeValue);
    if (bc.length > 0) chunks.push(bc);
  }

  const shouldPrintQr =
    opts.supportsQr !== false &&
    Boolean(receipt.qrValue) &&
    (!fiscal || fiscal.authority === "NONE" || fiscal.includeQr !== false);

  if (shouldPrintQr && receipt.qrValue) {
    const qr = encodeQrCode(receipt.qrValue);
    if (qr.length > 0) chunks.push(qr);
  }

  if (receipt.footer) {
    pushText(receipt.footer);
  }

  pushText("\n\n");

  if (opts.supportsCut !== false) {
    pushBytes(GS, 0x56, 0x42, 0x00);
  }

  return Buffer.concat(chunks);
}