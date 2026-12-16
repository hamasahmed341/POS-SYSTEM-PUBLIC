const ALLOWED_TRANSITIONS = {
    RECEIVED: new Set(["PROCESSING", "FAILED"]),
    PROCESSING: new Set(["COMPLETED", "FAILED", "UNCERTAIN", "RECEIVED"]),
    FAILED: new Set(["RECEIVED", "PROCESSING"]),
    UNCERTAIN: new Set(["RECEIVED", "PROCESSING", "COMPLETED", "FAILED"]),
    COMPLETED: new Set(["RECEIVED"]), // Manual reprint creates a fresh attempt cycle
};
export function canTransitionJobStatus(from, to) {
    return ALLOWED_TRANSITIONS[from].has(to);
}
export function assertValidJobTransition(jobId, from, to) {
    if (!canTransitionJobStatus(from, to)) {
        throw new Error(`Invalid local job transition for ${jobId}: ${from} -> ${to}`);
    }
}
