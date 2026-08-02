mod hash;
mod names;
mod net;
mod routes;
mod state;

pub use net::lan_addresses;
pub use state::{AppState, ServerConfig, SharedFile};

use std::net::SocketAddr;
use std::sync::Arc;

/// Binds the listener and serves until the process ends.
/// Returns the actually bound address through `on_bound` (useful with port 0).
pub async fn serve(
    state: Arc<AppState>,
    port: u16,
    on_bound: impl FnOnce(SocketAddr),
) -> std::io::Result<()> {
    let addr = SocketAddr::from(([0, 0, 0, 0], port));
    let listener = tokio::net::TcpListener::bind(addr).await?;
    let bound = listener.local_addr()?;
    let _ = state.port.set(bound.port());
    on_bound(bound);

    let app = routes::build_router(state);
    axum::serve(
        listener,
        app.into_make_service_with_connect_info::<SocketAddr>(),
    )
    .await
}
