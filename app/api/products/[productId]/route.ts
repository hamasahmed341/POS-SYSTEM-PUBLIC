import { NextRequest, NextResponse } from "next/server";

import { requirePermission } from "@/lib/auth/authorization";
import {
  handlePosRouteError,
  validationErrorResponse,
} from "@/lib/api/pos-route-errors";
import { withTenant } from "@/lib/tenant-configs/tenant-db";
import { updateProductSchema } from "@/lib/validators/products";

type RouteContext = {
  params: Promise<{
    productId: string;
  }>;
};

class ProductRouteError extends Error {
  constructor(
    message: string,
    public statusCode: number,
  ) {
    super(message);
    this.name = "ProductRouteError";
  }
}

function productRouteErrorResponse(error: unknown) {
  if (error instanceof ProductRouteError) {
    return NextResponse.json(
      {
        success: false,
        message: error.message,
      },
      { status: error.statusCode },
    );
  }

  return handlePosRouteError(error);
}

export async function GET(_request: NextRequest, { params }: RouteContext) {
  try {
    const context = await requirePermission("products.read");
    const { productId } = await params;

    const validId =
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
        productId,
      );

    if (!validId) {
      return NextResponse.json(
        { success: false, message: "Invalid product ID." },
        { status: 400 },
      );
    }

    const product = await withTenant(context.tenantId, async (tx) => {
      return tx.product.findFirst({
        where: {
          id: productId,
        },
        include: {
          category: {
            select: {
              id: true,
              name: true,
            },
          },
          barcodes: {
            select: {
              id: true,
              value: true,
              isPrimary: true,
              createdAt: true,
            },
            orderBy: {
              createdAt: "asc",
            },
          },
          prices: {
            orderBy: {
              effectiveFrom: "desc",
            },
            take: 20,
            select: {
              id: true,
              price: true,
              costPrice: true,
              effectiveFrom: true,
              effectiveTo: true,
              createdAt: true,
            },
          },
        },
      });
    });

    if (!product) {
      return NextResponse.json(
        { success: false, message: "Product not found." },
        { status: 404 },
      );
    }

    return NextResponse.json({
      success: true,
      data: product,
    });
  } catch (error) {
    return handlePosRouteError(error);
  }
}

