import { StructuredLogger } from "../config/settings.js";
import { encodeReceiptToEscpos } from "./receipt-encoder.js";
import { buildFormattedReceiptLines } from "./receipt-layout.js";
function isValidReceiptPayload(receipt) {
    if (!receipt || typeof receipt !== "object")
        return false;
    const r = receipt;
    return (typeof r.receiptNo === "string" &&
        r.receiptNo.trim().length > 0 &&
        typeof r.storeName === "string" &&
        r.storeName.trim().length > 0 &&
        typeof r.date === "string" &&
        typeof r.currency === "string" &&
        Array.isArray(r.items) &&
        typeof r.subtotal === "string" &&
        typeof r.discount === "string" &&
        typeof r.tax === "string" &&
        typeof r.total === "string" &&
        typeof r.paymentMethod === "string" &&
        typeof r.paidAmount === "string");
}
export class ReceiptPrintService {
    logger;
    constructor(logDir) {
        this.logger = new StructuredLogger(logDir, "ReceiptPrintService");
    }
    resolvePaperWidth(requested, supportedWidths) {
        const preferred = requested === 58 || requested === 80 ? requested : 80;
        if (supportedWidths.includes(preferred)) {
            return preferred;
        }
        if (supportedWidths.includes(80))
            return 80;
        if (supportedWidths.includes(58))
            return 58;
        return preferred;
    }
    async executePrintJob(payload, adapter) {
        const device = adapter.device;
        const isAvailable = await adapter.checkAvailability();
        if (!isAvailable) {
            throw new Error(`Printer device "${device.deviceName}" (${device.deviceId}) is not available`);
        }
        const paperWidthMm = this.resolvePaperWidth(payload.paperWidthMm, device.capabilities.paperWidthsMm);
        if (payload.type === "TEST_PRINT") {
            const testRes = await adapter.printTestPage(`Job ${payload.jobId} test print`);
            return {
                success: testRes.success,
                jobId: payload.jobId,
                deviceId: device.deviceId,
                deviceName: device.deviceName,
                connectionType: device.connectionType,
                paperWidthMm,
                bytesWritten: 0,
                executedAt: testRes.printedAt,
                message: testRes.message,
            };
        }
        if (payload.type !== "PRINT_RECEIPT") {
            throw new Error(`Unsupported print job type "${payload.type}" for ReceiptPrintService`);
        }
        if (!isValidReceiptPayload(payload.receipt)) {
            throw new Error(`Invalid or incomplete receipt payload for job "${payload.jobId}"`);
        }
        let outputBuffer;
        if (device.capabilities.supportsEscpos) {
            outputBuffer = encodeReceiptToEscpos(payload.receipt, paperWidthMm, device.capabilities);
        }
        else {
            const formatted = buildFormattedReceiptLines(payload.receipt, paperWidthMm);
            const plainText = [
                ...formatted.headerLines,
                ...formatted.metaLines,
                ...formatted.itemLines,
                ...formatted.summaryLines,
                ...formatted.paymentLines,
                ...formatted.footerLines,
                "",
            ].join("\n");
            outputBuffer = Buffer.from(plainText, "utf8");
        }
        await adapter.sendRawBytes(outputBuffer);
        const executedAt = new Date().toISOString();
        const result = {
            success: true,
            jobId: payload.jobId,
            deviceId: device.deviceId,
            deviceName: device.deviceName,
            connectionType: device.connectionType,
            paperWidthMm,
            bytesWritten: outputBuffer.byteLength,
            executedAt,
            message: `Printed receipt ${payload.receipt.receiptNo} (${paperWidthMm}mm, ${outputBuffer.byteLength} bytes) via ${device.deviceName}`,
        };
        this.logger.info("Receipt print job executed", {
            jobId: payload.jobId,
            receiptNo: payload.receipt.receiptNo,
            deviceId: device.deviceId,
            connectionType: device.connectionType,
            paperWidthMm,
            bytesWritten: outputBuffer.byteLength,
        });
        return result;
    }
}
