// import "server-only";

// import { PrismaClient } from "@/lib/generated/prisma/client";
// import { PrismaPg } from "@prisma/adapter-pg";

// const globalForPrisma = globalThis as unknown as {
//   prisma?: PrismaClient;
// };

// function createPrismaClient(): PrismaClient {
//   const connectionString = process.env.DATABASE_URL;

//   if (!connectionString) {
//     throw new Error("DATABASE_URL is not configured");
//   }

//   const adapter = new PrismaPg({
//     connectionString,
//   });

//   return new PrismaClient({
//     adapter,
//     log:
//       process.env.NODE_ENV === "development"
//         ? ["warn", "error"]
//         : ["error"],
//   });
// }

// export const db =
//   globalForPrisma.prisma ?? createPrismaClient();

// // Keep the existing export name for compatibility.
// export const prisma = db;

// if (process.env.NODE_ENV !== "production") {
//   globalForPrisma.prisma = db;
// }

// export default db;

import "server-only";

import { PrismaClient } from "@/lib/generated/prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";

const globalForPrisma = globalThis as unknown as {
  prisma?: PrismaClient;
};

function validateRuntimeDatabaseUrl(connectionString: string): void {
  let databaseUrl: URL;

  try {
    databaseUrl = new URL(connectionString);
  } catch {
    throw new Error("DATABASE_URL is not a valid PostgreSQL connection URL");
  }

  if (
    databaseUrl.protocol !== "postgresql:" &&
    databaseUrl.protocol !== "postgres:"
  ) {
    throw new Error("DATABASE_URL must use the PostgreSQL protocol");
  }

  const username = decodeURIComponent(databaseUrl.username);

  if (username !== "pos_app") {
    throw new Error(
      `Unsafe database configuration: Next.js runtime must use the "pos_app" database role. Current role: "${username || "unknown"}".`,
    );
  }
}

function createPrismaClient(): PrismaClient {
  const connectionString = process.env.DATABASE_URL;

  if (!connectionString) {
    throw new Error("DATABASE_URL is not configured");
  }

  validateRuntimeDatabaseUrl(connectionString);

  const adapter = new PrismaPg({
    connectionString,
  });

  return new PrismaClient({
    adapter,
    log: process.env.NODE_ENV === "development" ? ["warn", "error"] : ["error"],
  });
}

export const db = globalForPrisma.prisma ?? createPrismaClient();

// Keep the existing export name for compatibility.
export const prisma = db;

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.prisma = db;
}

export default db;
