import "server-only";

import { randomUUID } from "node:crypto";
import { Prisma } from "@/lib/generated/prisma/client";

import {
  requirePermission,
  requireStoreAccess,
} from "@/lib/auth/authorization";
import { withTenant } from "@/lib/tenant-configs/tenant-db";
import { withInventoryTransaction } from "@/lib/inventory/inventory-transaction";
import type {
  CreateSaleRefundInput,
  CreateSaleReturnInput,
  ReturnDisposition,
} from "@/lib/validators/sales-return";

export class SaleReturnError extends Error {
  constructor(
    message: string,
    public readonly statusCode: number = 400,
  ) {
    super(message);
    this.name = "SaleReturnError";
  }
}

type PreviousReturnAmounts = {
  quantity: Prisma.Decimal;
  discountAmount: Prisma.Decimal;
  taxableAmount: Prisma.Decimal;
  taxAmount: Prisma.Decimal;
  totalAmount: Prisma.Decimal;
};

function money(value: Prisma.Decimal): Prisma.Decimal {
  return new Prisma.Decimal(value.toFixed(2));
}

function sumDecimals(values: Prisma.Decimal[]): Prisma.Decimal {
  return values.reduce(
    (total, value) => total.plus(value),
    new Prisma.Decimal(0),
  );
}

function emptyPreviousAmounts(): PreviousReturnAmounts {
  return {
    quantity: new Prisma.Decimal(0),
    discountAmount: new Prisma.Decimal(0),
    taxableAmount: new Prisma.Decimal(0),
    taxAmount: new Prisma.Decimal(0),
    totalAmount: new Prisma.Decimal(0),
  };
}

function allocateAmount(
  originalAmount: Prisma.Decimal,
  previouslyReturnedAmount: Prisma.Decimal,
  requestedQuantity: Prisma.Decimal,
  originalQuantity: Prisma.Decimal,
  remainingQuantity: Prisma.Decimal,
): Prisma.Decimal {
  if (requestedQuantity.eq(remainingQuantity)) {
    return money(originalAmount.minus(previouslyReturnedAmount));
  }

  return money(originalAmount.mul(requestedQuantity).div(originalQuantity));
}

async function loadSaleForReturn(
  tx: Prisma.TransactionClient,
  tenantId: string,
  saleId: string,
) {
  const sale = await tx.sale.findFirst({
    where: {
      id: saleId,
      tenantId,
    },
    include: {
      items: {
        orderBy: {
          createdAt: "asc",
        },
      },
      returns: {
        where: {
          status: "POSTED",
        },
        include: {
          items: true,
        },
        orderBy: {
          returnedAt: "asc",
        },
      },
    },
  });

  if (!sale) {
    throw new SaleReturnError("Sale not found.", 404);
  }

  return sale;
}

type SaleForReturn = Awaited<ReturnType<typeof loadSaleForReturn>>;
type SaleItemForReturn = SaleForReturn["items"][number];

/**
 * Determines which products were stock-tracked when the original
 * sale was processed.
 *
 * Checkout creates SALE movements only for stock-tracked products.
 * This historical record is more reliable than the product's current
 * trackStock setting, which may have changed after the sale.
 */
async function getStockTrackedProductIdsAtSale(
  tx: Prisma.TransactionClient,
  tenantId: string,
  saleId: string,
  productIds: string[],
): Promise<Set<string>> {
  if (productIds.length === 0) {
    return new Set();
  }

  const movements = await tx.inventoryMovement.findMany({
    where: {
      tenantId,
      saleId,
      type: "SALE",
      productId: {
        in: [...new Set(productIds)],
      },
    },
    select: {
      productId: true,
    },
    distinct: ["productId"],
  });

  return new Set(movements.map((movement) => movement.productId));
}

function getPreviouslyReturnedItems(sale: SaleForReturn) {
  const result = new Map<string, PreviousReturnAmounts>();

  for (const saleReturn of sale.returns) {
    for (const item of saleReturn.items) {
      const current = result.get(item.saleItemId) ?? emptyPreviousAmounts();

      current.quantity = current.quantity.plus(item.quantity);
      current.discountAmount = current.discountAmount.plus(item.discountAmount);
      current.taxableAmount = current.taxableAmount.plus(item.taxableAmount);
      current.taxAmount = current.taxAmount.plus(item.taxAmount);
      current.totalAmount = current.totalAmount.plus(item.totalAmount);

      result.set(item.saleItemId, current);
    }
  }

  return result;
}

