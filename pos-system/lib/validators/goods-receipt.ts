
import { z } from "zod";

const positiveQuantity = z
  .string()
  .trim()
  .regex(
    /^\d{1,10}(?:\.\d{1,3})?$/,
    "Quantity must have up to 3 decimal places.",
  )
  .refine((value) => Number(value) > 0, "Quantity must be greater than zero.");

export const createGoodsReceiptSchema = z.object({
  purchaseOrderId: z.string().uuid(),
  notes: z.string().trim().max(2000).nullable().optional(),
  items: z.array(
    z.object({
      purchaseOrderItemId: z.string().uuid(),
      quantity: positiveQuantity,
    }).strict(),
  ).min(1).max(200),
}).strict().refine(
  (data) =>
    new Set(data.items.map((item) => item.purchaseOrderItemId)).size ===
    data.items.length,
  {
    message: "A purchase order item can only appear once in a receipt.",
    path: ["items"],
  },
);

export type CreateGoodsReceiptInput = z.infer<
  typeof createGoodsReceiptSchema
>;
