import "dotenv/config";

import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@/lib/generated/prisma/client";

const connectionString = process.env.MIGRATION_DATABASE_URL;

if (!connectionString) {
    throw new Error("MIGRATION_DATABASE_URL is not configured.");
}

const prisma = new PrismaClient({
    adapter: new PrismaPg({ connectionString }),
});

async function main() {
    const permission = await prisma.permission.findUnique({
        where: { code: "devices.manage" },
        select: { id: true, isActive: true },
    });

    if (!permission || !permission.isActive) {
        throw new Error(
            'The active "devices.manage" permission is missing. Run the permission catalog seed first.',
        );
    }

    const tenants = await prisma.tenant.findMany({
        select: { id: true },
    });

    let createdAssignments = 0;

    for (const tenant of tenants) {
        const created = await prisma.$transaction(async (tx) => {
            await tx.$queryRaw`
        SELECT set_config('app.tenant_id', ${tenant.id}, true)
      `;

            const roles = await tx.role.findMany({
                where: {
                    tenantId: tenant.id,
                    isSystem: true,
                    name: { in: ["Owner", "Admin"] },
                },
                select: { id: true },
            });

            if (roles.length === 0) return 0;

            const result = await tx.rolePermission.createMany({
                data: roles.map((role) => ({
                    tenantId: tenant.id,
                    roleId: role.id,
                    permissionId: permission.id,
                })),
                skipDuplicates: true,
            });

            return result.count;
        });

        createdAssignments += created;
    }

    console.log("Agent permission backfill completed.");
    console.log(`Tenants checked: ${tenants.length}`);
    console.log(`New role assignments: ${createdAssignments}`);
}

main()
    .catch((error) => {
        console.error("Agent permission backfill failed:", error);
        process.exitCode = 1;
    })
    .finally(async () => {
        await prisma.$disconnect();
    });