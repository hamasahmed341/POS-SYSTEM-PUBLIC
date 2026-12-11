import { z } from "zod";

const barcodeSchema = z.string().trim().min(1).max(128);

const productStatusSchema = z.enum(["ACTIVE", "INACTIVE", "ARCHIVED"]);

export const productListQuerySchema = z.object({
  q: z.string().trim().max(120).optional(),
  categoryId: z.string().uuid().optional(),
  status: productStatusSchema.optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});

export const createProductSchema = z
  .object({
    name: z.string().trim().min(2).max(180),
    sku: z.string().trim().min(1).max(80),
    description: z.string().trim().max(2000).nullable().optional(),
    unit: z.string().trim().min(1).max(30).default("piece"),
    categoryId: z.string().uuid().nullable().optional(),
    status: productStatusSchema.default("ACTIVE"),
    trackStock: z.boolean().default(true),
    allowNegativeStock: z.boolean().default(false),
    price: z.coerce.number().finite().positive(),
    costPrice: z.coerce.number().finite().min(0).nullable().optional(),
    barcodes: z.array(barcodeSchema).max(20).default([]),
  })
  .superRefine((data, ctx) => {
    const normalized = data.barcodes.map((value) => value.toLowerCase());

    if (new Set(normalized).size !== normalized.length) {
      ctx.addIssue({
        code: "custom",
        path: ["barcodes"],
        message: "Duplicate barcodes are not allowed.",
      });
    }

    if (data.allowNegativeStock && !data.trackStock) {
      ctx.addIssue({
        code: "custom",
        path: ["allowNegativeStock"],
        message:
          "Negative stock can only be enabled when stock tracking is enabled.",
      });
    }
  });

export const updateProductSchema = z
  .object({
    name: z.string().trim().min(2).max(180).optional(),
    sku: z.string().trim().min(1).max(80).optional(),
    description: z.string().trim().max(2000).nullable().optional(),
    unit: z.string().trim().min(1).max(30).optional(),
    categoryId: z.string().uuid().nullable().optional(),
    status: productStatusSchema.optional(),
    trackStock: z.boolean().optional(),
    allowNegativeStock: z.boolean().optional(),
    price: z.coerce.number().finite().positive().optional(),
    costPrice: z.coerce.number().finite().min(0).nullable().optional(),
    addBarcodes: z.array(barcodeSchema).max(20).optional(),
    removeBarcodeIds: z.array(z.string().uuid()).max(20).optional(),
  })
  .superRefine((data, ctx) => {
    if (Object.values(data).every((value) => value === undefined)) {
      ctx.addIssue({
        code: "custom",
        message: "At least one field must be provided.",
      });
    }

    if (data.trackStock === false && data.allowNegativeStock === true) {
      ctx.addIssue({
        code: "custom",
        path: ["allowNegativeStock"],
        message:
          "Negative stock can only be enabled when stock tracking is enabled.",
      });
    }

    const normalized = (data.addBarcodes ?? []).map((value) =>
      value.toLowerCase(),
    );

    if (new Set(normalized).size !== normalized.length) {
      ctx.addIssue({
        code: "custom",
        path: ["addBarcodes"],
        message: "Duplicate barcodes are not allowed.",
      });
    }

    const removeIds = data.removeBarcodeIds ?? [];

    if (new Set(removeIds).size !== removeIds.length) {
      ctx.addIssue({
        code: "custom",
        path: ["removeBarcodeIds"],
        message: "Duplicate barcode IDs are not allowed.",
      });
    }
  });

export type CreateProductInput = z.infer<typeof createProductSchema>;
export type UpdateProductInput = z.infer<typeof updateProductSchema>;
