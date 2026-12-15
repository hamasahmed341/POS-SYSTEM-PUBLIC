import { JobStatus } from "../shared/types";

const ALLOWED_TRANSITIONS: Record<JobStatus, readonly JobStatus[]> = {
  PENDING: ["CLAIMED", "CANCELLED"],
  CLAIMED: ["PROCESSING", "PENDING", "FAILED", "CANCELLED"],
  PROCESSING: ["COMPLETED", "FAILED"],
  FAILED: ["CLAIMED", "PENDING", "CANCELLED"],
  COMPLETED: [],
  CANCELLED: [],
};

export function canTransition(from: JobStatus, to: JobStatus): boolean {
  return ALLOWED_TRANSITIONS[from].includes(to);
}

export function assertTransition(
  jobId: string,
  from: JobStatus,
  to: JobStatus,
): void {
  if (!canTransition(from, to)) {
    throw new Error(
      `Invalid job state transition for ${jobId}: ${from} -> ${to}`,
    );
  }
}
