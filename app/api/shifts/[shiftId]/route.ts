import { NextResponse } from "next/server";

import {
  PosAuthorizationError,
  requirePermission,
  requireStorePermission,
} from "@/lib/auth/authorization";
import { withTenant } from "@/lib/tenant-configs/tenant-db";

type RouteContext = {
  params: Promise<{ shiftId: string }>;
};

export async function GET(
  _request: Request,
  { params }: RouteContext,
): Promise<Response> {
  try {
    const { shiftId } = await params;

    const context = await requirePermission("shifts.read");

    const shift = await withTenant(context.tenantId, async (tx) => {
      return tx.shift.findFirst({
        where: {
          id: shiftId,
          tenantId: context.tenantId,
        },
        select: {
          id: true,
          tenantId: true,
          storeId: true,
          terminalId: true,
          userId: true,
          status: true,
          openingCash: true,
          closingCash: true,
          expectedCash: true,
          openedAt: true,
          closedAt: true,
          store: {
            select: {
              name: true,
              code: true,
            },
          },
          terminal: {
            select: {
              name: true,
              code: true,
            },
          },
          user: {
            select: {
              id: true,
              name: true,
              email: true,
            },
          },
        },
      });
    });

    if (!shift) {
      return NextResponse.json(
        { success: false, message: "Shift not found." },
        { status: 404 },
      );
    }

    await requireStorePermission("shifts.read", shift.storeId);

    return NextResponse.json({
      success: true,
      data: shift,
    });
  } catch (error) {
    if (error instanceof PosAuthorizationError) {
      return NextResponse.json(
        { success: false, message: error.message },
        { status: error.statusCode },
      );
    }

    console.error("[GET /api/shifts/[shiftId]]", error);

    return NextResponse.json(
      {
        success: false,
        message: "Unable to retrieve shift details.",
      },
      { status: 500 },
    );
  }
}
