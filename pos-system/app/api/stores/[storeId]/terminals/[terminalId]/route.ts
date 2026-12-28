import { NextRequest, NextResponse } from "next/server";
import { Prisma } from "@/lib/generated/prisma/client";
import {
  PosAuthorizationError,
  requireStorePermission,
} from "@/lib/auth/authorization";
import { withTenant } from "@/lib/tenant-configs/tenant-db";
import { updateTerminalSchema } from "@/lib/validators/terminal";

type RouteContext = {
  params: Promise<{
    storeId: string;
    terminalId: string;
  }>;
};

export async function PATCH(
  request: NextRequest,
  { params }: RouteContext,
): Promise<Response> {
  try {
    const { storeId, terminalId } = await params;

    const body: unknown = await request.json();
    const parsed = updateTerminalSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        {
          success: false,
          message: "Invalid terminal data.",
          errors: parsed.error.flatten(),
        },
        { status: 400 },
      );
    }

    const { context } = await requireStorePermission(
      "terminals.manage",
      storeId,
    );

    const input = parsed.data;

    const terminal = await withTenant(context.tenantId, async (tx) => {
      const existingTerminal = await tx.terminal.findFirst({
        where: {
          id: terminalId,
          tenantId: context.tenantId,
          storeId,
        },
        select: {
          id: true,
        },
      });

      if (!existingTerminal) {
        return null;
      }

      return tx.terminal.update({
        where: {
          id: terminalId,
        },
        data: {
          ...(input.name !== undefined && { name: input.name }),
          ...(input.code !== undefined && {
            code: input.code.toUpperCase(),
          }),
          ...(input.isActive !== undefined && {
            isActive: input.isActive,
          }),
        },
        select: {
          id: true,
          storeId: true,
          name: true,
          code: true,
          isActive: true,
          lastSyncAt: true,
          createdAt: true,
          updatedAt: true,
        },
      });
    });

    if (!terminal) {
      return NextResponse.json(
        { success: false, message: "Terminal not found in this store." },
        { status: 404 },
      );
    }

    return NextResponse.json({
      success: true,
      message: "Terminal updated successfully.",
      data: terminal,
    });
  } catch (error) {
    if (error instanceof PosAuthorizationError) {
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
          message: "A terminal with this code already exists.",
        },
        { status: 409 },
      );
    }

    console.error(
      "[PATCH /api/stores/[storeId]/terminals/[terminalId]]",
      error,
    );

    return NextResponse.json(
      { success: false, message: "Unable to update terminal." },
      { status: 500 },
    );
  }
}
