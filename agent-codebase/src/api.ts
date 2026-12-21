
export interface ClaimedJob {
    id: string;
    type: string;
    payload: unknown;
}

export interface ClaimResponse {
    leaseSeconds: number;
    jobs: ClaimedJob[];
}

export class AgentApi {
    constructor(private readonly baseUrl: string) {
        const parsed = new URL(baseUrl);

        const isLocalhost =
            parsed.hostname === "localhost" ||
            parsed.hostname === "127.0.0.1";

        if (
            parsed.protocol !== "https:" &&
            !(isLocalhost && parsed.protocol === "http:")
        ) {
            throw new Error(
                "The POS server URL must use HTTPS."
            );
        }
    }

    private async request<T>(
        endpoint: string,
        body: unknown,
        credential?: string
    ): Promise<T> {
        const controller = new AbortController();

        const timeout = setTimeout(
            () => controller.abort(),
            15_000
        );

        try {
            const response = await fetch(
                `${this.baseUrl.replace(/\/+$/, "")}${endpoint}`,
                {
                    method: "POST",
                    headers: {
                        "Content-Type": "application/json",
                        ...(credential
                            ? { Authorization: `Bearer ${credential}` }
                            : {})
                    },
                    body: JSON.stringify(body),
                    signal: controller.signal
                }
            );

            const responseBody = await response
                .json()
                .catch(() => null);

            if (!response.ok) {
                const message =
                    responseBody &&
                        typeof responseBody.error === "string"
                        ? responseBody.error
                        : `POS server returned HTTP ${response.status}.`;

                throw new Error(message);
            }

            return responseBody as T;
        } finally {
            clearTimeout(timeout);
        }
    }

    async completePairing(
        pairingCode: string
    ): Promise<string> {
        const result = await this.request<unknown>(
            "/api/agent/pair/complete",
            { pairingCode }
        );

        if (
            typeof result === "object" &&
            result !== null
        ) {
            const response = result as Record<string, unknown>;

            const nestedData =
                typeof response.data === "object" &&
                    response.data !== null
                    ? response.data as Record<string, unknown>
                    : null;

            const credential =
                typeof response.credential === "string"
                    ? response.credential
                    : typeof nestedData?.credential === "string"
                        ? nestedData.credential
                        : null;

            if (credential && credential.length > 0) {
                return credential;
            }

            // Log response structure only, never credential values.
            console.error(
                "Pairing response structure:",
                {
                    topLevelKeys: Object.keys(response),
                    dataKeys: nestedData
                        ? Object.keys(nestedData)
                        : []
                }
            );
        } else {
            console.error(
                "Pairing response type:",
                typeof result
            );
        }

        throw new Error(
            "Pairing endpoint returned HTTP 200, but no credential was found. Check the Electron console for response structure."
        );
    }

    async claimJobs(
        credential: string,
        limit = 10
    ): Promise<ClaimResponse> {
        const result = await this.request<ClaimResponse>(
            "/api/agent/jobs/claim",
            { limit },
            credential
        );

        if (
            !result ||
            !Array.isArray(result.jobs) ||
            typeof result.leaseSeconds !== "number"
        ) {
            throw new Error(
                "The POS server returned an invalid job response."
            );
        }

        return result;
    }
}
