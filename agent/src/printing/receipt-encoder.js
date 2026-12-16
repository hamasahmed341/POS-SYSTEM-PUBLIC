import { buildFormattedReceiptLines } from "./receipt-layout.js";
const ESC_INIT = Buffer.from([0x1b, 0x40]); // ESC @
const ALIGN_LEFT = Buffer.from([0x1b, 0x61, 0x00]); // ESC a 0
const ALIGN_CENTER = Buffer.from([0x1b, 0x61, 0x01]); // ESC a 1
const BOLD_ON = Buffer.from([0x1b, 0x45, 0x01]); // ESC E 1
const BOLD_OFF = Buffer.from([0x1b, 0x45, 0x00]); // ESC E 0
const FEED_AND_PARTIAL_CUT = Buffer.from([
    0x0a, 0x0a, 0x0a, 0x1d, 0x56, 0x42, 0x00,
]); // GS V 66 0
function encodeBarcodeEscpos(value) {
    const normalized = value.trim().toUpperCase();
    if (!/^[0-9A-Z\-. $/+%]{1,20}$/.test(normalized)) {
        return null;
    }
    const height = Buffer.from([0x1d, 0x68, 0x40]); // GS h 64
    const width = Buffer.from([0x1d, 0x77, 0x02]); // GS w 2
    const hri = Buffer.from([0x1d, 0x48, 0x02]); // GS H 2 (print below)
    const code39 = Buffer.concat([
        Buffer.from([0x1d, 0x6b, 0x04]), // GS k m=4 (CODE39)
        Buffer.from(normalized, "ascii"),
        Buffer.from([0x00]),
    ]);
    return Buffer.concat([ALIGN_CENTER, height, width, hri, code39, ALIGN_LEFT]);
}
function encodeQrEscpos(value) {
    const clean = value.trim();
    if (!clean || clean.length > 250) {
        return null;
    }
    const dataBytes = Buffer.from(clean, "utf8");
    const storeLen = dataBytes.length + 3;
    const pL = storeLen & 0xff;
    const pH = (storeLen >> 8) & 0xff;
    const model = Buffer.from([
        0x1d, 0x28, 0x6b, 0x04, 0x00, 0x31, 0x41, 0x32, 0x00,
    ]);
    const moduleSize = Buffer.from([
        0x1d, 0x28, 0x6b, 0x03, 0x00, 0x31, 0x43, 0x04,
    ]);
    const errorLevel = Buffer.from([
        0x1d, 0x28, 0x6b, 0x03, 0x00, 0x31, 0x45, 0x30,
    ]);
    const storeData = Buffer.concat([
        Buffer.from([0x1d, 0x28, 0x6b, pL, pH, 0x31, 0x50, 0x30]),
        dataBytes,
    ]);
    const printQr = Buffer.from([0x1d, 0x28, 0x6b, 0x03, 0x00, 0x31, 0x51, 0x30]);
    return Buffer.concat([
        ALIGN_CENTER,
        model,
        moduleSize,
        errorLevel,
        storeData,
        printQr,
        ALIGN_LEFT,
    ]);
}
export function encodeReceiptToEscpos(receipt, paperWidthMm, capabilities) {
    const layout = buildFormattedReceiptLines(receipt, paperWidthMm);
    const chunks = [ESC_INIT, ALIGN_LEFT];
    chunks.push(BOLD_ON);
    chunks.push(Buffer.from(`${layout.headerLines[0] ?? ""}\n`, "utf8"));
    chunks.push(BOLD_OFF);
    for (let i = 1; i < layout.headerLines.length; i++) {
        chunks.push(Buffer.from(`${layout.headerLines[i]}\n`, "utf8"));
    }
    for (const line of layout.metaLines) {
        chunks.push(Buffer.from(`${line}\n`, "utf8"));
    }
    for (const line of layout.itemLines) {
        chunks.push(Buffer.from(`${line}\n`, "utf8"));
    }
    for (let i = 0; i < layout.summaryLines.length; i++) {
        const line = layout.summaryLines[i] ?? "";
        if (line.startsWith("TOTAL ")) {
            chunks.push(BOLD_ON, Buffer.from(`${line}\n`, "utf8"), BOLD_OFF);
        }
        else {
            chunks.push(Buffer.from(`${line}\n`, "utf8"));
        }
    }
    for (const line of layout.paymentLines) {
        chunks.push(Buffer.from(`${line}\n`, "utf8"));
    }
    if (capabilities.supportsBarcode && receipt.barcodeValue) {
        const barcodeBuf = encodeBarcodeEscpos(receipt.barcodeValue);
        if (barcodeBuf) {
            chunks.push(Buffer.from("\n", "utf8"), barcodeBuf);
        }
    }
    if (capabilities.supportsQrCode && receipt.qrValue) {
        const qrBuf = encodeQrEscpos(receipt.qrValue);
        if (qrBuf) {
            chunks.push(Buffer.from("\n", "utf8"), qrBuf);
        }
    }
    for (const line of layout.footerLines) {
        chunks.push(Buffer.from(`${line}\n`, "utf8"));
    }
    if (capabilities.supportsPaperCut) {
        chunks.push(FEED_AND_PARTIAL_CUT);
    }
    else {
        chunks.push(Buffer.from("\n\n\n", "utf8"));
    }
    return Buffer.concat(chunks);
}
