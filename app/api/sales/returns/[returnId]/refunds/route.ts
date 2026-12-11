import { NextResponse } from "next/server";
import { z } from "zod";

import { PosAuthorizationError } from "@/lib/auth/authorization";
import { createSaleRefund, SaleReturnError } from "@/lib/sales/sales-return";
import { createSaleRefundSchema } from "@/lib/validators/sales-return";

const returnIdSchema = z.string().uuid();

type RouteContext = {
  params: Promise<{
    returnId: string;
  }>;
};

export async function POST(
  request: Request,
  { params }: RouteContext,
): Promise<Response> {
  try {
    const { returnId } = await params;

    if (!returnIdSchema.safeParse(returnId).success) {
      return NextResponse.json(
        {
          success: false,
          message: "Invalid sale return ID.",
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

    const parsed = createSaleRefundSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        {
          success: false,
          message: "Invalid refund data.",
          errors: parsed.error.flatten(),
        },
        { status: 422 },
      );
    }

    const refund = await createSaleRefund(returnId, parsed.data);

    return NextResponse.json(
      {
        success: true,
        message: "Refund recorded successfully.",
        data: refund,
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
            "The refund was modified by another operation. Please retry.",
        },
        { status: 409 },
      );
    }

    console.error("Process sale refund error:", error);

    return NextResponse.json(
      {
        success: false,
        message: "Unable to process sale refund.",
      },
      { status: 500 },
    );
  }
}
