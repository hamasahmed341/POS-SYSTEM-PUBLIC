import { randomUUID } from "node:crypto";

import { NextRequest, NextResponse } from "next/server";
import { Prisma } from "@/lib/generated/prisma/client";

import {
  PosAuthorizationError,
  requireStorePermission,
} from "@/lib/auth/authorization";
import { withInventoryTransaction } from "@/lib/inventory/inventory-transaction";
import { calculateStock } from "@/lib/inventory/calculator";
import {
  calculateSaleLine,
  calculateSaleTotals,
} from "@/lib/sales/tax-calculator";
import { enqueueFiscalJobs } from "@/lib/fiscal/enqueue-fiscal-jobs";
import { checkoutSchema } from "@/lib/validators/checkout";

class CheckoutError extends Error {
  constructor(
    message: string,
    public readonly statusCode: number = 400,
  ) {
    super(message);
    this.name = "CheckoutError";
  }
}

function money(value: string | number | Prisma.Decimal): Prisma.Decimal {
  return new Prisma.Decimal(value).toDecimalPlaces(
    2,
    Prisma.Decimal.ROUND_HALF_UP,
  );
}

function createReceiptNumber(): string {
  const date = new Date();
  const datePart = [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, "0"),
    String(date.getDate()).padStart(2, "0"),
  ].join("");

  return `POS-${datePart}-${randomUUID().slice(0, 8).toUpperCase()}`;
}

function serializeSale(sale: {
  id: string;
  localReceiptNo: string;
  status: string;
  subtotal: Prisma.Decimal;
  discountAmount: Prisma.Decimal;
  taxAmount: Prisma.Decimal;
  fbrTaxAmount: Prisma.Decimal;
  praTaxAmount: Prisma.Decimal;
  totalAmount: Prisma.Decimal;
  currency: string;
  notes: string | null;
  soldAt: Date;
  items: Array<{
    id: string;
    productId: string;
    productName: string;
    sku: string;
    quantity: Prisma.Decimal;
    unitPrice: Prisma.Decimal;
    discountAmount: Prisma.Decimal;
    taxableAmount: Prisma.Decimal;
    taxAuthority: string | null;
    taxRate: Prisma.Decimal | null;
    taxAmount: Prisma.Decimal;
    totalAmount: Prisma.Decimal;
  }>;
  payments: Array<{
    id: string;
    method: string;
    status: string;
    amount: Prisma.Decimal;
    tenderedAmount: Prisma.Decimal | null;
    changeAmount: Prisma.Decimal;
    reference: string | null;
    paidAt: Date;
  }>;
}) {
  return {
    id: sale.id,
    receiptNo: sale.localReceiptNo,
    status: sale.status,
    currency: sale.currency,
    notes: sale.notes,
    soldAt: sale.soldAt.toISOString(),

    totals: {
      subtotal: sale.subtotal.toFixed(2),
      discountAmount: sale.discountAmount.toFixed(2),
      taxAmount: sale.taxAmount.toFixed(2),
      fbrTaxAmount: sale.fbrTaxAmount.toFixed(2),
      praTaxAmount: sale.praTaxAmount.toFixed(2),
      totalAmount: sale.totalAmount.toFixed(2),
    },

    items: sale.items.map((item) => ({
      id: item.id,
      productId: item.productId,
      productName: item.productName,
      sku: item.sku,
      quantity: item.quantity.toFixed(3),
      unitPrice: item.unitPrice.toFixed(2),
      discountAmount: item.discountAmount.toFixed(2),
      taxableAmount: item.taxableAmount.toFixed(2),
      taxAuthority: item.taxAuthority,
      taxRate: item.taxRate?.toFixed(4) ?? null,
      taxAmount: item.taxAmount.toFixed(2),
      totalAmount: item.totalAmount.toFixed(2),
    })),

    payments: sale.payments.map((payment) => ({
      id: payment.id,
      method: payment.method,
      status: payment.status,
      amount: payment.amount.toFixed(2),
      tenderedAmount: payment.tenderedAmount?.toFixed(2) ?? null,
      changeAmount: payment.changeAmount.toFixed(2),
      reference: payment.reference,
      paidAt: payment.paidAt.toISOString(),
    })),
  };
}

