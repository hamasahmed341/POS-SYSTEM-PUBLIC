
// import "server-only";

// import { Prisma } from "@/lib/generated/prisma/client";
// import db from "../db";

// type TenantTransaction = Prisma.TransactionClient;

// export type TenantCallback<T> = (
//   tx: TenantTransaction
// ) => Promise<T>;

// const UUID_REGEX =
//   /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// /**
//  * Runs database operations inside an isolated tenant transaction.
//  *
//  * tenantId must come from a verified server-side identity/session.
//  *
//  * Every database operation inside callback must use tx,
//  * never the global db/prisma client.
//  */
// export async function withTenant<T>(
//   tenantId: string,
//   callback: TenantCallback<T>
// ): Promise<T> {
//   if (!UUID_REGEX.test(tenantId)) {
//     throw new Error("Invalid tenant ID");
//   }

//   return db.$transaction(
//     async (tx) => {
//       // The only application-level raw SQL statement.
//       // Parameterized by Prisma and scoped to this transaction.
//       await tx.$queryRaw`
//         SELECT set_config(
//           'app.tenant_id',
//           ${tenantId},
//           true
//         )
//       `;

//       return callback(tx);
//     },
//     {
//       maxWait: 5000,
//       timeout: 15000,
//     }
//   );
// }




import "server-only";

import { Prisma } from "@/lib/generated/prisma/client";
import db from "../db";

type TenantTransaction = Prisma.TransactionClient;

export type TenantCallback<T> = (
  tx: TenantTransaction,
) => Promise<T>;

export type TenantTransactionOptions = {
  isolationLevel?: Prisma.TransactionIsolationLevel;
  maxWait?: number;
  timeout?: number;
};

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function withTenant<T>(
  tenantId: string,
  callback: TenantCallback<T>,
  options: TenantTransactionOptions = {},
): Promise<T> {
  if (!UUID_REGEX.test(tenantId)) {
    throw new Error("Invalid tenant ID.");
  }

  return db.$transaction(
    async (tx) => {
      await tx.$queryRaw`
        SELECT set_config('app.tenant_id', ${tenantId}, true)
      `;

      return callback(tx);
    },
    {
      maxWait: options.maxWait ?? 5000,
      timeout: options.timeout ?? 15000,
      ...(options.isolationLevel
        ? { isolationLevel: options.isolationLevel }
        : {}),
    },
  );
}