export async function PATCH(request: NextRequest, { params }: RouteContext) {
  try {
    const context = await requirePermission("products.update");
    const { productId } = await params;

    const validId =
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
        productId,
      );

    if (!validId) {
      return NextResponse.json(
        { success: false, message: "Invalid product ID." },
        { status: 400 },
      );
    }

    const body = await request.json().catch(() => null);
    const parsed = updateProductSchema.safeParse(body);

    if (!parsed.success) {
      return validationErrorResponse(parsed.error.issues);
    }

    const input = parsed.data;
    const now = new Date();

    const product = await withTenant(context.tenantId, async (tx) => {
      const existing = await tx.product.findFirst({
        where: {
          id: productId,
        },
        select: {
          id: true,
          trackStock: true,
          allowNegativeStock: true,
        },
      });

      if (!existing) {
        throw new ProductRouteError("Product not found.", 404);
      }

      if (input.categoryId) {
        const category = await tx.category.findFirst({
          where: {
            id: input.categoryId,
            isActive: true,
          },
          select: {
            id: true,
          },
        });

        if (!category) {
          throw new ProductRouteError(
            "The selected category does not exist or is inactive.",
            400,
          );
        }
      }

      const nextTrackStock = input.trackStock ?? existing.trackStock;

      const nextAllowNegativeStock =
        input.allowNegativeStock ?? existing.allowNegativeStock;

      if (!nextTrackStock && nextAllowNegativeStock) {
        throw new ProductRouteError(
          "Negative stock cannot be enabled when stock tracking is disabled.",
          400,
        );
      }

      const productData = {
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.sku !== undefined ? { sku: input.sku.toUpperCase() } : {}),
        ...(input.description !== undefined
          ? { description: input.description }
          : {}),
        ...(input.unit !== undefined ? { unit: input.unit } : {}),
        ...(input.categoryId !== undefined
          ? { categoryId: input.categoryId }
          : {}),
        ...(input.status !== undefined
          ? {
              status: input.status,
              deletedAt: input.status === "ARCHIVED" ? now : null,
            }
          : {}),
        ...(input.trackStock !== undefined
          ? { trackStock: input.trackStock }
          : {}),
        ...(input.allowNegativeStock !== undefined
          ? { allowNegativeStock: input.allowNegativeStock }
          : {}),
        updatedAt: now,
      };

      await tx.product.update({
        where: {
          id_tenantId: {
            id: productId,
            tenantId: context.tenantId,
          },
        },
        data: productData,
      });

      if (input.removeBarcodeIds?.length) {
        await tx.barcode.deleteMany({
          where: {
            productId,
            tenantId: context.tenantId,
            id: {
              in: input.removeBarcodeIds,
            },
          },
        });
      }

      if (input.addBarcodes?.length) {
        const existingBarcodeCount = await tx.barcode.count({
          where: {
            productId,
            tenantId: context.tenantId,
          },
        });

        await tx.barcode.createMany({
          data: input.addBarcodes.map((value, index) => ({
            tenantId: context.tenantId,
            productId,
            value,
            isPrimary: existingBarcodeCount === 0 && index === 0,
          })),
        });
      }

      if (input.price !== undefined || input.costPrice !== undefined) {
        const currentPrice = await tx.productPrice.findFirst({
          where: {
            productId,
            effectiveFrom: {
              lte: now,
            },
            OR: [{ effectiveTo: null }, { effectiveTo: { gt: now } }],
          },
          orderBy: {
            effectiveFrom: "desc",
          },
        });

        if (input.price === undefined && !currentPrice) {
          throw new ProductRouteError(
            "An initial selling price is required before updating cost price.",
            409,
          );
        }

        await tx.productPrice.updateMany({
          where: {
            productId,
            effectiveFrom: {
              lte: now,
            },
            OR: [{ effectiveTo: null }, { effectiveTo: { gt: now } }],
          },
          data: {
            effectiveTo: now,
          },
        });

        const nextPrice =
          input.price !== undefined
            ? input.price.toFixed(2)
            : currentPrice!.price.toString();

        const nextCostPrice =
          input.costPrice !== undefined
            ? input.costPrice === null
              ? null
              : input.costPrice.toFixed(2)
            : (currentPrice?.costPrice?.toString() ?? null);

        await tx.productPrice.create({
          data: {
            tenantId: context.tenantId,
            productId,
            price: nextPrice,
            costPrice: nextCostPrice,
            effectiveFrom: now,
          },
        });
      }

      return tx.product.findFirst({
        where: {
          id: productId,
        },
        include: {
          category: {
            select: {
              id: true,
              name: true,
            },
          },
          barcodes: {
            select: {
              id: true,
              value: true,
              isPrimary: true,
              createdAt: true,
            },
            orderBy: {
              createdAt: "asc",
            },
          },
          prices: {
            orderBy: {
              effectiveFrom: "desc",
            },
            take: 20,
            select: {
              id: true,
              price: true,
              costPrice: true,
              effectiveFrom: true,
              effectiveTo: true,
              createdAt: true,
            },
          },
        },
      });
    });

    return NextResponse.json({
      success: true,
      message: "Product updated successfully.",
      data: product,
    });
  } catch (error) {
    return productRouteErrorResponse(error);
  }
}

export async function DELETE(_request: NextRequest, { params }: RouteContext) {
  try {
    const context = await requirePermission("products.delete");
    const { productId } = await params;

    const validId =
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
        productId,
      );

    if (!validId) {
      return NextResponse.json(
        { success: false, message: "Invalid product ID." },
        { status: 400 },
      );
    }

    const archived = await withTenant(context.tenantId, async (tx) => {
      const existing = await tx.product.findFirst({
        where: {
          id: productId,
          deletedAt: null,
        },
        select: {
          id: true,
        },
      });

      if (!existing) {
        throw new ProductRouteError("Product not found.", 404);
      }

      return tx.product.update({
        where: {
          id_tenantId: {
            id: productId,
            tenantId: context.tenantId,
          },
        },
        data: {
          status: "ARCHIVED",
          deletedAt: new Date(),
        },
        select: {
          id: true,
          name: true,
          sku: true,
          status: true,
          deletedAt: true,
        },
      });
    });

    return NextResponse.json({
      success: true,
      message: "Product archived successfully.",
      data: archived,
    });
  } catch (error) {
    return productRouteErrorResponse(error);
  }
}
