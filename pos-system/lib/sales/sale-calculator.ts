
import { Prisma } from "@/lib/generated/prisma/client";

export type SaleCalculationItem = {
  productId: string;
  productName: string;
  sku: string;
  quantity: Prisma.Decimal;
  unitPrice: Prisma.Decimal;
};

export function calculateSaleTotals(
  items: readonly SaleCalculationItem[],
) {
  const calculatedItems = items.map((item) => {
    const lineTotal = item.quantity
      .mul(item.unitPrice)
      .toDecimalPlaces(2);

    return {
      ...item,
      discountAmount: new Prisma.Decimal(0),
      taxAmount: new Prisma.Decimal(0),
      totalAmount: lineTotal,
    };
  });

  const subtotal = calculatedItems.reduce(
    (total, item) => total.plus(item.totalAmount),
    new Prisma.Decimal(0),
  );

  return {
    items: calculatedItems,
    subtotal,
    discountAmount: new Prisma.Decimal(0),
    taxAmount: new Prisma.Decimal(0),
    totalAmount: subtotal,
  };
}

export function moneyToString(value: Prisma.Decimal): string {
  return value.toFixed(2);
}
