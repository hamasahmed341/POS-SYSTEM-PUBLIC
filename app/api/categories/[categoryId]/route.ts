import { NextRequest, NextResponse } from "next/server";

import {
  handlePosRouteError,
  validationErrorResponse,
} from "@/lib/api/pos-route-errors";
import { requirePermission } from "@/lib/auth/authorization";
import { withTenant } from "@/lib/tenant-configs/tenant-db";
import { updateCategorySchema } from "@/lib/validators/category";

type RouteContext = {
  params: Promise<{ categoryId: string }>;
};

type ParentCategoryRecord = {
  id: string;
  parentId: string | null;
};

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

class CategoryRouteError extends Error {
  constructor(
    message: string,
    public statusCode: number,
  ) {
    super(message);
    this.name = "CategoryRouteError";
  }
}

function categoryRouteErrorResponse(error: unknown) {
  if (error instanceof CategoryRouteError) {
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

export async function GET(_request: NextRequest, routeContext: RouteContext) {
  try {
    const context = await requirePermission("categories.read");
    const { categoryId } = await routeContext.params;

    if (!UUID_REGEX.test(categoryId)) {
      return NextResponse.json(
        { success: false, message: "Invalid category ID." },
        { status: 400 },
      );
    }

    const category = await withTenant(context.tenantId, async (tx) => {
      return tx.category.findFirst({
        where: { id: categoryId },
        include: {
          parent: {
            select: {
              id: true,
              name: true,
            },
          },
          children: {
            select: {
              id: true,
              name: true,
              isActive: true,
            },
            orderBy: { name: "asc" },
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

    if (!category) {
      return NextResponse.json(
        { success: false, message: "Category not found." },
        { status: 404 },
      );
    }

    return NextResponse.json({
      success: true,
      data: category,
    });
  } catch (error) {
    return handlePosRouteError(error);
  }
}

export async function PATCH(request: NextRequest, routeContext: RouteContext) {
  try {
    const context = await requirePermission("categories.update");
    const { categoryId } = await routeContext.params;

    if (!UUID_REGEX.test(categoryId)) {
      return NextResponse.json(
        { success: false, message: "Invalid category ID." },
        { status: 400 },
      );
    }

    const body = await request.json().catch(() => null);
    const parsed = updateCategorySchema.safeParse(body);

    if (!parsed.success) {
      return validationErrorResponse(parsed.error.issues);
    }

    const input = parsed.data;

    const category = await withTenant(context.tenantId, async (tx) => {
      const existing = await tx.category.findFirst({
        where: { id: categoryId },
        select: {
          id: true,
          parentId: true,
        },
      });

      if (!existing) {
        throw new CategoryRouteError("Category not found.", 404);
      }

      if (input.parentId !== undefined && input.parentId !== null) {
        if (input.parentId === categoryId) {
          throw new CategoryRouteError(
            "A category cannot be its own parent.",
            400,
          );
        }

        let currentParentId: string | null = input.parentId;
        const visited = new Set<string>();

        while (currentParentId !== null) {
          if (currentParentId === categoryId) {
            throw new CategoryRouteError(
              "This parent selection would create a circular category hierarchy.",
              400,
            );
          }

          if (visited.has(currentParentId)) {
            throw new CategoryRouteError(
              "The existing category hierarchy contains a cycle.",
              409,
            );
          }

          visited.add(currentParentId);

          const parentCategory: ParentCategoryRecord | null =
            await tx.category.findFirst({
              where: { id: currentParentId },
              select: {
                id: true,
                parentId: true,
              },
            });

          if (!parentCategory) {
            throw new CategoryRouteError(
              "The selected parent category does not exist.",
              400,
            );
          }

          currentParentId = parentCategory.parentId;
        }
      }

      if (input.isActive === true) {
        const targetParentId =
          input.parentId !== undefined ? input.parentId : existing.parentId;

        if (targetParentId) {
          const parentCategory = await tx.category.findFirst({
            where: {
              id: targetParentId,
              isActive: true,
            },
            select: { id: true },
          });

          if (!parentCategory) {
            throw new CategoryRouteError(
              "An active category must have an active parent.",
              400,
            );
          }
        }
      }

      return tx.category.update({
        where: {
          id_tenantId: {
            id: categoryId,
            tenantId: context.tenantId,
          },
        },
        data: {
          ...(input.name !== undefined ? { name: input.name } : {}),
          ...(input.description !== undefined
            ? { description: input.description }
            : {}),
          ...(input.parentId !== undefined ? { parentId: input.parentId } : {}),
          ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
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

    return NextResponse.json({
      success: true,
      message: "Category updated successfully.",
      data: category,
    });
  } catch (error) {
    return categoryRouteErrorResponse(error);
  }
}

export async function DELETE(
  _request: NextRequest,
  routeContext: RouteContext,
) {
  try {
    const context = await requirePermission("categories.delete");
    const { categoryId } = await routeContext.params;

    if (!UUID_REGEX.test(categoryId)) {
      return NextResponse.json(
        { success: false, message: "Invalid category ID." },
        { status: 400 },
      );
    }

    await withTenant(context.tenantId, async (tx) => {
      const category = await tx.category.findFirst({
        where: { id: categoryId },
        select: {
          id: true,
          _count: {
            select: {
              products: true,
              children: true,
            },
          },
        },
      });

      if (!category) {
        throw new CategoryRouteError("Category not found.", 404);
      }

      if (category._count.products > 0) {
        throw new CategoryRouteError(
          "This category cannot be deleted because products are assigned to it. Deactivate it instead.",
          409,
        );
      }

      if (category._count.children > 0) {
        throw new CategoryRouteError(
          "This category cannot be deleted because it has child categories. Move or delete them first.",
          409,
        );
      }

      await tx.category.delete({
        where: {
          id_tenantId: {
            id: categoryId,
            tenantId: context.tenantId,
          },
        },
      });
    });

    return NextResponse.json({
      success: true,
      message: "Category deleted successfully.",
    });
  } catch (error) {
    return categoryRouteErrorResponse(error);
  }
}
