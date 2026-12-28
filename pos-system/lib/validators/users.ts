import { z } from "zod";

const userStatusSchema = z.enum(["ACTIVE", "INACTIVE", "LOCKED"]);

export const userListQuerySchema = z.object({
  q: z.string().trim().max(120).optional(),
  roleId: z.string().uuid().optional(),
  status: userStatusSchema.optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});

export const createUserSchema = z.object({
  name: z.string().trim().min(2).max(120),
  email: z
    .string()
    .trim()
    .email()
    .max(255)
    .transform((value) => value.toLowerCase()),
  password: z.string().min(12).max(128).optional(),
  phone: z.string().trim().max(30).nullable().optional(),
  roleId: z.string().uuid(),
  storeIds: z.array(z.string().uuid()).min(1).max(100),
});

export const updateUserSchema = z
  .object({
    name: z.string().trim().min(2).max(120).optional(),
    phone: z.string().trim().max(30).nullable().optional(),
    status: userStatusSchema.optional(),
    roleId: z.string().uuid().optional(),
    storeIds: z.array(z.string().uuid()).min(1).max(100).optional(),
  })
  .refine((data) => Object.values(data).some((value) => value !== undefined), {
    message: "At least one field must be provided.",
  });

export type UserListQuery = z.infer<typeof userListQuerySchema>;
export type CreateUserInput = z.infer<typeof createUserSchema>;
export type UpdateUserInput = z.infer<typeof updateUserSchema>;
