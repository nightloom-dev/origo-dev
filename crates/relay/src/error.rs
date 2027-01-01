//! The one shape of every error answer.

use axum::Json;
use axum::http::StatusCode;
use axum::response::{IntoResponse, Response};

#[derive(Debug, Clone, Copy)]
pub enum ApiError {
    BadRequest,
    MethodNotAllowed,
    NotFound,
    TooLarge,
    NodeDown,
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
            Self::NotFound => (StatusCode::NOT_FOUND, "not_found", "no such path"),
            Self::TooLarge => (
                StatusCode::PAYLOAD_TOO_LARGE,
                "too_large",
                "the body is above the limit",
            ),
            Self::NodeDown => (
                StatusCode::BAD_GATEWAY,
                "node_down",
                "the node does not answer",
            ),
        };
        (
            status,
            Json(serde_json::json!({ "error": { "code": code, "message": message } })),
        )
            .into_response()
    }
}
