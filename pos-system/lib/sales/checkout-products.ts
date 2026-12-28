import "server-only";

import { Prisma } from "@/lib/generated/prisma/client";
import { withTenant } from "@/lib/tenant-configs/tenant-db";

export type CheckoutProductInput = {
  productId: string;
  quantity: string;
};

export type ResolvedCheckoutProduct = {
  productId: string;
  name: string;
  sku: string;
  quantity: Prisma.Decimal;
  unitPrice: Prisma.Decimal;
  lineTotal: Prisma.Decimal;
};

export async function resolveCheckoutProducts(
  tenantId: string,
  items: CheckoutProductInput[],
): Promise<ResolvedCheckoutProduct[]> {
  return withTenant(tenantId, async (tx) => {
    const resolved: ResolvedCheckoutProduct[] = [];

    for (const item of items) {
      const quantity = new Prisma.Decimal(item.quantity);

      if (!quantity.isFinite() || quantity.lte(0)) {
        throw new Error("Product quantity must be greater than zero.");
      }

      const product = await tx.product.findFirst({
        where: {
          id: item.productId,
          tenantId,
          status: "ACTIVE",
          deletedAt: null,
        },
        select: {
          id: true,
          name: true,
          sku: true,
          trackStock: true,
          allowNegativeStock: true,
          prices: {
            where: {
              effectiveFrom: { lte: new Date() },
              OR: [{ effectiveTo: null }, { effectiveTo: { gt: new Date() } }],
            },
            orderBy: {
              effectiveFrom: "desc",
            },
            take: 1,
            select: {
              price: true,
            },
          },
        },
      });

      if (!product) {
        throw new Error(`Product ${item.productId} is unavailable.`);
      }

      const currentPrice = product.prices[0]?.price;

      if (!currentPrice || currentPrice.lte(0)) {
        throw new Error(`No valid selling price exists for ${product.name}.`);
      }

      resolved.push({
        productId: product.id,
        name: product.name,
        sku: product.sku,
        quantity,
        unitPrice: currentPrice,
        lineTotal: currentPrice.mul(quantity),
      });
    }

    return resolved;
  });
}
