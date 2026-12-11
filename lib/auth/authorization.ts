// import "server-only";

// import type { PermissionCode } from "@/lib/permissions";
// import { getCurrentPosContext } from "./pos-auth";

// export type PosContext = NonNullable<
//   Awaited<ReturnType<typeof getCurrentPosContext>>
// >;

// export class PosAuthorizationError extends Error {
//   public readonly statusCode = 403;

//   constructor(
//     message: string,
//     public readonly code:
//       | "POS_ACCESS_DENIED"
//       | "PERMISSION_DENIED"
//       | "STORE_ACCESS_DENIED"
//   ) {
//     super(message);
//     this.name = "PosAuthorizationError";
//   }
// }

// /**
//  * Returns the authenticated and authorized POS context.
//  *
//  * Throws when the user has no valid POS access.
//  */
// export async function requirePosContext(): Promise<PosContext> {
//   const context = await getCurrentPosContext();

//   if (!context) {
//     throw new PosAuthorizationError(
//       "You do not have access to this POS tenant.",
//       "POS_ACCESS_DENIED"
//     );
//   }

//   return context;
// }

// /**
//  * Checks whether the current POS user has a permission.
//  *
//  * Returns false when the user has no valid POS context.
//  */
// export async function hasPermission(
//   permission: PermissionCode,
//   context?: PosContext
// ): Promise<boolean> {
//   const currentContext = context ?? await getCurrentPosContext();

//   if (!currentContext) {
//     return false;
//   }

//   return currentContext.permissions.includes(permission);
// }

// /**
//  * Requires a specific permission.
//  *
//  * Returns the authorized context so callers can reuse it
//  * without retrieving the session and permissions again.
//  */
// export async function requirePermission(
//   permission: PermissionCode,
//   context?: PosContext
// ): Promise<PosContext> {
//   const currentContext = context ?? await requirePosContext();

//   if (!currentContext.permissions.includes(permission)) {
//     throw new PosAuthorizationError(
//       `Permission required: ${permission}`,
//       "PERMISSION_DENIED"
//     );
//   }

//   return currentContext;
// }

// /**
//  * Requires access to a specific active store.
//  *
//  * Store access is based on the authenticated POS user's
//  * UserStore assignments, not client-supplied tenant IDs.
//  */
// export async function requireStoreAccess(
//   storeId: string,
//   context?: PosContext
// ) {
//   const currentContext = context ?? await requirePosContext();

//   const store = currentContext.stores.find(
//     (assignedStore) =>
//       assignedStore.id === storeId &&
//       assignedStore.isActive
//   );

//   if (!store) {
//     throw new PosAuthorizationError(
//       "You do not have access to this store.",
//       "STORE_ACCESS_DENIED"
//     );
//   }

//   return store;
// }

// /**
//  * Requires both a permission and access to a specific store.
//  */
// export async function requireStorePermission(
//   permission: PermissionCode,
//   storeId: string
// ) {
//   const context = await requirePermission(permission);

//   const store = await requireStoreAccess(
//     storeId,
//     context
//   );

//   return {
//     context,
//     store,
//   };
// }

import "server-only";

import type { PermissionCode } from "@/lib/permissions";
import {
  canAccessAllPermissions,
  canAccessAnyPermission,
  canAccessPermission,
  getAccessibleStore,
} from "./authorization-core";
import { getCurrentPosContext } from "./pos-auth";

export type PosContext = NonNullable<
  Awaited<ReturnType<typeof getCurrentPosContext>>
>;

export type PosAuthorizationErrorCode =
  "POS_ACCESS_DENIED" | "PERMISSION_DENIED" | "STORE_ACCESS_DENIED";

export class PosAuthorizationError extends Error {
  public readonly statusCode = 403;

  constructor(
    message: string,
    public readonly code: PosAuthorizationErrorCode,
  ) {
    super(message);
    this.name = "PosAuthorizationError";
  }
}

export async function requirePosContext(): Promise<PosContext> {
  const context = await getCurrentPosContext();

  if (!context) {
    throw new PosAuthorizationError(
      "You do not have access to this POS tenant.",
      "POS_ACCESS_DENIED",
    );
  }

  return context;
}

export async function hasPermission(
  permission: PermissionCode,
  context?: PosContext,
): Promise<boolean> {
  const currentContext = context ?? (await getCurrentPosContext());

  if (!currentContext) return false;

  return canAccessPermission(currentContext.permissions, permission);
}

export async function hasAnyPermission(
  permissions: readonly PermissionCode[],
  context?: PosContext,
): Promise<boolean> {
  const currentContext = context ?? (await getCurrentPosContext());

  if (!currentContext) return false;

  return canAccessAnyPermission(currentContext.permissions, permissions);
}

export async function hasAllPermissions(
  permissions: readonly PermissionCode[],
  context?: PosContext,
): Promise<boolean> {
  const currentContext = context ?? (await getCurrentPosContext());

  if (!currentContext) return false;

  return canAccessAllPermissions(currentContext.permissions, permissions);
}

export async function requirePermission(
  permission: PermissionCode,
  context?: PosContext,
): Promise<PosContext> {
  const currentContext = context ?? (await requirePosContext());

  if (!canAccessPermission(currentContext.permissions, permission)) {
    throw new PosAuthorizationError(
      `Permission required: ${permission}`,
      "PERMISSION_DENIED",
    );
  }

  return currentContext;
}

export async function requireAnyPermission(
  permissions: readonly PermissionCode[],
  context?: PosContext,
): Promise<PosContext> {
  const currentContext = context ?? (await requirePosContext());

  if (!canAccessAnyPermission(currentContext.permissions, permissions)) {
    throw new PosAuthorizationError(
      "You do not have any of the required permissions.",
      "PERMISSION_DENIED",
    );
  }

  return currentContext;
}

export async function requireAllPermissions(
  permissions: readonly PermissionCode[],
  context?: PosContext,
): Promise<PosContext> {
  const currentContext = context ?? (await requirePosContext());

  if (!canAccessAllPermissions(currentContext.permissions, permissions)) {
    throw new PosAuthorizationError(
      "You do not have all the required permissions.",
      "PERMISSION_DENIED",
    );
  }

  return currentContext;
}

export async function requireStoreAccess(
  storeId: string,
  context?: PosContext,
) {
  const currentContext = context ?? (await requirePosContext());

  const store = getAccessibleStore(currentContext.stores, storeId);

  if (!store) {
    throw new PosAuthorizationError(
      "You do not have access to this store.",
      "STORE_ACCESS_DENIED",
    );
  }

  return store;
}

export async function requireStorePermission(
  permission: PermissionCode,
  storeId: string,
) {
  const context = await requirePermission(permission);
  const store = await requireStoreAccess(storeId, context);

  return { context, store };
}

export function toPosAuthorizationResponse(error: unknown): Response | null {
  if (!(error instanceof PosAuthorizationError)) {
    return null;
  }

  return Response.json(
    {
      success: false,
      error: {
        code: error.code,
        message: error.message,
      },
    },
    { status: error.statusCode },
  );
}
