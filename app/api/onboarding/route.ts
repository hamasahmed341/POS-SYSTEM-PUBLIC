import { auth } from "@/lib/auth/auth";
import {
  createTenantForAuthenticatedUser,
  OnboardingError,
  type TenantOnboardingInput,
} from "@/lib/tenant-configs/tenant-onboarding";

function jsonError(message: string, status: number) {
  return Response.json(
    {
      success: false,
      error: message,
    },
    { status },
  );
}

function isValidOnboardingBody(
  body: unknown,
): body is TenantOnboardingInput {
  if (
    typeof body !== "object" ||
    body === null ||
    Array.isArray(body)
  ) {
    return false;
  }

  const data = body as Record<string, unknown>;

  return (
    typeof data.businessName === "string" &&
    typeof data.storeName === "string" &&
    typeof data.storeCode === "string" &&
    typeof data.terminalName === "string" &&
    typeof data.terminalCode === "string"
  );
}

export async function POST(request: Request) {
  // Only accept requests from the configured application origin.
  const configuredUrl = process.env.BETTER_AUTH_URL;

  if (!configuredUrl) {
    return jsonError("Authentication URL is not configured.", 500);
  }

  const origin = request.headers.get("origin");

  try {
    const expectedOrigin = new URL(configuredUrl).origin;

    if (!origin || new URL(origin).origin !== expectedOrigin) {
      return jsonError("Invalid request origin.", 403);
    }
  } catch {
    return jsonError(
      "Invalid application origin configuration.",
      500,
    );
  }

  // Verify the actual Better Auth session.
  const session = await auth.api.getSession({
    headers: request.headers,
  });

  if (!session) {
    return jsonError("Authentication is required.", 401);
  }

  let body: unknown;

  try {
    body = await request.json();
  } catch {
    return jsonError("Invalid JSON request body.", 400);
  }

  if (!isValidOnboardingBody(body)) {
    return jsonError("Invalid onboarding request.", 400);
  }

  try {
    const result = await createTenantForAuthenticatedUser(
      {
        id: session.user.id,
        name: session.user.name,
        email: session.user.email,
      },
      body,
    );

    return Response.json(
      {
        success: true,
        message: "Tenant onboarding completed successfully.",
        data: result,
      },
      { status: 201 },
    );
  } catch (error) {
    if (error instanceof OnboardingError) {
      return jsonError(error.message, error.statusCode);
    }

    console.error("Tenant onboarding failed:", error);

    if (
      typeof error === "object" &&
      error !== null &&
      "code" in error &&
      error.code === "P2002"
    ) {
      return jsonError(
        "A tenant URL, store code, or terminal code already exists.",
        409,
      );
    }

    return jsonError(
      "Tenant onboarding could not be completed.",
      500,
    );
  }
}