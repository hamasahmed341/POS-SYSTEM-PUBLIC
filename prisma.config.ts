// Prisma ORM 7 configuration.
// Prisma 7 does NOT load .env automatically, so dotenv is imported here.
import "dotenv/config";
import { defineConfig, env } from "prisma/config";

export default defineConfig({
  schema: "prisma/schema.prisma",

  migrations: {
    path: "prisma/migrations",
    // Run with: bun run db:seed  (Prisma 7 no longer seeds automatically after migrate)
    seed: "bun prisma/seed.ts",
  },

  // The connection URL lives here in Prisma 7, not in schema.prisma.
  // env() throws if DATABASE_URL is missing; in Docker builds pass a dummy value.
  datasource: {
    url: env("MIGRATION_DATABASE_URL"),
  },
});
