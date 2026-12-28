import { NextRequest, NextResponse } from "next/server";
import { Prisma } from "@/lib/generated/prisma/client";
import {
  PosAuthorizationError,
  requireStorePermission,
} from "@/lib/auth/authorization";
import { withTenant } from "@/lib/tenant-configs/tenant-db";
import { createTerminalSchema } from "@/lib/validators/terminal";

type RouteContext = {
  params: Promise<{ storeId: string }>;
};

export async function GET(
  _request: NextRequest,
  { params }: RouteContext,
): Promise<Response> {
  try {
    const { storeId } = await params;

    const { context } = await requireStorePermission("terminals.read", storeId);

    const terminals = await withTenant(context.tenantId, (tx) =>
      tx.terminal.findMany({
        where: {
          tenantId: context.tenantId,
          storeId,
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
        orderBy: {
          createdAt: "asc",
        },
      }),
    );

    return NextResponse.json({
      success: true,
      data: terminals,
    });
  } catch (error) {
    if (error instanceof PosAuthorizationError) {
      return NextResponse.json(
        { success: false, message: error.message },
        { status: error.statusCode },
      );
    }

    console.error("[GET /api/stores/[storeId]/terminals]", error);

    return NextResponse.json(
      { success: false, message: "Unable to retrieve terminals." },
      { status: 500 },
    );
  }
}

export async function POST(
  request: NextRequest,
  { params }: RouteContext,
): Promise<Response> {
  try {
    const { storeId } = await params;

    let body: unknown;

    try {
      body = await request.json();
    } catch {
      return NextResponse.json(
        {
          success: false,
          message: "Request body must contain valid JSON.",
        },
        { status: 400 },
      );
    }

    const parsed = createTerminalSchema.safeParse(body);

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

    const terminal = await withTenant(context.tenantId, (tx) =>
      tx.terminal.create({
        data: {
          tenantId: context.tenantId,
          storeId,
          name: input.name,
          code: input.code.toUpperCase(),
          isActive: true,
        },
        select: {
          id: true,
          storeId: true,
          name: true,
          code: true,
          isActive: true,
          lastSyncAt: true,
          createdAt: true,
        },
      }),
    );

    return NextResponse.json(
      {
        success: true,
        message: "Terminal registered successfully.",
        data: terminal,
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

    console.error("[POST /api/stores/[storeId]/terminals]", error);

    return NextResponse.json(
      { success: false, message: "Unable to register terminal." },
      { status: 500 },
    );
  }
}
