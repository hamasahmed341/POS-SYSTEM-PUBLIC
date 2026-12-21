import { spawn } from "node:child_process";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import fs from "node:fs/promises";
import { randomUUID } from "node:crypto";

import { PrinterConfig } from "./db";

export interface InstalledPrinter {
    name: string;
    driverName: string;
    portName: string;
    status: string;
}

function runPowerShell(
    script: string,
    timeoutMs = 20_000
): Promise<string> {
    return new Promise((resolve, reject) => {
        if (process.platform !== "win32") {
            reject(
                new Error("Windows printer operations require Windows.")
            );
            return;
        }

        const child = spawn(
            "powershell.exe",
            [
                "-NoProfile",
                "-NonInteractive",
                "-ExecutionPolicy",
                "Bypass",
                "-Command",
                script
            ],
            {
                windowsHide: true,
                stdio: ["ignore", "pipe", "pipe"],
                shell: false
            }
        );

        let stdout = "";
        let stderr = "";
        let settled = false;

        const timeout = setTimeout(() => {
            if (!settled) {
                settled = true;
                child.kill();
                reject(new Error("Windows printer operation timed out."));
            }
        }, timeoutMs);

        child.stdout.setEncoding("utf8");
        child.stderr.setEncoding("utf8");

        child.stdout.on("data", (chunk: string) => {
            stdout += chunk;
        });

        child.stderr.on("data", (chunk: string) => {
            stderr += chunk;
        });

        child.on("error", (error) => {
            if (!settled) {
                settled = true;
                clearTimeout(timeout);
                reject(error);
            }
        });

        child.on("close", (code) => {
            if (settled) {
                return;
            }

            settled = true;
            clearTimeout(timeout);

            if (code !== 0) {
                reject(
                    new Error(
                        stderr.trim() ||
                        `PowerShell exited with code ${code}.`
                    )
                );
                return;
            }

            resolve(stdout.trim());
        });
    });
}

export async function discoverWindowsPrinters():
    Promise<InstalledPrinter[]> {
    if (process.platform !== "win32") {
        throw new Error(
            "Installed printer discovery is supported on Windows only."
        );
    }

    const script = [
        "$printers = Get-Printer | Select-Object Name, DriverName, PortName, PrinterStatus",
        "$printers | ConvertTo-Json -Compress"
    ].join("; ");

    const output = await runPowerShell(script);

    if (!output) {
        return [];
    }

    const parsed = JSON.parse(output) as
        | Record<string, unknown>
        | Array<Record<string, unknown>>;

    const rows = Array.isArray(parsed) ? parsed : [parsed];

    return rows.map((row) => ({
        name: String(row.Name ?? ""),
        driverName: String(row.DriverName ?? ""),
        portName: String(row.PortName ?? ""),
        status: String(row.PrinterStatus ?? "Unknown")
    })).filter((printer) => printer.name.length > 0);
}

