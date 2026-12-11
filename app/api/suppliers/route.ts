import { NextRequest, NextResponse } from "next/server";
import { Prisma } from "@/lib/generated/prisma/client";

import { withTenant } from "@/lib/tenant-configs/tenant-db";
import {
  requireSupplierCreatePermission,
  requireSupplierPermission,
} from "@/lib/api/supplier-permissions";
import { createSupplierSchema } from "@/lib/validators/supplier";
import { PosAuthorizationError } from "@/lib/auth/authorization";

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

  console.error("Supplier API error:", error);

  return NextResponse.json(
    {
      success: false,
      message: "Unable to process the supplier request.",
    },
    { status: 500 },
  );
}

export async function GET(request: NextRequest): Promise<Response> {
  try {
    const context = await requireSupplierPermission();

    const tenantId = context.tenantId;
    const searchParams = request.nextUrl.searchParams;

    const search = searchParams.get("search")?.trim() || "";
    const activeParam = searchParams.get("active");
    const page = Math.max(
      1,
      Number.parseInt(searchParams.get("page") || "1", 10) || 1,
    );
    const limit = Math.min(
      100,
      Math.max(1, Number.parseInt(searchParams.get("limit") || "20", 10) || 20),
    );

    const isActive =
      activeParam === "true"
        ? true
        : activeParam === "false"
          ? false
          : undefined;

    const where: Prisma.SupplierWhereInput = {
      tenantId,
      ...(isActive !== undefined ? { isActive } : {}),
      ...(search
        ? {
            OR: [
              { name: { contains: search, mode: "insensitive" } },
              { code: { contains: search, mode: "insensitive" } },
              {
                contactPerson: {
                  contains: search,
                  mode: "insensitive",
                },
              },
              { phone: { contains: search } },
              { email: { contains: search, mode: "insensitive" } },
            ],
          }
        : {}),
    };

    const result = await withTenant(tenantId, async (tx) => {
      const [suppliers, total] = await Promise.all([
        tx.supplier.findMany({
          where,
          orderBy: [{ name: "asc" }, { createdAt: "desc" }],
          skip: (page - 1) * limit,
          take: limit,
        }),
        tx.supplier.count({ where }),
      ]);

      return { suppliers, total };
    });

    return NextResponse.json({
      success: true,
      data: result.suppliers,
      pagination: {
        page,
        limit,
        total: result.total,
        totalPages: Math.ceil(result.total / limit),
      },
    });
  } catch (error) {
    return errorResponse(error);
  }
}

export async function POST(request: NextRequest): Promise<Response> {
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

  const parsed = createSupplierSchema.safeParse(body);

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
    const context = await requireSupplierCreatePermission();

    const tenantId = context.tenantId;
    const input = parsed.data;

    const supplier = await withTenant(tenantId, async (tx) => {
      return tx.supplier.create({
        data: {
          tenantId,
          name: input.name,
          code: input.code || null,
          contactPerson: input.contactPerson || null,
          email: input.email || null,
          phone: input.phone || null,
          address: input.address || null,
          city: input.city || null,
          taxRegistrationNo: input.taxRegistrationNo || null,
          notes: input.notes || null,
          isActive: input.isActive ?? true,
        },
      });
    });

    return NextResponse.json(
      {
        success: true,
        message: "Supplier created successfully.",
        data: supplier,
      },
      { status: 201 },
    );
  } catch (error) {
    return errorResponse(error);
  }
}
