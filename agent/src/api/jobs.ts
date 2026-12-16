import type { BackendPolledJob } from "../shared/types.js";
import type { PosBackendClient } from "./client.js";

export interface PollJobsResponse {
  jobs?: BackendPolledJob[];
  data?: BackendPolledJob[];
  items?: BackendPolledJob[];
}

export class AgentJobsApi {
  private readonly jobsBasePath: string;

  constructor(
    private readonly client: PosBackendClient,
    jobsBasePath?: string,
  ) {
    this.jobsBasePath = (
      jobsBasePath?.trim() ||
      process.env.POS_AGENT_JOBS_PATH?.trim() ||
      "/api/hardware-agents/jobs"
    ).replace(/\/+$/, "");
  }

  public async pollJobs(
    agentToken: string,
    limit = 10,
  ): Promise<BackendPolledJob[]> {
    const separator = this.jobsBasePath.includes("?") ? "&" : "?";
    const query = `${separator}limit=${encodeURIComponent(String(limit))}`;
    const res = await this.client.request<
      PollJobsResponse | BackendPolledJob[]
    >({
      method: "GET",
      path: `${this.jobsBasePath}${query}`,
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
    if (Array.isArray(res.items)) {
      return res.items;
    }
    return [];
  }

  public async acknowledgeJob(
    agentToken: string,
    jobId: string,
  ): Promise<void> {
    await this.client.request<unknown>({
      method: "POST",
      path: `${this.jobsBasePath}/${encodeURIComponent(jobId)}/acknowledge`,
      bearerToken: agentToken,
      body: {
        jobId,
        acknowledgedAt: new Date().toISOString(),
      },
    });
  }

  public async reportJobStarted(
    agentToken: string,
    jobId: string,
    attempt: number,
  ): Promise<void> {
    await this.client.request<unknown>({
      method: "POST",
      path: `${this.jobsBasePath}/${encodeURIComponent(jobId)}/start`,
      bearerToken: agentToken,
      body: {
        jobId,
        attempt,
        startedAt: new Date().toISOString(),
      },
    });
  }

  public async reportJobCompleted(
    agentToken: string,
    jobId: string,
    attempt: number,
    resultSummary?: Record<string, unknown>,
  ): Promise<void> {
    await this.client.request<unknown>({
      method: "POST",
      path: `${this.jobsBasePath}/${encodeURIComponent(jobId)}/complete`,
      bearerToken: agentToken,
      body: {
        jobId,
        attempt,
        completedAt: new Date().toISOString(),
        result: resultSummary ?? {},
      },
    });
  }

  public async reportJobFailed(
    agentToken: string,
    jobId: string,
    attempt: number,
    errorMessage: string,
    retryable: boolean,
  ): Promise<void> {
    await this.client.request<unknown>({
      method: "POST",
      path: `${this.jobsBasePath}/${encodeURIComponent(jobId)}/fail`,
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
