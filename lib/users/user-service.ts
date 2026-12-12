import "server-only";

import { auth } from "@/lib/auth/auth";
import type { PosContext } from "@/lib/auth/authorization";
import { db } from "@/lib/db";
import { withTenant } from "@/lib/tenant-configs/tenant-db";
import type { CreateUserInput, UpdateUserInput } from "@/lib/validators/user";

export class UserServiceError extends Error {
  constructor(
    message: string,
    public readonly statusCode: number = 400,
  ) {
    super(message);
    this.name = "UserServiceError";
  }
}

const userSelect = {
  id: true,
  name: true,
  email: true,
  phone: true,
  status: true,
  lastLoginAt: true,
  createdAt: true,
  updatedAt: true,
  role: {
    select: {
      id: true,
      name: true,
      isSystem: true,
    },
  },
  stores: {
    select: {
      store: {
        select: {
          id: true,
          name: true,
          code: true,
          isActive: true,
        },
      },
    },
  },
} as const;

function normalizeEmail(email: string) {
  return email.trim().toLowerCase();
}

function assertActorCanAccessStores(context: PosContext, storeIds: string[]) {
  const accessibleStoreIds = new Set(
    context.stores.filter((store) => store.isActive).map((store) => store.id),
  );

  const uniqueStoreIds = [...new Set(storeIds)];

  if (uniqueStoreIds.length !== storeIds.length) {
    throw new UserServiceError("Duplicate store assignments are not allowed.");
  }

  const inaccessibleStore = uniqueStoreIds.some(
    (storeId) => !accessibleStoreIds.has(storeId),
  );

  if (inaccessibleStore) {
    throw new UserServiceError(
      "You can only assign stores that you are authorized to access.",
      403,
    );
  }
}

function buildAccessibleUserWhere(context: PosContext, userId?: string) {
  const accessibleStoreIds = context.stores
    .filter((store) => store.isActive)
    .map((store) => store.id);

  return {
    tenantId: context.tenantId,
    ...(userId ? { id: userId } : {}),
    stores: {
      some: {
        storeId: {
          in: accessibleStoreIds,
        },
      },
    },
  };
}

async function cleanupCreatedAuthIdentity(authUserId: string | undefined) {
  if (!authUserId) return;

  try {
    await db.authUser.deleteMany({
      where: {
        id: authUserId,
      },
    });
  } catch (error) {
    console.error(
      "[createTenantUser] Failed to clean up authentication identity:",
      error,
    );
  }
}

export async function listTenantUsers(
  context: PosContext,
  input: {
    q?: string;
    roleId?: string;
    status?: "ACTIVE" | "INACTIVE" | "LOCKED";
    page: number;
    pageSize: number;
  },
) {
  const accessibleStoreIds = context.stores
    .filter((store) => store.isActive)
    .map((store) => store.id);

  if (accessibleStoreIds.length === 0) {
    return {
      users: [],
      total: 0,
    };
  }

  const where = {
    tenantId: context.tenantId,
    stores: {
      some: {
        storeId: {
          in: accessibleStoreIds,
        },
      },
    },
    ...(input.roleId ? { roleId: input.roleId } : {}),
    ...(input.status ? { status: input.status } : {}),
    ...(input.q
      ? {
          OR: [
            {
              name: {
                contains: input.q,
                mode: "insensitive" as const,
              },
            },
            {
              email: {
                contains: input.q,
                mode: "insensitive" as const,
              },
            },
            {
              phone: {
                contains: input.q,
                mode: "insensitive" as const,
              },
            },
          ],
        }
      : {}),
  };

  return withTenant(context.tenantId, async (tx) => {
    const [users, total] = await Promise.all([
      tx.user.findMany({
        where,
        select: userSelect,
        orderBy: [{ createdAt: "desc" }],
        skip: (input.page - 1) * input.pageSize,
        take: input.pageSize,
      }),
      tx.user.count({ where }),
    ]);

    return {
      users,
      total,
    };
  });
}

