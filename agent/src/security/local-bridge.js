import crypto from "node:crypto";
import http from "node:http";
import { StructuredLogger } from "../config/settings.js";
import { isOriginAllowed, validateJobPayload, validateRawPayloadSize, } from "./validation.js";
export class SecureLocalBridgeServer {
    config;
    getExpectedToken;
    queue;
    onJobEnqueued;
    logger;
    rateBuckets = new Map();
    server = null;
    listeningPort = null;
    constructor(config, getExpectedToken, queue, onJobEnqueued, logDir) {
        this.config = config;
        this.getExpectedToken = getExpectedToken;
        this.queue = queue;
        this.onJobEnqueued = onJobEnqueued;
        this.logger = new StructuredLogger(logDir, "LocalBridge");
    }
    isListening() {
        return this.server !== null && this.server.listening;
    }
    getAddress() {
        if (!this.isListening() || this.listeningPort === null) {
            return null;
        }
        return { host: this.config.host, port: this.listeningPort };
    }
    checkRateLimit(clientKey, nowMs = Date.now()) {
        const existing = this.rateBuckets.get(clientKey);
        if (!existing ||
            nowMs - existing.windowStartMs >= this.config.rateLimitWindowMs) {
            this.rateBuckets.set(clientKey, { count: 1, windowStartMs: nowMs });
            return true;
        }
        if (existing.count >= this.config.rateLimitMaxRequests) {
            return false;
        }
        existing.count += 1;
        return true;
    }
    timingSafeTokenMatch(provided, expected) {
        const a = Buffer.from(provided, "utf8");
        const b = Buffer.from(expected, "utf8");
        if (a.length !== b.length || a.length === 0) {
            return false;
        }
        return crypto.timingSafeEqual(a, b);
    }
    extractBearerToken(req) {
        const authHeader = req.headers.authorization;
        if (typeof authHeader === "string" &&
            authHeader.toLowerCase().startsWith("bearer ")) {
            return authHeader.slice(7).trim();
        }
        const agentTokenHeader = req.headers["x-pos-agent-token"];
        if (typeof agentTokenHeader === "string" && agentTokenHeader.trim()) {
            return agentTokenHeader.trim();
        }
        return null;
    }
    writeJson(res, statusCode, payload, origin) {
        const headers = {
            "Content-Type": "application/json; charset=utf-8",
            "X-Content-Type-Options": "nosniff",
        };
        if (origin && isOriginAllowed(origin, this.config.allowedOrigins)) {
            headers["Access-Control-Allow-Origin"] = origin;
            headers["Vary"] = "Origin";
        }
        res.writeHead(statusCode, headers);
        res.end(JSON.stringify(payload));
    }
    readBodyWithLimit(req, maxBytes) {
        return new Promise((resolve) => {
            const chunks = [];
            let totalBytes = 0;
            let settled = false;
            const finish = (result) => {
                if (settled)
                    return;
                settled = true;
                resolve(result);
            };
            req.on("data", (chunk) => {
                if (settled)
                    return;
                totalBytes += chunk.length;
                if (totalBytes > maxBytes) {
                    req.destroy();
                    finish({
                        ok: false,
                        error: `Payload exceeds limit of ${maxBytes} bytes`,
                    });
                    return;
                }
                chunks.push(chunk);
            });
            req.on("end", () => {
                finish({ ok: true, raw: Buffer.concat(chunks) });
            });
            req.on("error", (err) => {
                finish({ ok: false, error: err.message });
            });
        });
    }
    handleRequest(req, res) {
        const remoteAddress = req.socket.remoteAddress ?? "";
        const isLoopback = remoteAddress === "127.0.0.1" ||
            remoteAddress === "::1" ||
            remoteAddress === "::ffff:127.0.0.1";
        if (!isLoopback) {
            this.logger.warn("Blocked non-loopback local bridge request", {
                remoteAddress,
            });
            this.writeJson(res, 403, { ok: false, error: "Localhost access only" });
            return;
        }
        const originHeader = typeof req.headers.origin === "string" ? req.headers.origin : undefined;
        if (!isOriginAllowed(originHeader, this.config.allowedOrigins)) {
            this.logger.warn("Blocked local bridge request due to disallowed origin", {
                origin: originHeader ?? "missing",
                remoteAddress,
            });
            this.writeJson(res, 403, { ok: false, error: "Origin not allowed" });
            return;
        }
        if (req.method === "OPTIONS") {
            res.writeHead(204, {
                "Access-Control-Allow-Origin": originHeader,
                "Access-Control-Allow-Methods": "POST, GET, OPTIONS",
                "Access-Control-Allow-Headers": "Authorization, Content-Type, X-POS-Agent-Token",
                "Access-Control-Max-Age": "600",
                Vary: "Origin",
            });
            res.end();
            return;
        }
        const rateKey = `${remoteAddress}:${originHeader ?? "unknown"}`;
        if (!this.checkRateLimit(rateKey)) {
            this.logger.warn("Local bridge rate limit exceeded", { rateKey });
            this.writeJson(res, 429, { ok: false, error: "Rate limit exceeded" }, originHeader);
            return;
        }
        const expectedToken = this.getExpectedToken();
        const providedToken = this.extractBearerToken(req);
        if (!expectedToken ||
            !providedToken ||
            !this.timingSafeTokenMatch(providedToken, expectedToken)) {
            this.logger.warn("Unauthorized local bridge request rejected", {
                origin: originHeader,
                hasToken: Boolean(providedToken),
            });
            this.writeJson(res, 401, { ok: false, error: "Unauthorized" }, originHeader);
            return;
        }
        const urlPath = (req.url ?? "/").split("?")[0];
        if (req.method === "GET" && urlPath === "/health") {
            this.writeJson(res, 200, {
                ok: true,
                queueCounts: this.queue.getCounts(),
            }, originHeader);
            return;
        }
        if (req.method === "POST" && urlPath === "/api/local-jobs") {
            void this.handleEnqueueJob(req, res, originHeader);
            return;
        }
        this.writeJson(res, 404, { ok: false, error: "Not found" }, originHeader);
    }
    async handleEnqueueJob(req, res, originHeader) {
        const bodyRead = await this.readBodyWithLimit(req, this.config.maxPayloadBytes);
        if (bodyRead.ok === false) {
            this.writeJson(res, 413, { ok: false, error: bodyRead.error }, originHeader);
            return;
        }
        const sizeCheck = validateRawPayloadSize(bodyRead.raw, this.config.maxPayloadBytes);
        if (!sizeCheck.ok || !sizeCheck.value) {
            this.writeJson(res, 400, { ok: false, error: sizeCheck.error }, originHeader);
            return;
        }
        let parsedJson;
        try {
            parsedJson = JSON.parse(sizeCheck.value);
        }
        catch {
            this.writeJson(res, 400, { ok: false, error: "Invalid JSON payload" }, originHeader);
            return;
        }
        const validated = validateJobPayload(parsedJson);
        if (!validated.ok || !validated.value) {
            this.writeJson(res, 400, { ok: false, error: validated.error }, originHeader);
            return;
        }
        const enqueued = this.queue.enqueueJob(validated.value, "OFFLINE_LOCAL_BRIDGE");
        await this.onJobEnqueued();
        this.writeJson(res, 202, {
            ok: true,
            inserted: enqueued.inserted,
            jobId: enqueued.job.jobId,
            status: enqueued.job.status,
        }, originHeader);
    }
    async start() {
        if (!this.config.enabled || this.server) {
            return;
        }
        await new Promise((resolve, reject) => {
            const srv = http.createServer((req, res) => {
                this.handleRequest(req, res);
            });
            srv.on("error", (err) => {
                this.logger.error("Local bridge server error", {
                    error: err instanceof Error ? err.message : String(err),
                });
                reject(err);
            });
            srv.listen(this.config.port, this.config.host, () => {
                const addr = srv.address();
                this.listeningPort =
                    typeof addr === "object" && addr !== null
                        ? addr.port
                        : this.config.port;
                this.server = srv;
                this.logger.info("Secure localhost POS bridge listening", {
                    host: this.config.host,
                    port: this.listeningPort,
                    allowedOriginsCount: this.config.allowedOrigins.length,
                });
                resolve();
            });
        });
    }
    async stop() {
        if (!this.server)
            return;
        const srv = this.server;
        this.server = null;
        this.listeningPort = null;
        await new Promise((resolve) => {
            srv.close(() => {
                this.logger.info("Secure localhost POS bridge stopped");
                resolve();
            });
        });
    }
}
