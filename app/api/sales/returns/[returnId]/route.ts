
import { NextResponse } from "next/server";

import { PosAuthorizationError } from "@/lib/auth/authorization";
import {
  getSaleReturnDetail,
  SaleReturnError,
} from "@/lib/sales/sales-return";

type RouteContext = {
  params: Promise<{
    returnId: string;
  }>;
};

export async function GET(
  _request: Request,
  { params }: RouteContext,
): Promise<Response> {
  try {
    const { returnId } = await params;
    const saleReturn = await getSaleReturnDetail(returnId);

    return NextResponse.json({
      success: true,
      data: saleReturn,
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

    console.error("Sale return detail error:", error);

    return NextResponse.json(
      {
        success: false,
        message: "Unable to retrieve sale return.",
      },
      { status: 500 },
    );
  }
}
