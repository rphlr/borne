use std::path::PathBuf;
use std::sync::Arc;

use borne_server::{AppState, ServerConfig};

/// Headless runner, mainly for development and for machines without the
/// desktop app: `borne-server --port 17777 --inbox ~/Downloads/Borne --share a.mp4`
#[tokio::main]
async fn main() {
    tracing_subscriber::fmt()
        .with_env_filter(
            tracing_subscriber::EnvFilter::try_from_default_env()
                .unwrap_or_else(|_| "info".into()),
        )
        .init();

    let mut port: u16 = 17777;
    let mut inbox = default_inbox();
    let mut name = hostname();
    let mut share: Vec<PathBuf> = Vec::new();

    let mut args = std::env::args().skip(1);
    while let Some(arg) = args.next() {
        match arg.as_str() {
            "--port" => port = args.next().and_then(|v| v.parse().ok()).unwrap_or(port),
            "--inbox" => {
                if let Some(v) = args.next() {
                    inbox = PathBuf::from(v);
                }
            }
            "--name" => {
                if let Some(v) = args.next() {
                    name = v;
                }
            }
            "--share" => {
                if let Some(v) = args.next() {
                    share.push(PathBuf::from(v));
                }
            }
            other => {
                eprintln!("option inconnue: {other}");
                eprintln!("usage: borne-server [--port N] [--inbox DIR] [--name NOM] [--share FICHIER]...");
                std::process::exit(2);
            }
        }
    }

    let state = AppState::new(ServerConfig {
        device_name: name,
        inbox_dir: inbox.clone(),
    });
    for path in share {
        if state.add_outbox_path(path.clone()).await.is_none() {
            tracing::warn!("--share ignoré (pas un fichier lisible): {}", path.display());
        }
    }

    let result = borne_server::serve(Arc::clone(&state), port, |addr| {
        tracing::info!("Borne en écoute sur le port {}", addr.port());
        tracing::info!("Réception dans {}", inbox.display());
        for ip in borne_server::lan_addresses() {
            tracing::info!("  → http://{}:{}/", ip, addr.port());
        }
    })
    .await;

    if let Err(err) = result {
        eprintln!("erreur serveur: {err}");
        std::process::exit(1);
    }
}

fn default_inbox() -> PathBuf {
    let home = std::env::var_os("HOME")
        .or_else(|| std::env::var_os("USERPROFILE"))
        .map(PathBuf::from)
        .unwrap_or_else(|| PathBuf::from("."));
    home.join("Downloads").join("Borne")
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