function calculateReturnLine(
  saleItem: SaleItemForReturn,
  requestedQuantity: Prisma.Decimal,
  previouslyReturned: PreviousReturnAmounts,
  disposition: ReturnDisposition,
  wasStockTrackedAtSale: boolean,
) {
  const originalQuantity = saleItem.quantity;

  const remainingQuantity = originalQuantity.minus(previouslyReturned.quantity);

  if (requestedQuantity.lte(0) || requestedQuantity.gt(remainingQuantity)) {
    throw new SaleReturnError(
      `Return quantity exceeds the remaining quantity for "${saleItem.productName}". Available: ${remainingQuantity.toFixed(3)}.`,
      422,
    );
  }

  const originalSubtotal = money(saleItem.unitPrice.mul(originalQuantity));

  const previousSubtotal = money(
    saleItem.unitPrice.mul(previouslyReturned.quantity),
  );

  return {
    saleItemId: saleItem.id,
    productId: saleItem.productId,
    productName: saleItem.productName,
    trackStock: wasStockTrackedAtSale,
    disposition,
    quantity: requestedQuantity,
    unitPrice: saleItem.unitPrice,

    subtotal: allocateAmount(
      originalSubtotal,
      previousSubtotal,
      requestedQuantity,
      originalQuantity,
      remainingQuantity,
    ),

    discountAmount: allocateAmount(
      saleItem.discountAmount,
      previouslyReturned.discountAmount,
      requestedQuantity,
      originalQuantity,
      remainingQuantity,
    ),

    taxableAmount: allocateAmount(
      saleItem.taxableAmount,
      previouslyReturned.taxableAmount,
      requestedQuantity,
      originalQuantity,
      remainingQuantity,
    ),

    taxAmount: allocateAmount(
      saleItem.taxAmount,
      previouslyReturned.taxAmount,
      requestedQuantity,
      originalQuantity,
      remainingQuantity,
    ),

    totalAmount: allocateAmount(
      saleItem.totalAmount,
      previouslyReturned.totalAmount,
      requestedQuantity,
      originalQuantity,
      remainingQuantity,
    ),
  };
}

/**
 * Finds the cashier's open shift for the specified store.
 *
 * Cash refunds must be associated with exactly one open shift.
 * Ambiguous cases are rejected instead of selecting an arbitrary shift.
 */
async function getOpenShiftForCashRefund(
  tx: Prisma.TransactionClient,
  tenantId: string,
  storeId: string,
  userId: string,
): Promise<string> {
  const openShifts = await tx.shift.findMany({
    where: {
      tenantId,
      storeId,
      userId,
      status: "OPEN",
    },
    select: {
      id: true,
    },
    take: 2,
  });

  if (openShifts.length === 0) {
    throw new SaleReturnError(
      "An open shift is required to process a cash refund. Open a shift first.",
      409,
    );
  }

  if (openShifts.length > 1) {
    throw new SaleReturnError(
      "Multiple open shifts were found for this store. Resolve the open shifts before processing a cash refund.",
      409,
    );
  }

  return openShifts[0].id;
}

export async function getReturnableSaleItems(saleId: string) {
  const context = await requirePermission("sales.return");

  const { sale, stockTrackedProductIds } = await withTenant(
    context.tenantId,
    async (tx) => {
      const sale = await loadSaleForReturn(tx, context.tenantId, saleId);

      const stockTrackedProductIds = await getStockTrackedProductIdsAtSale(
        tx,
        context.tenantId,
        sale.id,
        sale.items.map((item) => item.productId),
      );

      return {
        sale,
        stockTrackedProductIds,
      };
    },
  );

  await requireStoreAccess(sale.storeId, context);

  if (!["COMPLETED", "PARTIALLY_REFUNDED"].includes(sale.status)) {
    throw new SaleReturnError(
      "Only completed or partially refunded sales can be returned.",
      409,
    );
  }

  const previousItems = getPreviouslyReturnedItems(sale);

  return {
    sale: {
      id: sale.id,
      receiptNo: sale.localReceiptNo,
      status: sale.status,
      storeId: sale.storeId,
      currency: sale.currency,
      soldAt: sale.soldAt.toISOString(),
      totalAmount: sale.totalAmount.toFixed(2),
    },

    items: sale.items.map((item) => {
      const previous = previousItems.get(item.id) ?? emptyPreviousAmounts();

      const remainingQuantity = item.quantity.minus(previous.quantity);

      return {
        saleItemId: item.id,
        productId: item.productId,
        productName: item.productName,
        sku: item.sku,
        soldQuantity: item.quantity.toFixed(3),
        alreadyReturnedQuantity: previous.quantity.toFixed(3),
        returnableQuantity: remainingQuantity.toFixed(3),
        unitPrice: item.unitPrice.toFixed(2),
        trackStock: stockTrackedProductIds.has(item.productId),
        returnable: remainingQuantity.gt(0),
      };
    }),
  };
}

