import { NextRequest, NextResponse } from "next/server";
import { Prisma } from "@/lib/generated/prisma/client";

import { withTenant } from "@/lib/tenant-configs/tenant-db";
import {
  requireSupplierManagePermission,
  requireSupplierPermission,
  requireSupplierUpdatePermission,
} from "@/lib/api/supplier-permissions";
import { updateSupplierSchema } from "@/lib/validators/supplier";
import { PosAuthorizationError } from "@/lib/auth/authorization";

type RouteContext = {
  params: Promise<{
    supplierId: string;
  }>;
};

class SupplierNotFoundError extends Error {
  constructor() {
    super("Supplier not found.");
    this.name = "SupplierNotFoundError";
  }
}

function errorResponse(error: unknown) {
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

  if (error instanceof SupplierNotFoundError) {
    return NextResponse.json(
      {
        success: false,
        message: error.message,
      },
      { status: 404 },
    );
  }

  if (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    error.code === "P2002"
  ) {
    return NextResponse.json(
      {
        success: false,
        message: "A supplier with this code already exists.",
      },
      { status: 409 },
    );
  }

  console.error("Supplier detail API error:", error);

  return NextResponse.json(
    {
      success: false,
      message: "Unable to process the supplier request.",
    },
    { status: 500 },
  );
}

function isValidUuid(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
    value,
  );
}

export async function GET(
  _request: NextRequest,
  { params }: RouteContext,
): Promise<Response> {
  try {
    const { supplierId } = await params;

    if (!isValidUuid(supplierId)) {
      return NextResponse.json(
        {
          success: false,
          message: "Invalid supplier ID.",
        },
        { status: 400 },
      );
    }

    const context = await requireSupplierPermission();
    const tenantId = context.tenantId;

    const supplier = await withTenant(tenantId, async (tx) => {
      return tx.supplier.findFirst({
        where: {
          id: supplierId,
          tenantId,
        },
      });
    });

    if (!supplier) {
      throw new SupplierNotFoundError();
    }

    return NextResponse.json({
      success: true,
      data: supplier,
    });
  } catch (error) {
    return errorResponse(error);
  }
}

export async function PATCH(
  request: NextRequest,
  { params }: RouteContext,
): Promise<Response> {
  const { supplierId } = await params;

  if (!isValidUuid(supplierId)) {
    return NextResponse.json(
      {
        success: false,
        message: "Invalid supplier ID.",
      },
      { status: 400 },
    );
  }

  let body: unknown;

  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      {
        success: false,
        message: "Invalid JSON request body.",
      },
      { status: 400 },
    );
  }

  const parsed = updateSupplierSchema.safeParse(body);

  if (!parsed.success) {
    return NextResponse.json(
      {
        success: false,
        message: "Supplier validation failed.",
        errors: parsed.error.flatten(),
      },
      { status: 422 },
    );
  }

  try {
    const input = parsed.data;

    // Only the dedicated manage permission can change active status.
    const changesStatus = input.isActive !== undefined;

    const context = changesStatus
      ? await requireSupplierManagePermission()
      : await requireSupplierUpdatePermission();

    const tenantId = context.tenantId;

    const supplier = await withTenant(tenantId, async (tx) => {
      const existing = await tx.supplier.findFirst({
        where: {
          id: supplierId,
          tenantId,
        },
        select: {
          id: true,
        },
      });

      if (!existing) {
        throw new SupplierNotFoundError();
      }

      return tx.supplier.update({
        where: {
          id: supplierId,
          tenantId,
        },
        data: {
          ...(input.name !== undefined && { name: input.name }),
          ...(input.code !== undefined && {
            code: input.code || null,
          }),
          ...(input.contactPerson !== undefined && {
            contactPerson: input.contactPerson || null,
          }),
          ...(input.email !== undefined && {
            email: input.email || null,
          }),
          ...(input.phone !== undefined && {
            phone: input.phone || null,
          }),
          ...(input.address !== undefined && {
            address: input.address || null,
          }),
          ...(input.city !== undefined && {
            city: input.city || null,
          }),
          ...(input.taxRegistrationNo !== undefined && {
            taxRegistrationNo: input.taxRegistrationNo || null,
          }),
          ...(input.notes !== undefined && {
            notes: input.notes || null,
          }),
          ...(input.isActive !== undefined && {
            isActive: input.isActive,
          }),
        },
      });
    });

    return NextResponse.json({
      success: true,
      message: "Supplier updated successfully.",
      data: supplier,
    });
  } catch (error) {
    return errorResponse(error);
  }
}
