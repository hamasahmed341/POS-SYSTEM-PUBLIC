
import "dotenv/config";

import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@/lib/generated/prisma/client";
import { PERMISSION_CATALOG } from "@/lib/permissions";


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
  console.log("Starting global permission catalog initialization...");

  let created = 0;
  let updated = 0;

  for (const permission of PERMISSION_CATALOG) {
    const existing = await prisma.permission.findUnique({
      where: {
        code: permission.code,
      },
      select: {
        id: true,
      },
    });

    await prisma.permission.upsert({
      where: {
        code: permission.code,
      },
      update: {
        name: permission.name,
        description: permission.description,
        module: permission.module,
        isActive: true,
      },
      create: {
        code: permission.code,
        name: permission.name,
        description: permission.description,
        module: permission.module,
        isSystem: true,
        isActive: true,
      },
    });

    if (existing) {
      updated++;
    } else {
      created++;
    }
  }

  const total = await prisma.permission.count();

  console.log("\nPermission catalog initialization completed.");
  console.log(`New permissions: ${created}`);
  console.log(`Updated permissions: ${updated}`);
  console.log(`Total permissions in database: ${total}`);
}

main()
  .catch((error) => {
    console.error("Permission catalog initialization failed:", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });


//   npx tsx scripts/seed-permission-catalog.ts