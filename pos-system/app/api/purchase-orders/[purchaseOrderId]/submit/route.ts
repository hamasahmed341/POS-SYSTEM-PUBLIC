
import { NextResponse } from "next/server";
import {
  PosAuthorizationError,
  requirePermission,
  requireStorePermission,
} from "@/lib/auth/authorization";
import { withTenant } from "@/lib/tenant-configs/tenant-db";

type RouteContext = {
  params: Promise<{ purchaseOrderId: string }>;
};

function isValidId(value: string) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}

export async function POST(
  _request: Request,
  { params }: RouteContext,
) {
  try {
    const { purchaseOrderId } = await params;

    if (!isValidId(purchaseOrderId)) {
      return NextResponse.json(
        { success: false, message: "Invalid purchase order ID." },
        { status: 400 },
      );
    }

    const context = await requirePermission("purchases.approve");

    const existing = await withTenant(
      context.tenantId,
      (tx) => tx.purchaseOrder.findFirst({
        where: {
          id: purchaseOrderId,
          tenantId: context.tenantId,
        },
        select: {
          id: true,
          storeId: true,
          status: true,
          items: {
            select: { id: true },
          },
        },
      }),
    );

    if (!existing) {
      return NextResponse.json(
        { success: false, message: "Purchase order not found." },
        { status: 404 },
      );
    }

    await requireStorePermission("purchases.approve", existing.storeId);

    if (existing.status !== "DRAFT") {
      return NextResponse.json(
        {
          success: false,
          message: "Only draft purchase orders can be submitted.",
        },
        { status: 409 },
      );
    }

    if (existing.items.length === 0) {
      return NextResponse.json(
        {
          success: false,
          message: "A purchase order must contain at least one item.",
        },
        { status: 422 },
      );
    }

    const updated = await withTenant(context.tenantId, async (tx) => {
      const result = await tx.purchaseOrder.updateMany({
        where: {
          id: purchaseOrderId,
          tenantId: context.tenantId,
          status: "DRAFT",
        },
        data: {
          status: "ORDERED",
          orderedAt: new Date(),
        },
      });

      return result.count;
    });

    if (updated !== 1) {
      return NextResponse.json(
        {
          success: false,
          message: "Purchase order was modified by another request. Please refresh and try again.",
        },
        { status: 409 },
      );
    }

    const purchaseOrder = await withTenant(
      context.tenantId,
      (tx) => tx.purchaseOrder.findFirst({
        where: {
          id: purchaseOrderId,
          tenantId: context.tenantId,
        },
        include: {
          supplier: true,
          store: true,
          items: {
            include: { product: true },
          },
        },
      }),
    );

    return NextResponse.json({
      success: true,
      message: "Purchase order submitted successfully.",
      data: purchaseOrder,
    });
  } catch (error) {
    if (error instanceof PosAuthorizationError) {
      return NextResponse.json(
        { success: false, message: error.message },
        { status: error.statusCode },
      );
    }

    console.error("Purchase order submission error:", error);

    return NextResponse.json(
      { success: false, message: "An unexpected error occurred." },
      { status: 500 },
    );
  }
}
