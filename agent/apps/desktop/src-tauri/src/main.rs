#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use serde::Serialize;
use std::process::Command;

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
struct WindowsPrinterInfo {
    name: String,
    driver_name: String,
    port_name: String,
    status: String,
    is_default: bool,
    is_shared: bool,
    is_work_offline: bool,
}

#[derive(Debug, serde::Deserialize)]
#[serde(rename_all = "PascalCase")]
struct PowerShellPrinterRecord {
    name: Option<String>,
    driver_name: Option<String>,
    port_name: Option<String>,
    printer_status: Option<i32>,
    shared: Option<bool>,
    work_offline: Option<bool>,
    default: Option<bool>,
}

#[tauri::command]
fn list_windows_printers() -> Result<Vec<WindowsPrinterInfo>, String> {
    #[cfg(not(target_os = "windows"))]
    {
        return Err("Printer discovery is currently supported on Windows only.".to_string());
    }

    #[cfg(target_os = "windows")]
    {
        const SCRIPT: &str = r#"
$ErrorActionPreference = 'Stop'
$defaultPrinter = $null
try {
  $defaultPrinter = Get-CimInstance Win32_Printer |
    Where-Object { $_.Default -eq $true } |
    Select-Object -First 1 -ExpandProperty Name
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
"#;

        let output = Command::new("powershell.exe")
            .args([
                "-NoLogo",
                "-NoProfile",
                "-NonInteractive",
                "-ExecutionPolicy",
                "Bypass",
                "-Command",
                SCRIPT,
            ])
            .output()
            .map_err(|error| format!("Could not start Windows printer discovery: {error}"))?;

        if !output.status.success() {
            let stderr = String::from_utf8_lossy(&output.stderr);
            return Err(format!(
                "Windows printer discovery failed: {}",
                stderr.trim()
            ));
        }

        let stdout = String::from_utf8_lossy(&output.stdout);
        let trimmed = stdout.trim();

        if trimmed.is_empty() {
            return Ok(Vec::new());
        }

        let records: Vec<PowerShellPrinterRecord> =
            match serde_json::from_str(trimmed) {
                Ok(records) => records,
                Err(_) => {
                    let single: PowerShellPrinterRecord =
                        serde_json::from_str(trimmed).map_err(|error| {
                            format!("Could not parse Windows printer list: {error}")
                        })?;
                    vec![single]
                }
            };

        let mut printers: Vec<WindowsPrinterInfo> = records
            .into_iter()
            .filter_map(|printer| {
                let name = printer.name?.trim().to_string();

                if name.is_empty() {
                    return None;
                }

                let is_work_offline = printer.work_offline.unwrap_or(false);

                let status = if is_work_offline {
                    "OFFLINE"
                } else {
                    match printer.printer_status.unwrap_or_default() {
                        3 | 4 | 5 => "READY",
                        7 => "PAUSED",
                        6 | 8 | 9 | 10 | 11 => "ERROR",
                        _ => "UNKNOWN",
                    }
                };

                Some(WindowsPrinterInfo {
                    name,
                    driver_name: printer.driver_name.unwrap_or_default(),
                    port_name: printer.port_name.unwrap_or_default(),
                    status: status.to_string(),
                    is_default: printer.default.unwrap_or(false),
                    is_shared: printer.shared.unwrap_or(false),
                    is_work_offline,
                })
            })
            .collect();

        printers.sort_by(|a, b| {
            b.is_default
                .cmp(&a.is_default)
                .then_with(|| a.name.to_lowercase().cmp(&b.name.to_lowercase()))
        });

        Ok(printers)
    }
}

fn main() {
    tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![list_windows_printers])
        .run(tauri::generate_context!())
        .expect("error while running POS Agent desktop application");
}