import { NextRequest, NextResponse } from "next/server";

import { requirePermission } from "@/lib/auth/authorization";
import { createUserSchema, userListQuerySchema } from "@/lib/validators/user";
import { createTenantUser, listTenantUsers } from "@/lib/users/user-service";
import {
  handlePosRouteError,
  validationErrorResponse,
} from "@/lib/api/pos-route-errors";

export async function GET(request: NextRequest) {
  try {
    const context = await requirePermission("users.read");

    const searchParams = Object.fromEntries(
      request.nextUrl.searchParams.entries(),
    );

    const parsedQuery = userListQuerySchema.safeParse(searchParams);

    if (!parsedQuery.success) {
      return validationErrorResponse(parsedQuery.error.issues);
    }

    const result = await listTenantUsers(context, parsedQuery.data);

    return NextResponse.json({
      success: true,
      data: result.users,
      pagination: {
        page: parsedQuery.data.page,
        pageSize: parsedQuery.data.pageSize,
        total: result.total,
        totalPages: Math.ceil(result.total / parsedQuery.data.pageSize),
      },
    });
  } catch (error) {
    return handlePosRouteError(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const context = await requirePermission("users.create");

    const body: unknown = await request.json();
    const parsedBody = createUserSchema.safeParse(body);

    if (!parsedBody.success) {
      return validationErrorResponse(parsedBody.error.issues);
    }

    const user = await createTenantUser(context, parsedBody.data);

    return NextResponse.json(
      {
        success: true,
        message: "User created successfully.",
        data: user,
      },
      { status: 201 },
    );
  } catch (error) {
    return handlePosRouteError(error);
  }
}
