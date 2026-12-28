import { randomUUID } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { Prisma } from "@/lib/generated/prisma/client";

import { requireStorePermission } from "@/lib/auth/authorization";
import { withInventoryTransaction } from "@/lib/inventory/inventory-transaction";
import { calculateStock } from "@/lib/inventory/calculator";
import { inventoryTransferSchema } from "@/lib/validators/inventory";
import { PosAuthorizationError } from "@/lib/auth/authorization";
class InventoryTransferError extends Error {
  constructor(
    message: string,
    public readonly statusCode = 400,
  ) {
    super(message);
    this.name = "InventoryTransferError";
  }
}

export async function POST(request: NextRequest): Promise<Response> {
  try {
    const body: unknown = await request.json();
    const parsed = inventoryTransferSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        {
          success: false,
          message: "Invalid inventory transfer data.",
          errors: parsed.error.flatten(),
        },
        { status: 400 },
      );
    }

    const input = parsed.data;

    const sourceAccess = await requireStorePermission(
      "inventory.transfer",
      input.sourceStoreId,
    );

    const destinationAccess = await requireStorePermission(
      "inventory.transfer",
      input.destinationStoreId,
    );

    if (sourceAccess.context.tenantId !== destinationAccess.context.tenantId) {
      throw new InventoryTransferError(
        "Cross-tenant inventory transfers are not allowed.",
        403,
      );
    }

    const tenantId = sourceAccess.context.tenantId;
    const sourceStore = sourceAccess.store;
    const destinationStore = destinationAccess.store;

    const reference = input.reference?.trim() || `TRF-${randomUUID()}`;

    const result = await withInventoryTransaction(tenantId, async (tx) => {
      const product = await tx.product.findFirst({
        where: {
          id: input.productId,
          tenantId,
          status: "ACTIVE",
          trackStock: true,
          deletedAt: null,
        },
        select: {
          id: true,
          name: true,
          sku: true,
          allowNegativeStock: true,
        },
      });

      if (!product) {
        throw new InventoryTransferError(
          "Active stock-tracked product was not found.",
          404,
        );
      }

      const quantity = new Prisma.Decimal(input.quantity);

      const sourceMovements = await tx.inventoryMovement.findMany({
        where: {
          tenantId,
          storeId: sourceStore.id,
          productId: product.id,
        },
        select: {
          type: true,
          quantity: true,
        },
      });

      const destinationMovements = await tx.inventoryMovement.findMany({
        where: {
          tenantId,
          storeId: destinationStore.id,
          productId: product.id,
        },
        select: {
          type: true,
          quantity: true,
        },
      });

      const sourceStock = calculateStock(sourceMovements);
      const destinationStock = calculateStock(destinationMovements);

      const newSourceStock = sourceStock.minus(quantity);
      const newDestinationStock = destinationStock.plus(quantity);

      if (newSourceStock.lessThan(0) && !product.allowNegativeStock) {
        throw new InventoryTransferError(
          `Insufficient source stock. Available: ${sourceStock.toFixed(3)}.`,
          409,
        );
      }

      await tx.inventoryMovement.createMany({
        data: [
          {
            tenantId,
            storeId: sourceStore.id,
            productId: product.id,
            type: "TRANSFER_OUT",
            quantity,
            reference,
            notes: input.notes ?? null,
          },
          {
            tenantId,
            storeId: destinationStore.id,
            productId: product.id,
            type: "TRANSFER_IN",
            quantity,
            reference,
            notes: input.notes ?? null,
          },
        ],
      });

      return {
        product,
        quantity: quantity.toFixed(3),
        sourceStock: sourceStock.toFixed(3),
        newSourceStock: newSourceStock.toFixed(3),
        destinationStock: destinationStock.toFixed(3),
        newDestinationStock: newDestinationStock.toFixed(3),
      };
    });

    return NextResponse.json(
      {
        success: true,
        message: "Inventory transferred successfully.",
        data: {
          product: result.product,
          transfer: {
            reference,
            quantity: result.quantity,
            sourceStore: {
              id: sourceStore.id,
              name: sourceStore.name,
              previousStock: result.sourceStock,
              newStock: result.newSourceStock,
            },
            destinationStore: {
              id: destinationStore.id,
              name: destinationStore.name,
              previousStock: result.destinationStock,
              newStock: result.newDestinationStock,
            },
          },
        },
      },
      { status: 201 },
    );
  } catch (error) {
    if (error instanceof PosAuthorizationError) {
      return NextResponse.json(
        {
          success: false,
          message: error.message,
        },
        {
          status: error.statusCode,
        },
      );
    }
    if (error instanceof InventoryTransferError) {
      return NextResponse.json(
        { success: false, message: error.message },
        { status: error.statusCode },
      );
    }

    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2034"
    ) {
      return NextResponse.json(
        {
          success: false,
          message: "Inventory changed concurrently. Please retry the transfer.",
        },
        { status: 409 },
      );
    }

    console.error("[POST /api/inventory/transfers]", error);

    return NextResponse.json(
      {
        success: false,
        message: "Unable to complete inventory transfer.",
      },
      { status: 500 },
    );
  }
}
