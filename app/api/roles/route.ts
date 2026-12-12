import { NextResponse } from "next/server";

import { requirePermission } from "@/lib/auth/authorization";
import { handlePosRouteError } from "@/lib/api/pos-route-errors";
import { withTenant } from "@/lib/tenant-configs/tenant-db";

function isAuthorizationError(error: unknown): error is {
  message: string;
  code?: string;
  statusCode: number;
} {
  if (typeof error !== "object" || error === null) {
    return false;
  }

  const candidate = error as Record<string, unknown>;

  return candidate.statusCode === 403 && typeof candidate.message === "string";
}

export async function GET() {
  try {
    const context = await requirePermission("roles.read");

    const roles = await withTenant(context.tenantId, async (tx) => {
      return tx.role.findMany({
        where: {
          tenantId: context.tenantId,
        },
        select: {
          id: true,
          name: true,
          description: true,
          isSystem: true,
          createdAt: true,
          updatedAt: true,
          permissions: {
            where: {
              permission: {
                isActive: true,
              },
            },
            select: {
              permission: {
                select: {
                  id: true,
                  code: true,
                  name: true,
                  description: true,
                  module: true,
                },
              },
            },
            orderBy: {
              permission: {
                module: "asc",
              },
            },
          },
          _count: {
            select: {
              users: true,
            },
          },
        },
        orderBy: {
          name: "asc",
        },
      });
    });

    return NextResponse.json({
      success: true,
      data: roles.map((role) => ({
        id: role.id,
        name: role.name,
        description: role.description,
        isSystem: role.isSystem,
        createdAt: role.createdAt,
        updatedAt: role.updatedAt,
        userCount: role._count.users,
        permissions: role.permissions.map((item) => item.permission),
      })),
    });
  } catch (error) {
    // Handle authorization errors directly in this route.
    // This avoids relying on shared error-handler module identity.
    if (isAuthorizationError(error)) {
      return NextResponse.json(
        {
          success: false,
          message: error.message,
          code: error.code ?? "POS_ACCESS_DENIED",
        },
        { status: 403 },
      );
    }

    return handlePosRouteError(error);
  }
}