export async function POST(request: NextRequest): Promise<Response> {
  let requestBody: unknown;

  try {
    requestBody = await request.json();
  } catch {
    return NextResponse.json(
      {
        success: false,
        message: "Invalid JSON request body.",
      },
      { status: 400 },
    );
  }

  const parsed = checkoutSchema.safeParse(requestBody);

  if (!parsed.success) {
    return NextResponse.json(
      {
        success: false,
        message: "Checkout validation failed.",
        errors: parsed.error.flatten(),
      },
      { status: 422 },
    );
  }

  const input = parsed.data;

  try {
    const { context } = await requireStorePermission(
      "sales.create",
      input.storeId,
    );

    const tenantId = context.tenantId;
    const userId = context.user.id;
    const now = new Date();

    const result = await withInventoryTransaction(tenantId, async (tx) => {
      // Idempotency:
      // A retry from the same tenant, store, terminal and cashier
      // returns the original sale instead of creating a duplicate.
      const existingSale = await tx.sale.findFirst({
        where: {
          tenantId,
          storeId: input.storeId,
          terminalId: input.terminalId,
          userId,
          idempotencyKey: input.idempotencyKey,
        },
        include: {
          items: true,
          payments: true,
        },
      });

      if (existingSale) {
        return {
          sale: existingSale,
          replayed: true,
        };
      }

      // Verify the terminal belongs to the authorized active store.
      const terminal = await tx.terminal.findFirst({
        where: {
          id: input.terminalId,
          tenantId,
          storeId: input.storeId,
          isActive: true,
        },
        select: {
          id: true,
        },
      });

      if (!terminal) {
        throw new CheckoutError(
          "The selected terminal is inactive or does not belong to this store.",
          422,
        );
      }

      // A checkout must be associated with this cashier's open shift.
      const shift = await tx.shift.findFirst({
        where: {
          ...(input.shiftId ? { id: input.shiftId } : {}),
          tenantId,
          storeId: input.storeId,
          terminalId: input.terminalId,
          userId,
          status: "OPEN",
        },
        select: {
          id: true,
        },
      });

      if (!shift) {
        throw new CheckoutError(
          "An open shift for this cashier and terminal is required.",
          409,
        );
      }

      const productIds = [
        ...new Set(input.items.map((item) => item.productId)),
      ];

      const products = await tx.product.findMany({
        where: {
          tenantId,
          id: { in: productIds },
          status: "ACTIVE",
          deletedAt: null,
        },
        include: {
          taxRate: true,
          prices: {
            where: {
              effectiveFrom: { lte: now },
              OR: [{ effectiveTo: null }, { effectiveTo: { gt: now } }],
            },
            orderBy: {
              effectiveFrom: "desc",
            },
            take: 1,
          },
        },
      });

      const productById = new Map(
        products.map((product) => [product.id, product]),
      );

      if (productById.size !== productIds.length) {
        throw new CheckoutError(
          "One or more products do not exist, are inactive, or are unavailable.",
          422,
        );
      }

      const calculatedLines = input.items.map((item) => {
        const product = productById.get(item.productId);

        if (!product) {
          throw new CheckoutError("A requested product was not found.", 422);
        }

        const currentPrice = product.prices[0];

        if (!currentPrice) {
          throw new CheckoutError(
            `No active price is configured for product "${product.name}".`,
            422,
          );
        }

        const assignedTax = product.taxRate;

        if (assignedTax && !assignedTax.authority && assignedTax.rate.gt(0)) {
          throw new CheckoutError(
            `Tax authority is missing for product "${product.name}".`,
            422,
          );
        }

        const line = calculateSaleLine(
          {
            quantity: item.quantity,
            unitPrice: currentPrice.price,
            discountAmount: "0",
            taxRate: assignedTax
              ? {
                  rate: assignedTax.rate,
                  authority: assignedTax.authority,
                  isInclusive: assignedTax.isInclusive,
                  isActive: assignedTax.isActive,
                  effectiveFrom: assignedTax.effectiveFrom,
                  effectiveTo: assignedTax.effectiveTo,
                }
              : null,
          },
          now,
        );

        return {
          product,
          line,
        };
      });

      const totals = calculateSaleTotals(
        calculatedLines.map((item) => item.line),
      );

      if (totals.totalAmount.lte(0)) {
        throw new CheckoutError("Sale total must be greater than zero.", 422);
      }

      // For cash, customer tender must cover the complete sale.
      // For non-cash methods, the amount applied equals the sale total.
      let tenderedAmount: Prisma.Decimal | null = null;
      let changeAmount = new Prisma.Decimal(0);

      if (input.payment.method === "CASH") {
        tenderedAmount = money(input.payment.tenderedAmount!);

        if (tenderedAmount.lt(totals.totalAmount)) {
          throw new CheckoutError(
            "Cash received cannot be less than the amount due.",
            422,
          );
        }

        changeAmount = money(tenderedAmount.minus(totals.totalAmount));
      }

      // Aggregate requested quantities by product before stock checks.
      const requestedQuantities = new Map<string, Prisma.Decimal>();

      for (const item of input.items) {
        const quantity = new Prisma.Decimal(item.quantity);
        const current =
          requestedQuantities.get(item.productId) ?? new Prisma.Decimal(0);

        requestedQuantities.set(item.productId, current.plus(quantity));
      }

      const trackedProductIds = products
        .filter((product) => product.trackStock)
        .map((product) => product.id);

      if (trackedProductIds.length > 0) {
        const movements = await tx.inventoryMovement.findMany({
          where: {
            tenantId,
            storeId: input.storeId,
            productId: { in: trackedProductIds },
          },
          select: {
            productId: true,
            type: true,
            quantity: true,
          },
        });

        const movementsByProduct = new Map<
          string,
          Array<{
            type: (typeof movements)[number]["type"];
            quantity: Prisma.Decimal;
          }>
        >();

        for (const movement of movements) {
          const current = movementsByProduct.get(movement.productId) ?? [];

          current.push({
            type: movement.type,
            quantity: movement.quantity,
          });

          movementsByProduct.set(movement.productId, current);
        }

        for (const productId of trackedProductIds) {
          const product = productById.get(productId)!;
          const currentStock = calculateStock(
            movementsByProduct.get(productId) ?? [],
          );
          const requested =
            requestedQuantities.get(productId) ?? new Prisma.Decimal(0);

          if (!product.allowNegativeStock && currentStock.lt(requested)) {
            throw new CheckoutError(
              `Insufficient stock for "${product.name}". Available: ${currentStock.toFixed(3)}, requested: ${requested.toFixed(3)}.`,
              409,
            );
          }
        }
      }

      const receiptNo = createReceiptNumber();

      const sale = await tx.sale.create({
        data: {
          tenantId,
          storeId: input.storeId,
          terminalId: input.terminalId,
          userId,
          shiftId: shift.id,

          localReceiptNo: receiptNo,
          idempotencyKey: input.idempotencyKey,

          status: "COMPLETED",

          subtotal: totals.subtotal,
          discountAmount: totals.discountAmount,
          taxAmount: totals.taxAmount,
          fbrTaxAmount: totals.fbrTaxAmount,
          praTaxAmount: totals.praTaxAmount,
          totalAmount: totals.totalAmount,

          notes: input.notes || null,
          soldAt: now,
        },
        select: {
          id: true,
        },
      });

      await tx.saleItem.createMany({
        data: calculatedLines.map(({ product, line }) => ({
          tenantId,
          saleId: sale.id,
          productId: product.id,

          productName: product.name,
          sku: product.sku,

          quantity: line.quantity,
          unitPrice: line.unitPrice,
          discountAmount: line.discountAmount,

          taxableAmount: line.taxableAmount,
          taxAuthority: line.taxAuthority,
          taxRate: line.taxRate,
          taxAmount: line.taxAmount,

          totalAmount: line.totalAmount,
        })),
      });

      await tx.payment.create({
        data: {
          tenantId,
          saleId: sale.id,

          method: input.payment.method,
          status: "COMPLETED",

          amount: totals.totalAmount,
          tenderedAmount,
          changeAmount,

          reference: input.payment.reference || null,
          paidAt: now,
        },
      });

      const stockMovements = calculatedLines
        .filter(({ product }) => product.trackStock)
        .map(({ product, line }) => ({
          tenantId,
          storeId: input.storeId,
          productId: product.id,
          saleId: sale.id,

          type: "SALE" as const,
          quantity: line.quantity,

          reference: receiptNo,
          notes: `Sale ${receiptNo}`,
        }));

      if (stockMovements.length > 0) {
        await tx.inventoryMovement.createMany({
          data: stockMovements,
        });
      }

      // Queue one fiscal job per applicable authority.
      // This runs inside the checkout transaction, so sale and fiscal
      // queue records are committed or rolled back together.
      await enqueueFiscalJobs(tx, {
        tenantId,
        saleId: sale.id,
        authorities: calculatedLines.map(({ line }) => line.taxAuthority),
      });

      const completeSale = await tx.sale.findFirst({
        where: {
          id: sale.id,
          tenantId,
        },
        include: {
          items: true,
          payments: true,
        },
      });

      if (!completeSale) {
        throw new Error("The completed sale could not be retrieved.");
      }

      return {
        sale: completeSale,
        replayed: false,
      };
    });

    return NextResponse.json(
      {
        success: true,
        replayed: result.replayed,
        message: result.replayed
          ? "This checkout was already processed."
          : "Sale completed successfully.",
        data: serializeSale(result.sale),
      },
      {
        status: result.replayed ? 200 : 201,
      },
    );
  } catch (error) {
    if (error instanceof PosAuthorizationError) {
      return NextResponse.json(
        {
          success: false,
          message: error.message,
          code: error.code,
        },
        { status: error.statusCode },
      );
    }

    if (error instanceof CheckoutError) {
      return NextResponse.json(
        {
          success: false,
          message: error.message,
        },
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
          message:
            "A conflicting checkout was detected. Retry using the same idempotency key.",
        },
        { status: 409 },
      );
    }

    console.error("Sales checkout error:", error);

    return NextResponse.json(
      {
        success: false,
        message: "Unable to complete the sale.",
      },
      { status: 500 },
    );
  }
}
