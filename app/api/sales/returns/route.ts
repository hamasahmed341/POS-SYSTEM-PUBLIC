import { NextResponse } from "next/server";

import { PosAuthorizationError } from "@/lib/auth/authorization";
import { listSaleReturns, SaleReturnError } from "@/lib/sales/sales-return";

export async function GET(request: Request): Promise<Response> {
  const url = new URL(request.url);
  try {
    const storeId = url.searchParams.get("storeId") || undefined;

    const returns = await listSaleReturns(storeId);

    return NextResponse.json({
      success: true,
      data: returns,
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

    console.error("Sale returns listing error:", error);

    return NextResponse.json(
      {
        success: false,
        message: "Unable to retrieve sale returns.",
      },
      { status: 500 },
    );
  }
}
