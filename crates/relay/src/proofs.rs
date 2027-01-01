//! The queue for slot proofs: the node computes one at a time.

use std::time::Duration;

use axum::body::Bytes;
use tokio::sync::{Mutex, Semaphore};
use tokio::time::{Instant, sleep};

use crate::error::ApiError;
use crate::node::{Node, is_busy};

const PAUSE: Duration = Duration::from_millis(200);

pub struct Proofs {
    /// Places for the proof at the node and the ones waiting for it.
    places: Semaphore,
    /// First come, first served.
    turn: Mutex<()>,
}

impl Proofs {
    pub fn new(places: usize) -> Self {
        Self {
            places: Semaphore::new(places),
            turn: Mutex::new(()),
        }
    }

    /// Sends `request` when its turn comes. Someone else may use the node too, so a busy answer is asked again for
    /// up to `busy_wait`. A client that goes away gives up its place.
    pub async fn send(
        &self,
        node: &Node,
        request: Vec<u8>,
        busy_wait: Duration,
    ) -> Result<Bytes, ApiError> {
        let _place = self.places.try_acquire().map_err(|_| ApiError::Busy)?;
        let _turn = self.turn.lock().await;
        let deadline = Instant::now() + busy_wait;
        loop {
            let answer = node.send(request.clone()).await?;
            if !is_busy(&answer) {
                return Ok(answer);
            }
            if Instant::now() + PAUSE > deadline {
                return Err(ApiError::Busy);
            }
            sleep(PAUSE).await;
        }
    }
}
