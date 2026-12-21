import "server-only";

import { createHash, timingSafeEqual } from "node:crypto";

import { db } from "@/lib/db";
import { withTenant } from "@/lib/tenant-configs/tenant-db";

export type AuthenticatedAgent = {
    id: string;
    tenantId: string;
    terminalId: string;
    storeId: string;
};

function sha256(value: string): string {
    return createHash("sha256").update(value).digest("hex");
}

function safeEqualHex(left: string, right: string): boolean {
    if (!/^[a-f0-9]{64}$/i.test(left) || !/^[a-f0-9]{64}$/i.test(right)) {
        return false;
    }

    return timingSafeEqual(
        Buffer.from(left, "hex"),
        Buffer.from(right, "hex"),
    );
}

/**
 * Credential format:
 * tenantUuid.deviceUuid.randomSecret
 *
 * Tenant and device IDs are routing hints only. The secret hash is verified
 * inside the tenant-scoped transaction before the device is trusted.
 */
export async function authenticateAgent(
    request: Request,
): Promise<AuthenticatedAgent | null> {
    const authorization = request.headers.get("authorization");

    if (!authorization?.startsWith("Bearer ")) {
        return null;
    }

    const credential = authorization.slice("Bearer ".length).trim();
    const parts = credential.split(".");

    if (parts.length !== 3) return null;

    const [tenantId, deviceId, secret] = parts;

    const uuidPattern =
        /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

    if (!uuidPattern.test(tenantId) || !uuidPattern.test(deviceId)) {
        return null;
    }

    if (!/^[A-Za-z0-9_-]{40,100}$/.test(secret)) {
        return null;
    }

    const suppliedHash = sha256(secret);

    return withTenant(tenantId, async (tx) => {
        const device = await tx.agentDevice.findFirst({
            where: {
                id: deviceId,
                tenantId,
                status: "ACTIVE",
                revokedAt: null,
            },
            select: {
                id: true,
                tenantId: true,
                terminalId: true,
                credentialHash: true,
                terminal: {
                    select: {
                        storeId: true,
                        isActive: true,
                    },
                },
            },
        });

        if (!device || !device.terminal.isActive) {
            return null;
        }

        if (!safeEqualHex(device.credentialHash, suppliedHash)) {
            return null;
        }

        await tx.agentDevice.update({
            where: { id: device.id },
            data: { lastSeenAt: new Date() },
        });

        return {
            id: device.id,
            tenantId: device.tenantId,
            terminalId: device.terminalId,
            storeId: device.terminal.storeId,
        };
    });
}