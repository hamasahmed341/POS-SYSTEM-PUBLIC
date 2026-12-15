import { BackendAuthRevokedError, PosApiClient } from "../api/client";
import { DeviceCredentials } from "../security/device-credentials";
import { logger } from "../shared/logger";
import { ConnectionState } from "../shared/types";

export class HeartbeatService {
  constructor(
    private readonly agentVersion: string,
    private readonly onConnectionChange: (state: ConnectionState) => void,
    private readonly onRevoked: () => void,
  ) {}

  async sendOnce(
    creds: DeviceCredentials,
    status: { selectedPrinterId: string | null; pendingLocalJobs: number },
  ): Promise<boolean> {
    const client = new PosApiClient(
      creds.backendUrl,
      creds.agentId,
      creds.deviceToken,
    );
    try {
      const res = await client.request<{ ok: boolean; revoked?: boolean }>(
        "POST",
        "/api/hardware-agent/heartbeat",
        {
          status: "ONLINE",
          selectedPrinterId: status.selectedPrinterId,
          pendingLocalJobs: status.pendingLocalJobs,
          version: this.agentVersion,
        },
      );

      if (res.revoked) {
        this.onRevoked();
        this.onConnectionChange("UNPAIRED");
        return false;
      }

      this.onConnectionChange("ONLINE");
      return true;
    } catch (err) {
      if (err instanceof BackendAuthRevokedError) {
        logger.warn("heartbeat", "Agent credential revoked by backend");
        this.onRevoked();
        this.onConnectionChange("UNPAIRED");
        return false;
      }
      logger.warn("heartbeat", "Heartbeat failed; marking OFFLINE", {
        error: err instanceof Error ? err.message : String(err),
      });
      this.onConnectionChange("OFFLINE");
      return false;
    }
  }
}
