import {
    app,
    BrowserWindow,
    ipcMain
} from "electron";

import path from "node:path";

import { AgentDatabase, PrinterConfig } from "./db";
import { CredentialStore } from "./creds";
import { AgentRuntime } from "./agent";
import {
    discoverWindowsPrinters,
    sendRawToPrinter
} from "./printer";
import { encodeTestReceipt } from "./receipt-encoder";

const hasSingleInstanceLock = app.requestSingleInstanceLock();

if (!hasSingleInstanceLock) {
    app.quit();
} else {
    let mainWindow: BrowserWindow | null = null;
    let db: AgentDatabase;
    let runtime: AgentRuntime;

    function createWindow(): void {
        mainWindow = new BrowserWindow({
            width: 720,
            height: 760,
            minWidth: 560,
            minHeight: 600,
            title: "Superstore POS Print Agent",
            webPreferences: {
                preload: path.join(__dirname, "preload.js"),
                contextIsolation: true,
                nodeIntegration: false,
                sandbox: true
            }
        });

        void mainWindow.loadFile(
            path.join(app.getAppPath(), "renderer", "index.html")
        );

        mainWindow.webContents.setWindowOpenHandler(() => ({
            action: "deny"
        }));

        mainWindow.on("closed", () => {
            mainWindow = null;
        });
    }

    function validatePrinterConfig(
        value: unknown
    ): PrinterConfig {
        if (!value || typeof value !== "object") {
            throw new Error("Invalid printer configuration.");
        }

        const config = value as Record<string, unknown>;

        if (
            config.connectionType !== "WINDOWS" &&
            config.connectionType !== "NETWORK"
        ) {
            throw new Error("Invalid printer connection type.");
        }

        if (
            config.paperWidth !== 58 &&
            config.paperWidth !== 80
        ) {
            throw new Error("Paper width must be 58mm or 80mm.");
        }

        if (typeof config.autoCut !== "boolean") {
            throw new Error("Invalid auto-cut setting.");
        }

        const networkPort = config.networkPort ?? 9100;

        if (
            typeof networkPort !== "number" ||
            !Number.isInteger(networkPort) ||
            networkPort !== 9100
        ) {
            throw new Error(
                "Network printers must use TCP port 9100."
            );
        }

        const windowsPrinterName =
            typeof config.windowsPrinterName === "string"
                ? config.windowsPrinterName.trim()
                : null;

        const networkHost =
            typeof config.networkHost === "string"
                ? config.networkHost.trim()
                : null;

        if (
            config.connectionType === "WINDOWS" &&
            (!windowsPrinterName ||
                windowsPrinterName.length > 300)
        ) {
            throw new Error("Select an installed Windows printer.");
        }

        if (
            config.connectionType === "NETWORK" &&
            (!networkHost || networkHost.length > 253)
        ) {
            throw new Error("Enter a valid network printer host.");
        }

        return {
            connectionType: config.connectionType,
            windowsPrinterName,
            networkHost,
            networkPort: 9100,
            paperWidth: config.paperWidth,
            autoCut: config.autoCut
        };
    }

    app.on("second-instance", () => {
        if (mainWindow) {
            if (mainWindow.isMinimized()) {
                mainWindow.restore();
            }

            mainWindow.focus();
        }
    });

    app.whenReady().then(() => {
        app.setAppUserModelId("com.superstore.pos.printagent");

        db = new AgentDatabase();

        const credentials = new CredentialStore(db);
        runtime = new AgentRuntime(db, credentials);

        ipcMain.handle(
            "agent:pair",
            async (_event, args: {
                serverUrl: string;
                pairingCode: string;
            }) => {
                if (
                    !args ||
                    typeof args.serverUrl !== "string" ||
                    typeof args.pairingCode !== "string"
                ) {
                    throw new Error("Invalid pairing input.");
                }

                await runtime.pair(
                    args.serverUrl.trim(),
                    args.pairingCode.trim()
                );

                return runtime.getState();
            }
        );

        ipcMain.handle("agent:get-state", () => {
            return {
                ...runtime.getState(),
                printerConfig: db.getPrinterConfig()
            };
        });

        ipcMain.handle(
            "agent:set-paused",
            (_event, paused: boolean) => {
                if (typeof paused !== "boolean") {
                    throw new Error("Invalid pause setting.");
                }

                runtime.setPaused(paused);

                return {
                    ...runtime.getState(),
                    printerConfig: db.getPrinterConfig()
                };
            }
        );

        ipcMain.handle("printer:list", async () => {
            return discoverWindowsPrinters();
        });

        ipcMain.handle(
            "printer:save-config",
            (_event, value: unknown) => {
                const config = validatePrinterConfig(value);
                db.savePrinterConfig(config);

                return config;
            }
        );

        ipcMain.handle("printer:test", async () => {
            const config = db.getPrinterConfig();

            if (!config) {
                throw new Error(
                    "Save a printer configuration before testing."
                );
            }

            const encoded = encodeTestReceipt({
                paperWidth: config.paperWidth,
                autoCut: config.autoCut
            });

            await sendRawToPrinter(config, encoded.bytes);

            return {
                submitted: true,
                warnings: encoded.warnings
            };
        });

        if (db.hasCredential()) {
            runtime.start();
        }

        createWindow();
    });

    app.on("before-quit", () => {
        runtime?.stop();
        db?.close();
    });

    app.on("window-all-closed", () => {
        // Phase 4 will add tray-based background operation.
        app.quit();
    });
}