
import { NextRequest, NextResponse } from "next/server";
import {
  PosAuthorizationError,
  requirePermission,
  requireStorePermission,
} from "@/lib/auth/authorization";
import { withTenant } from "@/lib/tenant-configs/tenant-db";

type RouteContext = {
  params: Promise<{ receiptId: string }>;
};

function isValidId(value: string) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
    value,
  );
}

export async function GET(
  _request: NextRequest,
  { params }: RouteContext,
) {
  try {
    const { receiptId } = await params;

    if (!isValidId(receiptId)) {
      return NextResponse.json(
        { success: false, message: "Invalid goods receipt ID." },
        { status: 400 },
      );
    }

    const context = await requirePermission("purchases.read");

    const receipt = await withTenant(
      context.tenantId,
      (tx) => tx.goodsReceipt.findFirst({
        where: {
          id: receiptId,
          tenantId: context.tenantId,
        },
        include: {
          purchaseOrder: {
            include: {
              supplier: true,
            },
          },
          store: true,
          items: {
            include: {
              product: true,
              purchaseOrderItem: true,
              inventoryMovement: true,
            },
            orderBy: {
              createdAt: "asc",
            },
          },
        },
      }),
    );

    if (!receipt) {
      return NextResponse.json(
        { success: false, message: "Goods receipt not found." },
        { status: 404 },
      );
    }

    await requireStorePermission("purchases.read", receipt.storeId);

    return NextResponse.json({
      success: true,
      data: receipt,
    });
  } catch (error) {
    if (error instanceof PosAuthorizationError) {
      return NextResponse.json(
        { success: false, message: error.message },
        { status: error.statusCode },
      );
    }

    console.error("Goods receipt detail error:", error);

    return NextResponse.json(
      { success: false, message: "An unexpected error occurred." },
      { status: 500 },
    );
  }
}
