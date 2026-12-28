import { NextRequest, NextResponse } from "next/server";

import { requirePermission } from "@/lib/auth/authorization";
import {
  handlePosRouteError,
  validationErrorResponse,
} from "@/lib/api/pos-route-errors";
import { withTenant } from "@/lib/tenant-configs/tenant-db";
import {
  createProductSchema,
  productListQuerySchema,
} from "@/lib/validators/products";

export async function GET(request: NextRequest) {
  try {
    const context = await requirePermission("products.read");

    const params = Object.fromEntries(request.nextUrl.searchParams.entries());

    const parsed = productListQuerySchema.safeParse(params);

    if (!parsed.success) {
      return validationErrorResponse(parsed.error.issues);
    }

    const { q, categoryId, status, page, pageSize } = parsed.data;
    const now = new Date();

    const where = {
      ...(status ? { status } : { deletedAt: null }),
      ...(status === "ARCHIVED" ? { deletedAt: { not: null } } : {}),
      ...(categoryId ? { categoryId } : {}),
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
          orderBy: [{ updatedAt: "desc" }],
          skip: (page - 1) * pageSize,
          take: pageSize,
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
              },
              orderBy: {
                createdAt: "asc",
              },
            },
            prices: {
              where: {
                effectiveFrom: { lte: now },
                OR: [{ effectiveTo: null }, { effectiveTo: { gt: now } }],
              },
              orderBy: {
                effectiveFrom: "desc",
              },
              take: 1,
              select: {
                id: true,
                price: true,
                costPrice: true,
                effectiveFrom: true,
                effectiveTo: true,
              },
            },
          },
        }),
        tx.product.count({ where }),
      ]);

      return { products, total };
    });

    return NextResponse.json({
      success: true,
      data: result.products,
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

export async function POST(request: NextRequest) {
  try {
    const context = await requirePermission("products.create");

    const body = await request.json().catch(() => null);
    const parsed = createProductSchema.safeParse(body);

    if (!parsed.success) {
      return validationErrorResponse(parsed.error.issues);
    }

    const input = parsed.data;
    const sku = input.sku.trim().toUpperCase();
    const now = new Date();

    const product = await withTenant(context.tenantId, async (tx) => {
      let category: { id: string; tenantId: string } | null = null;

      if (input.categoryId) {
        category = await tx.category.findFirst({
          where: {
            id: input.categoryId,
            tenantId: context.tenantId,
            isActive: true,
          },
          select: {
            id: true,
            tenantId: true,
          },
        });

        if (!category) {
          throw new Error("CATEGORY_NOT_FOUND");
        }
      }

      return tx.product.create({
        data: {
          name: input.name,
          sku,
          description: input.description ?? null,
          unit: input.unit,
          status: input.status,
          trackStock: input.trackStock,
          allowNegativeStock: input.allowNegativeStock,
          deletedAt: input.status === "ARCHIVED" ? now : null,

          tenant: {
            connect: {
              id: context.tenantId,
            },
          },

          ...(category
            ? {
                category: {
                  connect: {
                    id_tenantId: {
                      id: category.id,
                      tenantId: context.tenantId,
                    },
                  },
                },
              }
            : {}),

          barcodes: {
            create: input.barcodes.map((value, index) => ({
              value,
              isPrimary: index === 0,
            })),
          },

          prices: {
            create: {
              price: input.price.toFixed(2),
              costPrice:
                input.costPrice == null ? null : input.costPrice.toFixed(2),
              effectiveFrom: now,
            },
          },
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
            },
          },
          prices: {
            orderBy: {
              effectiveFrom: "desc",
            },
            take: 1,
            select: {
              id: true,
              price: true,
              costPrice: true,
              effectiveFrom: true,
              effectiveTo: true,
            },
          },
        },
      });
    });

    return NextResponse.json(
      {
        success: true,
        message: "Product created successfully.",
        data: product,
      },
      { status: 201 },
    );
  } catch (error) {
    if (error instanceof Error && error.message === "CATEGORY_NOT_FOUND") {
      return NextResponse.json(
        {
          success: false,
          message: "The selected category does not exist or is inactive.",
        },
        { status: 400 },
      );
    }

    return handlePosRouteError(error);
  }
}
