import { NextResponse } from "next/server";
import { z } from "zod";

import { PosAuthorizationError } from "@/lib/auth/authorization";
import {
  getReturnableSaleItems,
  SaleReturnError,
} from "@/lib/sales/sales-return";

const saleIdSchema = z.string().uuid();

type RouteContext = {
  params: Promise<{
    saleId: string;
  }>;
};

export async function GET(
  _request: Request,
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

    const data = await getReturnableSaleItems(saleId);

    return NextResponse.json({
      success: true,
      data,
    });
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

    console.error("Returnable sale items error:", error);

    return NextResponse.json(
      {
        success: false,
        message: "Unable to retrieve returnable sale items.",
      },
      { status: 500 },
    );
  }
}
