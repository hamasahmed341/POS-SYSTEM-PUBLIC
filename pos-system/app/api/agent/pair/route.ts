import { randomBytes, createHash } from "node:crypto";

import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";

import { requirePermission, requireStoreAccess } from "@/lib/auth/authorization";
import { withTenant } from "@/lib/tenant-configs/tenant-db";

const pairingSchema = z.object({
    terminalId: z.string().uuid(),
    deviceName: z.string().trim().min(2).max(100),
}).strict();

function hash(value: string): string {
    return createHash("sha256").update(value).digest("hex");
}

export async function POST(request: NextRequest): Promise<Response> {
    let body: unknown;

    try {
        const raw = await request.text();

        if (raw.length > 4_096) {
            return NextResponse.json(
                { success: false, message: "Request body is too large." },
                { status: 413 },
            );
        }

        body = JSON.parse(raw);
    } catch {
        return NextResponse.json(
            { success: false, message: "Invalid JSON request body." },
            { status: 400 },
        );
    }

    const parsed = pairingSchema.safeParse(body);

    if (!parsed.success) {
        return NextResponse.json(
            { success: false, message: "Invalid pairing request." },
            { status: 422 },
        );
    }

    try {
        const context = await requirePermission("devices.manage");

        const result = await withTenant(context.tenantId, async (tx) => {
            const terminal = await tx.terminal.findFirst({
                where: {
                    id: parsed.data.terminalId,
                    tenantId: context.tenantId,
                    isActive: true,
                },
                select: {
                    id: true,
                    storeId: true,
                },
            });

            if (!terminal) {
                return { error: "TERMINAL_NOT_FOUND" as const };
            }

            await requireStoreAccess(terminal.storeId, context);

            const rawCode = randomBytes(24).toString("base64url");
            const expiresAt = new Date(Date.now() + 5 * 60 * 1000);

            await tx.agentPairingCode.create({
                data: {
                    tenantId: context.tenantId,
                    terminalId: terminal.id,
                    codeHash: hash(rawCode),
                    deviceName: parsed.data.deviceName,
                    createdByUserId: context.user.id,
                    expiresAt,
                },
            });

            return {
                pairingCode: `${context.tenantId}.${rawCode}`,
                expiresAt: expiresAt.toISOString(),
            };
        });

        if ("error" in result) {
            return NextResponse.json(
                { success: false, message: "Terminal not found or unavailable." },
                { status: 404 },
            );
        }

        return NextResponse.json({
            success: true,
            data: result,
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

        console.error("Agent pairing-code creation failed.");
        return NextResponse.json(
            { success: false, message: "Unable to create pairing code." },
            { status: 500 },
        );
    }
}