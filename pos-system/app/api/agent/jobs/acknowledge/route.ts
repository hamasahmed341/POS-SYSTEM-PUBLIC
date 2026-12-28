import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";

import { authenticateAgent } from "@/lib/agent/agent-auth";
import { withTenant } from "@/lib/tenant-configs/tenant-db";

const schema = z.object({
    jobId: z.string().uuid(),
}).strict();

export async function POST(request: NextRequest): Promise<Response> {
    const agent = await authenticateAgent(request);

    if (!agent) {
        return NextResponse.json(
            { success: false, message: "Invalid or revoked agent credential." },
            { status: 401 },
        );
    }

    let body: unknown;

    try {
        const raw = await request.text();

        if (raw.length > 2_048) {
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

    const parsed = schema.safeParse(body);

    if (!parsed.success) {
        return NextResponse.json(
            { success: false, message: "Invalid acknowledgement request." },
            { status: 422 },
        );
    }

    try {
        const result = await withTenant(agent.tenantId, async (tx) => {
            const job = await tx.printJob.findFirst({
                where: {
                    id: parsed.data.jobId,
                    tenantId: agent.tenantId,
                    terminalId: agent.terminalId,
                },
                select: {
                    id: true,
                    status: true,
                    claimedByDeviceId: true,
                },
            });

            if (!job) return "NOT_FOUND" as const;
            if (job.status === "ACKED") return "ALREADY_ACKED" as const;

            if (
                job.status !== "PROCESSING" ||
                job.claimedByDeviceId !== agent.id
            ) {
                return "NOT_OWNED" as const;
            }

            const updated = await tx.printJob.updateMany({
                where: {
                    id: job.id,
                    tenantId: agent.tenantId,
                    terminalId: agent.terminalId,
                    status: "PROCESSING",
                    claimedByDeviceId: agent.id,
                },
                data: {
                    status: "ACKED",
                    acknowledgedAt: new Date(),
                    leaseExpiresAt: null,
                    claimedByDeviceId: null,
                    lastError: null,
                },
            });

            return updated.count === 1 ? "ACKED" as const : "NOT_OWNED" as const;
        });

        if (result === "NOT_FOUND") {
            return NextResponse.json(
                { success: false, message: "Print job not found." },
                { status: 404 },
            );
        }

        if (result === "NOT_OWNED") {
            return NextResponse.json(
                { success: false, message: "This job is not leased to this agent." },
                { status: 409 },
            );
        }

        return NextResponse.json({
            success: true,
            data: { status: result },
        });
    } catch {
        console.error("Agent job acknowledgement failed.");
        return NextResponse.json(
            { success: false, message: "Unable to acknowledge print job." },
            { status: 500 },
        );
    }
}