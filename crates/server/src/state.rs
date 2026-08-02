use std::collections::HashMap;
use std::path::PathBuf;
use std::sync::{Arc, OnceLock};

use serde::Serialize;
use tokio::sync::{broadcast, Mutex, RwLock};
use uuid::Uuid;

use crate::hash::sha256_file;
use crate::names;

pub struct ServerConfig {
    pub device_name: String,
    pub inbox_dir: PathBuf,
}

/// A file the host offers for download.
#[derive(Clone)]
pub struct SharedFile {
    pub id: String,
    pub name: String,
    pub path: PathBuf,
    pub size: u64,
    pub sha256: Arc<RwLock<Option<String>>>,
}

/// An upload in progress, written to `<inbox>/<id>.part` until completed.
pub struct Upload {
    pub name: String,
    pub size: u64,
    pub part_path: PathBuf,
    pub received: u64,
    pub completed: bool,
    /// A chunk write is in flight; concurrent writes are refused with 409.
    pub writing: bool,
}

/// A file fully received from a device.
#[derive(Clone, Serialize)]
pub struct ReceivedFile {
    pub id: String,
    pub name: String,
    pub path: String,
    pub size: u64,
    pub sha256: String,
    /// true when the sender supplied a hash and it matched ours.
    pub verified: Option<bool>,
}

pub struct AppState {
    pub device_name: String,
    pub inbox_dir: PathBuf,
    /// Actual TCP port, set once the listener is bound.
    pub port: OnceLock<u16>,
    pub outbox: RwLock<Vec<SharedFile>>,
    pub uploads: Mutex<HashMap<String, Upload>>,
    /// Serializes dedupe + rename at finalization: the exists()-based name
    /// probe is not atomic, two same-named uploads must not race it.
    pub inbox_name_lock: Mutex<()>,
    pub received: RwLock<Vec<ReceivedFile>>,
    pub events: broadcast::Sender<String>,
}

impl AppState {
    pub fn new(config: ServerConfig) -> Arc<Self> {
        let (events, _) = broadcast::channel(256);
        Arc::new(Self {
            device_name: config.device_name,
            inbox_dir: config.inbox_dir,
            port: OnceLock::new(),
            outbox: RwLock::new(Vec::new()),
            uploads: Mutex::new(HashMap::new()),
            inbox_name_lock: Mutex::new(()),
            received: RwLock::new(Vec::new()),
            events,
        })
    }

    pub fn emit(&self, event: impl Serialize) {
        if let Ok(json) = serde_json::to_string(&event) {
            let _ = self.events.send(json);
        }
    }

    /// Adds a local file to the outbox and computes its hash in the background.
    /// Returns None when the path is not a readable file.
    pub async fn add_outbox_path(self: &Arc<Self>, path: PathBuf) -> Option<SharedFile> {
        let meta = tokio::fs::metadata(&path).await.ok()?;
        if !meta.is_file() {
            return None;
        }
        let name = names::sanitize(path.file_name()?.to_string_lossy().as_ref());
        let file = SharedFile {
            id: Uuid::new_v4().to_string(),
            name,
            path: path.clone(),
            size: meta.len(),
            sha256: Arc::new(RwLock::new(None)),
        };

        {
            let mut outbox = self.outbox.write().await;
            // Re-adding the same path replaces the previous entry.
            outbox.retain(|f| f.path != path);
            outbox.push(file.clone());
        }
        self.emit(serde_json::json!({ "type": "outbox-changed" }));

        let state = Arc::clone(self);
        let slot = Arc::clone(&file.sha256);
        tokio::spawn(async move {
            if let Ok(digest) = sha256_file(&path).await {
                *slot.write().await = Some(digest);
                state.emit(serde_json::json!({ "type": "outbox-changed" }));
            }
        });

        Some(file)
    }

    pub async fn remove_outbox(self: &Arc<Self>, id: &str) -> bool {
        let mut outbox = self.outbox.write().await;
        let before = outbox.len();
        outbox.retain(|f| f.id != id);
        let removed = outbox.len() != before;
        drop(outbox);
        if removed {
            self.emit(serde_json::json!({ "type": "outbox-changed" }));
        }
        removed
    }
}
