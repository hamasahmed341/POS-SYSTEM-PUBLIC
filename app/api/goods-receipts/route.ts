
import { randomUUID } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { Prisma } from "@/lib/generated/prisma/client";
import {
  PosAuthorizationError,
  requirePermission,
  requireStorePermission,
} from "@/lib/auth/authorization";
import { withTenant } from "@/lib/tenant-configs/tenant-db";
import { withInventoryTransaction } from "@/lib/inventory/inventory-transaction";
import { createGoodsReceiptSchema } from "@/lib/validators/goods-receipt";

const goodsReceiptInclude = {
  purchaseOrder: {
    include: {
      supplier: true,
    },
  },
  store: true,
  items: {
    include: {
      product: true,
      purchaseOrderItem: true,
      inventoryMovement: true,
    },
    orderBy: {
      createdAt: "asc" as const,
    },
  },
};

class GoodsReceiptConflictError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "GoodsReceiptConflictError";
  }
}

function isValidId(value: string) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}

function errorResponse(error: unknown) {
  if (error instanceof PosAuthorizationError) {
    return NextResponse.json(
      { success: false, message: error.message },
      { status: error.statusCode },
    );
  }

  if (error instanceof GoodsReceiptConflictError) {
    return NextResponse.json(
      { success: false, message: error.message },
      { status: 409 },
    );
  }

  if (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    error.code === "P2002"
  ) {
    return NextResponse.json(
      {
        success: false,
        message: "A duplicate goods receipt or inventory movement was detected.",
      },
      { status: 409 },
    );
  }

  console.error("Goods receipt API error:", error);

  return NextResponse.json(
    { success: false, message: "An unexpected error occurred." },
    { status: 500 },
  );
}

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = request.nextUrl;

    const storeId = searchParams.get("storeId");
    const purchaseOrderId = searchParams.get("purchaseOrderId");

    const page = Math.max(1, Number(searchParams.get("page") || 1));
    const limit = Math.min(
      100,
      Math.max(1, Number(searchParams.get("limit") || 20)),
    );

    if (!Number.isInteger(page) || !Number.isInteger(limit)) {
      return NextResponse.json(
        { success: false, message: "Invalid pagination parameters." },
        { status: 400 },
      );
    }

    if (storeId && !isValidId(storeId)) {
      return NextResponse.json(
        { success: false, message: "Invalid store ID." },
        { status: 400 },
      );
    }

    if (purchaseOrderId && !isValidId(purchaseOrderId)) {
      return NextResponse.json(
        { success: false, message: "Invalid purchase order ID." },
        { status: 400 },
      );
    }

    const context = await requirePermission("purchases.read");

    let accessibleStoreIds: string[];

    if (storeId) {
      await requireStorePermission("purchases.read", storeId);
      accessibleStoreIds = [storeId];
    } else {
      accessibleStoreIds = context.stores
        .filter((store) => store.isActive)
        .map((store) => store.id);
    }

    const where = {
      tenantId: context.tenantId,
      storeId: {
        in: accessibleStoreIds,
      },
      ...(purchaseOrderId ? { purchaseOrderId } : {}),
    };

    const result = await withTenant(context.tenantId, async (tx) => {
      const [data, total] = await Promise.all([
        tx.goodsReceipt.findMany({
          where,
          include: goodsReceiptInclude,
          orderBy: {
            receivedAt: "desc",
          },
          skip: (page - 1) * limit,
          take: limit,
        }),
        tx.goodsReceipt.count({ where }),
      ]);

      return { data, total };
    });

    return NextResponse.json({
      success: true,
      data: result.data,
      pagination: {
        page,
        limit,
        total: result.total,
        totalPages: Math.ceil(result.total / limit),
      },
    });
  } catch (error) {
    return errorResponse(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    let body: unknown;

    try {
      body = await request.json();
    } catch {
      return NextResponse.json(
        { success: false, message: "Invalid JSON request body." },
        { status: 400 },
      );
    }

    const parsed = createGoodsReceiptSchema.safeParse(body);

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
    const context = await requirePermission("purchases.receive");

    const purchaseOrder = await withTenant(
      context.tenantId,
      (tx) => tx.purchaseOrder.findFirst({
        where: {
          id: input.purchaseOrderId,
          tenantId: context.tenantId,
        },
        select: {
          id: true,
          storeId: true,
        },
      }),
    );

    if (!purchaseOrder) {
      return NextResponse.json(
        { success: false, message: "Purchase order not found." },
        { status: 404 },
      );
    }

    await requireStorePermission(
      "purchases.receive",
      purchaseOrder.storeId,
    );

    const receiptNumber =
      `GR-${Date.now()}-${randomUUID().slice(0, 8).toUpperCase()}`;

    const result = await withInventoryTransaction(
      context.tenantId,
      async (tx) => {
        const order = await tx.purchaseOrder.findFirst({
          where: {
            id: input.purchaseOrderId,
            tenantId: context.tenantId,
          },
          include: {
            items: true,
          },
        });

        if (!order) {
          throw new GoodsReceiptConflictError(
            "Purchase order no longer exists.",
          );
        }

        if (
          order.status !== "ORDERED" &&
          order.status !== "PARTIALLY_RECEIVED"
        ) {
          throw new GoodsReceiptConflictError(
            "Only ordered or partially received purchase orders can be received.",
          );
        }

        if (order.storeId !== purchaseOrder.storeId) {
          throw new GoodsReceiptConflictError(
            "Purchase order store information changed. Please retry.",
          );
        }

        const validatedItems = input.items.map((inputItem) => {
          const orderItem = order.items.find(
            (item) => item.id === inputItem.purchaseOrderItemId,
          );

          if (!orderItem) {
            throw new GoodsReceiptConflictError(
              "A receipt item does not belong to this purchase order.",
            );
          }

          const quantity = new Prisma.Decimal(inputItem.quantity);

          const remainingQuantity = orderItem.quantity.sub(
            orderItem.receivedQuantity,
          );

          if (quantity.greaterThan(remainingQuantity)) {
            throw new GoodsReceiptConflictError(
              `Received quantity exceeds the remaining quantity. Remaining: ${remainingQuantity.toString()}.`,
            );
          }

          return {
            orderItem,
            quantity,
            unitCost: orderItem.unitCost,
            lineTotal: quantity.mul(orderItem.unitCost),
          };
        });

        const receipt = await tx.goodsReceipt.create({
          data: {
            tenantId: context.tenantId,
            purchaseOrderId: order.id,
            storeId: order.storeId,
            receivedById: context.user.id,
            receiptNumber,
            status: "POSTED",
            notes: input.notes ?? null,
          },
        });

        for (const item of validatedItems) {
          const updatedItem = await tx.purchaseOrderItem.updateMany({
            where: {
              id: item.orderItem.id,
              tenantId: context.tenantId,
              purchaseOrderId: order.id,
              receivedQuantity: item.orderItem.receivedQuantity,
            },
            data: {
              receivedQuantity: {
                increment: item.quantity,
              },
            },
          });

          if (updatedItem.count !== 1) {
            throw new GoodsReceiptConflictError(
              "Purchase order item was modified by another receiving operation. Please retry.",
            );
          }

          const receiptItem = await tx.goodsReceiptItem.create({
            data: {
              tenantId: context.tenantId,
              goodsReceiptId: receipt.id,
              purchaseOrderItemId: item.orderItem.id,
              productId: item.orderItem.productId,
              quantity: item.quantity,
              unitCost: item.unitCost,
              lineTotal: item.lineTotal,
            },
          });

          await tx.inventoryMovement.create({
            data: {
              tenantId: context.tenantId,
              storeId: order.storeId,
              productId: item.orderItem.productId,
              goodsReceiptItemId: receiptItem.id,
              type: "PURCHASE",
              quantity: item.quantity,
              unitCost: item.unitCost,
              reference: receipt.receiptNumber,
              notes: `Goods receipt ${receipt.receiptNumber}`,
            },
          });
        }

        const updatedOrderItems = await tx.purchaseOrderItem.findMany({
          where: {
            tenantId: context.tenantId,
            purchaseOrderId: order.id,
          },
          select: {
            quantity: true,
            receivedQuantity: true,
          },
        });

        const fullyReceived =
          updatedOrderItems.length > 0 &&
          updatedOrderItems.every((item) =>
            item.receivedQuantity.greaterThanOrEqualTo(item.quantity),
          );

        await tx.purchaseOrder.updateMany({
          where: {
            id: order.id,
            tenantId: context.tenantId,
            status: {
              in: ["ORDERED", "PARTIALLY_RECEIVED"],
            },
          },
          data: {
            status: fullyReceived ? "RECEIVED" : "PARTIALLY_RECEIVED",
          },
        });

        return tx.goodsReceipt.findFirst({
          where: {
            id: receipt.id,
            tenantId: context.tenantId,
          },
          include: goodsReceiptInclude,
        });
      },
    );

    return NextResponse.json(
      {
        success: true,
        message: "Goods receipt posted and inventory updated successfully.",
        data: result,
      },
      { status: 201 },
    );
  } catch (error) {
    return errorResponse(error);
  }
}
