import "server-only";

import { withTenant } from "@/lib/tenant-configs/tenant-db";
import {
  PosAuthorizationError,
  requireStorePermission,
} from "@/lib/auth/authorization";

export type CheckoutContext = {
  tenantId: string;
  userId: string;
  storeId: string;
  terminalId: string;
  shiftId: string;
};

export async function requireCheckoutContext(
  storeId: string,
  terminalId: string,
  shiftId: string,
): Promise<CheckoutContext> {
  const { context, store } = await requireStorePermission(
    "sales.create",
    storeId,
  );

  if (!store.isActive) {
    throw new PosAuthorizationError(
      "This store is inactive.",
      "STORE_ACCESS_DENIED",
    );
  }

  const checkout = await withTenant(context.tenantId, async (tx) => {
    const terminal = await tx.terminal.findFirst({
      where: {
        id: terminalId,
        tenantId: context.tenantId,
        storeId,
        isActive: true,
      },
      select: {
        id: true,
      },
    });

    if (!terminal) {
      return { valid: false as const, reason: "TERMINAL" as const };
    }

    const shift = await tx.shift.findFirst({
      where: {
        id: shiftId,
        tenantId: context.tenantId,
        storeId,
        terminalId,
        userId: context.user.id,
        status: "OPEN",
      },
      select: {
        id: true,
      },
    });

    if (!shift) {
      return { valid: false as const, reason: "SHIFT" as const };
    }

    return { valid: true as const };
  });

  if (!checkout.valid) {
    throw new PosAuthorizationError(
      checkout.reason === "TERMINAL"
        ? "Terminal is inactive or does not belong to this store."
        : "An active shift for this terminal and user is required.",
      checkout.reason === "TERMINAL"
        ? "STORE_ACCESS_DENIED"
        : "POS_ACCESS_DENIED",
    );
  }

  return {
    tenantId: context.tenantId,
    userId: context.user.id,
    storeId,
    terminalId,
    shiftId,
  };
}
