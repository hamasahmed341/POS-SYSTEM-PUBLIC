
import { NextRequest, NextResponse } from "next/server";

import {  handlePosRouteError, validationErrorResponse } from "@/lib/api/pos-route-errors";
import { requirePermission } from "@/lib/auth/authorization";
import { withTenant } from "@/lib/tenant-configs/tenant-db";
import {
  categoryListQuerySchema,
  createCategorySchema,
} from "@/lib/validators/category";

export async function GET(request: NextRequest) {
  try {
    const context = await requirePermission("categories.read");

    const params = Object.fromEntries(
      request.nextUrl.searchParams.entries(),
    );

    const parsed = categoryListQuerySchema.safeParse(params);

    if (!parsed.success) {
      return validationErrorResponse(parsed.error.issues);
    }

    const { q, parentId, isActive, page, pageSize } = parsed.data;

    const where = {
      ...(parentId ? { parentId } : {}),
      ...(isActive !== undefined
        ? { isActive: isActive === "true" }
        : {}),
      ...(q
        ? {
            name: {
              contains: q,
              mode: "insensitive" as const,
            },
          }
        : {}),
    };

    const result = await withTenant(context.tenantId, async (tx) => {
      const [categories, total] = await Promise.all([
        tx.category.findMany({
          where,
          orderBy: [{ name: "asc" }],
          skip: (page - 1) * pageSize,
          take: pageSize,
          include: {
            parent: {
              select: {
                id: true,
                name: true,
              },
            },
            _count: {
              select: {
                products: true,
                children: true,
              },
            },
          },
        }),
        tx.category.count({ where }),
      ]);

      return { categories, total };
    });

    return NextResponse.json({
      success: true,
      data: result.categories,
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
    const context = await requirePermission("categories.create");

    const body = await request.json().catch(() => null);
    const parsed = createCategorySchema.safeParse(body);

    if (!parsed.success) {
      return validationErrorResponse(parsed.error.issues);
    }

    const input = parsed.data;

    const category = await withTenant(context.tenantId, async (tx) => {
      if (input.parentId) {
        const parent = await tx.category.findFirst({
          where: {
            id: input.parentId,
            isActive: true,
          },
          select: { id: true },
        });

        if (!parent) {
          throw new Error("CATEGORY_PARENT_NOT_FOUND");
        }
      }

      return tx.category.create({
        data: {
          tenantId: context.tenantId,
          name: input.name,
          description: input.description ?? null,
          parentId: input.parentId ?? null,
          isActive: input.isActive,
        },
        include: {
          parent: {
            select: {
              id: true,
              name: true,
            },
          },
          _count: {
            select: {
              products: true,
              children: true,
            },
          },
        },
      });
    });

    return NextResponse.json(
      {
        success: true,
        message: "Category created successfully.",
        data: category,
      },
      { status: 201 },
    );
  } catch (error) {
    if (
      error instanceof Error &&
      error.message === "CATEGORY_PARENT_NOT_FOUND"
    ) {
      return NextResponse.json(
        {
          success: false,
          message: "The selected parent category does not exist or is inactive.",
        },
        { status: 400 },
      );
    }

    return handlePosRouteError(error);
  }
}
