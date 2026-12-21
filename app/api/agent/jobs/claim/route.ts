import { NextRequest, NextResponse } from "next/server";
import { Prisma } from "@/lib/generated/prisma/client";

import { authenticateAgent } from "@/lib/agent/agent-auth";
import { withTenant } from "@/lib/tenant-configs/tenant-db";

const LEASE_SECONDS = 60;
const MAX_BATCH_SIZE = 10;

export async function POST(request: NextRequest): Promise<Response> {
    const agent = await authenticateAgent(request);

    if (!agent) {
        return NextResponse.json(
            { success: false, message: "Invalid or revoked agent credential." },
            { status: 401 },
        );
    }

    let body: unknown = {};

    try {
        const raw = await request.text();

        if (raw.length > 1_024) {
            return NextResponse.json(
                { success: false, message: "Request body is too large." },
                { status: 413 },
            );
        }

        if (raw.trim()) body = JSON.parse(raw);
    } catch {
        return NextResponse.json(
            { success: false, message: "Invalid JSON request body." },
            { status: 400 },
        );
    }

    const requestedLimit =
        typeof body === "object" && body !== null && "limit" in body
            ? (body as { limit?: unknown }).limit
            : MAX_BATCH_SIZE;

    if (
        typeof requestedLimit !== "number" ||
        !Number.isInteger(requestedLimit) ||
        requestedLimit < 1 ||
        requestedLimit > MAX_BATCH_SIZE
    ) {
        return NextResponse.json(
            { success: false, message: `limit must be between 1 and ${MAX_BATCH_SIZE}.` },
            { status: 422 },
        );
    }

    try {
        const jobs = await withTenant(agent.tenantId, async (tx) => {
            // Expired jobs that exhausted their retry allowance must not be claimed.
            await tx.printJob.updateMany({
                where: {
                    tenantId: agent.tenantId,
                    terminalId: agent.terminalId,
                    status: "PROCESSING",
                    leaseExpiresAt: { lte: new Date() },
                    attempts: { gte: 5 },
                },
                data: {
                    status: "FAILED",
                    leaseExpiresAt: null,
                    claimedByDeviceId: null,
                    lastError: "Claim lease expired and retry limit was reached.",
                },
            });

            const claimed = await tx.$queryRaw<
                Array<{
                    id: string;
                    payload: Prisma.JsonValue;
                    attempts: number;
                    createdAt: Date;
                    leaseExpiresAt: Date;
                }>
            >`
        WITH candidates AS (
          SELECT "id"
          FROM "PrintJob"
          WHERE
            "tenantId" = ${agent.tenantId}::uuid
            AND "terminalId" = ${agent.terminalId}::uuid
            AND "attempts" < "maxAttempts"
            AND (
              (
                "status" = 'PENDING'::"PrintJobStatus"
                AND "nextAttemptAt" <= NOW()
              )
              OR
              (
                "status" = 'PROCESSING'::"PrintJobStatus"
                AND "leaseExpiresAt" <= NOW()
              )
            )
          ORDER BY "createdAt" ASC
          FOR UPDATE SKIP LOCKED
          LIMIT ${requestedLimit}
        )
         UPDATE "PrintJob"
  SET
    "status" = 'FAILED'::"PrintJobStatus",
    "leaseExpiresAt" = NULL,
    "claimedByDeviceId" = NULL,
    "lastError" = 'Claim lease expired and retry limit was reached.'
  WHERE
    "tenantId" = ${agent.tenantId}::uuid
    AND "terminalId" = ${agent.terminalId}::uuid
    AND "status" = 'PROCESSING'::"PrintJobStatus"
    AND "leaseExpiresAt" <= NOW()
    AND "attempts" >= "maxAttempts"
      `;

            return claimed;
        });

        return NextResponse.json({
            success: true,
            data: {
                leaseSeconds: LEASE_SECONDS,
                jobs,
            },
        });
    } catch {
        console.error("Agent job claim failed.");
        return NextResponse.json(
            { success: false, message: "Unable to claim print jobs." },
            { status: 500 },
        );
    }
}