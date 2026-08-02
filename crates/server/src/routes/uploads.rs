use std::sync::Arc;
use std::time::Duration;

use axum::body::Body;
use axum::extract::{Path, State};
use axum::http::{HeaderMap, StatusCode};
use axum::response::{IntoResponse, Response};
use axum::Json;
use futures::StreamExt;
use serde::Deserialize;
use serde_json::json;
use tokio::io::{AsyncSeekExt, AsyncWriteExt};
use uuid::Uuid;

use crate::hash::sha256_file;
use crate::names;
use crate::state::{AppState, ReceivedFile, Upload};

/// Refuse new uploads beyond this many unfinished ones (trivial-DoS guard).
const MAX_ACTIVE_UPLOADS: usize = 16;
/// Sanity ceiling on a declared file size (4 TiB).
const MAX_UPLOAD_SIZE: u64 = 4 * 1024 * 1024 * 1024 * 1024;
/// A chunk read that stalls longer than this frees the upload for resume —
/// half-open sockets (phone left Wi-Fi range) would otherwise pin `writing`.
const CHUNK_READ_TIMEOUT: Duration = Duration::from_secs(30);

/// Resets `writing = false` if the handler future is dropped mid-IO
/// (connection reset, request aborted): without this, one dead PATCH would
/// leave the upload refusing resumes until the server restarts.
struct WritingGuard {
    state: Arc<AppState>,
    id: String,
    armed: bool,
}

impl WritingGuard {
    fn new(state: &Arc<AppState>, id: &str) -> Self {
        Self {
            state: Arc::clone(state),
            id: id.to_string(),
            armed: true,
        }
    }

    fn disarm(mut self) {
        self.armed = false;
    }
}

impl Drop for WritingGuard {
    fn drop(&mut self) {
        if !self.armed {
            return;
        }
        let state = Arc::clone(&self.state);
        let id = std::mem::take(&mut self.id);
        tokio::spawn(async move {
            if let Some(up) = state.uploads.lock().await.get_mut(&id) {
                up.writing = false;
            }
        });
    }
}

#[derive(Deserialize)]
pub struct CreateUpload {
    pub name: String,
    pub size: u64,
}

pub async fn create(
    State(state): State<Arc<AppState>>,
    Json(body): Json<CreateUpload>,
) -> Response {
    if body.size > MAX_UPLOAD_SIZE {
        return (StatusCode::PAYLOAD_TOO_LARGE, "taille annoncée invalide").into_response();
    }
    let name = names::sanitize(&body.name);
    let id = Uuid::new_v4().to_string();
    let part_path = state.inbox_dir.join(format!("{id}.part"));

    {
        let mut uploads = state.uploads.lock().await;
        // Finalized entries are only kept for idempotent /complete retries;
        // drop them when a new transfer starts.
        uploads.retain(|_, up| !up.completed);
        if uploads.len() >= MAX_ACTIVE_UPLOADS {
            return (
                StatusCode::TOO_MANY_REQUESTS,
                "trop de transferts en cours — réessayez dans un instant",
            )
                .into_response();
        }
    }

    if tokio::fs::create_dir_all(&state.inbox_dir).await.is_err() {
        return (StatusCode::INSUFFICIENT_STORAGE, "dossier de réception inaccessible")
            .into_response();
    }
    if tokio::fs::File::create(&part_path).await.is_err() {
        return (StatusCode::INSUFFICIENT_STORAGE, "écriture impossible").into_response();
    }

    state.uploads.lock().await.insert(
        id.clone(),
        Upload {
            name: name.clone(),
            size: body.size,
            part_path,
            received: 0,
            completed: false,
            writing: false,
        },
    );
    state.emit(json!({ "type": "inbox-started", "id": id, "name": name, "size": body.size }));
    Json(json!({ "id": id, "received": 0 })).into_response()
}

pub async fn status(State(state): State<Arc<AppState>>, Path(id): Path<String>) -> Response {
    let uploads = state.uploads.lock().await;
    match uploads.get(&id) {
        Some(up) => {
            Json(json!({ "received": up.received, "completed": up.completed })).into_response()
        }
        None => StatusCode::NOT_FOUND.into_response(),
    }
}

/// Appends one chunk at the offset the client claims. A mismatch returns 409
/// with the authoritative offset so the client can resume after a network cut
/// or a Safari suspension.
pub async fn patch_chunk(
    State(state): State<Arc<AppState>>,
    Path(id): Path<String>,
    headers: HeaderMap,
    body: Body,
) -> Response {
    let Some(offset) = headers
        .get("x-upload-offset")
        .and_then(|v| v.to_str().ok())
        .and_then(|v| v.parse::<u64>().ok())
    else {
        return (StatusCode::BAD_REQUEST, "en-tête X-Upload-Offset manquant").into_response();
    };

    // Reserve the upload for writing without holding the map lock during IO.
    let (part_path, max_len) = {
        let mut uploads = state.uploads.lock().await;
        let Some(up) = uploads.get_mut(&id) else {
            return StatusCode::NOT_FOUND.into_response();
        };
        if up.completed || up.writing || offset != up.received {
            return (
                StatusCode::CONFLICT,
                Json(json!({ "received": up.received, "completed": up.completed })),
            )
                .into_response();
        }
        up.writing = true;
        (up.part_path.clone(), up.size - up.received)
    };
    let guard = WritingGuard::new(&state, &id);

    let written = write_at(&part_path, offset, max_len, body).await;

    let mut uploads = state.uploads.lock().await;
    let Some(up) = uploads.get_mut(&id) else {
        guard.disarm();
        return StatusCode::NOT_FOUND.into_response();
    };
    up.writing = false;
    guard.disarm();
    match written {
        Ok(n) => {
            up.received += n;
            let received = up.received;
            let payload = json!({
                "type": "inbox-progress",
                "id": id,
                "name": up.name,
                "received": received,
                "size": up.size,
            });
            drop(uploads);
            state.emit(payload);
            Json(json!({ "received": received })).into_response()
        }
        Err(err) => {
            // The client will probe `status` and retry the same chunk.
            (StatusCode::INTERNAL_SERVER_ERROR, err).into_response()
        }
    }
}

