import { z } from "zod";

const cashAmountSchema = z.coerce
  .number()
  .finite()
  .min(0, "Cash amount cannot be negative.")
  .max(999999999.99, "Cash amount is too large.")
  .refine(
    (value) => Number.isInteger(value * 100),
    "Cash amount can have at most 2 decimal places.",
  );

export const openShiftSchema = z.object({
  storeId: z.string().uuid(),
  terminalId: z.string().uuid(),
  openingCash: cashAmountSchema,
});

export const closeShiftSchema = z.object({
  closingCash: cashAmountSchema,
  notes: z.string().trim().max(1000).optional(),
});

export type OpenShiftInput = z.infer<typeof openShiftSchema>;
export type CloseShiftInput = z.infer<typeof closeShiftSchema>;
