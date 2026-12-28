
import type { PermissionCode } from "@/lib/permissions";

export type TenantAccessState = {
  status: string;
  accessStatus: string;
};

export type PosUserAccessState = {
  status: string;
};

export type AssignedStore = {
  id: string;
  isActive: boolean;
};

export function isTenantAccessAllowed(
  tenant: TenantAccessState | null | undefined,
): boolean {
  return (
    tenant?.status === "ACTIVE" &&
    tenant?.accessStatus === "ACTIVE"
  );
}

export function isPosUserAccessAllowed(
  user: PosUserAccessState | null | undefined,
): boolean {
  return user?.status === "ACTIVE";
}

export function canAccessPermission(
  userPermissions: readonly string[],
  requiredPermission: PermissionCode,
): boolean {
  return userPermissions.includes(requiredPermission);
}

export function canAccessAnyPermission(
  userPermissions: readonly string[],
  requiredPermissions: readonly PermissionCode[],
): boolean {
  return (
    requiredPermissions.length > 0 &&
    requiredPermissions.some((permission) =>
      userPermissions.includes(permission),
    )
  );
}

export function canAccessAllPermissions(
  userPermissions: readonly string[],
  requiredPermissions: readonly PermissionCode[],
): boolean {
  return (
    requiredPermissions.length > 0 &&
    requiredPermissions.every((permission) =>
      userPermissions.includes(permission),
    )
  );
}

export function getAccessibleStore<T extends AssignedStore>(
  stores: readonly T[],
  storeId: string,
): T | null {
  if (!storeId.trim()) return null;

  return (
    stores.find(
      (store) => store.id === storeId && store.isActive,
    ) ?? null
  );
}
