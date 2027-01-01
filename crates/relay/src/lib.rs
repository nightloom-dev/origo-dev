//! A read-only relay between a browser and a Parano1d node.

mod config;
mod cors;
mod error;
mod node;
mod rpc;

pub use config::Config;
pub use node::Node;

use axum::Router;
use axum::middleware::map_response;
use axum::routing::post;

use error::ApiError;

/// All paths of the relay, answered with the help of `node`.
pub fn router(node: Node) -> Router {
    Router::new()
        .route("/rpc", post(rpc::handle).options(cors::preflight))
        .fallback(async || ApiError::NotFound)
        .method_not_allowed_fallback(async || ApiError::NotFound)
        .layer(map_response(cors::common))
        .with_state(node)
}
