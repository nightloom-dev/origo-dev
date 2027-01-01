//! The one shape of every error answer.

use axum::Json;
use axum::http::{StatusCode, header};
use axum::response::{IntoResponse, Response};

use crate::node::NodeDown;

const BUSY_RETRY_AFTER: u64 = 5;

#[derive(Debug, Clone, Copy)]
pub enum ApiError {
    BadRequest,
    MethodNotAllowed,
    NotFound,
    TooLarge,
    NodeDown,
    /// The seconds until the address may ask again.
    RateLimited(u64),
    Busy,
}

impl From<NodeDown> for ApiError {
    fn from(_: NodeDown) -> Self {
        Self::NodeDown
    }
}

impl IntoResponse for ApiError {
    fn into_response(self) -> Response {
        let (status, code, message) = match self {
            Self::BadRequest => (
                StatusCode::BAD_REQUEST,
                "bad_request",
                "the request cannot be read",
            ),
            Self::MethodNotAllowed => (
                StatusCode::FORBIDDEN,
                "method_not_allowed",
                "the method is not on the list",
            ),
            Self::NotFound => (
                StatusCode::NOT_FOUND,
                "not_found",
                "no such block, range or path",
            ),
            Self::TooLarge => (
                StatusCode::PAYLOAD_TOO_LARGE,
                "too_large",
                "the body or the range is above the limit",
            ),
            Self::NodeDown => (
                StatusCode::BAD_GATEWAY,
                "node_down",
                "the node does not answer",
            ),
            Self::RateLimited(_) => (
                StatusCode::TOO_MANY_REQUESTS,
                "rate_limited",
                "too many requests from one address",
            ),
            Self::Busy => (
                StatusCode::SERVICE_UNAVAILABLE,
                "busy",
                "the queue for proofs is full",
            ),
        };
        let mut response = (
            status,
            Json(serde_json::json!({ "error": { "code": code, "message": message } })),
        )
            .into_response();
        let wait = match self {
            Self::RateLimited(seconds) => Some(seconds),
            Self::Busy => Some(BUSY_RETRY_AFTER),
            _ => None,
        };
        if let Some(seconds) = wait {
            response
                .headers_mut()
                .insert(header::RETRY_AFTER, seconds.into());
        }
        response
    }
}
