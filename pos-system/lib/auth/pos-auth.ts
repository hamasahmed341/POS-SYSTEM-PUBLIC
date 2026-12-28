import "server-only";

import { headers } from "next/headers";

import { auth } from "@/lib/auth/auth";
import { db } from "@/lib/db";

import { withTenant } from "@/lib/tenant-configs/tenant-db";
import {
  isPosUserAccessAllowed,
  isTenantAccessAllowed,
} from "./authorization-core";

export async function getCurrentPosContext() {
  const session = await auth.api.getSession({
    headers: await headers(),
  });

  if (!session) return null;

  const authUser = await db.authUser.findUnique({
    where: { id: session.user.id },
    select: {
      onboardingCompleted: true,
      activeTenantId: true,
    },
  });

  if (!authUser?.onboardingCompleted || !authUser.activeTenantId) {
    return null;
  }

  // Tenant is intentionally queried outside RLS.
  // This is required for onboarding and platform-level access checks.
  const tenant = await db.tenant.findUnique({
    where: { id: authUser.activeTenantId },
    select: {
      id: true,
      status: true,
      accessStatus: true,
    },
  });

  // Explicit null check is required for TypeScript narrowing.
  if (!tenant || !isTenantAccessAllowed(tenant)) {
    return null;
  }
  return withTenant(tenant.id, async (tx) => {
    const posUser = await tx.user.findFirst({
      where: {
        authUserId: session.user.id,
        tenantId: tenant.id,
      },
      select: {
        id: true,
        name: true,
        email: true,
        tenantId: true,
        status: true,
        role: {
          select: {
            id: true,
            name: true,
            isSystem: true,
            permissions: {
              where: {
                permission: {
                  isActive: true,
                },
              },
              select: {
                permission: {
                  select: {
                    code: true,
                  },
                },
              },
            },
          },
        },
        stores: {
          select: {
            store: {
              select: {
                id: true,
                name: true,
                code: true,
                isActive: true,
              },
            },
          },
        },
      },
    });

    if (!posUser || !isPosUserAccessAllowed(posUser)) {
      return null;
    }

    return {
      authUserId: session.user.id,
      tenantId: tenant.id,
      user: {
        id: posUser.id,
        name: posUser.name,
        email: posUser.email,
      },
      role: {
        id: posUser.role.id,
        name: posUser.role.name,
        isSystem: posUser.role.isSystem,
      },
      permissions: posUser.role.permissions.map((item) => item.permission.code),
      stores: posUser.stores.map((item) => item.store),
    };
  });
}
