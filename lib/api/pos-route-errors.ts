// import { NextResponse } from "next/server";
// import { PosAuthorizationError } from "@/lib/auth/authorization";

// export function handlePosRouteError(error: unknown): NextResponse {
//   if (error instanceof PosAuthorizationError) {
//     return NextResponse.json(
//       {
//         success: false,
//         message: error.message,
//         code: error.code,
//       },
//       { status: error.statusCode },
//     );
//   }

//   if (typeof error === "object" && error !== null && "code" in error) {
//     const prismaCode = error.code;

//     if (prismaCode === "P2002") {
//       return NextResponse.json(
//         {
//           success: false,
//           message: "A product SKU or barcode already exists.",
//         },
//         { status: 409 },
//       );
//     }

//     if (prismaCode === "P2003") {
//       return NextResponse.json(
//         {
//           success: false,
//           message: "The requested category or related record is invalid.",
//         },
//         { status: 409 },
//       );
//     }

//     if (prismaCode === "P2025") {
//       return NextResponse.json(
//         {
//           success: false,
//           message: "The requested record was not found.",
//         },
//         { status: 404 },
//       );
//     }
//   }

//   console.error("POS API error:", error);

//   return NextResponse.json(
//     {
//       success: false,
//       message: "An unexpected server error occurred.",
//     },
//     { status: 500 },
//   );
// }

// export function validationErrorResponse(
//   issues: Array<{ path: PropertyKey[]; message: string }>,
// ): NextResponse {
//   return NextResponse.json(
//     {
//       success: false,
//       message: "Validation failed.",
//       errors: issues.map((issue) => ({
//         field: issue.path.map(String).join("."),
//         message: issue.message,
//       })),
//     },
//     { status: 400 },
//   );
// }



import { NextResponse } from "next/server";
import { PosAuthorizationError } from "@/lib/auth/authorization";

export function handlePosRouteError(error: unknown): NextResponse {
  if (error instanceof PosAuthorizationError) {
    return NextResponse.json(
      {
        success: false,
        message: error.message,
        code: error.code,
      },
      { status: error.statusCode },
    );
  }

  if (
    typeof error === "object" &&
    error !== null &&
    "code" in error
  ) {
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
          message: "The requested record is referenced by another record or is invalid.",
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
