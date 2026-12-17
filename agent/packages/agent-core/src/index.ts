
import { spawn } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { AgentCommandSchema, type AgentAck, type Receipt } from './protocol.js';
import { JobStore } from './job-store.js';

export interface HardwareAdapter {
  printReceipt(receipt: Receipt, printerId?: string): Promise<void>;
  openCashDrawer(printerId?: string): Promise<void>;
}

/**
 * Sends raw ESC/POS bytes to a printer installed in the Windows printer spooler.
 *
 * printerId is the exact Windows queue name shown in:
 * Settings > Bluetooth & devices > Printers & scanners.
 *
 * The printer must support ESC/POS RAW data. A graphics-only Windows
 * driver may not understand these commands.
 */
export class WindowsSpoolerEscPosAdapter implements HardwareAdapter {
  constructor(
    private readonly defaultPrinterName: string,
    private readonly timeoutMs = 20_000,
  ) {
    if (process.platform !== 'win32') {
      throw new Error(
        'WindowsSpoolerEscPosAdapter can only run on Windows',
      );
    }

    if (!defaultPrinterName.trim()) {
      throw new Error('A Windows printer queue name is required');
    }
  }

  async printReceipt(
    receipt: Receipt,
    printerId?: string,
  ): Promise<void> {
    const { encodeReceipt } = await import('./escpos.js');

    await this.send(encodeReceipt(receipt), printerId);
  }

  async openCashDrawer(printerId?: string): Promise<void> {
    const { encodeDrawerKick } = await import('./escpos.js');

    await this.send(encodeDrawerKick(), printerId);
  }

