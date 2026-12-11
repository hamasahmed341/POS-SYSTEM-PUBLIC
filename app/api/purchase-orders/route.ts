import { randomUUID } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { Prisma } from "@/lib/generated/prisma/client";
import {
  requirePermission,
  requireStorePermission,
  PosAuthorizationError,
} from "@/lib/auth/authorization";
import { withTenant } from "@/lib/tenant-configs/tenant-db";
import { createPurchaseOrderSchema } from "@/lib/validators/purchase-order";

const PURCHASE_ORDER_STATUSES = [
  "DRAFT",
  "ORDERED",
  "PARTIALLY_RECEIVED",
  "RECEIVED",
  "CANCELLED",
] as const;

type PurchaseOrderStatus = (typeof PURCHASE_ORDER_STATUSES)[number];

function isPurchaseOrderStatus(value: string): value is PurchaseOrderStatus {
  return PURCHASE_ORDER_STATUSES.some((status) => status === value);
}

function authorizationError(error: unknown) {
  if (error instanceof PosAuthorizationError) {
    return NextResponse.json(
      { success: false, message: error.message },
      { status: error.statusCode },
    );
  }

  console.error("Purchase order API error:", error);

  return NextResponse.json(
    { success: false, message: "An unexpected error occurred." },
    { status: 500 },
  );
}

function parsePositiveInteger(value: string | null, fallback: number) {
  if (!value) return fallback;

  const parsed = Number.parseInt(value, 10);

  return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback;
}

function knownErrorResponse(error: unknown) {
  if (!(error instanceof Error)) return null;

  const knownErrors: Record<string, { message: string; status: number }> = {
    SUPPLIER_NOT_FOUND: {
      message: "Supplier was not found or is inactive.",
      status: 404,
    },
    STORE_NOT_FOUND: {
      message: "Store was not found or is inactive.",
      status: 404,
    },
    INVALID_PRODUCTS: {
      message: "One or more products were not found or are inactive.",
      status: 422,
    },
    DISCOUNT_EXCEEDS_SUBTOTAL: {
      message: "Discount cannot exceed the order subtotal.",
      status: 422,
    },
  };

  const known = knownErrors[error.message];

  if (!known) return null;

  return NextResponse.json(
    { success: false, message: known.message },
    { status: known.status },
  );
}

