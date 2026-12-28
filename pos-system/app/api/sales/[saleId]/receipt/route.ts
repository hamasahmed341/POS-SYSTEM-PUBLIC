import { NextResponse } from "next/server";
import { z } from "zod";

import { Prisma } from "@/lib/generated/prisma/client";
import { withTenant } from "@/lib/tenant-configs/tenant-db";
import {
  PosAuthorizationError,
  requirePermission,
  requireStorePermission,
} from "@/lib/auth/authorization";
import { SaleNotFoundError } from "@/lib/sales/sales-read";


const saleIdSchema = z.string().uuid();

type RouteContext = {
  params: Promise<{
    saleId: string;
  }>;
};

function serializeMoney(value: Prisma.Decimal): string {
  return value.toFixed(2);
}

export async function GET(
  _request: Request,
  { params }: RouteContext,
): Promise<Response> {
  try {
    const { saleId } = await params;
    const parsedId = saleIdSchema.safeParse(saleId);

    if (!parsedId.success) {
      return NextResponse.json(
        {
          success: false,
          message: "Invalid sale ID.",
        },
        { status: 400 },
      );
    }

    const context = await requirePermission("sales.read");

    const sale = await withTenant(context.tenantId, async (tx) => {
      return tx.sale.findFirst({
        where: {
          id: parsedId.data,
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
          store: {
            select: {
              id: true,
              name: true,
              code: true,
              address: true,
              city: true,
              phone: true,
            },
          },
          terminal: {
            select: {
              id: true,
              name: true,
              code: true,
            },
          },
        },
      });
    });

    if (!sale) {
      throw new SaleNotFoundError();
    }

    await requireStorePermission("sales.read", sale.storeId);

    const cashPayments = sale.payments.filter(
      (payment) => payment.method === "CASH",
    );

    const cashReceived = cashPayments.reduce(
      (total, payment) => total.plus(payment.tenderedAmount ?? payment.amount),
      new Prisma.Decimal(0),
    );

    const cashChange = cashPayments.reduce(
      (total, payment) => total.plus(payment.changeAmount),
      new Prisma.Decimal(0),
    );

    const cashApplied = cashPayments.reduce(
      (total, payment) => total.plus(payment.amount),
      new Prisma.Decimal(0),
    );

    return NextResponse.json({
      success: true,
      data: {
        receipt: {
          receiptNo: sale.localReceiptNo,
          saleId: sale.id,
          status: sale.status,
          soldAt: sale.soldAt.toISOString(),
          currency: sale.currency,
        },

        store: sale.store,

        terminal: sale.terminal,

        totals: {
          subtotal: serializeMoney(sale.subtotal),
          discountAmount: serializeMoney(sale.discountAmount),
          taxAmount: serializeMoney(sale.taxAmount),
          fbrTaxAmount: serializeMoney(sale.fbrTaxAmount),
          praTaxAmount: serializeMoney(sale.praTaxAmount),
          totalAmount: serializeMoney(sale.totalAmount),
        },

        items: sale.items.map((item) => ({
          productName: item.productName,
          sku: item.sku,
          quantity: item.quantity.toFixed(3),
          unitPrice: serializeMoney(item.unitPrice),
          discountAmount: serializeMoney(item.discountAmount),
          taxableAmount: serializeMoney(item.taxableAmount),
          taxAuthority: item.taxAuthority,
          taxRate: item.taxRate?.toFixed(4) ?? null,
          taxAmount: serializeMoney(item.taxAmount),
          totalAmount: serializeMoney(item.totalAmount),
        })),

        payment: {
          methods: sale.payments.map((payment) => ({
            method: payment.method,
            amount: serializeMoney(payment.amount),
            tenderedAmount:
              payment.tenderedAmount === null
                ? null
                : serializeMoney(payment.tenderedAmount),
            changeAmount: serializeMoney(payment.changeAmount),
            reference: payment.reference,
          })),

          cash: {
            amountApplied: serializeMoney(cashApplied),
            amountReceived: serializeMoney(cashReceived),
            changeReturned: serializeMoney(cashChange),
          },
        },

        notes: sale.notes,
      },
    });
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

    if (error instanceof SaleNotFoundError) {
      return NextResponse.json(
        {
          success: false,
          message: error.message,
        },
        { status: 404 },
      );
    }

    console.error("Sale receipt error:", error);

    return NextResponse.json(
      {
        success: false,
        message: "Unable to retrieve receipt details.",
      },
      { status: 500 },
    );
  }
}
