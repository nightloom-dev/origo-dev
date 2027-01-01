//! A read-only relay between a browser and a Parano1d node.

mod config;
mod cors;
mod error;
mod node;
mod rpc;
mod server;

pub use config::Config;
pub use node::Node;
pub use server::serve;

use std::time::Duration;

use axum::Router;
use axum::middleware::map_response;
use axum::routing::post;

use error::ApiError;

/// All paths of the relay, answered with the help of `node`. A request body that has not arrived within `body_wait`
/// is refused, so a silent client does not keep its connection.
pub fn router(node: Node, body_wait: Duration) -> Router {
    Router::new()
        .route("/rpc", post(rpc::handle).options(cors::preflight))
        .fallback(async || ApiError::NotFound)
        .method_not_allowed_fallback(async || ApiError::NotFound)
        .layer(map_response(cors::common))
        .with_state((node, body_wait))
}