export async function getTenantUser(context: PosContext, userId: string) {
  return withTenant(context.tenantId, async (tx) => {
    return tx.user.findFirst({
      where: buildAccessibleUserWhere(context, userId),
      select: userSelect,
    });
  });
}

export async function createTenantUser(
  context: PosContext,
  input: CreateUserInput,
) {
  const email = normalizeEmail(input.email);
  const storeIds = [...new Set(input.storeIds)];

  assertActorCanAccessStores(context, storeIds);

  if (storeIds.length !== input.storeIds.length) {
    throw new UserServiceError("Duplicate store assignments are not allowed.");
  }

  const existingAuthUser = await db.authUser.findUnique({
    where: { email },
    select: {
      id: true,
      onboardingCompleted: true,
      activeTenantId: true,
    },
  });

  let authUserId = existingAuthUser?.id;
  let createdAuthIdentity = false;

  if (existingAuthUser) {
    if (input.password) {
      throw new UserServiceError(
        "This email already has an authentication account. Do not provide a new password when linking an existing account.",
        409,
      );
    }

    if (
      existingAuthUser.activeTenantId &&
      existingAuthUser.activeTenantId !== context.tenantId
    ) {
      throw new UserServiceError(
        "This authentication account is currently associated with another active tenant. Tenant switching must be completed before linking it here.",
        409,
      );
    }
  } else {
    if (!input.password) {
      throw new UserServiceError(
        "An initial password of at least 12 characters is required for a new authentication account.",
      );
    }

    try {
      const authResult = await auth.api.signUpEmail({
        body: {
          name: input.name,
          email,
          password: input.password,
        },
      });

      authUserId = authResult.user.id;
      createdAuthIdentity = true;

      // The server-side sign-up response is not returned to the browser.
      // Remove the new account's inaccessible session.
      await db.authSession.deleteMany({
        where: {
          userId: authUserId,
        },
      });
    } catch (error) {
      if (createdAuthIdentity) {
        await cleanupCreatedAuthIdentity(authUserId);
      }

      console.error(
        "[createTenantUser] Better Auth account creation failed:",
        error,
      );

      if (error instanceof UserServiceError) {
        throw error;
      }

      throw new UserServiceError(
        "Unable to create the authentication account. The email may already be registered.",
        409,
      );
    }
  }

  if (!authUserId) {
    throw new UserServiceError(
      "Authentication account could not be resolved.",
      500,
    );
  }

  try {
    return await withTenant(context.tenantId, async (tx) => {
      const duplicateMembership = await tx.user.findFirst({
        where: {
          email,
        },
        select: {
          id: true,
        },
      });

      if (duplicateMembership) {
        throw new UserServiceError(
          "A POS user with this email already exists in this tenant.",
          409,
        );
      }

      const role = await tx.role.findFirst({
        where: {
          id: input.roleId,
          tenantId: context.tenantId,
        },
        select: {
          id: true,
          name: true,
        },
      });

      if (!role) {
        throw new UserServiceError(
          "The selected role does not exist in this tenant.",
          400,
        );
      }

      if (role.name === "Owner" && context.role.name !== "Owner") {
        throw new UserServiceError(
          "Only an Owner can assign the Owner role.",
          403,
        );
      }

      const stores = await tx.store.findMany({
        where: {
          tenantId: context.tenantId,
          id: {
            in: storeIds,
          },
          isActive: true,
        },
        select: {
          id: true,
        },
      });

      if (stores.length !== storeIds.length) {
        throw new UserServiceError(
          "One or more selected stores do not exist or are inactive.",
          400,
        );
      }

      await tx.authUser.update({
        where: {
          id: authUserId,
        },
        data: {
          onboardingCompleted: true,
          activeTenantId: context.tenantId,
        },
      });

      const user = await tx.user.create({
        data: {
          tenantId: context.tenantId,
          roleId: role.id,
          authUserId,
          name: input.name,
          email,
          phone: input.phone || null,
          status: "ACTIVE",
        },
        select: {
          id: true,
        },
      });

      await tx.userStore.createMany({
        data: storeIds.map((storeId) => ({
          tenantId: context.tenantId,
          userId: user.id,
          storeId,
        })),
      });

      return tx.user.findUniqueOrThrow({
        where: {
          id_tenantId: {
            id: user.id,
            tenantId: context.tenantId,
          },
        },
        select: userSelect,
      });
    });
  } catch (error) {
    // Only identities created by this request are eligible for cleanup.
    if (createdAuthIdentity) {
      await cleanupCreatedAuthIdentity(authUserId);
    }

    throw error;
  }
}

