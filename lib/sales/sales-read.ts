import "server-only";

import { Prisma } from "@/lib/generated/prisma/client";
import { withTenant } from "@/lib/tenant-configs/tenant-db";
import {
  requirePermission,
  requireStorePermission,
} from "@/lib/auth/authorization";

export class SaleNotFoundError extends Error {
  constructor() {
    super("Sale not found.");
    this.name = "SaleNotFoundError";
  }
}

export async function getAuthorizedSale(saleId: string) {
  const context = await requirePermission("sales.read");

  const sale = await withTenant(context.tenantId, async (tx) => {
    return tx.sale.findFirst({
      where: {
        id: saleId,
        tenantId: context.tenantId,
      },
      include: {
        items: {
          orderBy: {
            createdAt: "asc",
          },
        },
        payments: {
          orderBy: {
            paidAt: "asc",
          },
        },
      },
    });
  });

  if (!sale) {
    throw new SaleNotFoundError();
  }

  await requireStorePermission("sales.read", sale.storeId);

  return sale;
}

export function serializeSaleDetail(
  sale: Awaited<ReturnType<typeof getAuthorizedSale>>,
) {
  const taxableAmount = sale.items.reduce(
    (total, item) => total.plus(item.taxableAmount),
    new Prisma.Decimal(0),
  );

  return {
    id: sale.id,
    receiptNo: sale.localReceiptNo,
    status: sale.status,
    storeId: sale.storeId,
    terminalId: sale.terminalId,
    shiftId: sale.shiftId,
    currency: sale.currency,
    notes: sale.notes,
    soldAt: sale.soldAt.toISOString(),
    createdAt: sale.createdAt.toISOString(),

    totals: {
      subtotal: sale.subtotal.toFixed(2),
      discountAmount: sale.discountAmount.toFixed(2),
      taxableAmount: taxableAmount.toFixed(2),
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
