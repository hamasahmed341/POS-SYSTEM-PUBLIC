import { assertAllowedBackendUrl } from "../security/validation";

export class BackendAuthRevokedError extends Error {
  constructor(
    message: string = "Agent credential was revoked or is unauthorized",
  ) {
    super(message);
    this.name = "BackendAuthRevokedError";
  }
}

export class PosApiClient {
  private readonly baseUrl: string;

  constructor(
    backendUrl: string,
    private agentId?: string,
    private deviceToken?: string,
  ) {
    const parsed = assertAllowedBackendUrl(backendUrl);
    this.baseUrl = parsed.toString().replace(/\/+$/, "");
  }

  setCredentials(agentId: string, deviceToken: string): void {
    this.agentId = agentId;
    this.deviceToken = deviceToken;
  }

  async request<T>(
    method: "GET" | "POST",
    path: string,
    body?: unknown,
    options: {
      requireAuth?: boolean;
      idempotencyKey?: string;
      timeoutMs?: number;
    } = {},
  ): Promise<T> {
    const requireAuth = options.requireAuth ?? true;
    const headers: Record<string, string> = {
      "Content-Type": "application/json",
      Accept: "application/json",
    };

    if (requireAuth) {
      if (!this.deviceToken || !this.agentId) {
        throw new Error("Agent is not paired with POS backend");
      }
      headers["Authorization"] = `Bearer ${this.deviceToken}`;
      headers["X-Agent-Id"] = this.agentId;
    }

    if (options.idempotencyKey) {
      headers["X-Idempotency-Key"] = options.idempotencyKey;
    }

    const controller = new AbortController();
    const timer = setTimeout(
      () => controller.abort(),
      options.timeoutMs ?? 8000,
    );

    try {
      const res = await fetch(`${this.baseUrl}${path}`, {
        method,
        headers,
        body: body !== undefined ? JSON.stringify(body) : undefined,
        signal: controller.signal,
      });

      if (res.status === 401 || res.status === 403) {
        throw new BackendAuthRevokedError(`HTTP ${res.status} from ${path}`);
      }

      if (!res.ok) {
        const text = await res.text().catch(() => "");
        throw new Error(
          `Backend HTTP ${res.status} on ${path}: ${text.slice(0, 200)}`,
        );
      }

      if (res.status === 204) {
        return {} as T;
      }
      return (await res.json()) as T;
    } finally {
      clearTimeout(timer);
    }
  }
}