export async function createSaleReturn(
  saleId: string,
  input: CreateSaleReturnInput,
) {
  const context = await requirePermission("sales.return");

  return withInventoryTransaction(context.tenantId, async (tx) => {
    const sale = await loadSaleForReturn(tx, context.tenantId, saleId);

    await requireStoreAccess(sale.storeId, context);

    if (!["COMPLETED", "PARTIALLY_REFUNDED"].includes(sale.status)) {
      throw new SaleReturnError(
        "Only completed or partially refunded sales can be returned.",
        409,
      );
    }

    const previousItems = getPreviouslyReturnedItems(sale);

    const saleItemsById = new Map(sale.items.map((item) => [item.id, item]));

    const requestedProductIds = input.items.map((item) => {
      const saleItem = saleItemsById.get(item.saleItemId);

      if (!saleItem) {
        throw new SaleReturnError(
          "One or more items do not belong to this sale.",
          422,
        );
      }

      return saleItem.productId;
    });

    const stockTrackedProductIds = await getStockTrackedProductIdsAtSale(
      tx,
      context.tenantId,
      sale.id,
      requestedProductIds,
    );

    const calculatedLines = input.items.map((requestedItem) => {
      const saleItem = saleItemsById.get(requestedItem.saleItemId);

      if (!saleItem) {
        throw new SaleReturnError(
          "One or more items do not belong to this sale.",
          422,
        );
      }

      return calculateReturnLine(
        saleItem,
        new Prisma.Decimal(requestedItem.quantity),
        previousItems.get(saleItem.id) ?? emptyPreviousAmounts(),
        requestedItem.disposition,
        stockTrackedProductIds.has(saleItem.productId),
      );
    });

    const subtotal = sumDecimals(calculatedLines.map((line) => line.subtotal));

    const discountAmount = sumDecimals(
      calculatedLines.map((line) => line.discountAmount),
    );

    const taxAmount = sumDecimals(
      calculatedLines.map((line) => line.taxAmount),
    );

    const totalAmount = sumDecimals(
      calculatedLines.map((line) => line.totalAmount),
    );

    const returnNumber = `RET-${Date.now()}-${randomUUID()
      .slice(0, 8)
      .toUpperCase()}`;

    const saleReturn = await tx.saleReturn.create({
      data: {
        tenantId: context.tenantId,
        saleId: sale.id,
        storeId: sale.storeId,
        processedById: context.user.id,
        returnNumber,
        status: "POSTED",
        subtotal,
        discountAmount,
        taxAmount,
        totalAmount,
        reason: input.reason || null,
        notes: input.notes || null,
      },
    });

    for (const line of calculatedLines) {
      const returnItem = await tx.saleReturnItem.create({
        data: {
          tenantId: context.tenantId,
          saleReturnId: saleReturn.id,
          saleItemId: line.saleItemId,
          productId: line.productId,
          quantity: line.quantity,
          unitPrice: line.unitPrice,
          discountAmount: line.discountAmount,
          taxableAmount: line.taxableAmount,
          taxAmount: line.taxAmount,
          totalAmount: line.totalAmount,
          disposition: line.disposition,
        },
      });

      // Only products that were stock-tracked at the original sale
      // can be restored to inventory.
      //
      // Only RESTOCK disposition increases sellable stock.
      // DAMAGED and QUARANTINE do not increase available inventory.
      if (line.trackStock && line.disposition === "RESTOCK") {
        await tx.inventoryMovement.create({
          data: {
            tenantId: context.tenantId,
            storeId: sale.storeId,
            productId: line.productId,
            saleId: sale.id,
            saleReturnItemId: returnItem.id,
            type: "RETURN",
            quantity: line.quantity,
            reference: returnNumber,
            notes: `Restocked returned item from sale ${sale.localReceiptNo}`,
          },
        });
      }
    }

    // A posted return is not necessarily a completed monetary refund.
    // Sale status changes only after an actual completed refund.

    return tx.saleReturn.findFirstOrThrow({
      where: {
        id: saleReturn.id,
        tenantId: context.tenantId,
      },
      include: {
        items: true,
        refunds: true,
      },
    });
  });
}

export async function listSaleReturns(storeId?: string) {
  const context = await requirePermission("sales.read");

  let accessibleStoreIds: string[];

  if (storeId) {
    await requireStoreAccess(storeId, context);
    accessibleStoreIds = [storeId];
  } else {
    accessibleStoreIds = context.stores
      .filter((store) => store.isActive)
      .map((store) => store.id);
  }

  if (accessibleStoreIds.length === 0) {
    return [];
  }

  return withTenant(context.tenantId, (tx) =>
    tx.saleReturn.findMany({
      where: {
        tenantId: context.tenantId,
        storeId: {
          in: accessibleStoreIds,
        },
      },
      include: {
        sale: {
          select: {
            id: true,
            localReceiptNo: true,
          },
        },
        items: true,
        refunds: true,
      },
      orderBy: {
        returnedAt: "desc",
      },
    }),
  );
}