async fn write_at(
    path: &std::path::Path,
    offset: u64,
    max_len: u64,
    body: Body,
) -> Result<u64, String> {
    let mut file = tokio::fs::OpenOptions::new()
        .write(true)
        .open(path)
        .await
        .map_err(|e| format!("ouverture: {e}"))?;
    file.seek(std::io::SeekFrom::Start(offset))
        .await
        .map_err(|e| format!("seek: {e}"))?;

    let mut written: u64 = 0;
    let mut stream = body.into_data_stream();
    loop {
        let next = tokio::time::timeout(CHUNK_READ_TIMEOUT, stream.next())
            .await
            .map_err(|_| "délai de lecture dépassé (connexion gelée ?)".to_string())?;
        let Some(chunk) = next else { break };
        let chunk = chunk.map_err(|e| format!("lecture du flux: {e}"))?;
        written += chunk.len() as u64;
        if written > max_len {
            return Err("le morceau dépasse la taille annoncée".to_string());
        }
        file.write_all(&chunk)
            .await
            .map_err(|e| format!("écriture: {e}"))?;
    }
    file.flush().await.map_err(|e| format!("flush: {e}"))?;
    Ok(written)
}

#[derive(Deserialize)]
pub struct CompleteBody {
    /// Hex SHA-256 computed by the sender while reading the file, if any.
    pub sha256: Option<String>,
}

/// Finalizes an upload. Idempotent: repeating the call after success returns
/// the stored result, so the client can safely retry a lost response.
pub async fn complete(
    State(state): State<Arc<AppState>>,
    Path(id): Path<String>,
    Json(body): Json<CompleteBody>,
) -> Response {
    let (name, size, part_path) = {
        let mut uploads = state.uploads.lock().await;
        let Some(up) = uploads.get_mut(&id) else {
            return StatusCode::NOT_FOUND.into_response();
        };
        if up.completed {
            let stored = state
                .received
                .read()
                .await
                .iter()
                .find(|f| f.id == id)
                .cloned();
            return match stored {
                Some(file) => Json(file).into_response(),
                None => (StatusCode::CONFLICT, "déjà finalisé").into_response(),
            };
        }
        if up.writing {
            return (StatusCode::CONFLICT, "écriture en cours").into_response();
        }
        if up.received != up.size {
            return (
                StatusCode::BAD_REQUEST,
                Json(json!({ "received": up.received, "expected": up.size })),
            )
                .into_response();
        }
        // Reserve against concurrent PATCH / double complete during the hash.
        up.writing = true;
        (up.name.clone(), up.size, up.part_path.clone())
    };
    let guard = WritingGuard::new(&state, &id);

    let sha256 = match sha256_file(&part_path).await {
        Ok(h) => h,
        Err(e) => {
            return (StatusCode::INTERNAL_SERVER_ERROR, format!("hash: {e}")).into_response()
        }
    };
    let verified = body
        .sha256
        .as_deref()
        .map(|client| client.eq_ignore_ascii_case(&sha256));

    // Serialized: the exists()-probe in dedupe would otherwise race a
    // concurrent finalize of the same file name and silently overwrite it.
    let final_path = {
        let _name_lock = state.inbox_name_lock.lock().await;
        let final_name = names::dedupe_in_dir(&state.inbox_dir, &name);
        let final_path = state.inbox_dir.join(&final_name);
        if let Err(e) = tokio::fs::rename(&part_path, &final_path).await {
            return (StatusCode::INTERNAL_SERVER_ERROR, format!("rename: {e}")).into_response();
        }
        final_path
    };

    {
        let mut uploads = state.uploads.lock().await;
        if let Some(up) = uploads.get_mut(&id) {
            up.completed = true;
            up.writing = false;
        }
    }
    guard.disarm();

    let received = ReceivedFile {
        id: id.clone(),
        name: final_path
            .file_name()
            .map(|n| n.to_string_lossy().to_string())
            .unwrap_or(name),
        path: final_path.to_string_lossy().to_string(),
        size,
        sha256,
        verified,
    };
    state.received.write().await.push(received.clone());
    // LAN-wide event: no host filesystem path in it (session gives the path
    // to loopback clients only).
    state.emit(json!({
        "type": "inbox-complete",
        "file": {
            "id": received.id,
            "name": received.name,
            "size": received.size,
            "sha256": received.sha256,
            "verified": received.verified,
        }
    }));
    Json(received).into_response()
}
