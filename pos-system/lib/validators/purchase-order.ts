import { z } from "zod";

const decimalQuantity = z
  .string()
  .trim()
  .regex(
    /^\d{1,10}(?:\.\d{1,3})?$/,
    "Quantity must be a positive number with up to 3 decimal places.",
  )
  .refine((value) => Number(value) > 0, "Quantity must be greater than zero.");

const decimalMoney = z
  .string()
  .trim()
  .regex(
    /^\d{1,10}(?:\.\d{1,2})?$/,
    "Amount must be a valid number with up to 2 decimal places.",
  );

const positiveMoney = decimalMoney.refine(
  (value) => Number(value) > 0,
  "Amount must be greater than zero.",
);

const purchaseOrderItemSchema = z
  .object({
    productId: z.string().uuid(),
    quantity: decimalQuantity,
    unitCost: positiveMoney,
    notes: z.string().trim().max(1000).nullable().optional(),
  })
  .strict();

const uniqueProducts = <T extends { productId: string }>(items: T[]) =>
  new Set(items.map((item) => item.productId)).size === items.length;

export const createPurchaseOrderSchema = z
  .object({
    supplierId: z.string().uuid(),
    storeId: z.string().uuid(),
    expectedAt: z.string().datetime({ offset: true }).nullable().optional(),
    discountAmount: decimalMoney.default("0"),
    notes: z.string().trim().max(2000).nullable().optional(),
    items: z.array(purchaseOrderItemSchema).min(1).max(200),
  })
  .strict()
  .refine((data) => uniqueProducts(data.items), {
    message: "A product can only appear once in a purchase order.",
    path: ["items"],
  });

export const updatePurchaseOrderSchema = z
  .object({
    expectedAt: z.string().datetime({ offset: true }).nullable().optional(),
    discountAmount: decimalMoney.optional(),
    notes: z.string().trim().max(2000).nullable().optional(),
    items: z.array(purchaseOrderItemSchema).min(1).max(200).optional(),
  })
  .strict()
  .refine((data) => Object.keys(data).length > 0, {
    message: "At least one field must be provided.",
  })
  .refine((data) => !data.items || uniqueProducts(data.items), {
    message: "A product can only appear once in a purchase order.",
    path: ["items"],
  });

export type CreatePurchaseOrderInput = z.infer<
  typeof createPurchaseOrderSchema
>;
export type UpdatePurchaseOrderInput = z.infer<
  typeof updatePurchaseOrderSchema
>;