  private async send(
    data: Buffer,
    printerId?: string,
  ): Promise<void> {
    const printerName =
      printerId?.trim() || this.defaultPrinterName;

    if (!printerName || printerName.length > 256) {
      throw new Error('Invalid Windows printer queue name');
    }

    const script = String.raw`
$ErrorActionPreference = 'Stop'

$source = @'
using System;
using System.ComponentModel;
using System.Runtime.InteropServices;

public static class PosAgentRawPrinter {

    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
    private class DOC_INFO_1 {
        [MarshalAs(UnmanagedType.LPWStr)]
        public string pDocName;

        [MarshalAs(UnmanagedType.LPWStr)]
        public string pOutputFile;

        [MarshalAs(UnmanagedType.LPWStr)]
        public string pDataType;
    }

    [DllImport(
        "winspool.drv",
        SetLastError = true,
        CharSet = CharSet.Unicode
    )]
    private static extern bool OpenPrinter(
        string pPrinterName,
        out IntPtr phPrinter,
        IntPtr pDefault
    );

    [DllImport("winspool.drv", SetLastError = true)]
    private static extern bool ClosePrinter(IntPtr hPrinter);

    [DllImport(
        "winspool.drv",
        SetLastError = true,
        CharSet = CharSet.Unicode
    )]
    private static extern int StartDocPrinter(
        IntPtr hPrinter,
        int level,
        [In] DOC_INFO_1 di
    );

    [DllImport("winspool.drv", SetLastError = true)]
    private static extern bool EndDocPrinter(IntPtr hPrinter);

    [DllImport("winspool.drv", SetLastError = true)]
    private static extern bool StartPagePrinter(IntPtr hPrinter);

    [DllImport("winspool.drv", SetLastError = true)]
    private static extern bool EndPagePrinter(IntPtr hPrinter);

    [DllImport("winspool.drv", SetLastError = true)]
    private static extern bool WritePrinter(
        IntPtr hPrinter,
        byte[] pBytes,
        int dwCount,
        out int dwWritten
    );

    private static void Check(bool ok, string operation) {
        if (!ok) {
            throw new Win32Exception(
                Marshal.GetLastWin32Error(),
                operation + " failed"
            );
        }
    }

    public static void Send(string printerName, byte[] bytes) {

        IntPtr handle;

        Check(
            OpenPrinter(printerName, out handle, IntPtr.Zero),
            "OpenPrinter"
        );

        bool documentStarted = false;
        bool pageStarted = false;

        try {

            DOC_INFO_1 info = new DOC_INFO_1 {
                pDocName = "POS Agent ESC/POS Job",
                pOutputFile = null,
                pDataType = "RAW"
            };

            if (StartDocPrinter(handle, 1, info) == 0) {
                throw new Win32Exception(
                    Marshal.GetLastWin32Error(),
                    "StartDocPrinter failed"
                );
            }

            documentStarted = true;

            Check(
                StartPagePrinter(handle),
                "StartPagePrinter"
            );

            pageStarted = true;

            int written;

            Check(
                WritePrinter(
                    handle,
                    bytes,
                    bytes.Length,
                    out written
                ),
                "WritePrinter"
            );

            if (written != bytes.Length) {
                throw new Exception(
                    "Windows spooler accepted only " +
                    written + " of " + bytes.Length + " bytes"
                );
            }
        }
        finally {

            if (pageStarted) {
                EndPagePrinter(handle);
            }

            if (documentStarted) {
                EndDocPrinter(handle);
            }

            ClosePrinter(handle);
        }
    }
}
'@

Add-Type -TypeDefinition $source

$printer = [Environment]::GetEnvironmentVariable(
    'POS_AGENT_RAW_PRINTER'
)

$payload = [Environment]::GetEnvironmentVariable(
    'POS_AGENT_RAW_DATA'
)

if (
    [string]::IsNullOrWhiteSpace($printer) -or
    [string]::IsNullOrWhiteSpace($payload)
) {
    throw 'Missing printer name or raw print payload'
}

[byte[]]$bytes = [Convert]::FromBase64String($payload)

[PosAgentRawPrinter]::Send($printer, $bytes)
`;

    const encodedScript = Buffer
      .from(script, 'utf16le')
      .toString('base64');

    await new Promise<void>((resolve, reject) => {

      const child = spawn(
        'powershell.exe',
        [
          '-NoLogo',
          '-NoProfile',
          '-NonInteractive',
          '-ExecutionPolicy',
          'Bypass',
          '-EncodedCommand',
          encodedScript,
        ],
        {
          windowsHide: true,
          env: {
            ...process.env,
            POS_AGENT_RAW_PRINTER: printerName,
            POS_AGENT_RAW_DATA: data.toString('base64'),
          },
          stdio: ['ignore', 'pipe', 'pipe'],
        },
      );

      let stdout = '';
      let stderr = '';
      let settled = false;

      const timer = setTimeout(() => {
        if (settled) return;

        settled = true;
        child.kill();

        reject(
          new Error(
            `Windows print operation timed out after ${this.timeoutMs}ms`,
          ),
        );
      }, this.timeoutMs);

      child.stdout.setEncoding('utf8');
      child.stderr.setEncoding('utf8');

      child.stdout.on('data', chunk => {
        stdout += chunk;
      });

      child.stderr.on('data', chunk => {
        stderr += chunk;
      });

      child.once('error', error => {
        if (settled) return;

        settled = true;
        clearTimeout(timer);

        reject(
          new Error(
            `Could not start Windows PowerShell: ${error.message}`,
          ),
        );
      });

      child.once('close', code => {
        if (settled) return;

        settled = true;
        clearTimeout(timer);

        if (code === 0) {
          resolve();
        } else {
          reject(
            new Error(
              (
                stderr ||
                stdout ||
                `PowerShell exited with code ${code}`
              ).trim(),
            ),
          );
        }
      });
    });
  }
}

