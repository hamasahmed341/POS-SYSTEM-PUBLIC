export interface RetryPolicy {
  baseDelayMs: number;
  maxDelayMs: number;
  defaultMaxAttempts: number;
}

export const DEFAULT_RETRY_POLICY: RetryPolicy = {
  baseDelayMs: 2_000,
  maxDelayMs: 60_000,
  defaultMaxAttempts: 3,
};

export function calculateBackoffDelayMs(
  attempts: number,
  policy: RetryPolicy = DEFAULT_RETRY_POLICY
): number {
  const exponent = Math.max(0, attempts - 1);
  const exponential = Math.min(policy.maxDelayMs, policy.baseDelayMs * Math.pow(2, exponent));
  const jitter = Math.floor(Math.random() * Math.min(1000, exponential * 0.2));
  return exponential + jitter;
}

export function calculateNextRetryAt(
  attempts: number,
  nowMs: number = Date.now(),
  policy: RetryPolicy = DEFAULT_RETRY_POLICY
): string {
  const delayMs = calculateBackoffDelayMs(attempts, policy);
  return new Date(nowMs + delayMs).toISOString();
}

export function isJobAutoRetryable(
  attempts: number,
  maxAttempts: number,
  uncertainPhysicalOutcome: boolean
): boolean {
  if (uncertainPhysicalOutcome) {
    return false;
  }
  return attempts < maxAttempts;
}