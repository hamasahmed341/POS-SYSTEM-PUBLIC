
import { z } from "zod";

const quantitySchema = z.coerce
  .number()
  .finite()
  .positive()
  .max(1_000_000_000);

export const inventoryListQuerySchema = z.object({
  storeId: z.string().uuid(),
  productId: z.string().uuid().optional(),
  q: z.string().trim().max(120).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});

export const inventoryAdjustmentSchema = z.object({
  storeId: z.string().uuid(),
  productId: z.string().uuid(),
  direction: z.enum(["INCREASE", "DECREASE"]),
  quantity: quantitySchema,
  unitCost: z.coerce.number().finite().min(0).optional(),
  reference: z.string().trim().max(120).optional(),
  notes: z.string().trim().max(1000).optional(),
});

export const inventoryTransferSchema = z
  .object({
    sourceStoreId: z.string().uuid(),
    destinationStoreId: z.string().uuid(),
    productId: z.string().uuid(),
    quantity: quantitySchema,
    notes: z.string().trim().max(1000).optional(),
    reference: z.string().trim().max(120).optional(),
  })
  .refine(
    (data) => data.sourceStoreId !== data.destinationStoreId,
    {
      message: "Source and destination stores must be different.",
      path: ["destinationStoreId"],
    },
  );

export type InventoryListQuery = z.infer<
  typeof inventoryListQuerySchema
>;

export type InventoryAdjustmentInput = z.infer<
  typeof inventoryAdjustmentSchema
>;

export type InventoryTransferInput = z.infer<
  typeof inventoryTransferSchema
>;
