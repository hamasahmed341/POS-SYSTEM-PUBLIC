import "server-only";

import { z } from "zod";

export const ReceiptSnapshotSchema = z.object({
    version: z.literal(1),

    receipt: z.object({
        saleId: z.string().uuid(),
        receiptNo: z.string().min(1).max(100),
        status: z.string(),
        soldAt: z.string().datetime(),
        currency: z.string().length(3),
    }).strict(),

    store: z.object({
        name: z.string(),
        code: z.string(),
        address: z.string().nullable(),
        city: z.string().nullable(),
        phone: z.string().nullable(),
    }).strict(),

    terminal: z.object({
        name: z.string(),
        code: z.string(),
    }).strict(),

    items: z.array(z.object({
        productName: z.string(),
        sku: z.string(),
        quantity: z.string(),
        unitPrice: z.string(),
        discountAmount: z.string(),
        taxableAmount: z.string(),
        taxAuthority: z.enum(["FBR", "PRA"]).nullable(),
        taxRate: z.string().nullable(),
        taxAmount: z.string(),
        totalAmount: z.string(),
    }).strict()).min(1).max(100),

    totals: z.object({
        subtotal: z.string(),
        discountAmount: z.string(),
        taxAmount: z.string(),
        fbrTaxAmount: z.string(),
        praTaxAmount: z.string(),
        totalAmount: z.string(),
    }).strict(),

    payments: z.array(z.object({
        method: z.string(),
        amount: z.string(),
        tenderedAmount: z.string().nullable(),
        changeAmount: z.string(),
        reference: z.string().nullable(),
        paidAt: z.string().datetime(),
    }).strict()).min(1).max(10),

    notes: z.string().nullable(),
}).strict();

export type ReceiptSnapshot = z.infer<typeof ReceiptSnapshotSchema>;

type SaleForReceipt = {
    id: string;
    localReceiptNo: string;
    status: string;
    currency: string;
    soldAt: Date;
    notes: string | null;

    subtotal: { toFixed(decimalPlaces?: number): string };
    discountAmount: { toFixed(decimalPlaces?: number): string };
    taxAmount: { toFixed(decimalPlaces?: number): string };
    fbrTaxAmount: { toFixed(decimalPlaces?: number): string };
    praTaxAmount: { toFixed(decimalPlaces?: number): string };
    totalAmount: { toFixed(decimalPlaces?: number): string };

    store: {
        name: string;
        code: string;
        address: string | null;
        city: string | null;
        phone: string | null;
    };

    terminal: {
        name: string;
        code: string;
    };

    items: Array<{
        productName: string;
        sku: string;
        quantity: { toFixed(decimalPlaces?: number): string };
        unitPrice: { toFixed(decimalPlaces?: number): string };
        discountAmount: { toFixed(decimalPlaces?: number): string };
        taxableAmount: { toFixed(decimalPlaces?: number): string };
        taxAuthority: "FBR" | "PRA" | null;
        taxRate: { toFixed(decimalPlaces?: number): string } | null;
        taxAmount: { toFixed(decimalPlaces?: number): string };
        totalAmount: { toFixed(decimalPlaces?: number): string };
    }>;

    payments: Array<{
        method: string;
        amount: { toFixed(decimalPlaces?: number): string };
        tenderedAmount: { toFixed(decimalPlaces?: number): string } | null;
        changeAmount: { toFixed(decimalPlaces?: number): string };
        reference: string | null;
        paidAt: Date;
    }>;
};

export function createReceiptSnapshot(
    sale: SaleForReceipt,
): ReceiptSnapshot {
    return ReceiptSnapshotSchema.parse({
        version: 1,

        receipt: {
            saleId: sale.id,
            receiptNo: sale.localReceiptNo,
            status: sale.status,
            soldAt: sale.soldAt.toISOString(),
            currency: sale.currency,
        },

        store: {
            name: sale.store.name,
            code: sale.store.code,
            address: sale.store.address,
            city: sale.store.city,
            phone: sale.store.phone,
        },

        terminal: {
            name: sale.terminal.name,
            code: sale.terminal.code,
        },

        items: sale.items.map((item) => ({
            productName: item.productName,
            sku: item.sku,
            quantity: item.quantity.toFixed(3),
            unitPrice: item.unitPrice.toFixed(2),
            discountAmount: item.discountAmount.toFixed(2),
            taxableAmount: item.taxableAmount.toFixed(2),
            taxAuthority: item.taxAuthority,
            taxRate: item.taxRate?.toFixed(4) ?? null,
            taxAmount: item.taxAmount.toFixed(2),
            totalAmount: item.totalAmount.toFixed(2),
        })),

        totals: {
            subtotal: sale.subtotal.toFixed(2),
            discountAmount: sale.discountAmount.toFixed(2),
            taxAmount: sale.taxAmount.toFixed(2),
            fbrTaxAmount: sale.fbrTaxAmount.toFixed(2),
            praTaxAmount: sale.praTaxAmount.toFixed(2),
            totalAmount: sale.totalAmount.toFixed(2),
        },

        payments: sale.payments.map((payment) => ({
            method: payment.method,
            amount: payment.amount.toFixed(2),
            tenderedAmount: payment.tenderedAmount?.toFixed(2) ?? null,
            changeAmount: payment.changeAmount.toFixed(2),
            reference: payment.reference,
            paidAt: payment.paidAt.toISOString(),
        })),

        notes: sale.notes,
    });
}