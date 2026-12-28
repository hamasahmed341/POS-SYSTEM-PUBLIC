import { NextRequest, NextResponse } from "next/server";
import { Prisma } from "@/lib/generated/prisma/client";

import {
  PosAuthorizationError,
  requirePermission,
} from "@/lib/auth/authorization";
import { withTenant } from "@/lib/tenant-configs/tenant-db";
import { createStoreSchema } from "@/lib/validators/store";

export async function GET(): Promise<Response> {
  try {
    const context = await requirePermission("stores.read");

    const stores = await withTenant(context.tenantId, async (tx) => {
      return tx.store.findMany({
        where: {
          tenantId: context.tenantId,
          users: {
            some: {
              userId: context.user.id,
            },
          },
        },
        select: {
          id: true,
          name: true,
          code: true,
          address: true,
          city: true,
          phone: true,
          isActive: true,
          createdAt: true,
          updatedAt: true,
        },
        orderBy: {
          createdAt: "asc",
        },
      });
    });

    return NextResponse.json({
      success: true,
      data: stores,
    });
  } catch (error) {
    if (error instanceof PosAuthorizationError) {
      return NextResponse.json(
        { success: false, message: error.message },
        { status: error.statusCode },
      );
    }

    console.error("[GET /api/stores]", error);

    return NextResponse.json(
      { success: false, message: "Unable to retrieve stores." },
      { status: 500 },
    );
  }
}

export async function POST(request: NextRequest): Promise<Response> {
  try {
    const body: unknown = await request.json();
    const parsed = createStoreSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        {
          success: false,
          message: "Invalid store data.",
          errors: parsed.error.flatten(),
        },
        { status: 400 },
      );
    }

    const context = await requirePermission("stores.manage");
    const input = parsed.data;

    const store = await withTenant(context.tenantId, async (tx) => {
      const createdStore = await tx.store.create({
        data: {
          tenantId: context.tenantId,
          name: input.name,
          code: input.code.toUpperCase(),
          address: input.address ?? null,
          city: input.city ?? null,
          phone: input.phone ?? null,
          isActive: true,
        },
        select: {
          id: true,
          name: true,
          code: true,
          address: true,
          city: true,
          phone: true,
          isActive: true,
          createdAt: true,
        },
      });

      await tx.userStore.create({
        data: {
          tenantId: context.tenantId,
          userId: context.user.id,
          storeId: createdStore.id,
        },
      });

      return createdStore;
    });

    return NextResponse.json(
      {
        success: true,
        message: "Store created successfully.",
        data: store,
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
          message: "A store with this code already exists in your tenant.",
        },
        { status: 409 },
      );
    }

    console.error("[POST /api/stores]", error);

    return NextResponse.json(
      { success: false, message: "Unable to create store." },
      { status: 500 },
    );
  }
}
