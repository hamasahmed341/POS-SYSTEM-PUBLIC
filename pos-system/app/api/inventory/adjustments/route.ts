import { NextRequest, NextResponse } from "next/server";
import { Prisma } from "@/lib/generated/prisma/client";

import {
  PosAuthorizationError,
  requireStorePermission,
  toPosAuthorizationResponse,
} from "@/lib/auth/authorization";
import { withInventoryTransaction } from "@/lib/inventory/inventory-transaction";
import { calculateStock } from "@/lib/inventory/calculator";
import { inventoryAdjustmentSchema } from "@/lib/validators/inventory";

class InventoryAdjustmentError extends Error {
  constructor(
    message: string,
    public readonly statusCode = 400,
  ) {
    super(message);
    this.name = "InventoryAdjustmentError";
  }
}

export async function POST(request: NextRequest): Promise<Response> {
  try {
    const body: unknown = await request.json();
    const parsed = inventoryAdjustmentSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        {
          success: false,
          message: "Invalid inventory adjustment data.",
          errors: parsed.error.flatten(),
        },
        { status: 400 },
      );
    }

    const input = parsed.data;

    const { context, store } = await requireStorePermission(
      "inventory.adjust",
      input.storeId,
    );

    const result = await withInventoryTransaction(
      context.tenantId,
      async (tx) => {
        const product = await tx.product.findFirst({
          where: {
            id: input.productId,
            tenantId: context.tenantId,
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
          throw new InventoryAdjustmentError(
            "Active stock-tracked product was not found.",
            404,
          );
        }

        const movements = await tx.inventoryMovement.findMany({
          where: {
            tenantId: context.tenantId,
            storeId: store.id,
            productId: product.id,
          },
          select: {
            type: true,
            quantity: true,
          },
        });

        const previousStock = calculateStock(movements);

        const requestedQuantity = new Prisma.Decimal(input.quantity);

        const signedQuantity =
          input.direction === "INCREASE"
            ? requestedQuantity
            : requestedQuantity.negated();

        const newStock = previousStock.plus(signedQuantity);

        if (newStock.lessThan(0) && !product.allowNegativeStock) {
          throw new InventoryAdjustmentError(
            `Insufficient stock. Available: ${previousStock.toFixed(3)}.`,
            409,
          );
        }

        const movement = await tx.inventoryMovement.create({
          data: {
            tenantId: context.tenantId,
            storeId: store.id,
            productId: product.id,
            type: "ADJUSTMENT",
            quantity: signedQuantity,
            ...(input.unitCost !== undefined
              ? { unitCost: new Prisma.Decimal(input.unitCost) }
              : {}),
            reference: input.reference ?? null,
            notes: input.notes ?? null,
          },
        });

        return {
          movement,
          product,
          previousStock: previousStock.toFixed(3),
          newStock: newStock.toFixed(3),
        };
      },
    );

    return NextResponse.json(
      {
        success: true,
        message: "Inventory adjustment recorded successfully.",
        data: {
          movement: result.movement,
          product: result.product,
          previousStock: result.previousStock,
          newStock: result.newStock,
          storeId: store.id,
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
    if (error instanceof InventoryAdjustmentError) {
      return NextResponse.json(
        { success: false, message: error.message },
        { status: error.statusCode },
      );
    }

    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2002"
    ) {
      return NextResponse.json(
        {
          success: false,
          message: "A conflicting inventory record already exists.",
        },
        { status: 409 },
      );
    }

    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2034"
    ) {
      return NextResponse.json(
        {
          success: false,
          message:
            "Inventory changed concurrently. Please retry the operation.",
        },
        { status: 409 },
      );
    }

    console.error("[POST /api/inventory/adjustments]", error);

    return NextResponse.json(
      {
        success: false,
        message: "Unable to record inventory adjustment.",
      },
      { status: 500 },
    );
  }
}
