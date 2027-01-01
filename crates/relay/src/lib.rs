//! A read-only relay between a browser and a Parano1d node.

mod config;
mod cors;
mod error;
mod headers;
mod limit;
mod node;
mod proofs;
mod rpc;
mod server;
mod slots;

pub use config::Config;
pub use limit::Limits;
pub use node::Node;
pub use server::serve;

use std::sync::Arc;

use axum::Router;
use axum::middleware::{from_fn_with_state, map_response};
use axum::routing::{get, post};

use error::ApiError;
use headers::Headers;
use limit::Limiter;
use proofs::Proofs;

#[derive(Clone)]
struct App {
    node: Node,
    limits: Limits,
    proofs: Arc<Proofs>,
}

/// All paths of the relay, answered with the help of `node`. Serve it with [`serve`]: the limit of requests needs the
/// address of the client.
pub fn router(node: Node, limits: Limits) -> Router {
    let app = App {
        node: node.clone(),
        limits,
        proofs: Arc::new(Proofs::new(limits.queue)),
    };
    Router::new()
        .route("/rpc", post(rpc::handle).options(cors::preflight))
        .route("/v1/owners/{address}/slots", get(slots::owned))
        .route("/v1/slot-proofs", get(slots::proof))
        .route("/v1/history-step", get(slots::history_step))
        .with_state(app)
        .merge(
            Router::new()
                .route("/v1/tip", get(headers::tip))
                .route("/v1/headers", get(headers::range))
                .route("/v1/headers/{hash}", get(headers::by_hash))
                .with_state(Headers::new(node)),
        )
        .fallback(async || ApiError::NotFound)
        .method_not_allowed_fallback(async || ApiError::NotFound)
        .layer(from_fn_with_state(
            Arc::new(Limiter::new(limits)),
            limit::check,
        ))
        .layer(map_response(cors::common))
}
