import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";

import { requirePermission } from "@/lib/auth/authorization";
import { withTenant } from "@/lib/tenant-configs/tenant-db";

const paramsSchema = z.object({
    deviceId: z.string().uuid(),
});

type RouteContext = {
    params: Promise<{ deviceId: string }>;
};

export async function POST(
    _request: NextRequest,
    routeContext: RouteContext,
): Promise<Response> {
    try {
        const context = await requirePermission("devices.manage");
        const params = paramsSchema.safeParse(await routeContext.params);

        if (!params.success) {
            return NextResponse.json(
                { success: false, message: "Invalid device ID." },
                { status: 400 },
            );
        }

        const result = await withTenant(context.tenantId, async (tx) => {
            const updated = await tx.agentDevice.updateMany({
                where: {
                    id: params.data.deviceId,
                    tenantId: context.tenantId,
                    status: "ACTIVE",
                },
                data: {
                    status: "REVOKED",
                    revokedAt: new Date(),
                },
            });

            return updated.count;
        });

        if (result === 0) {
            return NextResponse.json(
                { success: false, message: "Active agent device not found." },
                { status: 404 },
            );
        }

        return NextResponse.json({
            success: true,
            message: "Printing agent revoked.",
        });
    } catch (error) {
        const candidate = error as {
            statusCode?: number;
            message?: string;
            code?: string;
        };

        if (candidate.statusCode === 403) {
            return NextResponse.json(
                {
                    success: false,
                    message: candidate.message ?? "Permission denied.",
                    code: candidate.code,
                },
                { status: 403 },
            );
        }

        console.error("Agent device revocation failed.");
        return NextResponse.json(
            { success: false, message: "Unable to revoke agent device." },
            { status: 500 },
        );
    }
}