export function createCommandHandler(
  store: JobStore,
  hardware: HardwareAdapter,
) {
  return async (input: unknown): Promise<AgentAck> => {

    const parsed = AgentCommandSchema.safeParse(input);

    if (!parsed.success) {
      throw new Error('Invalid agent command');
    }

    const command = parsed.data;

    if (command.type === 'PING') {
      throw new Error('PING is a transport control message');
    }

    const inserted = store.receive(
      command.jobId,
      command.type,
      command,
    );

    if (!inserted) {

      const existing = store.get(command.jobId);

      const status =
        existing?.status === 'SUCCEEDED'
          ? 'SUCCEEDED'
          : existing?.status === 'FAILED'
            ? 'FAILED'
            : 'UNKNOWN';

      return {
        type: 'COMMAND_ACK',
        jobId: command.jobId,
        status,
        message:
          existing?.message ??
          'Duplicate command; not executed again',
        completedAt: new Date().toISOString(),
      };
    }

    store.setStatus(command.jobId, 'PROCESSING');

    try {

      if (command.type === 'PRINT_RECEIPT') {
        await hardware.printReceipt(
          command.receipt,
          command.printerId,
        );
      } else {
        await hardware.openCashDrawer(
          command.printerId,
        );
      }

      store.setStatus(command.jobId, 'SUCCEEDED');

      return {
        type: 'COMMAND_ACK',
        jobId: command.jobId,
        status: 'SUCCEEDED',
        completedAt: new Date().toISOString(),
      };

    } catch (error) {

      const message =
        error instanceof Error
          ? error.message
          : 'Hardware operation failed';

      store.setStatus(
        command.jobId,
        'FAILED',
        message,
      );

      return {
        type: 'COMMAND_ACK',
        jobId: command.jobId,
        status: 'FAILED',
        message,
        completedAt: new Date().toISOString(),
      };
    }
  };
}

async function startAgent(): Promise<void> {

  const { BackendConnection } =
    await import('./transport.js');

  const backendUrl = process.env.POS_AGENT_WS_URL;
  const deviceId = process.env.POS_AGENT_DEVICE_ID;
  const secret = process.env.POS_AGENT_DEVICE_SECRET;

  const printerMode = (
    process.env.POS_AGENT_PRINTER_MODE ||
    (process.platform === 'win32' ? 'windows' : 'network')
  ).toLowerCase();

  const dbPath =
    process.env.POS_AGENT_DB_PATH ||
    './data/pos-agent.sqlite';

  if (!backendUrl || !deviceId || !secret) {
    throw new Error(
      'Missing required config: POS_AGENT_WS_URL, ' +
      'POS_AGENT_DEVICE_ID, POS_AGENT_DEVICE_SECRET',
    );
  }

  let hardware: HardwareAdapter;

  if (printerMode === 'windows') {

    const printerName =
      process.env.POS_AGENT_PRINTER_NAME;

    if (!printerName) {
      throw new Error(
        'POS_AGENT_PRINTER_NAME is required when ' +
        'POS_AGENT_PRINTER_MODE=windows',
      );
    }

    hardware = new WindowsSpoolerEscPosAdapter(
      printerName,
    );

  } else if (printerMode === 'network') {

    const printerHost =
      process.env.POS_AGENT_PRINTER_HOST;

    if (!printerHost) {
      throw new Error(
        'POS_AGENT_PRINTER_HOST is required when ' +
        'POS_AGENT_PRINTER_MODE=network',
      );
    }

    const { NetworkEscPosAdapter } =
      await import('./network-printer.js');

    hardware = new NetworkEscPosAdapter(
      printerHost,
      Number(process.env.POS_AGENT_PRINTER_PORT || 9100),
    );

  } else {

    throw new Error(
      `Unsupported POS_AGENT_PRINTER_MODE: ${printerMode}`,
    );
  }

  const { mkdirSync } = await import('node:fs');
  const { dirname, resolve } = await import('node:path');

  const absoluteDbPath = resolve(dbPath);

  mkdirSync(dirname(absoluteDbPath), {
    recursive: true,
  });

  const store = new JobStore(absoluteDbPath);

  const handler = createCommandHandler(
    store,
    hardware,
  );

  const connection = new BackendConnection(
    backendUrl,
    deviceId,
    async () => secret,
    handler,
    state => {
      process.stdout.write(`[agent] ${state}\n`);
    },
  );

  let shuttingDown = false;

  const shutdown = () => {

    if (shuttingDown) return;

    shuttingDown = true;

    connection.stop();
    store.close();
  };

  process.once('SIGINT', shutdown);
  process.once('SIGTERM', shutdown);

  connection.start();

  process.stdout.write(
    `[agent] started; printer mode: ${printerMode}; ` +
    `local database: ${absoluteDbPath}\n`,
  );
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  startAgent().catch(error => {

    process.stderr.write(
      `[agent] startup failed: ${
        error instanceof Error
          ? error.message
          : String(error)
      }\n`,
    );

    process.exitCode = 1;
  });
}
