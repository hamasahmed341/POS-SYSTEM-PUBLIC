import { NextResponse } from "next/server";

const POS_AUTHORIZATION_ERROR_CODES = [
  "POS_ACCESS_DENIED",
  "PERMISSION_DENIED",
  "STORE_ACCESS_DENIED",
] as const;

type PosAuthorizationErrorCode = (typeof POS_AUTHORIZATION_ERROR_CODES)[number];

type PosAuthorizationErrorLike = {
  message: string;
  code: PosAuthorizationErrorCode;
  statusCode: 403;
};

function isPosAuthorizationError(
  error: unknown,
): error is PosAuthorizationErrorLike {
  if (typeof error !== "object" || error === null) {
    return false;
  }

  const candidate = error as Record<string, unknown>;

  return (
    candidate.statusCode === 403 &&
    typeof candidate.message === "string" &&
    typeof candidate.code === "string" &&
    POS_AUTHORIZATION_ERROR_CODES.includes(
      candidate.code as PosAuthorizationErrorCode,
    )
  );
}

export function handlePosRouteError(error: unknown): NextResponse {
  // Handle authorization errors, including errors from duplicate
  // module instances where instanceof may fail.
  if (isPosAuthorizationError(error)) {
    return NextResponse.json(
      {
        success: false,
        message: error.message,
        code: error.code,
      },
      { status: 403 },
    );
  }

  // Handle Prisma errors.
  if (typeof error === "object" && error !== null && "code" in error) {
    const prismaCode = error.code;

    if (prismaCode === "P2002") {
      return NextResponse.json(
        {
          success: false,
          message: "A record with these unique values already exists.",
        },
        { status: 409 },
      );
    }

    if (prismaCode === "P2003") {
      return NextResponse.json(
        {
          success: false,
          message:
            "The requested record is referenced by another record or is invalid.",
        },
        { status: 409 },
      );
    }

    if (prismaCode === "P2025") {
      return NextResponse.json(
        {
          success: false,
          message: "The requested record was not found.",
        },
        { status: 404 },
      );
    }
  }

  console.error("POS API error:", error);

  return NextResponse.json(
    {
      success: false,
      message: "An unexpected server error occurred.",
    },
    { status: 500 },
  );
}

export function validationErrorResponse(
  issues: Array<{ path: PropertyKey[]; message: string }>,
): NextResponse {
  return NextResponse.json(
    {
      success: false,
      message: "Validation failed.",
      errors: issues.map((issue) => ({
        field: issue.path.map(String).join("."),
        message: issue.message,
      })),
    },
    { status: 400 },
  );
}
