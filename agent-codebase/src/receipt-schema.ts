import { z } from "zod";

const decimalString = z.string().regex(
    /^-?\d+(?:\.\d+)?$/,
    "Expected a decimal value represented as a string."
);

const nullableDecimalString = decimalString.nullable();

export const ReceiptSnapshotSchema = z.object({
    version: z.literal(1),

    receipt: z.object({
        saleId: z.string().uuid(),
        receiptNo: z.string().min(1).max(100),
        status: z.string().min(1).max(50),
        soldAt: z.string().min(1).max(100),
        currency: z.string().min(1).max(10)
    }).strict(),

    store: z.object({
        name: z.string().max(200),
        code: z.string().max(100).nullable().optional(),
        address: z.string().max(500).nullable().optional(),
        city: z.string().max(150).nullable().optional(),
        phone: z.string().max(100).nullable().optional()
    }).strict(),

    terminal: z.object({
        name: z.string().max(200),
        code: z.string().max(100).nullable().optional()
    }).strict(),

    items: z.array(
        z.object({
            productName: z.string().min(1).max(300),
            sku: z.string().max(150).nullable().optional(),
            quantity: decimalString,
            unitPrice: decimalString,
            discountAmount: decimalString,
            taxableAmount: decimalString,
            taxAuthority: z.enum(["FBR", "PRA"]).nullable(),
            taxRate: nullableDecimalString,
            taxAmount: decimalString,
            totalAmount: decimalString
        }).strict()
    ).max(500),

    totals: z.object({
        subtotal: decimalString,
        discountAmount: decimalString,
        taxAmount: decimalString,
        fbrTaxAmount: decimalString,
        praTaxAmount: decimalString,
        totalAmount: decimalString
    }).strict(),

    payments: z.array(
        z.object({
            method: z.string().min(1).max(80),
            amount: decimalString,
            tenderedAmount: nullableDecimalString,
            changeAmount: decimalString,
            reference: z.string().max(200).nullable().optional(),
            paidAt: z.string().min(1).max(100)
        }).strict()
    ).max(50),

    notes: z.string().max(2000).nullable().optional(),

    // Optional extension for a future backend snapshot.
    // Phase 1 currently does not populate this field.
    fiscal: z.object({
        number: z.string().max(200).nullable().optional(),
        qrCode: z.string().max(2000).nullable().optional()
    }).strict().optional()
}).strict();

export type ReceiptSnapshot = z.infer<
    typeof ReceiptSnapshotSchema
>;

export function validateReceiptSnapshot(
    payload: unknown
): ReceiptSnapshot {
    return ReceiptSnapshotSchema.parse(payload);
}