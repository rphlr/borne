use std::net::SocketAddr;
use std::path::PathBuf;
use std::sync::Arc;

use axum::extract::{ConnectInfo, Path, State};
use axum::http::StatusCode;
use axum::response::{IntoResponse, Response};
use axum::Json;
use serde::Deserialize;
use serde_json::json;

use crate::state::AppState;

#[derive(Deserialize)]
pub struct AddBody {
    pub paths: Vec<String>,
}

/// Host-only: exposing arbitrary local paths must never be reachable from
/// another device, so both endpoints require a loopback peer address.
fn require_loopback(addr: &SocketAddr) -> Result<(), Response> {
    if addr.ip().is_loopback() {
        Ok(())
    } else {
        Err((StatusCode::FORBIDDEN, "réservé à l'hôte").into_response())
    }
}

pub async fn add(
    State(state): State<Arc<AppState>>,
    ConnectInfo(addr): ConnectInfo<SocketAddr>,
    Json(body): Json<AddBody>,
) -> Response {
    if let Err(res) = require_loopback(&addr) {
        return res;
    }
    let mut added = Vec::new();
    for p in body.paths {
        if let Some(file) = state.add_outbox_path(PathBuf::from(p)).await {
            added.push(json!({ "id": file.id, "name": file.name, "size": file.size }));
        }
    }
    Json(json!({ "added": added })).into_response()
}

pub async fn remove(
    State(state): State<Arc<AppState>>,
    ConnectInfo(addr): ConnectInfo<SocketAddr>,
    Path(id): Path<String>,
) -> Response {
    if let Err(res) = require_loopback(&addr) {
        return res;
    }
    if state.remove_outbox(&id).await {
        StatusCode::NO_CONTENT.into_response()
    } else {
        StatusCode::NOT_FOUND.into_response()
    }
}
