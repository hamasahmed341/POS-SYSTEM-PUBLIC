import {
  BASE_RETRY_DELAY_MS,
  MAX_JOB_ATTEMPTS,
  MAX_RETRY_DELAY_MS,
} from "../shared/constants.js";

export function canRetryAutomatically(
  attempts: number,
  maxAttempts = MAX_JOB_ATTEMPTS,
): boolean {
  return attempts < maxAttempts;
}

export function calculateBackoffDelayMs(
  attempts: number,
  baseDelayMs = BASE_RETRY_DELAY_MS,
  maxDelayMs = MAX_RETRY_DELAY_MS,
): number {
  const exponent = Math.max(0, attempts - 1);
  const exponential = Math.min(maxDelayMs, baseDelayMs * Math.pow(2, exponent));
  const jitter = Math.floor(exponential * 0.1 * ((attempts % 3) / 2));
  return Math.min(maxDelayMs, exponential + jitter);
}

export function computeNextRetryIso(
  attempts: number,
  now = new Date(),
): string {
  const delayMs = calculateBackoffDelayMs(attempts);
  return new Date(now.getTime() + delayMs).toISOString();
}
