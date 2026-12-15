import { JobType } from "../shared/types";

export const MAX_JOB_PAYLOAD_BYTES = 256 * 1024;
const ALLOWED_JOB_TYPES = new Set<JobType>([
  "PRINT_RECEIPT",
  "OPEN_CASH_DRAWER",
  "TEST_PRINT",
]);

export interface IncomingBackendJob {
  jobId: string;
  idempotencyKey?: string;
  terminalId: string;
  type: JobType;
  payload: unknown;
  createdAt?: string;
}

export function assertAllowedBackendUrl(rawUrl: string): URL {
  const parsed = new URL(rawUrl);
  const isLocalDev =
    parsed.hostname === "localhost" ||
    parsed.hostname === "127.0.0.1" ||
    parsed.hostname === "::1";

  if (
    parsed.protocol !== "https:" &&
    !(parsed.protocol === "http:" && isLocalDev)
  ) {
    throw new Error(
      "Backend URL must use HTTPS (HTTP is only allowed for localhost development)",
    );
  }
  return parsed;
}

export function validateIncomingJob(raw: unknown): IncomingBackendJob {
  if (!raw || typeof raw !== "object") {
    throw new Error("Invalid job object");
  }
  const obj = raw as Record<string, unknown>;

  if (typeof obj.jobId !== "string" || obj.jobId.trim().length === 0) {
    throw new Error("Job missing valid jobId");
  }
  if (
    typeof obj.terminalId !== "string" ||
    obj.terminalId.trim().length === 0
  ) {
    throw new Error("Job missing valid terminalId");
  }
  if (
    typeof obj.type !== "string" ||
    !ALLOWED_JOB_TYPES.has(obj.type as JobType)
  ) {
    throw new Error(`Unsupported or disallowed job type: ${String(obj.type)}`);
  }

  const serialized = JSON.stringify(obj.payload ?? {});
  if (Buffer.byteLength(serialized, "utf8") > MAX_JOB_PAYLOAD_BYTES) {
    throw new Error(
      `Job ${obj.jobId} payload exceeds ${MAX_JOB_PAYLOAD_BYTES} bytes limit`,
    );
  }

  return {
    jobId: obj.jobId,
    idempotencyKey:
      typeof obj.idempotencyKey === "string" ? obj.idempotencyKey : obj.jobId,
    terminalId: obj.terminalId,
    type: obj.type as JobType,
    payload: obj.payload ?? {},
    createdAt: typeof obj.createdAt === "string" ? obj.createdAt : undefined,
  };
}
