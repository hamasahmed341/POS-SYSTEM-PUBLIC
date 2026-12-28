import "server-only";

import { Prisma } from "@/lib/generated/prisma/client";

const ZERO = new Prisma.Decimal(0);
const ONE_HUNDRED = new Prisma.Decimal(100);

type DecimalInput = string | number | Prisma.Decimal;

export type TaxRateSnapshot = {
  rate: Prisma.Decimal;
  authority: "FBR" | "PRA" | null;
  isInclusive: boolean;
  isActive: boolean;
  effectiveFrom: Date;
  effectiveTo: Date | null;
};

export type SaleLineTaxInput = {
  quantity: DecimalInput;
  unitPrice: DecimalInput;
  discountAmount?: DecimalInput;
  taxRate?: TaxRateSnapshot | null;
};

export type CalculatedSaleLine = {
  quantity: Prisma.Decimal;
  unitPrice: Prisma.Decimal;
  grossAmount: Prisma.Decimal;
  discountAmount: Prisma.Decimal;
  taxableAmount: Prisma.Decimal;
  taxAuthority: "FBR" | "PRA" | null;
  taxRate: Prisma.Decimal | null;
  taxAmount: Prisma.Decimal;
  totalAmount: Prisma.Decimal;
};

export type CalculatedSaleTotals = {
  subtotal: Prisma.Decimal;
  discountAmount: Prisma.Decimal;
  taxableAmount: Prisma.Decimal;
  taxAmount: Prisma.Decimal;
  fbrTaxAmount: Prisma.Decimal;
  praTaxAmount: Prisma.Decimal;
  totalAmount: Prisma.Decimal;
};

function money(value: DecimalInput): Prisma.Decimal {
  return new Prisma.Decimal(value).toDecimalPlaces(
    2,
    Prisma.Decimal.ROUND_HALF_UP,
  );
}

function assertNonNegative(
  value: Prisma.Decimal,
  fieldName: string,
): void {
  if (value.isNegative()) {
    throw new Error(`${fieldName} cannot be negative.`);
  }
}

function assertValidTaxRate(
  taxRate: TaxRateSnapshot,
  now: Date,
): void {
  if (!taxRate.isActive) {
    throw new Error("The assigned tax rate is inactive.");
  }

  if (taxRate.rate.isNegative()) {
    throw new Error("Tax rate cannot be negative.");
  }

  if (taxRate.effectiveFrom.getTime() > now.getTime()) {
    throw new Error("The assigned tax rate is not effective yet.");
  }

  if (
    taxRate.effectiveTo &&
    taxRate.effectiveTo.getTime() <= now.getTime()
  ) {
    throw new Error("The assigned tax rate has expired.");
  }
}

export function calculateSaleLine(
  input: SaleLineTaxInput,
  now: Date = new Date(),
): CalculatedSaleLine {
  const quantity = new Prisma.Decimal(input.quantity);
  const unitPrice = money(input.unitPrice);
  const discountAmount = money(input.discountAmount ?? ZERO);

  if (!quantity.isFinite() || quantity.lte(ZERO)) {
    throw new Error("Quantity must be greater than zero.");
  }

  if (!unitPrice.isFinite()) {
    throw new Error("Unit price must be a valid number.");
  }

  assertNonNegative(unitPrice, "Unit price");
  assertNonNegative(discountAmount, "Discount amount");

  const grossAmount = money(quantity.mul(unitPrice));

  if (discountAmount.gt(grossAmount)) {
    throw new Error("Discount cannot exceed the line gross amount.");
  }

  const amountAfterDiscount = money(
    grossAmount.minus(discountAmount),
  );

  const taxRate = input.taxRate ?? null;

  if (!taxRate) {
    return {
      quantity,
      unitPrice,
      grossAmount,
      discountAmount,
      taxableAmount: amountAfterDiscount,
      taxAuthority: null,
      taxRate: null,
      taxAmount: ZERO,
      totalAmount: amountAfterDiscount,
    };
  }

  assertValidTaxRate(taxRate, now);

  const rate = new Prisma.Decimal(taxRate.rate);

  if (rate.isZero()) {
    return {
      quantity,
      unitPrice,
      grossAmount,
      discountAmount,
      taxableAmount: amountAfterDiscount,
      taxAuthority: taxRate.authority,
      taxRate: rate,
      taxAmount: ZERO,
      totalAmount: amountAfterDiscount,
    };
  }

  let taxableAmount: Prisma.Decimal;
  let taxAmount: Prisma.Decimal;
  let totalAmount: Prisma.Decimal;

  if (taxRate.isInclusive) {
    // The configured price already includes tax.
    taxAmount = money(
      amountAfterDiscount.mul(rate).div(ONE_HUNDRED.plus(rate)),
    );

    taxableAmount = money(amountAfterDiscount.minus(taxAmount));
    totalAmount = amountAfterDiscount;
  } else {
    // Tax is added on top of the configured price.
    taxableAmount = amountAfterDiscount;
    taxAmount = money(taxableAmount.mul(rate).div(ONE_HUNDRED));
    totalAmount = money(taxableAmount.plus(taxAmount));
  }

  return {
    quantity,
    unitPrice,
    grossAmount,
    discountAmount,
    taxableAmount,
    taxAuthority: taxRate.authority,
    taxRate: rate,
    taxAmount,
    totalAmount,
  };
}

export function calculateSaleTotals(
  lines: readonly CalculatedSaleLine[],
): CalculatedSaleTotals {
  const totals = lines.reduce(
    (result, line) => {
      result.subtotal = result.subtotal.plus(line.grossAmount);

      result.discountAmount = result.discountAmount.plus(
        line.discountAmount,
      );

      result.taxableAmount = result.taxableAmount.plus(
        line.taxableAmount,
      );

      result.taxAmount = result.taxAmount.plus(line.taxAmount);
      result.totalAmount = result.totalAmount.plus(line.totalAmount);

      if (line.taxAuthority === "FBR") {
        result.fbrTaxAmount = result.fbrTaxAmount.plus(line.taxAmount);
      }

      if (line.taxAuthority === "PRA") {
        result.praTaxAmount = result.praTaxAmount.plus(line.taxAmount);
      }

      return result;
    },
    {
      subtotal: ZERO,
      discountAmount: ZERO,
      taxableAmount: ZERO,
      taxAmount: ZERO,
      fbrTaxAmount: ZERO,
      praTaxAmount: ZERO,
      totalAmount: ZERO,
    },
  );

  return {
    subtotal: money(totals.subtotal),
    discountAmount: money(totals.discountAmount),
    taxableAmount: money(totals.taxableAmount),
    taxAmount: money(totals.taxAmount),
    fbrTaxAmount: money(totals.fbrTaxAmount),
    praTaxAmount: money(totals.praTaxAmount),
    totalAmount: money(totals.totalAmount),
  };
}