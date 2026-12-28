import { NextRequest, NextResponse } from "next/server";

import { requirePermission } from "@/lib/auth/authorization";
import {
  handlePosRouteError,
  validationErrorResponse,
} from "@/lib/api/pos-route-errors";
import {
  getTenantUser,
  updateTenantUser,
  UserServiceError,
} from "@/lib/users/user-service";
import { updateUserSchema } from "@/lib/validators/user";

type RouteContext = {
  params: Promise<{
    userId: string;
  }>;
};

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function handleUserRouteError(error: unknown) {
  if (error instanceof UserServiceError) {
    return NextResponse.json(
      {
        success: false,
        message: error.message,
      },
      { status: error.statusCode },
    );
  }

  return handlePosRouteError(error);
}

export async function GET(_request: NextRequest, routeContext: RouteContext) {
  try {
    const context = await requirePermission("users.read");
    const { userId } = await routeContext.params;

    if (!UUID_REGEX.test(userId)) {
      return NextResponse.json(
        {
          success: false,
          message: "Invalid user ID.",
        },
        { status: 400 },
      );
    }

    const user = await getTenantUser(context, userId);

    if (!user) {
      return NextResponse.json(
        {
          success: false,
          message: "User not found.",
        },
        { status: 404 },
      );
    }

    return NextResponse.json({
      success: true,
      data: user,
    });
  } catch (error) {
    return handleUserRouteError(error);
  }
}

export async function PATCH(request: NextRequest, routeContext: RouteContext) {
  try {
    const context = await requirePermission("users.update");
    const { userId } = await routeContext.params;

    if (!UUID_REGEX.test(userId)) {
      return NextResponse.json(
        {
          success: false,
          message: "Invalid user ID.",
        },
        { status: 400 },
      );
    }

    const body: unknown = await request.json().catch(() => null);
    const parsed = updateUserSchema.safeParse(body);

    if (!parsed.success) {
      return validationErrorResponse(parsed.error.issues);
    }

    const input = parsed.data;

    if (input.roleId !== undefined) {
      await requirePermission("roles.manage", context);
    }

    if (input.status !== undefined || input.storeIds !== undefined) {
      await requirePermission("users.manage", context);
    }

    const user = await updateTenantUser(context, userId, input);

    return NextResponse.json({
      success: true,
      message: "User updated successfully.",
      data: user,
    });
  } catch (error) {
    return handleUserRouteError(error);
  }
}
