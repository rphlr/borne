mod events;
mod files;
mod outbox;
mod session;
mod static_assets;
mod uploads;

use std::net::{Ipv4Addr, Ipv6Addr};
use std::sync::Arc;

use axum::extract::{DefaultBodyLimit, Request};
use axum::http::{header, HeaderValue, StatusCode};
use axum::middleware::{self, Next};
use axum::response::{IntoResponse, Response};
use axum::routing::{delete, get, post};
use axum::Router;
use tower_http::cors::{Any, CorsLayer};

use crate::state::AppState;

pub fn build_router(state: Arc<AppState>) -> Router {
    // Only the desktop webview (Tauri) is cross-origin; the phone page is same-origin.
    let cors = CorsLayer::new()
        .allow_origin([
            HeaderValue::from_static("tauri://localhost"),
            HeaderValue::from_static("http://tauri.localhost"),
            HeaderValue::from_static("http://localhost:5173"),
            HeaderValue::from_static("http://localhost:5174"),
        ])
        .allow_methods(Any)
        .allow_headers(Any);

    let api = Router::new()
        .route("/session", get(session::session))
        .route("/events", get(events::events))
        .route("/files/{id}", get(files::download))
        .route("/uploads", post(uploads::create))
        .route("/uploads/{id}", get(uploads::status).patch(uploads::patch_chunk))
        .route("/uploads/{id}/complete", post(uploads::complete))
        .route("/outbox", post(outbox::add))
        .route("/outbox/{id}", delete(outbox::remove))
        // Chunks are 8 MiB on the client; leave headroom, we enforce sizes ourselves.
        .layer(DefaultBodyLimit::max(64 * 1024 * 1024))
        .layer(cors);

    Router::new()
        .nest("/api", api)
        .fallback(get(static_assets::serve))
        .layer(middleware::from_fn(validate_host))
        .with_state(state)
}

/// Anti DNS-rebinding: a browser reaching this server through an attacker's
/// domain sends that domain as Host. Legitimate clients only ever use IP
/// literals (QR URLs) or localhost — refuse everything else, which also keeps
/// the loopback guard on /api/outbox meaningful.
async fn validate_host(req: Request, next: Next) -> Response {
    let allowed = req
        .headers()
        .get(header::HOST)
        .and_then(|h| h.to_str().ok())
        .map(host_is_ip_or_localhost)
        .unwrap_or(false);
    if allowed {
        next.run(req).await
    } else {
        (StatusCode::FORBIDDEN, "nom d'hôte non autorisé").into_response()
    }
}

fn host_is_ip_or_localhost(host: &str) -> bool {
    // Bracketed IPv6, with or without port: [::1]:17777
    if let Some(rest) = host.strip_prefix('[') {
        return rest
            .split_once(']')
            .map(|(ip, _)| ip.parse::<Ipv6Addr>().is_ok())
            .unwrap_or(false);
    }
    let bare = host.rsplit_once(':').map_or(host, |(h, _)| h);
    bare.eq_ignore_ascii_case("localhost") || bare.parse::<Ipv4Addr>().is_ok()
}

#[cfg(test)]
mod tests {
    use super::host_is_ip_or_localhost;

    #[test]
    fn accepts_expected_hosts() {
        for h in [
            "127.0.0.1:17777",
            "192.168.137.1:17777",
            "10.10.100.201",
            "localhost:5173",
            "LOCALHOST",
            "[::1]:17777",
        ] {
            assert!(host_is_ip_or_localhost(h), "{h} should be allowed");
        }
    }

    #[test]
    fn rejects_domains() {
        for h in ["evil.example.com", "evil.example.com:17777", "borne.local", ""] {
            assert!(!host_is_ip_or_localhost(h), "{h} should be rejected");
        }
    }
}