export async function updateTenantUser(
  context: PosContext,
  userId: string,
  input: UpdateUserInput,
) {
  const sensitiveChanges =
    input.status !== undefined ||
    input.roleId !== undefined ||
    input.storeIds !== undefined;

  if (userId === context.user.id && sensitiveChanges) {
    throw new UserServiceError(
      "You cannot change your own role, status, or store assignments.",
      409,
    );
  }

  if (input.storeIds !== undefined) {
    assertActorCanAccessStores(context, input.storeIds);

    if (new Set(input.storeIds).size !== input.storeIds.length) {
      throw new UserServiceError(
        "Duplicate store assignments are not allowed.",
      );
    }
  }

  return withTenant(context.tenantId, async (tx) => {
    const existingUser = await tx.user.findFirst({
      where: buildAccessibleUserWhere(context, userId),
      select: {
        id: true,
        roleId: true,
        status: true,
        role: {
          select: {
            name: true,
          },
        },
      },
    });

    if (!existingUser) {
      throw new UserServiceError("User not found.", 404);
    }

    let selectedRole:
      | {
          id: string;
          name: string;
        }
      | undefined;

    if (input.roleId !== undefined) {
      selectedRole =
        (await tx.role.findFirst({
          where: {
            id: input.roleId,
            tenantId: context.tenantId,
          },
          select: {
            id: true,
            name: true,
          },
        })) ?? undefined;

      if (!selectedRole) {
        throw new UserServiceError(
          "The selected role does not exist in this tenant.",
          400,
        );
      }

      if (selectedRole.name === "Owner" && context.role.name !== "Owner") {
        throw new UserServiceError(
          "Only an Owner can assign the Owner role.",
          403,
        );
      }
    }

    const isRemovingOwner =
      existingUser.role.name === "Owner" &&
      ((input.status !== undefined && input.status !== "ACTIVE") ||
        (selectedRole !== undefined && selectedRole.name !== "Owner"));

    if (isRemovingOwner) {
      const activeOwnerCount = await tx.user.count({
        where: {
          status: "ACTIVE",
          role: {
            name: "Owner",
          },
        },
      });

      if (activeOwnerCount <= 1) {
        throw new UserServiceError(
          "The last active Owner cannot be deactivated or demoted.",
          409,
        );
      }
    }

    if (input.storeIds !== undefined) {
      const stores = await tx.store.findMany({
        where: {
          tenantId: context.tenantId,
          id: {
            in: input.storeIds,
          },
          isActive: true,
        },
        select: {
          id: true,
        },
      });

      if (stores.length !== input.storeIds.length) {
        throw new UserServiceError(
          "One or more selected stores do not exist or are inactive.",
          400,
        );
      }
    }

    await tx.user.update({
      where: {
        id_tenantId: {
          id: userId,
          tenantId: context.tenantId,
        },
      },
      data: {
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.phone !== undefined ? { phone: input.phone } : {}),
        ...(input.status !== undefined ? { status: input.status } : {}),
        ...(selectedRole ? { roleId: selectedRole.id } : {}),
      },
    });

    if (input.storeIds !== undefined) {
      await tx.userStore.deleteMany({
        where: {
          tenantId: context.tenantId,
          userId,
        },
      });

      await tx.userStore.createMany({
        data: input.storeIds.map((storeId) => ({
          tenantId: context.tenantId,
          userId,
          storeId,
        })),
      });
    }

    return tx.user.findFirst({
      where: {
        id: userId,
        tenantId: context.tenantId,
      },
      select: userSelect,
    });
  });
}
