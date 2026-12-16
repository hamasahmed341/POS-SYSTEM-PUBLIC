export class MockPrinterAdapter {
    device;
    recordedOutputs = [];
    constructor(deviceId = "mock-thermal-80mm", deviceName = "Mock ESC/POS Printer (80mm)") {
        this.device = {
            deviceId,
            deviceName,
            connectionType: "MOCK",
            manufacturer: "POS-Agent-Sim",
            model: "Virtual-ESC-POS-80",
            available: true,
            capabilities: {
                protocol: "MOCK",
                supportsEscpos: true,
                supportsCashDrawerKick: true,
                supportsBarcode: true,
                supportsQrCode: true,
                supportsPaperCut: true,
                paperWidthsMm: [58, 80],
            },
        };
    }
    async checkAvailability() {
        return true;
    }
    async sendRawBytes(data) {
        this.recordedOutputs.push({
            timestamp: new Date().toISOString(),
            bytesLength: data.length,
            kind: "RAW",
            detail: `Sent ${data.length} raw bytes to mock printer`,
        });
    }
    async printTestPage(testNote = "Phase 3 Hardware Discovery Test Print") {
        const sampleBuffer = Buffer.from(`TEST PRINT\nDevice: ${this.device.deviceName}\nNote: ${testNote}\n`, "utf8");
        await this.sendRawBytes(sampleBuffer);
        const printedAt = new Date().toISOString();
        this.recordedOutputs.push({
            timestamp: printedAt,
            bytesLength: sampleBuffer.length,
            kind: "TEST_PRINT",
            detail: testNote,
        });
        return {
            success: true,
            deviceId: this.device.deviceId,
            deviceName: this.device.deviceName,
            connectionType: this.device.connectionType,
            printedAt,
            message: `Mock test print recorded (${sampleBuffer.length} bytes): ${testNote}`,
        };
    }
}
