interface PrinterConfig {
    connectionType: "WINDOWS" | "NETWORK";
    windowsPrinterName: string | null;
    networkHost: string | null;
    networkPort: number;
    paperWidth: 58 | 80;
    autoCut: boolean;
}

interface InstalledPrinter {
    name: string;
    driverName: string;
    portName: string;
    status: string;
}

interface AgentState {
    paired: boolean;
    paused: boolean;
    serverUrl: string | null;
    pendingJobs: number;
    lastPollAt: string | null;
    lastError: string | null;
    printerConfig: PrinterConfig | null;
}

interface AgentBridge {
    pair(
        serverUrl: string,
        pairingCode: string
    ): Promise<AgentState>;

    getState(): Promise<AgentState>;

    setPaused(paused: boolean): Promise<AgentState>;

    listPrinters(): Promise<InstalledPrinter[]>;

    savePrinterConfig(
        config: PrinterConfig
    ): Promise<PrinterConfig>;

    testPrinter(): Promise<{
        submitted: boolean;
        warnings: string[];
    }>;
}

// declare global {
//   interface Window {
//     agent: AgentBridge;
//   }
// }

interface Window {
    agent: AgentBridge;
}


const pairingPanel = document.getElementById(
    "pairing-panel"
) as HTMLElement;

const statusPanel = document.getElementById(
    "status-panel"
) as HTMLElement;

const serverUrlInput = document.getElementById(
    "server-url"
) as HTMLInputElement;

const pairingCodeInput = document.getElementById(
    "pairing-code"
) as HTMLInputElement;

const pairButton = document.getElementById(
    "pair-button"
) as HTMLButtonElement;

const pauseButton = document.getElementById(
    "pause-button"
) as HTMLButtonElement;

const connectionTypeInput = document.getElementById(
    "connection-type"
) as HTMLSelectElement;

const windowsPrinterFields = document.getElementById(
    "windows-printer-fields"
) as HTMLElement;

const networkPrinterFields = document.getElementById(
    "network-printer-fields"
) as HTMLElement;

const windowsPrinterInput = document.getElementById(
    "windows-printer"
) as HTMLSelectElement;

const networkHostInput = document.getElementById(
    "network-host"
) as HTMLInputElement;

const paperWidthInput = document.getElementById(
    "paper-width"
) as HTMLSelectElement;

const autoCutInput = document.getElementById(
    "auto-cut"
) as HTMLInputElement;

const discoverPrintersButton = document.getElementById(
    "discover-printers-button"
) as HTMLButtonElement;

const savePrinterButton = document.getElementById(
    "save-printer-button"
) as HTMLButtonElement;

const testPrinterButton = document.getElementById(
    "test-printer-button"
) as HTMLButtonElement;

const message = document.getElementById(
    "message"
) as HTMLElement;

function showMessage(
    text: string,
    type: "error" | "success" | "warning" = "error"
): void {
    message.textContent = text;
    message.className = type;
}

function formatDate(value: string | null): string {
    if (!value) {
        return "Never";
    }

    const date = new Date(value);

    return Number.isNaN(date.getTime())
        ? "Unknown"
        : date.toLocaleString();
}

function renderPrinterConfig(
    config: PrinterConfig | null
): void {
    if (!config) {
        return;
    }

    connectionTypeInput.value = config.connectionType;
    paperWidthInput.value = String(config.paperWidth);
    autoCutInput.checked = config.autoCut;

    if (config.windowsPrinterName) {
        const existing = Array.from(
            windowsPrinterInput.options
        ).some(
            (option) => option.value === config.windowsPrinterName
        );

        if (!existing) {
            const option = document.createElement("option");
            option.value = config.windowsPrinterName;
            option.textContent = config.windowsPrinterName;
            windowsPrinterInput.appendChild(option);
        }

        windowsPrinterInput.value = config.windowsPrinterName;
    }

    networkHostInput.value = config.networkHost ?? "";

    renderConnectionFields();
}

function renderConnectionFields(): void {
    const isWindows =
        connectionTypeInput.value === "WINDOWS";

    windowsPrinterFields.hidden = !isWindows;
    networkPrinterFields.hidden = isWindows;
}

function renderState(state: AgentState): void {
    pairingPanel.hidden = state.paired;
    statusPanel.hidden = !state.paired;

    if (state.serverUrl) {
        serverUrlInput.value = state.serverUrl;
    }
    console.log({ state })
    document.getElementById(
        "paired-status"
    )!.textContent = state.paired ? "Paired" : "Not paired";

    document.getElementById(
        "polling-status"
    )!.textContent = state.paused ? "Paused" : "Active";

    document.getElementById(
        "job-count"
    )!.textContent = String(state.pendingJobs);

    document.getElementById(
        "last-poll"
    )!.textContent = formatDate(state.lastPollAt);

    pauseButton.textContent = state.paused
        ? "Resume polling"
        : "Pause polling";

    renderPrinterConfig(state.printerConfig);

    if (state.lastError) {
        showMessage(state.lastError, "error");
    } else if (state.paired) {
        showMessage(
            "Agent is connected. Configure and test the receipt printer.",
            "success"
        );
    } else {
        showMessage(
            "Enter your POS server URL and pairing code."
        );
    }
}

