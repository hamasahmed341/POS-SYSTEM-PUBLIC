
import { z } from "zod";

export const shiftCloseSchema = z
  .object({
    closingCash: z
      .string()
      .trim()
      .regex(
        /^\d{1,10}(?:\.\d{1,2})?$/,
        "Closing cash must be a valid amount with up to 2 decimal places.",
      ),
  })
  .strict();

export type ShiftCloseInput = z.infer<typeof shiftCloseSchema>;
