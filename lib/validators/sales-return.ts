import { z } from "zod";

const decimalQuantity = z
  .string()
  .trim()
  .regex(/^\d+(?:\.\d{1,3})?$/, "Quantity supports up to 3 decimal places.")
  .refine((value) => Number(value) > 0, "Quantity must be greater than zero.");

const decimalMoney = z
  .string()
  .trim()
  .regex(/^\d+(?:\.\d{1,2})?$/, "Amount supports up to 2 decimal places.")
  .refine((value) => Number(value) > 0, "Amount must be greater than zero.");

export const returnDispositionSchema = z.enum([
  "RESTOCK",
  "DAMAGED",
  "QUARANTINE",
]);

export const createSaleReturnSchema = z
  .object({
    items: z
      .array(
        z
          .object({
            saleItemId: z.string().uuid(),
            quantity: decimalQuantity,
            disposition: returnDispositionSchema,
          })
          .strict(),
      )
      .min(1, "At least one item is required.")
      .max(100, "A return cannot contain more than 100 item lines."),
    reason: z.string().trim().max(500).optional(),
    notes: z.string().trim().max(1000).optional(),
  })
  .strict()
  .superRefine((data, context) => {
    const ids = data.items.map((item) => item.saleItemId);

    if (new Set(ids).size !== ids.length) {
      context.addIssue({
        code: "custom",
        path: ["items"],
        message: "A sale item can only appear once in a return request.",
      });
    }
  });

export const createSaleRefundSchema = z
  .object({
    method: z.enum(["CASH", "CARD", "BANK_TRANSFER", "MOBILE_WALLET", "OTHER"]),
    amount: decimalMoney,
    reference: z.string().trim().max(120).optional(),
    notes: z.string().trim().max(1000).optional(),
  })
  .strict();

export type ReturnDisposition = z.infer<typeof returnDispositionSchema>;

export type CreateSaleReturnInput = z.infer<typeof createSaleReturnSchema>;

export type CreateSaleRefundInput = z.infer<typeof createSaleRefundSchema>;
