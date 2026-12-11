import "server-only";

import { db } from "@/lib/db";
import { seedTenantRolePermissions } from "@/lib/tenant-configs/tenant-permissions";

export type TenantOnboardingInput = {
  businessName: string;
  slug?: string;
  storeName: string;
  storeCode: string;
  terminalName: string;
  terminalCode: string;
  phone?: string;
  address?: string;
  city?: string;
};

export type TenantOnboardingResult = {
  tenantId: string;
  tenantName: string;
  tenantSlug: string;
  storeId: string;
  terminalId: string;
  ownerId: string;
};

export class OnboardingError extends Error {
  constructor(
    message: string,
    public readonly statusCode: number = 400,
  ) {
    super(message);
    this.name = "OnboardingError";
  }
}

/**
 * Subdomains reserved for platform infrastructure and application routes.
 *
 * These cannot be used as tenant slugs because tenant slugs will eventually
 * become subdomains, for example: tenant-slug.example.com.
 */
const RESERVED_TENANT_SLUGS = new Set([
  "admin",
  "api",
  "api-v1",
  "app",
  "auth",
  "account",
  "accounts",
  "assets",
  "billing",
  "cdn",
  "console",
  "dashboard",
  "demo",
  "development",
  "dev",
  "docs",
  "downloads",
  "files",
  "ftp",
  "help",
  "login",
  "logout",
  "mail",
  "localhost",
  "onboarding",
  "pos",
  "root",
  "settings",
  "signin",
  "sign-in",
  "signup",
  "sign-up",
  "smtp",
  "staging",
  "static",
  "status",
  "store",
  "stores",
  "super-admin",
  "superadmin",
  "support",
  "system",
  "terminal",
  "test",
  "testing",
  "uploads",
  "www",
  "www2",
]);

function cleanString(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

/**
 * Converts user input into a normalized DNS-compatible tenant slug.
 *
 * Examples:
 * "My Business"       -> "my-business"
 * "HAMMAS_STORE"      -> "hammas-store"
 * "  Retail  Shop  "  -> "retail-shop"
 */
function createSlug(value: string): string {
  return value
    .normalize("NFKD")
    .toLowerCase()
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60)
    .replace(/-+$/g, "");
}

function validateTenantSlug(slug: string): void {
  if (!slug || slug.length < 3 || slug.length > 60) {
    throw new OnboardingError(
      "Tenant URL must contain between 3 and 60 characters.",
    );
  }

  // A DNS hostname label must start and end with an alphanumeric character.
  // Hyphens are allowed only between alphanumeric characters.
  if (!/^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/.test(slug)) {
    throw new OnboardingError(
      "Tenant URL can contain only lowercase letters, numbers, and hyphens. It cannot start or end with a hyphen.",
    );
  }

  if (RESERVED_TENANT_SLUGS.has(slug)) {
    throw new OnboardingError(
      "This tenant URL is reserved. Please choose another one.",
      409,
    );
  }
}

function validateInput(input: TenantOnboardingInput) {
  const businessName = cleanString(input.businessName);
  const requestedSlug = cleanString(input.slug);
  const storeName = cleanString(input.storeName);
  const storeCode = cleanString(input.storeCode).toUpperCase();
  const terminalName = cleanString(input.terminalName);
  const terminalCode = cleanString(input.terminalCode).toUpperCase();

  const slug = createSlug(requestedSlug || businessName);

  if (businessName.length < 2 || businessName.length > 120) {
    throw new OnboardingError(
      "Business name must contain between 2 and 120 characters.",
    );
  }

  validateTenantSlug(slug);

  if (storeName.length < 2 || storeName.length > 100) {
    throw new OnboardingError(
      "Store name must contain between 2 and 100 characters.",
    );
  }

  if (!/^[A-Z0-9_-]{2,30}$/.test(storeCode)) {
    throw new OnboardingError(
      "Store code must contain 2–30 letters, numbers, underscores, or hyphens.",
    );
  }

  if (terminalName.length < 2 || terminalName.length > 100) {
    throw new OnboardingError(
      "Terminal name must contain between 2 and 100 characters.",
    );
  }

  if (!/^[A-Z0-9_-]{2,30}$/.test(terminalCode)) {
    throw new OnboardingError(
      "Terminal code must contain 2–30 letters, numbers, underscores, or hyphens.",
    );
  }

  const phone = cleanString(input.phone);
  const address = cleanString(input.address);
  const city = cleanString(input.city);

  if (phone.length > 30) {
    throw new OnboardingError("Phone number is too long.");
  }

  if (address.length > 255) {
    throw new OnboardingError("Address is too long.");
  }

  if (city.length > 100) {
    throw new OnboardingError("City is too long.");
  }

  return {
    businessName,
    slug,
    storeName,
    storeCode,
    terminalName,
    terminalCode,
    phone: phone || undefined,
    address: address || undefined,
    city: city || undefined,
  };
}

