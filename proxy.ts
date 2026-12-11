import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

const TENANT_HEADER = "x-pos-tenant-slug";

const RESERVED_HOST_LABELS = new Set([
  "admin",
  "api",
  "app",
  "auth",
  "assets",
  "billing",
  "cdn",
  "console",
  "dashboard",
  "dev",
  "docs",
  "help",
  "login",
  "mail",
  "onboarding",
  "pos",
  "root",
  "settings",
  "signin",
  "signup",
  "staging",
  "static",
  "status",
  "store",
  "stores",
  "super-admin",
  "superadmin",
  "support",
  "system",
  "www",
]);

type HostResolution =
  { type: "root" } | { type: "tenant"; slug: string } | { type: "invalid" };

function normalizeDomain(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/^\.+|\.+$/g, "");
}

function isValidTenantSlug(value: string): boolean {
  return (
    value.length >= 3 &&
    value.length <= 60 &&
    /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/.test(value) &&
    !RESERVED_HOST_LABELS.has(value)
  );
}

function getConfiguredRootDomain(): string | null {
  const configuredDomain = process.env.TENANT_ROOT_DOMAIN;

  if (!configuredDomain) {
    return null;
  }

  const normalizedDomain = normalizeDomain(configuredDomain);

  if (
    !normalizedDomain ||
    normalizedDomain.includes("://") ||
    normalizedDomain.includes("/") ||
    normalizedDomain.includes(":") ||
    normalizedDomain.includes("..")
  ) {
    return null;
  }

  return normalizedDomain;
}

function resolveHostname(hostname: string): HostResolution {
  const normalizedHostname = normalizeDomain(hostname);

  if (!normalizedHostname) {
    return { type: "invalid" };
  }

  // Local development root hostname.
  if (
    normalizedHostname === "localhost" ||
    normalizedHostname === "127.0.0.1"
  ) {
    return { type: "root" };
  }

  // Local development tenant hostname:
  // tenant-slug.localhost
  if (normalizedHostname.endsWith(".localhost")) {
    const slug = normalizedHostname.slice(0, -".localhost".length);

    if (slug.includes(".")) {
      return { type: "invalid" };
    }

    if (RESERVED_HOST_LABELS.has(slug)) {
      return { type: "root" };
    }

    return isValidTenantSlug(slug)
      ? { type: "tenant", slug }
      : { type: "invalid" };
  }

  const rootDomain = getConfiguredRootDomain();

  if (rootDomain) {
    if (
      normalizedHostname === rootDomain ||
      normalizedHostname === `www.${rootDomain}`
    ) {
      return { type: "root" };
    }

    const suffix = `.${rootDomain}`;

    if (!normalizedHostname.endsWith(suffix)) {
      return { type: "invalid" };
    }

    const subdomain = normalizedHostname.slice(0, -suffix.length);

    // Only one tenant subdomain level is supported.
    if (!subdomain || subdomain.includes(".")) {
      return { type: "invalid" };
    }

    if (RESERVED_HOST_LABELS.has(subdomain)) {
      return { type: "root" };
    }

    return isValidTenantSlug(subdomain)
      ? { type: "tenant", slug: subdomain }
      : { type: "invalid" };
  }

  // Without a configured root domain, only BETTER_AUTH_URL's
  // exact hostname is accepted as the root application.
  const configuredAppUrl = process.env.BETTER_AUTH_URL;

  if (!configuredAppUrl) {
    return { type: "invalid" };
  }

  try {
    const appHostname = normalizeDomain(new URL(configuredAppUrl).hostname);

    if (normalizedHostname === appHostname) {
      return { type: "root" };
    }
  } catch {
    return { type: "invalid" };
  }

  return { type: "invalid" };
}

function getRequestHostname(request: NextRequest): string | null {
  try {
    // NextRequest.nextUrl.hostname is parsed by Next.js.
    // Do not use x-forwarded-host as a tenant identity source.
    const hostname = request.nextUrl.hostname;

    if (!hostname) {
      return null;
    }

    return normalizeDomain(hostname);
  } catch {
    return null;
  }
}

export function proxy(request: NextRequest) {
  const hostname = getRequestHostname(request);

  if (!hostname) {
    return new NextResponse("Invalid host", { status: 400 });
  }

  const resolution = resolveHostname(hostname);

  if (resolution.type === "invalid") {
    return new NextResponse("Unknown host", { status: 404 });
  }

  // Never trust a tenant header supplied by the browser/client.
  // Always remove it before setting the resolved tenant slug.
  const requestHeaders = new Headers(request.headers);
  requestHeaders.delete(TENANT_HEADER);

  if (resolution.type === "tenant") {
    requestHeaders.set(TENANT_HEADER, resolution.slug);
  }

  return NextResponse.next({
    request: {
      headers: requestHeaders,
    },
  });
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|robots.txt|sitemap.xml).*)",
  ],
};
