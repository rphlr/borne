use std::sync::Arc;

use axum::body::Body;
use axum::extract::{Path, Request, State};
use axum::http::header::{CONTENT_DISPOSITION, CONTENT_TYPE};
use axum::http::{HeaderValue, StatusCode};
use axum::response::{IntoResponse, Response};
use percent_encoding::{utf8_percent_encode, NON_ALPHANUMERIC};
use tower::ServiceExt;
use tower_http::services::ServeFile;

use crate::state::AppState;

/// Streams an outbox file. `ServeFile` gives us Range support for free,
/// which lets Safari resume interrupted downloads; we add the attachment
/// disposition so browsers save instead of preview.
pub async fn download(
    State(state): State<Arc<AppState>>,
    Path(id): Path<String>,
    req: Request,
) -> Response {
    let file = {
        let outbox = state.outbox.read().await;
        outbox.iter().find(|f| f.id == id).cloned()
    };
    let Some(file) = file else {
        return (StatusCode::NOT_FOUND, "fichier introuvable").into_response();
    };

    let mime = mime_guess::from_path(&file.name).first_or_octet_stream();
    match ServeFile::new_with_mime(&file.path, &mime).oneshot(req).await {
        Ok(mut res) => {
            let ascii: String = file
                .name
                .chars()
                .map(|c| if c.is_ascii() && c != '"' { c } else { '_' })
                .collect();
            let encoded = utf8_percent_encode(&file.name, NON_ALPHANUMERIC);
            let disposition =
                format!("attachment; filename=\"{ascii}\"; filename*=UTF-8''{encoded}");
            if let Ok(value) = HeaderValue::from_str(&disposition) {
                res.headers_mut().insert(CONTENT_DISPOSITION, value);
            }
            if res.headers().get(CONTENT_TYPE).is_none() {
                if let Ok(value) = HeaderValue::from_str(mime.as_ref()) {
                    res.headers_mut().insert(CONTENT_TYPE, value);
                }
            }
            res.map(Body::new).into_response()
        }
        Err(_) => (StatusCode::INTERNAL_SERVER_ERROR, "lecture impossible").into_response(),
    }
}
