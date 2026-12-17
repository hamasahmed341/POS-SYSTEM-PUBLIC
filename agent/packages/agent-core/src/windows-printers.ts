
import { spawn } from 'node:child_process';

export type WindowsPrinterStatus =
  | 'READY'
  | 'PAUSED'
  | 'ERROR'
  | 'OFFLINE'
  | 'UNKNOWN';

export interface WindowsPrinterInfo {
  name: string;
  driverName: string;
  portName: string;
  status: WindowsPrinterStatus;
  isDefault: boolean;
  isShared: boolean;
  isWorkOffline: boolean;
}

interface PowerShellPrinterRecord {
  Name?: string;
  DriverName?: string;
  PortName?: string;
  PrinterStatus?: number;
  Shared?: boolean;
  WorkOffline?: boolean;
  Default?: boolean;
}

export async function listWindowsPrinters(
  timeoutMs = 10_000,
): Promise<WindowsPrinterInfo[]> {
  if (process.platform !== 'win32') {
    throw new Error(
      'Windows printer discovery is only available on Windows',
    );
  }

  const script = String.raw`
$ErrorActionPreference = 'Stop'

$defaultPrinter = $null

try {
  $defaultPrinter = (
    Get-CimInstance Win32_Printer |
    Where-Object { $_.Default -eq $true } |
    Select-Object -First 1 -ExpandProperty Name
  )
} catch {
  $defaultPrinter = $null
}

$printers = @(Get-Printer | ForEach-Object {
  [PSCustomObject]@{
    Name = $_.Name
    DriverName = $_.DriverName
    PortName = $_.PortName
    PrinterStatus = [int]$_.PrinterStatus
    Shared = [bool]$_.Shared
    WorkOffline = [bool]$_.WorkOffline
    Default = ($_.Name -eq $defaultPrinter)
  }
})

ConvertTo-Json -InputObject $printers -Depth 4 -Compress
`;

  const encodedScript = Buffer
    .from(script, 'utf16le')
    .toString('base64');

  const output = await runPowerShell(
    encodedScript,
    timeoutMs,
  );

  let records: PowerShellPrinterRecord[];

  try {
    const parsed: unknown = JSON.parse(
      output.trim() || '[]',
    );

    records = Array.isArray(parsed)
      ? parsed
      : [parsed as PowerShellPrinterRecord];

  } catch {
    throw new Error(
      `Could not parse Windows printer list: ${output.slice(0, 500)}`,
    );
  }

  return records
    .filter(
      (
        printer,
      ): printer is PowerShellPrinterRecord & {
        Name: string;
      } =>
        typeof printer.Name === 'string' &&
        printer.Name.trim().length > 0,
    )
    .map(printer => ({
      name: printer.Name,
      driverName: printer.DriverName ?? '',
      portName: printer.PortName ?? '',
      status: getStatus(printer),
      isDefault: printer.Default === true,
      isShared: printer.Shared === true,
      isWorkOffline: printer.WorkOffline === true,
    }))
    .sort((a, b) => {
      if (a.isDefault !== b.isDefault) {
        return a.isDefault ? -1 : 1;
      }

      return a.name.localeCompare(b.name);
    });
}

function getStatus(
  printer: PowerShellPrinterRecord,
): WindowsPrinterStatus {
  if (printer.WorkOffline) {
    return 'OFFLINE';
  }

  switch (printer.PrinterStatus) {
    case 3:
    case 4:
    case 5:
      return 'READY';

    case 7:
      return 'PAUSED';

    case 6:
    case 8:
    case 9:
    case 10:
    case 11:
      return 'ERROR';

    default:
      return 'UNKNOWN';
  }
}

function runPowerShell(
  encodedScript: string,
  timeoutMs: number,
): Promise<string> {
  return new Promise((resolve, reject) => {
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
        stdio: ['ignore', 'pipe', 'pipe'],
      },
    );

    let stdout = '';
    let stderr = '';
    let settled = false;

    const finish = (
      error?: Error,
      value?: string,
    ) => {
      if (settled) return;

      settled = true;
      clearTimeout(timer);

      if (error) {
        reject(error);
      } else {
        resolve(value ?? '');
      }
    };

    const timer = setTimeout(() => {
      child.kill();

      finish(
        new Error(
          `Windows printer discovery timed out after ${timeoutMs}ms`,
        ),
      );
    }, timeoutMs);

    child.stdout.setEncoding('utf8');
    child.stderr.setEncoding('utf8');

    child.stdout.on('data', chunk => {
      stdout += chunk;
    });

    child.stderr.on('data', chunk => {
      stderr += chunk;
    });

    child.once('error', error => {
      finish(
        new Error(
          `Could not start PowerShell: ${error.message}`,
        ),
      );
    });

    child.once('close', code => {
      if (code === 0) {
        finish(undefined, stdout);
      } else {
        finish(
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
