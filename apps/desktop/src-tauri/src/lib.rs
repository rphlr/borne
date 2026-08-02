use std::path::PathBuf;
use std::sync::Arc;

use borne_server::{lan_addresses, AppState, ServerConfig};
use serde::Serialize;
use tauri_plugin_dialog::DialogExt;
use tauri_plugin_opener::OpenerExt;

const DEFAULT_PORT: u16 = 17777;

/// The embedded server state, shared with Tauri commands.
struct Server(Arc<AppState>);

#[derive(Serialize)]
struct AddressDto {
    ip: String,
    url: String,
}

#[derive(Serialize)]
struct ServerInfoDto {
    device: String,
    port: u16,
    inbox: String,
    addresses: Vec<AddressDto>,
}

#[tauri::command]
fn server_info(server: tauri::State<'_, Server>) -> ServerInfoDto {
    let state = &server.0;
    // 0 = not bound (yet): the UI keeps retrying and eventually reports failure.
    let port = state.port.get().copied().unwrap_or(0);
    ServerInfoDto {
        device: state.device_name.clone(),
        port,
        inbox: state.inbox_dir.to_string_lossy().to_string(),
        addresses: lan_addresses()
            .into_iter()
            .map(|ip| AddressDto {
                url: format!("http://{ip}:{port}/"),
                ip: ip.to_string(),
            })
            .collect(),
    }
}

/// Opens the native file picker and shares the selection.
#[tauri::command]
async fn pick_and_share(
    app: tauri::AppHandle,
    server: tauri::State<'_, Server>,
) -> Result<usize, String> {
    let picked = app
        .dialog()
        .file()
        .set_title("Fichiers à partager via la borne")
        .blocking_pick_files()
        .unwrap_or_default();

    let mut added = 0;
    for path in picked {
        if let Ok(p) = path.into_path() {
            if server.0.add_outbox_path(p).await.is_some() {
                added += 1;
            }
        }
    }
    Ok(added)
}

/// Shares paths dropped onto the window.
#[tauri::command]
async fn share_paths(
    server: tauri::State<'_, Server>,
    paths: Vec<String>,
) -> Result<usize, String> {
    let mut added = 0;
    for p in paths {
        if server.0.add_outbox_path(PathBuf::from(p)).await.is_some() {
            added += 1;
        }
    }
    Ok(added)
}

#[tauri::command]
async fn unshare(server: tauri::State<'_, Server>, id: String) -> Result<bool, String> {
    Ok(server.0.remove_outbox(&id).await)
}

#[tauri::command]
fn reveal(app: tauri::AppHandle, path: String) -> Result<(), String> {
    app.opener()
        .reveal_item_in_dir(PathBuf::from(path))
        .map_err(|e| e.to_string())
}

pub fn run() {
    let state = AppState::new(ServerConfig {
        device_name: hostname(),
        inbox_dir: default_inbox(),
    });

    let server_state = Arc::clone(&state);
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .manage(Server(state))
        .setup(move |_app| {
            tauri::async_runtime::spawn(async move {
                // Preferred fixed port first; if another Borne (or anything
                // else) holds it, fall back to a random port — the QR always
                // carries the real one.
                let fallback = Arc::clone(&server_state);
                if let Err(err) = borne_server::serve(server_state, DEFAULT_PORT, |addr| {
                    eprintln!("borne-server listening on {addr}");
                })
                .await
                {
                    eprintln!("port {DEFAULT_PORT} indisponible ({err}), repli sur un port aléatoire");
                    if let Err(err) = borne_server::serve(fallback, 0, |addr| {
                        eprintln!("borne-server listening on {addr}");
                    })
                    .await
                    {
                        eprintln!("borne-server failed: {err}");
                    }
                }
            });
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            server_info,
            pick_and_share,
            share_paths,
            unshare,
            reveal
        ])
        .run(tauri::generate_context!())
        .expect("error while running Borne");
}

fn default_inbox() -> PathBuf {
    dirs_download().join("Borne")
}

fn dirs_download() -> PathBuf {
    std::env::var_os("HOME")
        .or_else(|| std::env::var_os("USERPROFILE"))
        .map(PathBuf::from)
        .map(|h| h.join("Downloads"))
        .unwrap_or_else(|| PathBuf::from("."))
}

fn hostname() -> String {
    // Windows has no `hostname -s`; COMPUTERNAME is always set there.
    if let Some(name) = std::env::var_os("COMPUTERNAME") {
        let name = name.to_string_lossy().trim().to_string();
        if !name.is_empty() {
            return name;
        }
    }
    std::process::Command::new("hostname")
        .arg("-s")
        .output()
        .ok()
        .and_then(|o| String::from_utf8(o.stdout).ok())
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty())
        .unwrap_or_else(|| "Borne".to_string())
}
