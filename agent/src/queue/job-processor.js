import { StructuredLogger } from "../config/settings.js";
export class JobProcessor {
    deps;
    logger;
    constructor(deps, logDir) {
        this.deps = deps;
        this.logger = new StructuredLogger(logDir, "JobProcessor");
    }
    async dispatchOrQueueReport(jobId, eventType, payload) {
        const token = this.deps.getAgentToken();
        if (!this.deps.jobsApi || !token || !this.deps.isBackendOnline()) {
            this.deps.queue.enqueueSyncReport(jobId, eventType, payload);
            return;
        }
        try {
            await this.sendReportDirect(this.deps.jobsApi, token, jobId, eventType, payload);
            this.deps.onBackendSuccess();
        }
        catch (err) {
            this.deps.onBackendFailure(`report_${eventType.toLowerCase()}`, err);
            this.deps.queue.enqueueSyncReport(jobId, eventType, payload);
        }
    }
    async sendReportDirect(jobsApi, token, jobId, eventType, payload) {
        if (eventType === "ACKNOWLEDGE") {
            await jobsApi.acknowledgeJob(token, jobId);
            return;
        }
        if (eventType === "START") {
            const attempt = typeof payload.attempt === "number" ? payload.attempt : 1;
            await jobsApi.reportJobStarted(token, jobId, attempt);
            return;
        }
        if (eventType === "COMPLETE") {
            const attempt = typeof payload.attempt === "number" ? payload.attempt : 1;
            const resultSummary = typeof payload.result === "object" && payload.result !== null
                ? payload.result
                : {};
            await jobsApi.reportJobCompleted(token, jobId, attempt, resultSummary);
            return;
        }
        const attempt = typeof payload.attempt === "number" ? payload.attempt : 1;
        const errorMsg = typeof payload.error === "string" ? payload.error : "Job failed";
        const retryable = typeof payload.retryable === "boolean" ? payload.retryable : false;
        await jobsApi.reportJobFailed(token, jobId, attempt, errorMsg, retryable);
    }
    async replayPendingSyncReports(batchSize = 25) {
        const token = this.deps.getAgentToken();
        if (!this.deps.jobsApi || !token) {
            return 0;
        }
        const pending = this.deps.queue.getPendingSyncReports(batchSize);
        if (pending.length === 0) {
            return 0;
        }
        let syncedCount = 0;
        for (const report of pending) {
            let parsedPayload = {};
            try {
                parsedPayload = JSON.parse(report.payloadJson);
            }
            catch {
                parsedPayload = {};
            }
            try {
                await this.sendReportDirect(this.deps.jobsApi, token, report.jobId, report.eventType, parsedPayload);
                this.deps.queue.markSyncReportSynced(report.id);
                this.deps.recordHistorySynced(report.jobId, report.eventType);
                syncedCount += 1;
                this.deps.onBackendSuccess();
            }
            catch (err) {
                const errMsg = err instanceof Error ? err.message : String(err);
                this.deps.queue.markSyncReportFailed(report.id, errMsg);
                this.deps.onBackendFailure("replay_pending_sync_report", err);
                this.logger.warn("Paused sync replay due to backend error", {
                    reportId: report.id,
                    jobId: report.jobId,
                    eventType: report.eventType,
                    error: errMsg,
                });
                break;
            }
        }
        if (syncedCount > 0) {
            this.logger.info("Replayed offline job sync reports to POS backend", {
                syncedCount,
                remainingCount: this.deps.queue.getPendingSyncReportsCount(),
            });
        }
        return syncedCount;
    }
    async processSingleJob(record) {
        const payload = JSON.parse(record.payloadJson);
        const attempt = record.attempts;
        await this.dispatchOrQueueReport(record.jobId, "START", {
            jobId: record.jobId,
            attempt,
            startedAt: record.startedAt ?? new Date().toISOString(),
        });
        try {
            if (payload.type === "OPEN_CASH_DRAWER") {
                const drawerAdapter = await this.deps.resolveCashDrawerAdapter();
                const drawerResult = await drawerAdapter.openDrawer(payload.drawer, record.jobId);
                if (!drawerResult.success) {
                    throw new Error(drawerResult.message || "Cash drawer open failed");
                }
                const completedJob = this.deps.queue.completeJob(record.jobId, drawerResult.message);
                await this.dispatchOrQueueReport(record.jobId, "COMPLETE", {
                    jobId: record.jobId,
                    attempt: completedJob.attempts,
                    completedAt: completedJob.completedAt ?? new Date().toISOString(),
                    result: {
                        jobType: payload.type,
                        deviceId: drawerResult.deviceId,
                        pin: drawerResult.pin,
                        message: drawerResult.message,
                    },
                });
                return true;
            }
            const printerAdapter = await this.deps.resolvePrinterAdapter();
            const paperWidth = payload.paperWidthMm === 58 ? 58 : 80;
            const execResult = await this.deps.printService.executePrintJob({ ...payload, paperWidthMm: paperWidth }, printerAdapter);
            if (!execResult.success) {
                throw new Error(execResult.message || "Print execution returned unsuccessful");
            }
            const completedJob = this.deps.queue.completeJob(record.jobId, execResult.message);
            await this.dispatchOrQueueReport(record.jobId, "COMPLETE", {
                jobId: record.jobId,
                attempt: completedJob.attempts,
                completedAt: completedJob.completedAt ?? new Date().toISOString(),
                result: {
                    jobType: payload.type,
                    deviceId: execResult.deviceId,
                    paperWidthMm: execResult.paperWidthMm,
                    bytesWritten: execResult.bytesWritten,
                    message: execResult.message,
                },
            });
            return true;
        }
        catch (err) {
            const errorMessage = err instanceof Error ? err.message : String(err);
            const updatedJob = this.deps.queue.failAttempt(record.jobId, errorMessage);
            const isTerminalFailure = updatedJob.status === "FAILED";
            if (isTerminalFailure) {
                await this.dispatchOrQueueReport(record.jobId, "FAIL", {
                    jobId: record.jobId,
                    attempt: updatedJob.attempts,
                    error: errorMessage,
                    retryable: false,
                    failedAt: new Date().toISOString(),
                });
            }
            this.logger.warn("Local job execution encountered error", {
                jobId: record.jobId,
                type: payload.type,
                attempt: updatedJob.attempts,
                localStatus: updatedJob.status,
                error: errorMessage,
            });
            return false;
        }
    }
    async drainLocalQueue(maxJobsPerTick = 20) {
        let processedCount = 0;
        for (let i = 0; i < maxJobsPerTick; i += 1) {
            const nextJob = this.deps.queue.claimNextJob();
            if (!nextJob) {
                break;
            }
            await this.processSingleJob(nextJob);
            processedCount += 1;
        }
        return processedCount;
    }
}
