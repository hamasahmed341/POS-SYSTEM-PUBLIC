import {
    contextBridge,
    ipcRenderer
} from "electron";

contextBridge.exposeInMainWorld("agent", {
    pair: (serverUrl: string, pairingCode: string) =>
        ipcRenderer.invoke("agent:pair", {
            serverUrl,
            pairingCode
        }),

    getState: () =>
        ipcRenderer.invoke("agent:get-state"),

    setPaused: (paused: boolean) =>
        ipcRenderer.invoke("agent:set-paused", paused),

    listPrinters: () =>
        ipcRenderer.invoke("printer:list"),

    savePrinterConfig: (config: unknown) =>
        ipcRenderer.invoke("printer:save-config", config),

    testPrinter: () =>
        ipcRenderer.invoke("printer:test")
});