import { NextResponse } from "next/server";
import { Prisma } from "@/lib/generated/prisma/client";
import {
  PosAuthorizationError,
  requirePermission,
  requireStorePermission,
} from "@/lib/auth/authorization";
import { withTenant } from "@/lib/tenant-configs/tenant-db";
import { withInventoryTransaction } from "@/lib/inventory/inventory-transaction";
import { calculateStock } from "@/lib/inventory/calculator";

type RouteContext = {
  params: Promise<{ receiptId: string }>;
};

class ReceiptCancellationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ReceiptCancellationError";
  }
}

function isValidId(value: string) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
    value,
  );
}

function errorResponse(error: unknown) {
  if (error instanceof PosAuthorizationError) {
    return NextResponse.json(
      { success: false, message: error.message },
      { status: error.statusCode },
    );
  }

  if (error instanceof ReceiptCancellationError) {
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
        message: "A duplicate inventory reversal was detected.",
      },
      { status: 409 },
    );
  }

  console.error("Goods receipt cancellation error:", error);

  return NextResponse.json(
    { success: false, message: "An unexpected error occurred." },
    { status: 500 },
  );
}

export async function POST(_request: Request, { params }: RouteContext) {
  try {
    const { receiptId } = await params;

    if (!isValidId(receiptId)) {
      return NextResponse.json(
        { success: false, message: "Invalid goods receipt ID." },
        { status: 400 },
      );
    }

    const context = await requirePermission("purchases.cancel");

    // Fetch the receipt first to determine its store.
    const existingReceipt = await withTenant(context.tenantId, (tx) =>
      tx.goodsReceipt.findFirst({
        where: {
          id: receiptId,
          tenantId: context.tenantId,
        },
        select: {
          id: true,
          storeId: true,
          status: true,
        },
      }),
    );

    if (!existingReceipt) {
      return NextResponse.json(
        { success: false, message: "Goods receipt not found." },
        { status: 404 },
      );
    }

    await requireStorePermission("purchases.cancel", existingReceipt.storeId);

    const result = await withInventoryTransaction(
      context.tenantId,
      async (tx) => {
        const receipt = await tx.goodsReceipt.findFirst({
          where: {
            id: receiptId,
            tenantId: context.tenantId,
          },
          include: {
            items: true,
          },
        });

        if (!receipt) {
          throw new ReceiptCancellationError("Goods receipt no longer exists.");
        }

        if (receipt.status !== "POSTED") {
          throw new ReceiptCancellationError(
            "Only posted goods receipts can be cancelled.",
          );
        }

        if (receipt.items.length === 0) {
          throw new ReceiptCancellationError(
            "This goods receipt has no items to reverse.",
          );
        }

        const order = await tx.purchaseOrder.findFirst({
          where: {
            id: receipt.purchaseOrderId,
            tenantId: context.tenantId,
          },
          select: {
            id: true,
            status: true,
          },
        });

        if (!order) {
          throw new ReceiptCancellationError(
            "The associated purchase order could not be found.",
          );
        }

        const purchaseOrderItemIds = receipt.items.map(
          (item) => item.purchaseOrderItemId,
        );

        const orderItems = await tx.purchaseOrderItem.findMany({
          where: {
            tenantId: context.tenantId,
            purchaseOrderId: order.id,
            id: {
              in: purchaseOrderItemIds,
            },
          },
        });

        const orderItemMap = new Map(orderItems.map((item) => [item.id, item]));

        // Validate all receipt lines and original inventory movements.
        const validatedItems = [];

        for (const receiptItem of receipt.items) {
          const orderItem = orderItemMap.get(receiptItem.purchaseOrderItemId);

          if (!orderItem) {
            throw new ReceiptCancellationError(
              "A receipt item is not linked to its purchase order item.",
            );
          }

          if (orderItem.receivedQuantity.lessThan(receiptItem.quantity)) {
            throw new ReceiptCancellationError(
              "Purchase order received quantity is inconsistent with this receipt.",
            );
          }

          const originalMovement = await tx.inventoryMovement.findFirst({
            where: {
              tenantId: context.tenantId,
              goodsReceiptItemId: receiptItem.id,
            },
          });

          if (
            !originalMovement ||
            originalMovement.type !== "PURCHASE" ||
            originalMovement.storeId !== receipt.storeId ||
            originalMovement.productId !== receiptItem.productId ||
            !originalMovement.quantity.equals(receiptItem.quantity)
          ) {
            throw new ReceiptCancellationError(
              "The original inventory movement is missing or inconsistent. Receipt cancellation cannot continue.",
            );
          }

          validatedItems.push({
            receiptItem,
            orderItem,
            originalMovement,
          });
        }

        // Aggregate receipt quantities by product.
        // This prevents incorrect availability checks when a product
        // appears in multiple receipt lines.
        const quantitiesByProduct = new Map<string, Prisma.Decimal>();

        for (const item of validatedItems) {
          const productId = item.receiptItem.productId;
          const previous =
            quantitiesByProduct.get(productId) ?? new Prisma.Decimal(0);

          quantitiesByProduct.set(
            productId,
            previous.add(item.receiptItem.quantity),
          );
        }

        // Ensure the current stock can cover the full reversal.
        for (const [productId, reversalQuantity] of quantitiesByProduct) {
          const movements = await tx.inventoryMovement.findMany({
            where: {
              tenantId: context.tenantId,
              storeId: receipt.storeId,
              productId,
            },
            select: {
              type: true,
              quantity: true,
            },
          });

          const currentStock = calculateStock(movements);

          if (currentStock.lessThan(reversalQuantity)) {
            throw new ReceiptCancellationError(
              `Insufficient stock to cancel this receipt. Product ${productId} has ${currentStock.toString()} available, but ${reversalQuantity.toString()} must be reversed.`,
            );
          }
        }

        // Mark the receipt as cancelled using a conditional update.
        const receiptUpdate = await tx.goodsReceipt.updateMany({
          where: {
            id: receiptId,
            tenantId: context.tenantId,
            status: "POSTED",
          },
          data: {
            status: "CANCELLED",
          },
        });

        if (receiptUpdate.count !== 1) {
          throw new ReceiptCancellationError(
            "This receipt was modified by another request. Please refresh and try again.",
          );
        }

        // Reverse received quantities and add negative ledger entries.
        for (const item of validatedItems) {
          const { receiptItem, orderItem } = item;

          const orderItemUpdate = await tx.purchaseOrderItem.updateMany({
            where: {
              id: orderItem.id,
              tenantId: context.tenantId,
              purchaseOrderId: order.id,
              receivedQuantity: orderItem.receivedQuantity,
            },
            data: {
              receivedQuantity: {
                decrement: receiptItem.quantity,
              },
            },
          });

          if (orderItemUpdate.count !== 1) {
            throw new ReceiptCancellationError(
              "Purchase order item was modified by another request. Please retry.",
            );
          }

          await tx.inventoryMovement.create({
            data: {
              tenantId: context.tenantId,
              storeId: receipt.storeId,
              productId: receiptItem.productId,
              type: "ADJUSTMENT",
              quantity: receiptItem.quantity.neg(),
              unitCost: receiptItem.unitCost,
              reference: `REVERSAL-${receipt.receiptNumber}`,
              notes: `Reversal of goods receipt ${receipt.receiptNumber}`,
            },
          });
        }

        // Recalculate Purchase Order status after reversing quantities.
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

        const hasReceivedQuantity = updatedOrderItems.some((item) =>
          item.receivedQuantity.greaterThan(0),
        );

        // A previously cancelled PO must remain cancelled.
        if (order.status !== "CANCELLED") {
          const nextStatus = fullyReceived
            ? "RECEIVED"
            : hasReceivedQuantity
              ? "PARTIALLY_RECEIVED"
              : "ORDERED";

          await tx.purchaseOrder.updateMany({
            where: {
              id: order.id,
              tenantId: context.tenantId,
              status: {
                in: ["ORDERED", "PARTIALLY_RECEIVED", "RECEIVED"],
              },
            },
            data: {
              status: nextStatus,
            },
          });
        }

        return tx.goodsReceipt.findFirst({
          where: {
            id: receiptId,
            tenantId: context.tenantId,
          },
          include: {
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
            },
          },
        });
      },
    );

    return NextResponse.json({
      success: true,
      message:
        "Goods receipt cancelled and inventory reversal posted successfully.",
      data: result,
    });
  } catch (error) {
    return errorResponse(error);
  }
}
