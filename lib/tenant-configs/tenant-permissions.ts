// import type { Prisma } from "@/lib/generated/prisma/client";

// import {
//   DEFAULT_ROLE_PERMISSIONS,
//   PERMISSION_CATALOG,
//   type SystemRoleName,
// } from "@/lib/permissions";

// type TransactionClient = Prisma.TransactionClient;

// export async function seedTenantRolePermissions(
//   tx: TransactionClient,
//   tenantId: string,
// ): Promise<void> {
//   const permissionRecords = await Promise.all(
//     PERMISSION_CATALOG.map((permission) =>
//       tx.permission.upsert({
//         where: {
//           code: permission.code,
//         },
//         update: {
//           name: permission.name,
//           description: permission.description,
//           module: permission.module,
//           isActive: true,
//         },
//         create: {
//           code: permission.code,
//           name: permission.name,
//           description: permission.description,
//           module: permission.module,
//           isSystem: true,
//           isActive: true,
//         },
//         select: {
//           id: true,
//           code: true,
//         },
//       }),
//     ),
//   );

//   const permissionIdByCode = new Map(
//     permissionRecords.map((permission) => [permission.code, permission.id]),
//   );

//   const roles = await tx.role.findMany({
//     where: {
//       tenantId,
//       isSystem: true,
//       name: {
//         in: Object.keys(DEFAULT_ROLE_PERMISSIONS),
//       },
//     },
//     select: {
//       id: true,
//       name: true,
//     },
//   });

//   const assignments: {
//     tenantId: string;
//     roleId: string;
//     permissionId: string;
//   }[] = [];

//   for (const role of roles) {
//     const roleName = role.name as SystemRoleName;
//     const permissionCodes = DEFAULT_ROLE_PERMISSIONS[roleName];

//     if (!permissionCodes) {
//       continue;
//     }

//     for (const permissionCode of permissionCodes) {
//       const permissionId = permissionIdByCode.get(permissionCode);

//       if (!permissionId) {
//         throw new Error(`Permission "${permissionCode}" was not found.`);
//       }

//       assignments.push({
//         tenantId,
//         roleId: role.id,
//         permissionId,
//       });
//     }
//   }

//   if (assignments.length > 0) {
//     await tx.rolePermission.createMany({
//       data: assignments,
//       skipDuplicates: true,
//     });
//   }
// }






import type { Prisma } from "@/lib/generated/prisma/client";

import {
  DEFAULT_ROLE_PERMISSIONS,
  PERMISSION_CATALOG,
  type SystemRoleName,
} from "@/lib/permissions";

type TransactionClient = Prisma.TransactionClient;

export async function seedTenantRolePermissions(
  tx: TransactionClient,
  tenantId: string,
): Promise<void> {
  // The global permission catalog is managed separately
  // by the dedicated seed process.
  //
  // Tenant onboarding must only read this catalog.
  const requiredPermissionCodes = PERMISSION_CATALOG.map(
    (permission) => permission.code,
  );

  const permissionRecords = await tx.permission.findMany({
    where: {
      code: {
        in: requiredPermissionCodes,
      },
      isActive: true,
    },
    select: {
      id: true,
      code: true,
    },
  });

  const permissionIdByCode = new Map(
    permissionRecords.map((permission) => [
      permission.code,
      permission.id,
    ]),
  );

  // Fail onboarding if the global catalog is incomplete.
  // This prevents creating roles with silently missing permissions.
  const missingPermissions = requiredPermissionCodes.filter(
    (code) => !permissionIdByCode.has(code),
  );

  if (missingPermissions.length > 0) {
    throw new Error(
      [
        "Tenant onboarding cannot continue.",
        "The global permission catalog is incomplete or contains inactive permissions.",
        `Missing permissions: ${missingPermissions.join(", ")}`,
        "Run the global permission catalog seed script and retry.",
      ].join(" "),
    );
  }

  // Retrieve the tenant's default system roles.
  const roles = await tx.role.findMany({
    where: {
      tenantId,
      isSystem: true,
      name: {
        in: Object.keys(DEFAULT_ROLE_PERMISSIONS),
      },
    },
    select: {
      id: true,
      name: true,
    },
  });

  const roleNames = new Set(roles.map((role) => role.name));

  const missingRoles = Object.keys(DEFAULT_ROLE_PERMISSIONS).filter(
    (roleName) => !roleNames.has(roleName),
  );

  if (missingRoles.length > 0) {
    throw new Error(
      `Default tenant roles are missing: ${missingRoles.join(", ")}`,
    );
  }

  const assignments: {
    tenantId: string;
    roleId: string;
    permissionId: string;
  }[] = [];

  for (const role of roles) {
    const roleName = role.name as SystemRoleName;
    const permissionCodes = DEFAULT_ROLE_PERMISSIONS[roleName];

    if (!permissionCodes) {
      continue;
    }

    for (const permissionCode of permissionCodes) {
      const permissionId = permissionIdByCode.get(permissionCode);

      if (!permissionId) {
        throw new Error(
          `Permission "${permissionCode}" was not found in the global catalog.`,
        );
      }

      assignments.push({
        tenantId,
        roleId: role.id,
        permissionId,
      });
    }
  }

  // Create tenant-specific mappings only.
  // Existing assignments are preserved without duplicates.
  if (assignments.length > 0) {
    await tx.rolePermission.createMany({
      data: assignments,
      skipDuplicates: true,
    });
  }
}
