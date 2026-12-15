use serde::{Deserialize, Serialize};
use std::sync::Mutex;
use tauri::{
    menu::{Menu, MenuItem},
    tray::TrayIconBuilder,
    AppHandle, Emitter, Manager, Runtime, WebviewUrl, WebviewWindowBuilder, WindowEvent,
};
use tauri_plugin_autostart::{MacosLauncher, ManagerExt};
use tauri_plugin_shell::{
    process::{CommandChild, CommandEvent},
    ShellExt,
};

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct QueueStats {
    pub pending: u32,
    pub claimed: u32,
    pub processing: u32,
    pub completed: u32,
    pub failed: u32,
    pub uncertain: u32,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct SidecarRuntimeInfo {
    pub version: String,
    pub pid: Option<u32>,
    pub platform: Option<String>,
    pub arch: Option<String>,
    pub lifecycle: String,
    pub connection: String,
    pub uptime_seconds: Option<u64>,
    pub queue_stats: Option<QueueStats>,
    pub selected_printer_id: Option<String>,
    pub discovered_devices_count: Option<u32>,
    pub agent_id: Option<String>,
    pub store_id: Option<String>,
    pub terminal_id: Option<String>,
    pub store_name: Option<String>,
    pub terminal_name: Option<String>,
    pub local_bridge_port: Option<u16>,
    pub timestamp: Option<String>,
}

pub struct AppState {
    pub child: Mutex<Option<CommandChild>>,
    pub sidecar: Mutex<SidecarRuntimeInfo>,
    pub devices: Mutex<serde_json::Value>,
    pub latest_receipt: Mutex<serde_json::Value>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AgentStatusResponse {
    pub sidecar: SidecarRuntimeInfo,
    pub autostart_enabled: bool,
    pub devices_payload: serde_json::Value,
}

#[tauri::command]
fn get_agent_status<R: Runtime>(
    app: AppHandle<R>,
    state: tauri::State<'_, AppState>,
) -> Result<AgentStatusResponse, String> {
    let sidecar = state.sidecar.lock().map_err(|_| "Lock error")?.clone();
    let devices_payload = state.devices.lock().map_err(|_| "Lock error")?.clone();
    let autostart_enabled = app.autolaunch().is_enabled().unwrap_or(false);
    Ok(AgentStatusResponse {
        sidecar,
        autostart_enabled,
        devices_payload,
    })
}

#[tauri::command]
fn get_latest_receipt(state: tauri::State<'_, AppState>) -> Result<serde_json::Value, String> {
    let guard = state.latest_receipt.lock().map_err(|_| "Lock error")?;
    Ok(guard.clone())
}

fn write_sidecar_json(state: &tauri::State<'_, AppState>, json_line: &str) -> Result<(), String> {
    let mut guard = state.child.lock().map_err(|_| "Failed to lock child")?;
    if let Some(child) = guard.as_mut() {
        child
            .write(format!("{json_line}\n").as_bytes())
            .map_err(|e| format!("Failed to write to sidecar: {e}"))?;
        Ok(())
    } else {
        Err("Sidecar is not running".into())
    }
}

#[tauri::command]
fn send_sidecar_ping(state: tauri::State<'_, AppState>) -> Result<(), String> {
    write_sidecar_json(&state, "{\"id\":\"ui-ping\",\"type\":\"ping\"}")
}

#[tauri::command]
fn discover_devices(state: tauri::State<'_, AppState>) -> Result<(), String> {
    write_sidecar_json(&state, "{\"id\":\"ui-discover\",\"type\":\"discover_devices\"}")
}

#[tauri::command]
fn select_printer(state: tauri::State<'_, AppState>, device_id: String) -> Result<(), String> {
    let cmd = serde_json::json!({
        "id": "ui-select-printer",
        "type": "select_printer",
        "payload": { "deviceId": device_id }
    });
    write_sidecar_json(&state, &cmd.to_string())
}

#[tauri::command]
fn test_print(state: tauri::State<'_, AppState>, device_id: Option<String>) -> Result<(), String> {
    let cmd = serde_json::json!({
        "id": "ui-test-print",
        "type": "test_print",
        "payload": { "deviceId": device_id }
    });
    write_sidecar_json(&state, &cmd.to_string())
}

#[tauri::command]
fn test_drawer(state: tauri::State<'_, AppState>, device_id: Option<String>) -> Result<(), String> {
    let cmd = serde_json::json!({
        "id": "ui-test-drawer",
        "type": "test_drawer",
        "payload": { "deviceId": device_id }
    });
    write_sidecar_json(&state, &cmd.to_string())
}

#[tauri::command]
fn custom_print(
    state: tauri::State<'_, AppState>,
    receipt: serde_json::Value,
    printer_id: Option<String>,
) -> Result<(), String> {
    let cmd = serde_json::json!({
        "id": "ui-custom-print",
        "type": "custom_print",
        "payload": { "receipt": receipt, "printerId": printer_id }
    });
    write_sidecar_json(&state, &cmd.to_string())
}

#[tauri::command]
fn open_custom_print_window<R: Runtime>(app: AppHandle<R>) -> Result<(), String> {
    if let Some(win) = app.get_webview_window("custom-print") {
        let _ = win.show();
        let _ = win.set_focus();
        return Ok(());
    }

    WebviewWindowBuilder::new(
        &app,
        "custom-print",
        WebviewUrl::App("custom-print.html".into()),
    )
    .title("POS Slip Designer — FBR / PRA / Standard")
    .inner_size(940.0, 720.0)
    .resizable(true)
    .build()
    .map_err(|e| format!("Failed to open custom print window: {e}"))?;

    Ok(())
}

#[tauri::command]
fn pair_agent(
    state: tauri::State<'_, AppState>,
    backend_url: String,
    pairing_code: String,
) -> Result<(), String> {
    let cmd = serde_json::json!({
        "id": "ui-pair",
        "type": "pair_agent",
        "payload": { "backendUrl": backend_url, "pairingCode": pairing_code }
    });
    write_sidecar_json(&state, &cmd.to_string())
}

#[tauri::command]
fn unpair_agent(state: tauri::State<'_, AppState>) -> Result<(), String> {
    write_sidecar_json(&state, "{\"id\":\"ui-unpair\",\"type\":\"unpair_agent\"}")
}

#[tauri::command]
fn list_failed_jobs(state: tauri::State<'_, AppState>) -> Result<(), String> {
    write_sidecar_json(&state, "{\"id\":\"ui-failed\",\"type\":\"list_failed_jobs\"}")
}

#[tauri::command]
fn retry_job(state: tauri::State<'_, AppState>, job_id: String) -> Result<(), String> {
    let cmd = serde_json::json!({
        "id": "ui-retry-job",
        "type": "retry_job",
        "payload": { "jobId": job_id }
    });
    write_sidecar_json(&state, &cmd.to_string())
}

#[tauri::command]
fn toggle_autostart<R: Runtime>(app: AppHandle<R>) -> Result<bool, String> {
    let manager = app.autolaunch();
    let enabled = manager.is_enabled().map_err(|e| e.to_string())?;
    if enabled {
        manager.disable().map_err(|e| e.to_string())?;
        Ok(false)
    } else {
        manager.enable().map_err(|e| e.to_string())?;
        Ok(true)
    }
}

fn spawn_sidecar<R: Runtime>(app: &AppHandle<R>) -> Result<(), String> {
    let sidecar_cmd = app
        .shell()
        .sidecar("pos-agent-sidecar")
        .map_err(|e| format!("Sidecar config error: {e}"))?;

    let (mut rx, child) = sidecar_cmd
        .spawn()
        .map_err(|e| format!("Failed to spawn sidecar: {e}"))?;

    if let Some(state) = app.try_state::<AppState>() {
        if let Ok(mut guard) = state.child.lock() {
            *guard = Some(child);
        }
    }

    let app_handle = app.clone();
    tauri::async_runtime::spawn(async move {
        while let Some(event) = rx.recv().await {
            match event {
                CommandEvent::Stdout(line_bytes) => {
                    let line = String::from_utf8_lossy(&line_bytes);
                    if let Ok(val) = serde_json::from_str::<serde_json::Value>(line.trim()) {
                        let msg_type = val.get("type").and_then(|v| v.as_str()).unwrap_or("");
                        if matches!(msg_type, "ready" | "heartbeat" | "status") {
                            if let Some(payload) = val.get("payload") {
                                if let Ok(info) =
                                    serde_json::from_value::<SidecarRuntimeInfo>(payload.clone())
                                {
                                    if let Some(state) = app_handle.try_state::<AppState>() {
                                        if let Ok(mut s) = state.sidecar.lock() {
                                            *s = info.clone();
                                        }
                                    }
                                    let _ = app_handle.emit("agent-status-changed", info);
                                }
                            }
                        } else if msg_type == "devices" {
                            if let Some(payload) = val.get("payload") {
                                if let Some(state) = app_handle.try_state::<AppState>() {
                                    if let Ok(mut d) = state.devices.lock() {
                                        *d = payload.clone();
                                    }
                                }
                                let _ = app_handle.emit("devices-updated", payload.clone());
                            }
                        } else if msg_type == "latest_sale_receipt" {
                            if let Some(payload) = val.get("payload") {
                                if let Some(state) = app_handle.try_state::<AppState>() {
                                    if let Ok(mut r) = state.latest_receipt.lock() {
                                        *r = payload.clone();
                                    }
                                }
                                let _ = app_handle.emit("latest-sale-receipt", payload.clone());
                            }
                        } else if msg_type == "test_print_result" {
                            if let Some(payload) = val.get("payload") {
                                let _ = app_handle.emit("test-print-result", payload.clone());
                            }
                        } else if msg_type == "test_drawer_result" {
                            if let Some(payload) = val.get("payload") {
                                let _ = app_handle.emit("test-drawer-result", payload.clone());
                            }
                        } else if msg_type == "custom_print_result" {
                            if let Some(payload) = val.get("payload") {
                                let _ = app_handle.emit("custom-print-result", payload.clone());
                            }
                        } else if msg_type == "pair_result" {
                            if let Some(payload) = val.get("payload") {
                                let _ = app_handle.emit("pair-result", payload.clone());
                            }
                        } else if msg_type == "failed_jobs" {
                            if let Some(payload) = val.get("payload") {
                                let _ = app_handle.emit("failed-jobs-updated", payload.clone());
                            }
                        }
                    }
                }
                CommandEvent::Stderr(err_bytes) => {
                    eprintln!("[sidecar] {}", String::from_utf8_lossy(&err_bytes).trim());
                }
                CommandEvent::Terminated(payload) => {
                    eprintln!("[sidecar terminated] code={:?}", payload.code);
                    if let Some(state) = app_handle.try_state::<AppState>() {
                        if let Ok(mut s) = state.sidecar.lock() {
                            s.lifecycle = "STOPPED".to_string();
                            let _ = app_handle.emit("agent-status-changed", s.clone());
                        }
                    }
                    break;
                }
                _ => {}
            }
        }
    });

    Ok(())
}

fn shutdown_sidecar<R: Runtime>(app: &AppHandle<R>) {
    if let Some(state) = app.try_state::<AppState>() {
        if let Ok(mut guard) = state.child.lock() {
            if let Some(mut child) = guard.take() {
                let _ = child.write(b"{\"id\":\"app-exit\",\"type\":\"shutdown\"}\n");
                let _ = child.kill();
            }
        }
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_shell::init())
        .plugin(tauri_plugin_autostart::init(
            MacosLauncher::LaunchAgent,
            Some(vec!["--minimized"]),
        ))
        .manage(AppState {
            child: Mutex::new(None),
            sidecar: Mutex::new(SidecarRuntimeInfo {
                version: "0.1.0".into(),
                lifecycle: "STARTING".into(),
                connection: "UNPAIRED".into(),
                ..Default::default()
            }),
            devices: Mutex::new(serde_json::json!({ "devices": [], "selectedPrinterId": null })),
            latest_receipt: Mutex::new(serde_json::Value::Null),
        })
        .setup(|app| {
            let show_item = MenuItem::with_id(app, "show", "Show Status", true, None::<&str>)?;
            let custom_item =
                MenuItem::with_id(app, "custom_print", "Custom / FBR Slip Designer", true, None::<&str>)?;
            let quit_item = MenuItem::with_id(app, "quit", "Quit Agent", true, None::<&str>)?;
            let menu = Menu::with_items(app, &[&show_item, &custom_item, &quit_item])?;

            let mut tray_builder = TrayIconBuilder::new()
                .menu(&menu)
                .tooltip("POS Hardware Agent")
                .on_menu_event(|app, event| match event.id.as_ref() {
                    "show" => {
                        if let Some(win) = app.get_webview_window("main") {
                            let _ = win.show();
                            let _ = win.set_focus();
                        }
                    }
                    "custom_print" => {
                        let _ = open_custom_print_window(app.clone());
                    }
                    "quit" => {
                        shutdown_sidecar(app);
                        app.exit(0);
                    }
                    _ => {}
                });

            if let Some(icon) = app.default_window_icon() {
                tray_builder = tray_builder.icon(icon.clone());
            }

            tray_builder.build(app)?;
            let _ = app.autolaunch().enable();

            if let Err(err) = spawn_sidecar(app.handle()) {
                eprintln!("Sidecar startup error: {err}");
            }

            Ok(())
        })
        .on_window_event(|window, event| {
            if window.label() == "main" {
                if let WindowEvent::CloseRequested { api, .. } = event {
                    let _ = window.hide();
                    api.prevent_close();
                }
            }
        })
        .invoke_handler(tauri::generate_handler![
            get_agent_status,
            get_latest_receipt,
            send_sidecar_ping,
            discover_devices,
            select_printer,
            test_print,
            test_drawer,
            custom_print,
            open_custom_print_window,
            pair_agent,
            unpair_agent,
            list_failed_jobs,
            retry_job,
            toggle_autostart
        ])
        .build(tauri::generate_context!())
        .expect("error while building tauri application")
        .run(|app_handle, event| {
            if let tauri::RunEvent::Exit = event {
                shutdown_sidecar(app_handle);
            }
        });
}