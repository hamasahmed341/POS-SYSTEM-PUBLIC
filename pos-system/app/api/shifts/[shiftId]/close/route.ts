import { NextRequest, NextResponse } from "next/server";
import { Prisma } from "@/lib/generated/prisma/client";
import {
  PosAuthorizationError,
  requirePermission,
  requireStorePermission,
} from "@/lib/auth/authorization";
import { withTenant } from "@/lib/tenant-configs/tenant-db";
import { withInventoryTransaction } from "@/lib/inventory/inventory-transaction";
import { shiftCloseSchema } from "@/lib/validators/shift-close";

class ShiftCloseError extends Error {
  constructor(
    message: string,
    public readonly statusCode: number,
  ) {
    super(message);
    this.name = "ShiftCloseError";
  }
}

type RouteContext = {
  params: Promise<{
    shiftId: string;
  }>;
};

function money(value: Prisma.Decimal): string {
  return value.toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP).toFixed(2);
}

export async function POST(request: NextRequest, { params }: RouteContext) {
  try {
    const { shiftId } = await params;

    const validId =
      /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
        shiftId,
      );

    if (!validId) {
      return NextResponse.json(
        { success: false, message: "Invalid shift ID." },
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

    const parsed = shiftCloseSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        {
          success: false,
          message: "Invalid closing cash amount.",
          errors: parsed.error.flatten(),
        },
        { status: 422 },
      );
    }

    const context = await requirePermission("shifts.close");

    const existingShift = await withTenant(context.tenantId, async (tx) =>
      tx.shift.findFirst({
        where: {
          id: shiftId,
          tenantId: context.tenantId,
        },
        select: {
          id: true,
          storeId: true,
          status: true,
        },
      }),
    );

    if (!existingShift) {
      return NextResponse.json(
        { success: false, message: "Shift not found." },
        { status: 404 },
      );
    }

    await requireStorePermission("shifts.close", existingShift.storeId);

    const closingCash = new Prisma.Decimal(parsed.data.closingCash);

    const result = await withInventoryTransaction(
      context.tenantId,
      async (tx) => {
        const shift = await tx.shift.findFirst({
          where: {
            id: shiftId,
            tenantId: context.tenantId,
          },
          select: {
            id: true,
            storeId: true,
            terminalId: true,
            userId: true,
            status: true,
            openingCash: true,
          },
        });

        if (!shift) {
          throw new ShiftCloseError("Shift not found.", 404);
        }

        if (shift.status !== "OPEN") {
          throw new ShiftCloseError(
            "This shift is already closed or is not open.",
            409,
          );
        }

        // Include original cash payments even when a sale has subsequently
        // become partially refunded or fully refunded.
        const cashPayments = await tx.payment.aggregate({
          where: {
            tenantId: context.tenantId,
            method: "CASH",
            status: "COMPLETED",
            sale: {
              is: {
                tenantId: context.tenantId,
                shiftId: shift.id,
                status: {
                  in: ["COMPLETED", "PARTIALLY_REFUNDED", "REFUNDED"],
                },
              },
            },
          },
          _sum: {
            amount: true,
          },
        });

        const cashSales = cashPayments._sum.amount ?? new Prisma.Decimal(0);

        // Only completed cash refunds assigned to this shift reduce
        // the physical cash expected in its drawer.
        const cashRefundPayments = await tx.saleRefund.aggregate({
          where: {
            tenantId: context.tenantId,
            shiftId: shift.id,
            method: "CASH",
            status: "COMPLETED",
          },
          _sum: {
            amount: true,
          },
        });

        const cashRefunds =
          cashRefundPayments._sum.amount ?? new Prisma.Decimal(0);

        const openingCash = new Prisma.Decimal(shift.openingCash);

        // Expected drawer cash:
        // Opening cash + cash sales - cash refunds.
        const expectedCash = openingCash
          .plus(cashSales)
          .minus(cashRefunds)
          .toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);

        const difference = closingCash
          .minus(expectedCash)
          .toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);

        const closedAt = new Date();

        const updateResult = await tx.shift.updateMany({
          where: {
            id: shift.id,
            tenantId: context.tenantId,
            status: "OPEN",
          },
          data: {
            status: "CLOSED",
            closingCash,
            expectedCash,
            closedAt,
          },
        });

        if (updateResult.count !== 1) {
          throw new ShiftCloseError(
            "The shift was closed by another request. Refresh and try again.",
            409,
          );
        }

        return {
          shiftId: shift.id,
          storeId: shift.storeId,
          terminalId: shift.terminalId,
          userId: shift.userId,
          status: "CLOSED" as const,
          openingCash: money(openingCash),
          cashSales: money(cashSales),
          cashRefunds: money(cashRefunds),
          expectedCash: money(expectedCash),
          closingCash: money(closingCash),
          difference: money(difference),
          reconciliationStatus: difference.isZero()
            ? "BALANCED"
            : difference.isPositive()
              ? "OVER"
              : "SHORT",
          closedAt: closedAt.toISOString(),
        };
      },
    );

    return NextResponse.json(
      {
        success: true,
        message: "Shift closed successfully.",
        data: result,
      },
      { status: 200 },
    );
  } catch (error) {
    if (error instanceof PosAuthorizationError) {
      return NextResponse.json(
        {
          success: false,
          message: error.message,
        },
        { status: error.statusCode },
      );
    }

    if (error instanceof ShiftCloseError) {
      return NextResponse.json(
        {
          success: false,
          message: error.message,
        },
        { status: error.statusCode },
      );
    }

    console.error("[SHIFT_CLOSE_ERROR]", error);

    return NextResponse.json(
      {
        success: false,
        message: "Unable to close the shift. Please try again.",
      },
      { status: 500 },
    );
  }
}