export async function GET(request: NextRequest) {
  try {
    const context = await requirePermission("purchases.read");
    const searchParams = request.nextUrl.searchParams;

    const page = parsePositiveInteger(searchParams.get("page"), 1);
    const limit = Math.min(
      parsePositiveInteger(searchParams.get("limit"), 20),
      100,
    );

    const search = searchParams.get("search")?.trim();
    const supplierId = searchParams.get("supplierId");
    const storeId = searchParams.get("storeId");
    const statusParam = searchParams.get("status");

    let status: PurchaseOrderStatus | undefined;

    if (statusParam) {
      if (!isPurchaseOrderStatus(statusParam)) {
        return NextResponse.json(
          {
            success: false,
            message: "Invalid purchase order status.",
          },
          { status: 400 },
        );
      }

      status = statusParam;
    }

    if (storeId) {
      await requireStorePermission("purchases.read", storeId);
    }

    const where: Prisma.PurchaseOrderWhereInput = {
      tenantId: context.tenantId,
      ...(supplierId ? { supplierId } : {}),
      ...(storeId ? { storeId } : {}),
      ...(status ? { status } : {}),
      ...(search
        ? {
            OR: [
              {
                orderNumber: {
                  contains: search,
                  mode: "insensitive",
                },
              },
              {
                supplier: {
                  is: {
                    name: {
                      contains: search,
                      mode: "insensitive",
                    },
                  },
                },
              },
            ],
          }
        : {}),
    };

    const result = await withTenant(context.tenantId, async (tx) => {
      const [orders, total] = await Promise.all([
        tx.purchaseOrder.findMany({
          where,
          include: {
            supplier: true,
            store: true,
            _count: {
              select: {
                items: true,
                goodsReceipts: true,
              },
            },
          },
          orderBy: {
            createdAt: "desc",
          },
          skip: (page - 1) * limit,
          take: limit,
        }),
        tx.purchaseOrder.count({ where }),
      ]);

      return { orders, total };
    });

    return NextResponse.json({
      success: true,
      data: result.orders,
      pagination: {
        page,
        limit,
        total: result.total,
        totalPages: Math.ceil(result.total / limit),
      },
    });
  } catch (error) {
    return authorizationError(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const body: unknown = await request.json().catch(() => null);
    const parsed = createPurchaseOrderSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        {
          success: false,
          message: "Invalid purchase order data.",
          errors: parsed.error.flatten(),
        },
        { status: 422 },
      );
    }

    const input = parsed.data;

    // This helper returns both the POS context and the authorized store.
    const authorization = await requireStorePermission(
      "purchases.create",
      input.storeId,
    );

    const { context, store: authorizedStore } = authorization;
    const tenantId = context.tenantId;

    const result = await withTenant(tenantId, async (tx) => {
      const [supplier, store, products] = await Promise.all([
        tx.supplier.findFirst({
          where: {
            id: input.supplierId,
            tenantId,
            isActive: true,
          },
          select: {
            id: true,
          },
        }),

        tx.store.findFirst({
          where: {
            id: authorizedStore.id,
            tenantId,
            isActive: true,
          },
          select: {
            id: true,
          },
        }),

        tx.product.findMany({
          where: {
            tenantId,
            id: {
              in: input.items.map((item) => item.productId),
            },
            status: "ACTIVE",
            deletedAt: null,
          },
          select: {
            id: true,
          },
        }),
      ]);

      if (!supplier) {
        throw new Error("SUPPLIER_NOT_FOUND");
      }

      if (!store) {
        throw new Error("STORE_NOT_FOUND");
      }

      if (products.length !== input.items.length) {
        throw new Error("INVALID_PRODUCTS");
      }

      const items = input.items.map((item) => {
        const quantity = new Prisma.Decimal(item.quantity);
        const unitCost = new Prisma.Decimal(item.unitCost);

        return {
          tenantId,
          productId: item.productId,
          quantity,
          receivedQuantity: new Prisma.Decimal(0),
          unitCost,
          lineTotal: quantity.mul(unitCost),
          notes: item.notes ?? null,
        };
      });

      const subtotal = items.reduce(
        (total, item) => total.add(item.lineTotal),
        new Prisma.Decimal(0),
      );

      const discountAmount = new Prisma.Decimal(input.discountAmount);

      if (discountAmount.greaterThan(subtotal)) {
        throw new Error("DISCOUNT_EXCEEDS_SUBTOTAL");
      }

      const totalAmount = subtotal.sub(discountAmount);

      const orderNumber = `PO-${Date.now()}-${randomUUID()
        .slice(0, 8)
        .toUpperCase()}`;

      // Create the purchase order first.
      const purchaseOrder = await tx.purchaseOrder.create({
        data: {
          tenantId,
          supplierId: supplier.id,
          storeId: store.id,
          createdById: context.user.id,
          orderNumber,
          status: "DRAFT",
          subtotal,
          discountAmount,
          totalAmount,
          expectedAt: input.expectedAt ?? null,
          notes: input.notes ?? null,
        },
        select: {
          id: true,
        },
      });

      // Create the items separately within the same transaction.
      // If item creation fails, the purchase order is rolled back too.
      await tx.purchaseOrderItem.createMany({
        data: items.map((item) => ({
          tenantId,
          purchaseOrderId: purchaseOrder.id,
          productId: item.productId,
          quantity: item.quantity,
          receivedQuantity: item.receivedQuantity,
          unitCost: item.unitCost,
          lineTotal: item.lineTotal,
          notes: item.notes,
        })),
      });

      return tx.purchaseOrder.findFirstOrThrow({
        where: {
          id: purchaseOrder.id,
          tenantId,
        },
        include: {
          supplier: true,
          store: true,
          items: {
            include: {
              product: true,
            },
            orderBy: {
              createdAt: "asc",
            },
          },
        },
      });
    });

    return NextResponse.json(
      {
        success: true,
        message: "Purchase order draft created successfully.",
        data: result,
      },
      { status: 201 },
    );
  } catch (error) {
    const knownResponse = knownErrorResponse(error);

    if (knownResponse) return knownResponse;

    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2002"
    ) {
      return NextResponse.json(
        {
          success: false,
          message: "Purchase order number already exists. Please retry.",
        },
        { status: 409 },
      );
    }

    return authorizationError(error);
  }
}