export async function getSaleReturnDetail(returnId: string) {
  const context = await requirePermission("sales.read");

  const saleReturn = await withTenant(context.tenantId, (tx) =>
    tx.saleReturn.findFirst({
      where: {
        id: returnId,
        tenantId: context.tenantId,
      },
      include: {
        sale: {
          select: {
            id: true,
            localReceiptNo: true,
            status: true,
            currency: true,
          },
        },
        items: true,
        refunds: {
          orderBy: {
            refundedAt: "desc",
          },
        },
      },
    }),
  );

  if (!saleReturn) {
    throw new SaleReturnError("Sale return not found.", 404);
  }

  await requireStoreAccess(saleReturn.storeId, context);

  return saleReturn;
}

export async function createSaleRefund(
  returnId: string,
  input: CreateSaleRefundInput,
) {
  const context = await requirePermission("sales.refund");

  return withInventoryTransaction(context.tenantId, async (tx) => {
    const saleReturn = await tx.saleReturn.findFirst({
      where: {
        id: returnId,
        tenantId: context.tenantId,
      },
      include: {
        refunds: true,
      },
    });

    if (!saleReturn) {
      throw new SaleReturnError("Sale return not found.", 404);
    }

    await requireStoreAccess(saleReturn.storeId, context);

    if (saleReturn.status !== "POSTED") {
      throw new SaleReturnError(
        "Refunds can only be processed for posted returns.",
        409,
      );
    }

    const sale = await tx.sale.findFirst({
      where: {
        id: saleReturn.saleId,
        tenantId: context.tenantId,
      },
      include: {
        returns: {
          include: {
            refunds: true,
          },
        },
      },
    });

    if (!sale) {
      throw new SaleReturnError("Original sale not found.", 404);
    }

    if (!["COMPLETED", "PARTIALLY_REFUNDED"].includes(sale.status)) {
      throw new SaleReturnError(
        "Refunds cannot be processed for this sale.",
        409,
      );
    }

    // Calculate completed refunds for the current return.
    const previouslyRefunded = sumDecimals(
      saleReturn.refunds
        .filter((refund) => refund.status === "COMPLETED")
        .map((refund) => refund.amount),
    );

    const returnRemainingRefundable =
      saleReturn.totalAmount.minus(previouslyRefunded);

    // Calculate completed refunds across every return belonging
    // to the original sale.
    const allCompletedRefunds = sale.returns.flatMap((item) =>
      item.refunds
        .filter((refund) => refund.status === "COMPLETED")
        .map((refund) => refund.amount),
    );

    const completedRefundTotal = sumDecimals(allCompletedRefunds);

    const saleRemainingRefundable =
      sale.totalAmount.minus(completedRefundTotal);

    // Enforce both return-level and original-sale-level limits.
    const remainingRefundable = returnRemainingRefundable.lt(
      saleRemainingRefundable,
    )
      ? returnRemainingRefundable
      : saleRemainingRefundable;

    const refundAmount = new Prisma.Decimal(input.amount);

    if (
      refundAmount.lte(0) ||
      remainingRefundable.lte(0) ||
      refundAmount.gt(remainingRefundable)
    ) {
      throw new SaleReturnError(
        `Refund amount exceeds the remaining refundable amount. Available: ${remainingRefundable.toFixed(2)}.`,
        422,
      );
    }

    // Cash refunds must be associated with the cashier's open shift.
    // Non-cash refunds do not affect the cash drawer.
    const shiftId =
      input.method === "CASH"
        ? await getOpenShiftForCashRefund(
            tx,
            context.tenantId,
            saleReturn.storeId,
            context.user.id,
          )
        : null;

    const refundReference =
      input.reference?.trim() ||
      `RF-${Date.now()}-${randomUUID().slice(0, 8).toUpperCase()}`;

    const refund = await tx.saleRefund.create({
      data: {
        tenantId: context.tenantId,
        saleId: saleReturn.saleId,
        saleReturnId: saleReturn.id,
        processedById: context.user.id,
        shiftId,
        method: input.method,
        status: "COMPLETED",
        amount: refundAmount,
        reference: refundReference,
        notes: input.notes || null,
      },
    });

    const updatedCompletedRefundTotal = completedRefundTotal.plus(refundAmount);

    await tx.sale.update({
      where: {
        id_tenantId: {
          id: sale.id,
          tenantId: context.tenantId,
        },
      },
      data: {
        status: updatedCompletedRefundTotal.gte(sale.totalAmount)
          ? "REFUNDED"
          : "PARTIALLY_REFUNDED",
      },
    });

    return refund;
  });
}
