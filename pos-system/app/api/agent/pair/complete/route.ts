import { createHash, randomBytes } from "node:crypto";

import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";

import { withTenant } from "@/lib/tenant-configs/tenant-db";

const schema = z.object({
  pairingCode: z.string().min(40).max(120),
}).strict();

function hash(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

export async function POST(request: NextRequest): Promise<Response> {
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
      { success: false, message: "Invalid pairing code." },
      { status: 422 },
    );
  }

  const separator = parsed.data.pairingCode.indexOf(".");

  if (separator < 1) {
    return NextResponse.json(
      { success: false, message: "Invalid pairing code." },
      { status: 400 },
    );
  }

  const tenantId = parsed.data.pairingCode.slice(0, separator);
  const rawCode = parsed.data.pairingCode.slice(separator + 1);

  const uuidPattern =
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

  if (
    !uuidPattern.test(tenantId) ||
    !/^[A-Za-z0-9_-]{32,80}$/.test(rawCode)
  ) {
    return NextResponse.json(
      { success: false, message: "Invalid pairing code." },
      { status: 400 },
    );
  }

  const now = new Date();
  const rawSecret = randomBytes(32).toString("base64url");

  try {
    const result = await withTenant(tenantId, async (tx) => {
      const pairing = await tx.agentPairingCode.findFirst({
        where: {
          tenantId,
          codeHash: hash(rawCode),
          usedAt: null,
          expiresAt: { gt: now },
        },
        select: {
          id: true,
          terminalId: true,
          deviceName: true,
        },
      });

      if (!pairing) return null;

      // Conditional update makes the pairing code single-use under concurrency.
      const consumed = await tx.agentPairingCode.updateMany({
        where: {
          id: pairing.id,
          tenantId,
          usedAt: null,
          expiresAt: { gt: now },
        },
        data: { usedAt: now },
      });

      if (consumed.count !== 1) return null;

      const device = await tx.agentDevice.create({
        data: {
          tenantId,
          terminalId: pairing.terminalId,
          name: pairing.deviceName,
          credentialHash: hash(rawSecret),
          createdByUserId: (
            await tx.agentPairingCode.findUniqueOrThrow({
              where: { id: pairing.id },
              select: { createdByUserId: true },
            })
          ).createdByUserId,
        },
        select: {
          id: true,
          terminalId: true,
        },
      });

      return {
        deviceId: device.id,
        terminalId: device.terminalId,
      };
    });

    if (!result) {
      return NextResponse.json(
        {
          success: false,
          message: "Pairing code is invalid, expired, or already used.",
        },
        { status: 401 },
      );
    }

    return NextResponse.json({
      success: true,
      data: {
        deviceId: result.deviceId,
        terminalId: result.terminalId,
        credential: `${tenantId}.${result.deviceId}.${rawSecret}`,
      },
    });
  } catch {
    console.error("Agent pairing completion failed.");
    return NextResponse.json(
      { success: false, message: "Unable to complete pairing." },
      { status: 500 },
    );
  }
}