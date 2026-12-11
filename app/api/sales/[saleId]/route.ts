import { NextResponse } from "next/server";
import { z } from "zod";

import { PosAuthorizationError } from "@/lib/auth/authorization";
import {
  getAuthorizedSale,
  SaleNotFoundError,
  serializeSaleDetail,
} from "@/lib/sales/sales-read";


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
    const parsedId = saleIdSchema.safeParse(saleId);

    if (!parsedId.success) {
      return NextResponse.json(
        {
          success: false,
          message: "Invalid sale ID.",
        },
        { status: 400 },
      );
    }

    const sale = await getAuthorizedSale(parsedId.data);

    return NextResponse.json({
      success: true,
      data: serializeSaleDetail(sale),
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

    if (error instanceof SaleNotFoundError) {
      return NextResponse.json(
        {
          success: false,
          message: error.message,
        },
        { status: 404 },
      );
    }

    console.error("Sale detail error:", error);

    return NextResponse.json(
      {
        success: false,
        message: "Unable to retrieve sale details.",
      },
      { status: 500 },
    );
  }
}