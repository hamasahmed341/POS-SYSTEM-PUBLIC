import { betterAuth } from "better-auth";
import { prismaAdapter } from "better-auth/adapters/prisma";

import db from "../db";

const secret = process.env.BETTER_AUTH_SECRET;
const baseURL = process.env.BETTER_AUTH_URL;
const configuredRootDomain = process.env.TENANT_ROOT_DOMAIN;

if (!secret) {
  throw new Error("BETTER_AUTH_SECRET is not configured");
}

if (!baseURL) {
  throw new Error("BETTER_AUTH_URL is not configured");
}

if (!configuredRootDomain) {
  throw new Error("TENANT_ROOT_DOMAIN is not configured");
}

const tenantRootDomain = configuredRootDomain
  .trim()
  .toLowerCase()
  .replace(/^\.+|\.+$/g, "");

if (
  !tenantRootDomain ||
  tenantRootDomain.includes("://") ||
  tenantRootDomain.includes("/") ||
  tenantRootDomain.includes(":")
) {
  throw new Error(
    "TENANT_ROOT_DOMAIN must be a hostname without protocol, port, or path",
  );
}

let baseUrl: URL;

try {
  baseUrl = new URL(baseURL);
} catch {
  throw new Error("BETTER_AUTH_URL must be a valid absolute URL");
}

const isProductionDeployment = process.env.DEPLOYMENT_ENV === "production";
const isLocalDevelopment = tenantRootDomain === "localhost";

if (isProductionDeployment && isLocalDevelopment) {
  throw new Error(
    "TENANT_ROOT_DOMAIN must be a real domain for production deployment.",
  );
}

const baseOrigin = baseUrl.origin;

const tenantWildcardOrigin = isLocalDevelopment
  ? `http://*.localhost${baseUrl.port ? `:${baseUrl.port}` : ""}`
  : `https://*.${tenantRootDomain}`;

const trustedOrigins = [baseOrigin, tenantWildcardOrigin];

export const auth = betterAuth({
  appName: "Superstore POS",

  baseURL,
  secret,

  database: prismaAdapter(db, {
    provider: "postgresql",
  }),

  // Map Better Auth to our separate authentication models.
  user: {
    modelName: "authUser",
  },

  session: {
    modelName: "authSession",
  },

  account: {
    modelName: "authAccount",
  },

  verification: {
    modelName: "authVerification",
  },

  emailAndPassword: {
    enabled: true,
    minPasswordLength: 12,
    maxPasswordLength: 128,

    // Email verification remains disabled.
    requireEmailVerification: false,
  },

  // Allow requests from the root application and tenant subdomains.
  trustedOrigins,

  // Share authentication cookies across tenant subdomains in production.
  // Local development keeps host-only cookies.
  ...(isProductionDeployment
    ? {
        advanced: {
          crossSubDomainCookies: {
            enabled: isProductionDeployment && !isLocalDevelopment,
            ...(isProductionDeployment && !isLocalDevelopment
              ? { domain: tenantRootDomain }
              : {}),
          },
        },
      }
    : {}),
});
