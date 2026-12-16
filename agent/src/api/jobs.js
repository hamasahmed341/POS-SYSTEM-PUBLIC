export class AgentJobsApi {
    client;
    constructor(client) {
        this.client = client;
    }
    async pollJobs(agentToken, limit = 10) {
        const query = `?limit=${encodeURIComponent(String(limit))}`;
        const res = await this.client.request({
            method: "GET",
            path: `/api/hardware-agents/jobs${query}`,
            bearerToken: agentToken,
        });
        if (Array.isArray(res)) {
            return res;
        }
        if (Array.isArray(res.jobs)) {
            return res.jobs;
        }
        if (Array.isArray(res.data)) {
            return res.data;
        }
        return [];
    }
    async acknowledgeJob(agentToken, jobId) {
        await this.client.request({
            method: "POST",
            path: `/api/hardware-agents/jobs/${encodeURIComponent(jobId)}/acknowledge`,
            bearerToken: agentToken,
            body: {
                jobId,
                acknowledgedAt: new Date().toISOString(),
            },
        });
    }
    async reportJobStarted(agentToken, jobId, attempt) {
        await this.client.request({
            method: "POST",
            path: `/api/hardware-agents/jobs/${encodeURIComponent(jobId)}/start`,
            bearerToken: agentToken,
            body: {
                jobId,
                attempt,
                startedAt: new Date().toISOString(),
            },
        });
    }
    async reportJobCompleted(agentToken, jobId, attempt, resultSummary) {
        await this.client.request({
            method: "POST",
            path: `/api/hardware-agents/jobs/${encodeURIComponent(jobId)}/complete`,
            bearerToken: agentToken,
            body: {
                jobId,
                attempt,
                completedAt: new Date().toISOString(),
                result: resultSummary ?? {},
            },
        });
    }
    async reportJobFailed(agentToken, jobId, attempt, errorMessage, retryable) {
        await this.client.request({
            method: "POST",
            path: `/api/hardware-agents/jobs/${encodeURIComponent(jobId)}/fail`,
            bearerToken: agentToken,
            body: {
                jobId,
                attempt,
                error: errorMessage,
                retryable,
                failedAt: new Date().toISOString(),
            },
        });
    }
}
