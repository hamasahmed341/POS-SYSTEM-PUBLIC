import { NextRequest, NextResponse } from "next/server";

import {
  PosAuthorizationError,
  requireStorePermission,
} from "@/lib/auth/authorization";
import { withTenant } from "@/lib/tenant-configs/tenant-db";

export async function GET(request: NextRequest): Promise<Response> {
  const storeId = request.nextUrl.searchParams.get("storeId");
  const terminalId = request.nextUrl.searchParams.get("terminalId");
  try {
    if (!storeId || !terminalId) {
      return NextResponse.json(
        {
          success: false,
          message: "storeId and terminalId are required.",
        },
        { status: 400 },
      );
    }

    const { context, store } = await requireStorePermission(
      "shifts.read",
      storeId,
    );

    const result = await withTenant(context.tenantId, async (tx) => {
      const terminal = await tx.terminal.findFirst({
        where: {
          id: terminalId,
          tenantId: context.tenantId,
          storeId: store.id,
          isActive: true,
        },
        select: {
          id: true,
          name: true,
          code: true,
        },
      });

      if (!terminal) {
        return { terminal: null, shift: null };
      }

      const shift = await tx.shift.findFirst({
        where: {
          tenantId: context.tenantId,
          storeId: store.id,
          terminalId: terminal.id,
          status: "OPEN",
        },
        select: {
          id: true,
          storeId: true,
          terminalId: true,
          userId: true,
          status: true,
          openingCash: true,
          openedAt: true,
        },
      });

      return { terminal, shift };
    });

    if (!result.terminal) {
      return NextResponse.json(
        {
          success: false,
          message: "Active terminal was not found in this store.",
        },
        { status: 404 },
      );
    }

    if (!result.shift) {
      return NextResponse.json({
        success: true,
        data: {
          hasOpenShift: false,
          shift: null,
        },
      });
    }

    const isCurrentUserShift = result.shift.userId === context.user.id;

    return NextResponse.json({
      success: true,
      data: {
        hasOpenShift: true,
        isCurrentUserShift,
        shift: isCurrentUserShift ? result.shift : null,
        message: isCurrentUserShift
          ? "Your active shift was found."
          : "This terminal is currently occupied by another cashier's shift.",
      },
    });
  } catch (error) {
    if (error instanceof PosAuthorizationError) {
      return NextResponse.json(
        { success: false, message: error.message },
        { status: error.statusCode },
      );
    }

    console.error("[GET /api/shifts/current]", error);

    return NextResponse.json(
      {
        success: false,
        message: "Unable to retrieve current shift.",
      },
      { status: 500 },
    );
  }
}
