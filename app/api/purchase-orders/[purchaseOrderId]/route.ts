import { NextRequest, NextResponse } from "next/server";
import { Prisma } from "@/lib/generated/prisma/client";
import {
  PosAuthorizationError,
  requirePermission,
  requireStorePermission,
} from "@/lib/auth/authorization";
import { withTenant } from "@/lib/tenant-configs/tenant-db";
import { updatePurchaseOrderSchema } from "@/lib/validators/purchase-order";

type RouteContext = {
  params: Promise<{ purchaseOrderId: string }>;
};

const purchaseOrderInclude = {
  supplier: true,
  store: true,
  items: {
    include: { product: true },
    orderBy: { createdAt: "asc" as const },
  },
  goodsReceipts: {
    include: { items: true },
    orderBy: { receivedAt: "desc" as const },
  },
};

function errorResponse(error: unknown) {
  if (error instanceof PosAuthorizationError) {
    return NextResponse.json(
      { success: false, message: error.message },
      { status: error.statusCode },
    );
  }

  console.error("Purchase order API error:", error);

  return NextResponse.json(
    { success: false, message: "An unexpected error occurred." },
    { status: 500 },
  );
}

function isValidId(value: string) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
    value,
  );
}

export async function GET(_request: NextRequest, { params }: RouteContext) {
  try {
    const { purchaseOrderId } = await params;

    if (!isValidId(purchaseOrderId)) {
      return NextResponse.json(
        { success: false, message: "Invalid purchase order ID." },
        { status: 400 },
      );
    }

    const context = await requirePermission("purchases.read");

    const purchaseOrder = await withTenant(context.tenantId, (tx) =>
      tx.purchaseOrder.findFirst({
        where: {
          id: purchaseOrderId,
          tenantId: context.tenantId,
        },
        include: purchaseOrderInclude,
      }),
    );

    if (!purchaseOrder) {
      return NextResponse.json(
        { success: false, message: "Purchase order not found." },
        { status: 404 },
      );
    }

    await requireStorePermission("purchases.read", purchaseOrder.storeId);

    return NextResponse.json({
      success: true,
      data: purchaseOrder,
    });
  } catch (error) {
    return errorResponse(error);
  }
}

export async function PATCH(request: NextRequest, { params }: RouteContext) {
  try {
    const { purchaseOrderId } = await params;

    if (!isValidId(purchaseOrderId)) {
      return NextResponse.json(
        { success: false, message: "Invalid purchase order ID." },
        { status: 400 },
      );
    }

    let body: unknown;

    try {
      body = await request.json();
    } catch {
      return NextResponse.json(
        { success: false, message: "Invalid JSON request body." },
        { status: 400 },
      );
    }

    const parsed = updatePurchaseOrderSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        {
          success: false,
          message: "Validation failed.",
          errors: parsed.error.flatten(),
        },
        { status: 422 },
      );
    }

    const input = parsed.data;
    const context = await requirePermission("purchases.update");

    // Fetch the order first so store access can be checked before mutation.
    const existingOrder = await withTenant(context.tenantId, (tx) =>
      tx.purchaseOrder.findFirst({
        where: {
          id: purchaseOrderId,
          tenantId: context.tenantId,
        },
        select: {
          id: true,
          storeId: true,
        },
      }),
    );

    if (!existingOrder) {
      return NextResponse.json(
        { success: false, message: "Purchase order not found." },
        { status: 404 },
      );
    }

    await requireStorePermission("purchases.update", existingOrder.storeId);

    const result = await withTenant(context.tenantId, async (tx) => {
      const existing = await tx.purchaseOrder.findFirst({
        where: {
          id: purchaseOrderId,
          tenantId: context.tenantId,
        },
      });

      if (!existing) {
        return { error: "NOT_FOUND" as const };
      }

      if (existing.status !== "DRAFT") {
        return { error: "NOT_DRAFT" as const };
      }

      const discountAmount = new Prisma.Decimal(
        input.discountAmount ?? existing.discountAmount.toString(),
      );

      let subtotal = existing.subtotal;

      if (input.items) {
        const productIds = input.items.map((item) => item.productId);

        const products = await tx.product.findMany({
          where: {
            tenantId: context.tenantId,
            id: { in: productIds },
            status: "ACTIVE",
            deletedAt: null,
          },
          select: { id: true },
        });

        if (products.length !== productIds.length) {
          return { error: "INVALID_PRODUCTS" as const };
        }

        subtotal = input.items.reduce((total, item) => {
          const lineTotal = new Prisma.Decimal(item.quantity).mul(
            new Prisma.Decimal(item.unitCost),
          );

          return total.add(lineTotal);
        }, new Prisma.Decimal(0));
      }

      if (discountAmount.greaterThan(subtotal)) {
        return { error: "INVALID_DISCOUNT" as const };
      }

      const updateData: Prisma.PurchaseOrderUpdateManyMutationInput = {
        discountAmount,
        subtotal,
        totalAmount: subtotal.sub(discountAmount),
      };

      if (input.expectedAt !== undefined) {
        updateData.expectedAt = input.expectedAt
          ? new Date(input.expectedAt)
          : null;
      }

      if (input.notes !== undefined) {
        updateData.notes = input.notes;
      }

      // Only update while the order is still a draft.
      const updatedCount = await tx.purchaseOrder.updateMany({
        where: {
          id: purchaseOrderId,
          tenantId: context.tenantId,
          status: "DRAFT",
        },
        data: updateData,
      });

      if (updatedCount.count !== 1) {
        return { error: "NOT_DRAFT" as const };
      }

      if (input.items) {
        await tx.purchaseOrderItem.deleteMany({
          where: {
            tenantId: context.tenantId,
            purchaseOrderId,
          },
        });

        await tx.purchaseOrderItem.createMany({
          data: input.items.map((item) => ({
            tenantId: context.tenantId,
            purchaseOrderId,
            productId: item.productId,
            quantity: new Prisma.Decimal(item.quantity),
            receivedQuantity: new Prisma.Decimal(0),
            unitCost: new Prisma.Decimal(item.unitCost),
            lineTotal: new Prisma.Decimal(item.quantity).mul(
              new Prisma.Decimal(item.unitCost),
            ),
            notes: item.notes ?? null,
          })),
        });
      }

      const updated = await tx.purchaseOrder.findFirst({
        where: {
          id: purchaseOrderId,
          tenantId: context.tenantId,
        },
        include: purchaseOrderInclude,
      });

      return { data: updated };
    });

    if ("error" in result && result.error) {
      const errors: Record<
        "NOT_FOUND" | "NOT_DRAFT" | "INVALID_PRODUCTS" | "INVALID_DISCOUNT",
        { status: number; message: string }
      > = {
        NOT_FOUND: {
          status: 404,
          message: "Purchase order not found.",
        },
        NOT_DRAFT: {
          status: 409,
          message: "Only draft purchase orders can be edited.",
        },
        INVALID_PRODUCTS: {
          status: 422,
          message: "One or more products are invalid or inactive.",
        },
        INVALID_DISCOUNT: {
          status: 422,
          message: "Discount cannot exceed the purchase order subtotal.",
        },
      };

      const error = errors[result.error];

      return NextResponse.json(
        { success: false, message: error.message },
        { status: error.status },
      );
    }

    return NextResponse.json({
      success: true,
      message: "Purchase order draft updated successfully.",
      data: result.data,
    });
  } catch (error) {
    return errorResponse(error);
  }
}
