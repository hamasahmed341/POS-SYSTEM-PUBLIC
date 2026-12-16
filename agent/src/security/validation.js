import { ALLOWED_JOB_TYPES, MAX_JOB_PAYLOAD_BYTES, } from "../shared/constants.js";
export function isAllowedJobType(value) {
    return (typeof value === "string" &&
        ALLOWED_JOB_TYPES.includes(value));
}
export function validateRawPayloadSize(rawBody, maxBytes = MAX_JOB_PAYLOAD_BYTES) {
    const byteLength = typeof rawBody === "string"
        ? Buffer.byteLength(rawBody, "utf8")
        : rawBody.byteLength;
    if (byteLength === 0) {
        return { ok: false, error: "Request body cannot be empty" };
    }
    if (byteLength > maxBytes) {
        return {
            ok: false,
            error: `Payload exceeds maximum allowed size of ${maxBytes} bytes (${byteLength} bytes)`,
        };
    }
    return {
        ok: true,
        value: typeof rawBody === "string" ? rawBody : rawBody.toString("utf8"),
    };
}
export function validateJobPayload(input) {
    if (typeof input !== "object" || input === null || Array.isArray(input)) {
        return { ok: false, error: "Job payload must be a JSON object" };
    }
    const obj = input;
    const jobId = typeof obj.jobId === "string" ? obj.jobId.trim() : "";
    if (!jobId || jobId.length > 128 || !/^[a-zA-Z0-9._:-]+$/.test(jobId)) {
        return { ok: false, error: "Invalid or missing jobId" };
    }
    if (!isAllowedJobType(obj.type)) {
        return {
            ok: false,
            error: `Unsupported or disallowed job type: ${String(obj.type)}`,
        };
    }
    if (obj.type === "PRINT_RECEIPT") {
        if (typeof obj.receipt !== "object" ||
            obj.receipt === null ||
            Array.isArray(obj.receipt)) {
            return { ok: false, error: "PRINT_RECEIPT requires a receipt object" };
        }
        const receipt = obj.receipt;
        if (typeof receipt.receiptNo !== "string" || !receipt.receiptNo.trim()) {
            return { ok: false, error: "Receipt requires a valid receiptNo" };
        }
        if (typeof receipt.storeName !== "string" || !receipt.storeName.trim()) {
            return { ok: false, error: "Receipt requires a valid storeName" };
        }
        if (!Array.isArray(receipt.items) ||
            receipt.items.length === 0 ||
            receipt.items.length > 500) {
            return {
                ok: false,
                error: "Receipt requires between 1 and 500 line items",
            };
        }
        if (typeof receipt.total !== "string" || !receipt.total.trim()) {
            return { ok: false, error: "Receipt requires a total value" };
        }
    }
    if (obj.paperWidthMm !== undefined &&
        obj.paperWidthMm !== 58 &&
        obj.paperWidthMm !== 80) {
        return { ok: false, error: "paperWidthMm must be 58 or 80" };
    }
    const normalized = {
        ...obj,
        jobId,
        type: obj.type,
        createdAt: typeof obj.createdAt === "string"
            ? obj.createdAt
            : new Date().toISOString(),
    };
    return { ok: true, value: normalized };
}
export function isOriginAllowed(originHeader, allowedOrigins) {
    if (!originHeader || !originHeader.trim()) {
        return false;
    }
    const normalized = originHeader.trim();
    return allowedOrigins.includes(normalized);
}
