
import { z } from "zod";

const uuidSchema = z.string().uuid();

const saleItemSchema = z.object({
  productId: uuidSchema,
  quantity: z.coerce
    .number()
    .finite()
    .positive()
    .max(1_000_000)
    .refine(
      (value) => Number.isInteger(value * 1000),
      "Quantity supports a maximum of 3 decimal places.",
    ),
});

const paymentSchema = z.object({
  method: z.enum([
    "CASH",
    "CARD",
    "BANK_TRANSFER",
    "MOBILE_WALLET",
    "OTHER",
  ]),
  amount: z.coerce
    .number()
    .finite()
    .positive()
    .max(1_000_000_000)
    .refine(
      (value) => Number.isInteger(value * 100),
      "Payment amount supports a maximum of 2 decimal places.",
    ),
  reference: z.string().trim().max(160).optional(),
});

export const createSaleSchema = z.object({
  storeId: uuidSchema,
  terminalId: uuidSchema,
  shiftId: uuidSchema,
  localReceiptNo: z.string().trim().min(1).max(100),
  idempotencyKey: z.string().trim().min(16).max(160),
  currency: z.string().trim().length(3).default("PKR"),
  notes: z.string().trim().max(1000).optional(),
  items: z.array(saleItemSchema).min(1).max(100),
  payments: z.array(paymentSchema).min(1).max(10),
}).superRefine((data, ctx) => {
  const productIds = data.items.map((item) => item.productId);

  if (new Set(productIds).size !== productIds.length) {
    ctx.addIssue({
      code: "custom",
      path: ["items"],
      message: "Each product must appear only once. Combine its quantities.",
    });
  }

  const paymentTotal = data.payments.reduce(
    (total, payment) => total + Math.round(payment.amount * 100),
    0,
  );

  if (!Number.isSafeInteger(paymentTotal)) {
    ctx.addIssue({
      code: "custom",
      path: ["payments"],
      message: "Payment total is too large.",
    });
  }
});

export type CreateSaleInput = z.infer<typeof createSaleSchema>;
