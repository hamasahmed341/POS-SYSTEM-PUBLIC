import { StructuredLogger } from "../config/settings.js";
export class BackendHttpError extends Error {
    status;
    body;
    constructor(status, message, body = "") {
        super(message);
        this.name = "BackendHttpError";
        this.status = status;
        this.body = body;
    }
}
export class PosBackendClient {
    baseUrl;
    logger;
    constructor(baseUrl, logDir) {
        this.baseUrl = baseUrl;
        this.logger = new StructuredLogger(logDir, "PosBackendClient");
    }
    buildUrl(requestPath) {
        const cleanBase = this.baseUrl.replace(/\/+$/, "");
        const cleanPath = requestPath.startsWith("/")
            ? requestPath
            : `/${requestPath}`;
        return `${cleanBase}${cleanPath}`;
    }
    async request(opts) {
        const url = this.buildUrl(opts.path);
        const controller = new AbortController();
        const timeoutMs = opts.timeoutMs ?? 10_000;
        const timer = setTimeout(() => controller.abort(), timeoutMs);
        const headers = {
            Accept: "application/json",
        };
        if (opts.body !== undefined) {
            headers["Content-Type"] = "application/json";
        }
        if (opts.bearerToken) {
            headers.Authorization = `Bearer ${opts.bearerToken}`;
        }
        try {
            const response = await fetch(url, {
                method: opts.method ?? (opts.body !== undefined ? "POST" : "GET"),
                headers,
                body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
                signal: controller.signal,
            });
            const rawText = await response.text();
            if (!response.ok) {
                throw new BackendHttpError(response.status, `POS backend responded with HTTP ${response.status} on ${opts.path}`, rawText.slice(0, 500));
            }
            if (!rawText.trim()) {
                return {};
            }
            return JSON.parse(rawText);
        }
        catch (err) {
            this.logger.warn("POS backend request failed", {
                path: opts.path,
                method: opts.method ?? (opts.body !== undefined ? "POST" : "GET"),
                error: err instanceof Error ? err.message : String(err),
            });
            throw err;
        }
        finally {
            clearTimeout(timer);
        }
    }
}
