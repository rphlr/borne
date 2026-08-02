use std::net::SocketAddr;
use std::sync::Arc;

use axum::extract::{ConnectInfo, State};
use axum::Json;
use serde::Serialize;

use crate::net::lan_addresses;
use crate::state::{AppState, ReceivedFile};

#[derive(Serialize)]
pub struct AddressInfo {
    pub ip: String,
    pub url: String,
}

#[derive(Serialize)]
pub struct FileMeta {
    pub id: String,
    pub name: String,
    pub size: u64,
    pub sha256: Option<String>,
}

#[derive(Serialize)]
pub struct SessionInfo {
    pub device: String,
    pub version: String,
    pub port: u16,
    pub addresses: Vec<AddressInfo>,
    pub files: Vec<FileMeta>,
    pub received: Vec<ReceivedFile>,
}

pub async fn session(
    State(state): State<Arc<AppState>>,
    ConnectInfo(peer): ConnectInfo<SocketAddr>,
) -> Json<SessionInfo> {
    let port = state.port.get().copied().unwrap_or(0);
    let addresses = lan_addresses()
        .into_iter()
        .map(|ip| AddressInfo {
            url: format!("http://{ip}:{port}/"),
            ip: ip.to_string(),
        })
        .collect();

    let mut files = Vec::new();
    for f in state.outbox.read().await.iter() {
        files.push(FileMeta {
            id: f.id.clone(),
            name: f.name.clone(),
            size: f.size,
            sha256: f.sha256.read().await.clone(),
        });
    }

    // Absolute host paths are for the desktop UI (reveal in Finder/Explorer)
    // only — never shown to other devices on the LAN.
    let is_host = peer.ip().is_loopback();
    let received = state
        .received
        .read()
        .await
        .iter()
        .map(|f| {
            let mut f = f.clone();
            if !is_host {
                f.path = String::new();
            }
            f
        })
        .collect();

    Json(SessionInfo {
        device: state.device_name.clone(),
        version: env!("CARGO_PKG_VERSION").to_string(),
        port,
        addresses,
        files,
        received,
    })
}