export async function createTenantForAuthenticatedUser(
  authUser: {
    id: string;
    name: string;
    email: string;
  },
  input: TenantOnboardingInput,
): Promise<TenantOnboardingResult> {
  const data = validateInput(input);

  const authUserId = cleanString(authUser.id);
  const ownerName = cleanString(authUser.name);
  const ownerEmail = cleanString(authUser.email).toLowerCase();

  if (!authUserId || !ownerName || !ownerEmail) {
    throw new OnboardingError(
      "Authenticated user information is incomplete.",
      401,
    );
  }

  try {
    return await db.$transaction(
      async (tx) => {
        /**
         * Check the slug before claiming the authentication account.
         *
         * The database unique constraint remains the final protection
         * against concurrent requests attempting to use the same slug.
         */
        const existingTenant = await tx.tenant.findUnique({
          where: {
            slug: data.slug,
          },
          select: {
            id: true,
          },
        });

        if (existingTenant) {
          throw new OnboardingError(
            "This tenant URL is already in use. Please choose another one.",
            409,
          );
        }

        // Prevent the same authentication identity from completing
        // initial onboarding more than once.
        const claim = await tx.authUser.updateMany({
          where: {
            id: authUserId,
            onboardingCompleted: false,
          },
          data: {
            onboardingCompleted: true,
          },
        });

        if (claim.count !== 1) {
          throw new OnboardingError(
            "This account has already completed onboarding.",
            409,
          );
        }

        // New tenants remain pending until platform approval.
        const tenant = await tx.tenant.create({
          data: {
            name: data.businessName,
            slug: data.slug,
            email: ownerEmail,
            phone: data.phone,
            // accessStatus uses the schema default:
            // PENDING_APPROVAL
          },
        });

        // Set transaction-local tenant context for RLS.
        await tx.$queryRaw`
          SELECT set_config(
            'app.tenant_id',
            ${tenant.id},
            true
          )
        `;

        await tx.authUser.update({
          where: {
            id: authUserId,
          },
          data: {
            activeTenantId: tenant.id,
          },
        });

        // Create the tenant's standard system roles.
        await tx.role.createMany({
          data: [
            {
              tenantId: tenant.id,
              name: "Owner",
              description: "Full access to the tenant and its stores.",
              isSystem: true,
            },
            {
              tenantId: tenant.id,
              name: "Admin",
              description: "Administrative access to POS operations.",
              isSystem: true,
            },
            {
              tenantId: tenant.id,
              name: "Manager",
              description: "Store management and operational access.",
              isSystem: true,
            },
            {
              tenantId: tenant.id,
              name: "Cashier",
              description: "Sales and checkout access.",
              isSystem: true,
            },
          ],
        });

        // Seed global permission definitions and assign
        // the default permissions to this tenant's roles.
        await seedTenantRolePermissions(tx, tenant.id);

        const ownerRole = await tx.role.findUnique({
          where: {
            tenantId_name: {
              tenantId: tenant.id,
              name: "Owner",
            },
          },
        });

        if (!ownerRole) {
          throw new Error("Failed to create the Owner role.");
        }

        const store = await tx.store.create({
          data: {
            tenantId: tenant.id,
            name: data.storeName,
            code: data.storeCode,
            address: data.address,
            city: data.city,
            phone: data.phone,
          },
        });

        const terminal = await tx.terminal.create({
          data: {
            tenantId: tenant.id,
            storeId: store.id,
            name: data.terminalName,
            code: data.terminalCode,
          },
        });

        const owner = await tx.user.create({
          data: {
            tenantId: tenant.id,
            roleId: ownerRole.id,
            authUserId,
            name: ownerName,
            email: ownerEmail,
            phone: data.phone,
            status: "ACTIVE",
          },
        });

        await tx.userStore.create({
          data: {
            tenantId: tenant.id,
            userId: owner.id,
            storeId: store.id,
          },
        });

        return {
          tenantId: tenant.id,
          tenantName: tenant.name,
          tenantSlug: tenant.slug,
          storeId: store.id,
          terminalId: terminal.id,
          ownerId: owner.id,
        };
      },
      {
        maxWait: 5000,
        timeout: 20000,
      },
    );
  } catch (error) {
    if (error instanceof OnboardingError) {
      throw error;
    }

    if (
      typeof error === "object" &&
      error !== null &&
      "code" in error &&
      error.code === "P2002"
    ) {
      throw new OnboardingError(
        "A tenant URL, store code, terminal code, or another unique value already exists.",
        409,
      );
    }

    throw error;
  }
}