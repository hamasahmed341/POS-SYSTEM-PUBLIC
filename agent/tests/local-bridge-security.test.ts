import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import { LocalQueueService } from "../src/queue/local-queue.js";
import { SecureLocalBridgeServer } from "../src/security/local-bridge.js";

function makeTempDirs(): {
  dataDir: string;
  logDir: string;
  cleanup: () => void;
} {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), "pos-agent-bridge-test-"));
  const dataDir = path.join(base, "data");
  const logDir = path.join(base, "logs");
  return {
    dataDir,
    logDir,
    cleanup: () => fs.rmSync(base, { recursive: true, force: true }),
  };
}

describe("Phase 7 — Secure Local Bridge", () => {
  it("rejects unauthorized, disallowed origin, and disallowed job types; accepts valid paired origin requests", async () => {
    const { dataDir, logDir, cleanup } = makeTempDirs();
    const queue = new LocalQueueService(dataDir, logDir);
    const bridge = new SecureLocalBridgeServer(
      {
        enabled: true,
        host: "127.0.0.1",
        port: 0, // Ephemeral OS-assigned port on 127.0.0.1
        authToken: "bridge-test-token-123",
        allowedOrigins: ["http://localhost:3000"],
        maxPayloadBytes: 65_536,
        rateLimitWindowMs: 60_000,
        rateLimitMaxRequests: 20,
      },
      () => "bridge-test-token-123",
      queue,
      async () => undefined,
      logDir,
    );

    try {
      await bridge.start();
      const addr = bridge.getAddress();
      assert.ok(addr);
      const baseUrl = `http://${addr.host}:${addr.port}`;

      // 1. Disallowed origin -> 403
      const badOriginRes = await fetch(`${baseUrl}/api/local-jobs`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Origin: "https://evil.example.com",
          Authorization: "Bearer bridge-test-token-123",
        },
        body: JSON.stringify({ jobId: "b1", type: "TEST_PRINT" }),
      });
      assert.equal(badOriginRes.status, 403);

      // 2. Missing/invalid token -> 401
      const unauthRes = await fetch(`${baseUrl}/api/local-jobs`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Origin: "http://localhost:3000",
          Authorization: "Bearer wrong-token",
        },
        body: JSON.stringify({ jobId: "b2", type: "TEST_PRINT" }),
      });
      assert.equal(unauthRes.status, 401);

      // 3. Disallowed job type -> 400
      const badTypeRes = await fetch(`${baseUrl}/api/local-jobs`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Origin: "http://localhost:3000",
          Authorization: "Bearer bridge-test-token-123",
        },
        body: JSON.stringify({ jobId: "b3", type: "RUN_SHELL_COMMAND" }),
      });
      assert.equal(badTypeRes.status, 400);

      // 4. Valid request -> 202 and persisted in SQLite
      const validRes = await fetch(`${baseUrl}/api/local-jobs`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Origin: "http://localhost:3000",
          Authorization: "Bearer bridge-test-token-123",
        },
        body: JSON.stringify({
          jobId: "bridge-job-valid-1",
          type: "TEST_PRINT",
        }),
      });
      assert.equal(validRes.status, 202);
      assert.ok(queue.getJob("bridge-job-valid-1"));
    } finally {
      await bridge.stop();
      queue.close();
      cleanup();
    }
  });
});
