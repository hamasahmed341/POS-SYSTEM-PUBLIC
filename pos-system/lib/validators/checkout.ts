import { z } from "zod";

const decimalQuantity = z
  .string()
  .trim()
  .regex(
    /^\d+(?:\.\d{1,3})?$/,
    "Quantity must be a positive decimal with up to 3 decimal places.",
  )
  .refine((value) => Number(value) > 0, "Quantity must be greater than zero.");

const decimalMoney = z
  .string()
  .trim()
  .regex(
    /^\d+(?:\.\d{1,2})?$/,
    "Amount must be a valid monetary value with up to 2 decimal places.",
  );

export const checkoutSchema = z
  .object({
    storeId: z.string().uuid(),
    terminalId: z.string().uuid(),
    shiftId: z.string().uuid().optional(),

    idempotencyKey: z.string().trim().min(16).max(120),

    items: z
      .array(
        z
          .object({
            productId: z.string().uuid(),
            quantity: decimalQuantity,
          })
          .strict(),
      )
      .min(1, "At least one sale item is required.")
      .max(100, "A sale cannot contain more than 100 item lines."),

    payment: z
      .object({
        method: z.enum([
          "CASH",
          "CARD",
          "BANK_TRANSFER",
          "MOBILE_WALLET",
          "OTHER",
        ]),
        tenderedAmount: decimalMoney.optional(),
        reference: z.string().trim().max(120).optional(),
      })
      .strict(),

    notes: z.string().trim().max(1000).optional(),
  })
  .strict()
  .superRefine((data, context) => {
    if (
      data.payment.method === "CASH" &&
      data.payment.tenderedAmount === undefined
    ) {
      context.addIssue({
        code: "custom",
        path: ["payment", "tenderedAmount"],
        message: "Cash received is required for cash payments.",
      });
    }

    if (
      data.payment.method !== "CASH" &&
      data.payment.tenderedAmount !== undefined
    ) {
      context.addIssue({
        code: "custom",
        path: ["payment", "tenderedAmount"],
        message: "Tendered cash is only accepted for cash payments.",
      });
    }
  });

export type CheckoutInput = z.infer<typeof checkoutSchema>;
