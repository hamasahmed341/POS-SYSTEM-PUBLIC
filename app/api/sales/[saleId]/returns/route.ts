import { NextResponse } from "next/server";
import { z } from "zod";

import { PosAuthorizationError } from "@/lib/auth/authorization";
import { createSaleReturn, SaleReturnError } from "@/lib/sales/sales-return";
import { createSaleReturnSchema } from "@/lib/validators/sales-return";

const saleIdSchema = z.string().uuid();

type RouteContext = {
  params: Promise<{
    saleId: string;
  }>;
};

export async function POST(
  request: Request,
  { params }: RouteContext,
): Promise<Response> {
  try {
    const { saleId } = await params;

    if (!saleIdSchema.safeParse(saleId).success) {
      return NextResponse.json(
        {
          success: false,
          message: "Invalid sale ID.",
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

    const parsed = createSaleReturnSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        {
          success: false,
          message: "Invalid sale return data.",
          errors: parsed.error.flatten(),
        },
        { status: 422 },
      );
    }

    const saleReturn = await createSaleReturn(saleId, parsed.data);

    return NextResponse.json(
      {
        success: true,
        message: "Sale return created successfully.",
        data: saleReturn,
      },
      { status: 201 },
    );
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

    if (error instanceof SaleReturnError) {
      return NextResponse.json(
        {
          success: false,
          message: error.message,
        },
        { status: error.statusCode },
      );
    }

    if (error instanceof Error && "code" in error && error.code === "P2034") {
      return NextResponse.json(
        {
          success: false,
          message:
            "The sale was modified by another operation. Please retry the return.",
        },
        { status: 409 },
      );
    }

    console.error("Create sale return error:", error);

    return NextResponse.json(
      {
        success: false,
        message: "Unable to create sale return.",
      },
      { status: 500 },
    );
  }
}
