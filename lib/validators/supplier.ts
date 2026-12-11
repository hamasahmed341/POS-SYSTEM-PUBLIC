
import { z } from "zod";

const optionalText = (maxLength: number) =>
  z.string().trim().max(maxLength).nullable().optional();

export const createSupplierSchema = z
  .object({
    name: z.string().trim().min(2).max(150),

    code: z
      .string()
      .trim()
      .min(1)
      .max(40)
      .nullable()
      .optional(),

    contactPerson: optionalText(120),

    email: z
      .string()
      .trim()
      .email()
      .max(255)
      .nullable()
      .optional(),

    phone: optionalText(30),
    address: optionalText(500),
    city: optionalText(100),
    taxRegistrationNo: optionalText(100),
    notes: optionalText(2000),

    isActive: z.boolean().optional(),
  })
  .strict();

export const updateSupplierSchema = createSupplierSchema
  .partial()
  .refine((data) => Object.keys(data).length > 0, {
    message: "At least one field must be provided.",
  });

export type CreateSupplierInput = z.infer<
  typeof createSupplierSchema
>;

export type UpdateSupplierInput = z.infer<
  typeof updateSupplierSchema
>;
