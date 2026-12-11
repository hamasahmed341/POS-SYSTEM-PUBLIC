import { z } from "zod";

const terminalCodeSchema = z
  .string()
  .trim()
  .min(2, "Terminal code must contain at least 2 characters.")
  .max(30, "Terminal code cannot exceed 30 characters.")
  .regex(
    /^[A-Za-z0-9_-]+$/,
    "Terminal code can only contain letters, numbers, hyphens and underscores.",
  );

export const createTerminalSchema = z.object({
  name: z.string().trim().min(2).max(120),
  code: terminalCodeSchema,
});

export const updateTerminalSchema = z
  .object({
    name: z.string().trim().min(2).max(120).optional(),
    code: terminalCodeSchema.optional(),
    isActive: z.boolean().optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: "At least one field must be provided.",
  });