function getPrinterConfig(): PrinterConfig {
    const connectionType =
        connectionTypeInput.value as "WINDOWS" | "NETWORK";

    const paperWidth = Number(
        paperWidthInput.value
    ) as 58 | 80;

    return {
        connectionType,

        windowsPrinterName:
            connectionType === "WINDOWS"
                ? windowsPrinterInput.value || null
                : null,

        networkHost:
            connectionType === "NETWORK"
                ? networkHostInput.value.trim() || null
                : null,

        networkPort: 9100,
        paperWidth,
        autoCut: autoCutInput.checked
    };
}

connectionTypeInput.addEventListener("change", () => {
    renderConnectionFields();
});

pairButton.addEventListener("click", async () => {
    const serverUrl = serverUrlInput.value.trim();
    const pairingCode = pairingCodeInput.value.trim();

    if (!serverUrl || !pairingCode) {
        showMessage(
            "POS server URL and pairing code are required."
        );
        return;
    }

    pairButton.disabled = true;
    pairButton.textContent = "Pairing...";

    try {
        const state = await window.agent.pair(
            serverUrl,
            pairingCode
        );
        console.log(state, 'statestatestatestate')

        pairingCodeInput.value = "";
        renderState(state);
    } catch (error) {
        showMessage(
            error instanceof Error
                ? error.message
                : "Pairing failed."
        );
    } finally {
        pairButton.disabled = false;
        pairButton.textContent = "Pair agent";
    }
});

pauseButton.addEventListener("click", async () => {
    pauseButton.disabled = true;

    try {
        const current = await window.agent.getState();

        const state = await window.agent.setPaused(
            !current.paused
        );

        renderState(state);
    } catch (error) {
        showMessage(
            error instanceof Error
                ? error.message
                : "Could not update polling state."
        );
    } finally {
        pauseButton.disabled = false;
    }
});

discoverPrintersButton.addEventListener(
    "click",
    async () => {
        discoverPrintersButton.disabled = true;
        discoverPrintersButton.textContent = "Discovering...";

        try {
            // Printer discovery occurs only after this user action.
            const printers = await window.agent.listPrinters();

            windowsPrinterInput.replaceChildren();

            if (printers.length === 0) {
                const option = document.createElement("option");
                option.value = "";
                option.textContent = "No installed printers found";
                windowsPrinterInput.appendChild(option);
            }

            for (const printer of printers) {
                const option = document.createElement("option");

                option.value = printer.name;
                option.textContent =
                    `${printer.name} — ${printer.portName}`;

                windowsPrinterInput.appendChild(option);
            }

            showMessage(
                `${printers.length} installed printer(s) found.`,
                "success"
            );
        } catch (error) {
            showMessage(
                error instanceof Error
                    ? error.message
                    : "Printer discovery failed."
            );
        } finally {
            discoverPrintersButton.disabled = false;
            discoverPrintersButton.textContent = "Open printer list";
        }
    }
);

savePrinterButton.addEventListener("click", async () => {
    const config = getPrinterConfig();

    if (
        config.connectionType === "WINDOWS" &&
        !config.windowsPrinterName
    ) {
        showMessage("Discover and select a Windows printer first.");
        return;
    }

    if (
        config.connectionType === "NETWORK" &&
        !config.networkHost
    ) {
        showMessage("Enter the network printer IP address or host.");
        return;
    }

    savePrinterButton.disabled = true;

    try {
        const saved = await window.agent.savePrinterConfig(config);

        renderPrinterConfig(saved);

        showMessage(
            "Printer configuration saved locally.",
            "success"
        );
    } catch (error) {
        showMessage(
            error instanceof Error
                ? error.message
                : "Could not save printer configuration."
        );
    } finally {
        savePrinterButton.disabled = false;
    }
});

testPrinterButton.addEventListener("click", async () => {
    testPrinterButton.disabled = true;
    testPrinterButton.textContent = "Sending test...";

    try {
        const result = await window.agent.testPrinter();

        const warningText = result.warnings.length
            ? `\nWarnings: ${result.warnings.join(" ")}`
            : "";

        showMessage(
            `Test receipt submitted to the printer.${warningText}`,
            result.warnings.length ? "warning" : "success"
        );
    } catch (error) {
        showMessage(
            error instanceof Error
                ? error.message
                : "Test print failed."
        );
    } finally {
        testPrinterButton.disabled = false;
        testPrinterButton.textContent = "Test print";
    }
});

async function refreshState(): Promise<void> {
    try {
        const state = await window.agent.getState();
        renderState(state);
    } catch {
        showMessage("Unable to read agent status.");
    }
}

renderConnectionFields();
void refreshState();

setInterval(() => {
    void refreshState();
}, 3_000);