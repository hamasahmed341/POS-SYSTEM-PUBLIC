import { NextRequest, NextResponse } from "next/server";
import { Prisma } from "@/lib/generated/prisma/client";

import {
  PosAuthorizationError,
  requireStorePermission,
} from "@/lib/auth/authorization";
import { withShiftTransaction } from "@/lib/shifts/shift-transaction";
import { openShiftSchema } from "@/lib/validators/shift";

class ShiftOpenError extends Error {
  constructor(
    message: string,
    public readonly statusCode = 400,
  ) {
    super(message);
    this.name = "ShiftOpenError";
  }
}

export async function POST(request: NextRequest): Promise<Response> {
  try {
    const body: unknown = await request.json();
    const parsed = openShiftSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        {
          success: false,
          message: "Invalid shift opening data.",
          errors: parsed.error.flatten(),
        },
        { status: 400 },
      );
    }

    const input = parsed.data;

    const { context, store } = await requireStorePermission(
      "shifts.open",
      input.storeId,
    );

    const shift = await withShiftTransaction(context.tenantId, async (tx) => {
      const terminal = await tx.terminal.findFirst({
        where: {
          id: input.terminalId,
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
        throw new ShiftOpenError(
          "Active terminal was not found in the selected store.",
          404,
        );
      }

      const existingShift = await tx.shift.findFirst({
        where: {
          tenantId: context.tenantId,
          terminalId: terminal.id,
          status: "OPEN",
        },
        select: {
          id: true,
          userId: true,
        },
      });

      if (existingShift) {
        throw new ShiftOpenError(
          existingShift.userId === context.user.id
            ? "You already have an open shift on this terminal."
            : "This terminal already has an open shift assigned to another user.",
          409,
        );
      }

      return tx.shift.create({
        data: {
          tenantId: context.tenantId,
          storeId: store.id,
          terminalId: terminal.id,
          userId: context.user.id,
          status: "OPEN",
          openingCash: new Prisma.Decimal(input.openingCash.toFixed(2)),
        },
        select: {
          id: true,
          tenantId: true,
          storeId: true,
          terminalId: true,
          userId: true,
          status: true,
          openingCash: true,
          openedAt: true,
        },
      });
    });

    return NextResponse.json(
      {
        success: true,
        message: "Shift opened successfully.",
        data: shift,
      },
      { status: 201 },
    );
  } catch (error) {
    if (error instanceof PosAuthorizationError) {
      return NextResponse.json(
        { success: false, message: error.message },
        { status: error.statusCode },
      );
    }

    if (error instanceof ShiftOpenError) {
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
          message: "Another shift operation is in progress. Please retry.",
        },
        { status: 409 },
      );
    }

    console.error("[POST /api/shifts/open]", error);

    return NextResponse.json(
      {
        success: false,
        message: "Unable to open shift.",
      },
      { status: 500 },
    );
  }
}
