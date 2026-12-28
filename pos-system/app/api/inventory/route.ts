
import { NextRequest, NextResponse } from "next/server";
import { Prisma } from "@/lib/generated/prisma/client";

import { handlePosRouteError, validationErrorResponse } from "@/lib/api/pos-route-errors";
import { requireStorePermission } from "@/lib/auth/authorization";
import { withTenant } from "@/lib/tenant-configs/tenant-db";
import { calculateStock, formatStock } from "@/lib/inventory/calculator";
import { inventoryListQuerySchema } from "@/lib/validators/inventory";

export async function GET(request: NextRequest) {
  const params = Object.fromEntries(
    request.nextUrl.searchParams.entries(),
  );
  try {

    const parsed = inventoryListQuerySchema.safeParse(params);

    if (!parsed.success) {
      return validationErrorResponse(parsed.error.issues);
    }

    const {
      storeId,
      productId,
      q,
      page,
      pageSize,
    } = parsed.data;

    const { context, store } = await requireStorePermission(
      "inventory.read",
      storeId,
    );

    const where = {
      tenantId: context.tenantId,
      trackStock: true,
      deletedAt: null,
      ...(productId ? { id: productId } : {}),
      ...(q
        ? {
            OR: [
              {
                name: {
                  contains: q,
                  mode: "insensitive" as const,
                },
              },
              {
                sku: {
                  contains: q,
                  mode: "insensitive" as const,
                },
              },
              {
                barcodes: {
                  some: {
                    value: {
                      contains: q,
                      mode: "insensitive" as const,
                    },
                  },
                },
              },
            ],
          }
        : {}),
    };

    const result = await withTenant(context.tenantId, async (tx) => {
      const [products, total] = await Promise.all([
        tx.product.findMany({
          where,
          orderBy: [{ name: "asc" }],
          skip: (page - 1) * pageSize,
          take: pageSize,
          select: {
            id: true,
            name: true,
            sku: true,
            unit: true,
            trackStock: true,
            allowNegativeStock: true,
            barcodes: {
              select: {
                id: true,
                value: true,
                isPrimary: true,
              },
            },
          },
        }),
        tx.product.count({ where }),
      ]);

      const productIds = products.map((product) => product.id);

      const movements =
        productIds.length > 0
          ? await tx.inventoryMovement.groupBy({
              by: ["productId", "type"],
              where: {
                tenantId: context.tenantId,
                storeId: store.id,
                productId: { in: productIds },
              },
              _sum: {
                quantity: true,
              },
            })
          : [];

      const data = products.map((product) => {
        const productMovements = movements
          .filter((movement) => movement.productId === product.id)
          .map((movement) => ({
            type: movement.type,
            quantity: movement._sum.quantity ?? new Prisma.Decimal(0),
          }));

        const stock = calculateStock(productMovements);

        return {
          ...product,
          stock: formatStock(stock),
        };
      });

      return { data, total };
    });

    return NextResponse.json({
      success: true,
      store: {
        id: store.id,
        name: store.name,
        code: store.code,
      },
      data: result.data,
      pagination: {
        page,
        pageSize,
        total: result.total,
        totalPages: Math.ceil(result.total / pageSize),
      },
    });
  } catch (error) {
    return handlePosRouteError(error);
  }
}
