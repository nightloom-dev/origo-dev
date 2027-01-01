//! A read-only relay between a browser and a Parano1d node.

mod config;
mod cors;
mod error;
mod headers;
mod node;
mod rpc;
mod server;

pub use config::Config;
pub use node::Node;
pub use server::serve;

use std::time::Duration;

use axum::Router;
use axum::middleware::map_response;
use axum::routing::{get, post};

use error::ApiError;
use headers::Headers;

/// All paths of the relay, answered with the help of `node`. A request body that has not arrived within `body_wait`
/// is refused, so a silent client does not keep its connection.
pub fn router(node: Node, body_wait: Duration) -> Router {
    Router::new()
        .route("/v1/tip", get(headers::tip))
        .route("/v1/headers", get(headers::range))
        .route("/v1/headers/{hash}", get(headers::by_hash))
        .with_state(Headers::new(node.clone()))
        .merge(
            Router::new()
                .route("/rpc", post(rpc::handle).options(cors::preflight))
                .with_state((node, body_wait)),
        )
        .fallback(async || ApiError::NotFound)
        .method_not_allowed_fallback(async || ApiError::NotFound)
        .layer(map_response(cors::common))
}
