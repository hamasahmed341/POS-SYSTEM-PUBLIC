import path from "node:path";
import dotenv from "dotenv";

// Load .env.local first.
// Load .env as fallback without overriding existing values.
dotenv.config({
  path: path.resolve(process.cwd(), ".env.local"),
});

dotenv.config({
  path: path.resolve(process.cwd(), ".env"),
});

import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@/lib/generated/prisma/client";
import { seedTenantRolePermissions } from "@/lib/tenant-configs/tenant-permissions";

const connectionString = process.env.DATABASE_URL;

if (!connectionString) {
  throw new Error("DATABASE_URL is not configured.");
}

const prisma = new PrismaClient({
  adapter: new PrismaPg({
    connectionString,
  }),
});

async function main() {
  const tenants = await prisma.tenant.findMany({
    select: {
      id: true,
      name: true,
    },
  });

  console.log(`Found ${tenants.length} tenant(s).`);

  for (const tenant of tenants) {
    await prisma.$transaction(
      async (tx) => {
        // Establish transaction-local tenant context for RLS.
        await tx.$queryRaw`
          SELECT set_config(
            'app.tenant_id',
            ${tenant.id},
            true
          )
        `;

        await seedTenantRolePermissions(tx, tenant.id);

        const roles = await tx.role.findMany({
          where: {
            tenantId: tenant.id,
            isSystem: true,
            name: {
              in: ["Owner", "Admin", "Manager", "Cashier"],
            },
          },
          select: {
            name: true,
            _count: {
              select: {
                permissions: true,
              },
            },
          },
          orderBy: {
            name: "asc",
          },
        });

        console.log(`\nTenant: ${tenant.name} (${tenant.id})`);

        for (const role of roles) {
          console.log(
            `  ${role.name}: ${role._count.permissions} permission(s)`,
          );
        }
      },
      {
        maxWait: 5000,
        timeout: 20000,
      },
    );
  }

  console.log("\nRBAC permission seeding completed.");
}

main()
  .catch((error) => {
    console.error("RBAC seeding failed:", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
