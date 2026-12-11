import "server-only";

import type { PermissionCode } from "@/lib/permissions";
import { requirePermission } from "@/lib/auth/authorization";

export async function requireSupplierPermission() {
  return requirePermission("suppliers.read" as PermissionCode);
}

export async function requireSupplierCreatePermission() {
  return requirePermission("suppliers.create" as PermissionCode);
}

export async function requireSupplierUpdatePermission() {
  return requirePermission("suppliers.update" as PermissionCode);
}

export async function requireSupplierManagePermission() {
  return requirePermission("suppliers.manage" as PermissionCode);
}