async function printWindowsRaw(
    printerName: string,
    bytes: Buffer
): Promise<void> {
    if (process.platform !== "win32") {
        throw new Error("Windows spooler printing requires Windows.");
    }

    if (!printerName || printerName.length > 300) {
        throw new Error("Invalid Windows printer name.");
    }

    const tempPath = path.join(
        os.tmpdir(),
        `superstore-print-${randomUUID()}.bin`
    );

    await fs.writeFile(tempPath, bytes, {
        flag: "wx"
    });

    const printerNameBase64 = Buffer
        .from(printerName, "utf8")
        .toString("base64");

    const pathBase64 = Buffer
        .from(tempPath, "utf8")
        .toString("base64");

    const script = String.raw`
$printerName = [Text.Encoding]::UTF8.GetString(
  [Convert]::FromBase64String('${printerNameBase64}')
)
$filePath = [Text.Encoding]::UTF8.GetString(
  [Convert]::FromBase64String('${pathBase64}')
)

$source = @'
using System;
using System.Runtime.InteropServices;

public static class SuperstoreRawSpooler {
    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
    public struct DOC_INFO_1 {
        [MarshalAs(UnmanagedType.LPWStr)]
        public string pDocName;

        [MarshalAs(UnmanagedType.LPWStr)]
        public string pOutputFile;

        [MarshalAs(UnmanagedType.LPWStr)]
        public string pDataType;
    }

    [DllImport("winspool.drv", EntryPoint = "OpenPrinterW",
        SetLastError = true, CharSet = CharSet.Unicode)]
    public static extern bool OpenPrinter(
        string pPrinterName,
        out IntPtr phPrinter,
        IntPtr pDefault
    );

    [DllImport("winspool.drv", SetLastError = true)]
    public static extern bool ClosePrinter(IntPtr hPrinter);

    [DllImport("winspool.drv", EntryPoint = "StartDocPrinterW",
        SetLastError = true, CharSet = CharSet.Unicode)]
    public static extern int StartDocPrinter(
        IntPtr hPrinter,
        int level,
        ref DOC_INFO_1 pDocInfo
    );

    [DllImport("winspool.drv", SetLastError = true)]
    public static extern bool EndDocPrinter(IntPtr hPrinter);

    [DllImport("winspool.drv", SetLastError = true)]
    public static extern bool StartPagePrinter(IntPtr hPrinter);

    [DllImport("winspool.drv", SetLastError = true)]
    public static extern bool EndPagePrinter(IntPtr hPrinter);

    [DllImport("winspool.drv", SetLastError = true)]
    public static extern bool WritePrinter(
        IntPtr hPrinter,
        byte[] pBytes,
        int dwCount,
        out int dwWritten
    );
}
'@

Add-Type -TypeDefinition $source -Language CSharp

$handle = [IntPtr]::Zero
$docStarted = $false
$pageStarted = $false

if (-not [SuperstoreRawSpooler]::OpenPrinter(
    $printerName,
    [ref]$handle,
    [IntPtr]::Zero
)) {
    throw "Could not open the selected Windows printer."
}

try {
    $doc = New-Object SuperstoreRawSpooler+DOC_INFO_1
    $doc.pDocName = "Superstore POS Receipt"
    $doc.pOutputFile = $null
    $doc.pDataType = "RAW"

    $jobId = [SuperstoreRawSpooler]::StartDocPrinter(
        $handle,
        1,
        [ref]$doc
    )

    if ($jobId -eq 0) {
        throw "Windows could not start the print job."
    }

    $docStarted = $true

    if (-not [SuperstoreRawSpooler]::StartPagePrinter($handle)) {
        throw "Windows could not start the printer page."
    }

    $pageStarted = $true
    $bytes = [IO.File]::ReadAllBytes($filePath)
    $written = 0

    $success = [SuperstoreRawSpooler]::WritePrinter(
        $handle,
        $bytes,
        $bytes.Length,
        [ref]$written
    )

    if (-not $success -or $written -ne $bytes.Length) {
        throw "Windows did not accept all receipt bytes."
    }

    [SuperstoreRawSpooler]::EndPagePrinter($handle) | Out-Null
    $pageStarted = $false

    [SuperstoreRawSpooler]::EndDocPrinter($handle) | Out-Null
    $docStarted = $false

    Write-Output "PRINT_SUBMITTED"
}
finally {
    if ($pageStarted) {
        [SuperstoreRawSpooler]::EndPagePrinter($handle) | Out-Null
    }

    if ($docStarted) {
        [SuperstoreRawSpooler]::EndDocPrinter($handle) | Out-Null
    }

    [SuperstoreRawSpooler]::ClosePrinter($handle) | Out-Null
}
`;

    try {
        const output = await runPowerShell(script, 30_000);

        if (!output.includes("PRINT_SUBMITTED")) {
            throw new Error(
                "Windows did not confirm that the raw job was submitted."
            );
        }
    } finally {
        await fs.unlink(tempPath).catch(() => undefined);
    }
}

async function printNetworkRaw(
    host: string,
    port: number,
    bytes: Buffer
): Promise<void> {
    if (!host || host.length > 253) {
        throw new Error("Invalid network printer host.");
    }

    if (port !== 9100) {
        throw new Error(
            "Network printer connections must use TCP port 9100."
        );
    }

    await new Promise<void>((resolve, reject) => {
        const socket = new net.Socket();
        let settled = false;

        const finish = (error?: Error) => {
            if (settled) {
                return;
            }

            settled = true;
            socket.destroy();

            if (error) {
                reject(error);
            } else {
                resolve();
            }
        };

        socket.setTimeout(10_000);

        socket.once("timeout", () => {
            finish(new Error("Network printer connection timed out."));
        });

        socket.once("error", (error) => {
            finish(error);
        });

        socket.connect(port, host, () => {
            socket.write(bytes, (error) => {
                if (error) {
                    finish(error);
                    return;
                }

                socket.end();
            });
        });

        socket.once("close", () => {
            finish();
        });
    });
}

export async function sendRawToPrinter(
    config: PrinterConfig,
    bytes: Buffer
): Promise<void> {
    if (bytes.length === 0) {
        throw new Error("Cannot send an empty print job.");
    }

    if (config.connectionType === "WINDOWS") {
        if (!config.windowsPrinterName) {
            throw new Error("No Windows printer is configured.");
        }

        await printWindowsRaw(
            config.windowsPrinterName,
            bytes
        );

        return;
    }

    if (!config.networkHost) {
        throw new Error("No network printer host is configured.");
    }

    await printNetworkRaw(
        config.networkHost,
        config.networkPort,
        bytes
    );
}