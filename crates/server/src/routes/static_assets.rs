use axum::http::{header, StatusCode, Uri};
use axum::response::{IntoResponse, Response};
use rust_embed::RustEmbed;

/// The phone-facing page, embedded at build time so the binary is
/// self-contained (the phone has no Internet to fetch anything from).
#[derive(RustEmbed)]
#[folder = "../../apps/web/dist"]
struct WebAssets;

pub async fn serve(uri: Uri) -> Response {
    let path = uri.path().trim_start_matches('/');
    let candidate = if path.is_empty() { "index.html" } else { path };

    // Dev override: serve from disk to iterate on the page without recompiling.
    if let Ok(dir) = std::env::var("BORNE_WEB_DIR") {
        return serve_from_disk(&dir, candidate).await;
    }

    if let Some(content) = WebAssets::get(candidate) {
        let mime = mime_guess::from_path(candidate).first_or_octet_stream();
        return ([(header::CONTENT_TYPE, mime.to_string())], content.data).into_response();
    }
    spa_fallback(candidate, WebAssets::get("index.html").map(|c| c.data.into_owned()))
}

async fn serve_from_disk(dir: &str, candidate: &str) -> Response {
    let base = std::path::Path::new(dir);
    // The candidate comes from a URL path; refuse traversal outright.
    if candidate.contains("..") {
        return StatusCode::BAD_REQUEST.into_response();
    }
    let path = base.join(candidate);
    if path.is_file() {
        return match tokio::fs::read(&path).await {
            Ok(bytes) => {
                let mime = mime_guess::from_path(&path).first_or_octet_stream();
                ([(header::CONTENT_TYPE, mime.to_string())], bytes).into_response()
            }
            Err(_) => StatusCode::NOT_FOUND.into_response(),
        };
    }
    spa_fallback(
        candidate,
        tokio::fs::read(base.join("index.html")).await.ok(),
    )
}

/// Unknown extension-less paths get index.html (SPA routes) served as HTML;
/// missing assets are a plain 404, never HTML disguised as JS/CSS.
fn spa_fallback(candidate: &str, index: Option<Vec<u8>>) -> Response {
    let looks_like_asset = candidate.rsplit('/').next().is_some_and(|s| s.contains('.'));
    match index {
        Some(bytes) if !looks_like_asset => {
            ([(header::CONTENT_TYPE, "text/html; charset=utf-8".to_string())], bytes)
                .into_response()
        }
        Some(_) => (StatusCode::NOT_FOUND, "ressource introuvable").into_response(),
        None => (StatusCode::NOT_FOUND, "page non embarquée — builder apps/web").into_response(),
    }
}
