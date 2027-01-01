//! The limits of the relay, and the count of requests per client address. Addresses are kept in memory only.

use std::collections::HashMap;
use std::net::{IpAddr, SocketAddr};
use std::sync::{Arc, Mutex, PoisonError};
use std::time::{Duration, Instant};

use axum::extract::{ConnectInfo, Request, State};
use axum::http::HeaderMap;
use axum::middleware::Next;
use axum::response::{IntoResponse, Response};

use crate::error::ApiError;

#[derive(Clone, Copy)]
pub struct Limits {
    /// A request body that has not arrived within this time is refused, so a silent client does not keep its
    /// connection.
    pub body_wait: Duration,
    /// Requests one address may send within `window`.
    pub requests: u32,
    pub window: Duration,
    /// Slot proofs at the node and waiting for it.
    pub queue: usize,
    /// How long a node that says it is busy is asked again.
    pub busy_wait: Duration,
    /// Take the client address from `X-Forwarded-For`. Only behind a reverse proxy that writes it.
    pub trust_proxy: bool,
}

impl Default for Limits {
    fn default() -> Self {
        Self {
            body_wait: Duration::from_secs(10),
            requests: 600,
            window: Duration::from_secs(60),
            queue: 16,
            busy_wait: Duration::from_secs(30),
            trust_proxy: false,
        }
    }
}

pub struct Limiter {
    limits: Limits,
    window: Mutex<Window>,
}

/// One window for all addresses: it is emptied as a whole, so the map never outgrows the requests of one window.
struct Window {
    start: Instant,
    counts: HashMap<IpAddr, u32>,
}

impl Limiter {
    pub fn new(limits: Limits) -> Self {
        Self {
            limits,
            window: Mutex::new(Window {
                start: Instant::now(),
                counts: HashMap::new(),
            }),
        }
    }

    /// Counts one request. The error is the whole seconds until the next window.
    fn admit(&self, address: IpAddr, now: Instant) -> Result<(), u64> {
        let mut window = self.window.lock().unwrap_or_else(PoisonError::into_inner);
        if now.duration_since(window.start) >= self.limits.window {
            window.start = now;
            window.counts.clear();
        }
        let left = self.limits.window - now.duration_since(window.start);
        let count = window.counts.entry(address).or_default();
        if *count >= self.limits.requests {
            return Err(left.as_secs() + u64::from(left.subsec_nanos() > 0));
        }
        *count += 1;
        Ok(())
    }
}

pub async fn check(
    State(limiter): State<Arc<Limiter>>,
    ConnectInfo(peer): ConnectInfo<SocketAddr>,
    request: Request,
    next: Next,
) -> Response {
    let address = client(peer.ip(), request.headers(), limiter.limits.trust_proxy);
    match limiter.admit(address, Instant::now()) {
        Ok(()) => next.run(request).await,
        Err(seconds) => ApiError::RateLimited(seconds).into_response(),
    }
}

/// A proxy appends the address it saw, so only the last one is its word: the ones before it come from the client.
fn client(peer: IpAddr, headers: &HeaderMap, trust_proxy: bool) -> IpAddr {
    headers
        .get_all("x-forwarded-for")
        .iter()
        .next_back()
        .filter(|_| trust_proxy)
        .and_then(|value| value.to_str().ok())
        .and_then(|value| value.rsplit(',').next())
        .and_then(|value| value.trim().parse().ok())
        .unwrap_or(peer)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_count_starts_again_in_the_next_window() {
        let limiter = Limiter::new(Limits {
            requests: 1,
            ..Limits::default()
        });
        let start = Instant::now();
        let (one, two) = ([10, 0, 0, 1].into(), [10, 0, 0, 2].into());
        assert_eq!(limiter.admit(one, start), Ok(()));
        assert_eq!(limiter.admit(two, start), Ok(()));
        assert_eq!(
            limiter.admit(one, start + Duration::from_millis(500)),
            Err(60)
        );
        assert_eq!(limiter.admit(one, start + Duration::from_secs(61)), Ok(()));
    }

    #[test]
    fn the_forwarded_address_counts_only_behind_a_trusted_proxy() {
        let peer: IpAddr = [127, 0, 0, 1].into();
        let mut headers = HeaderMap::new();
        headers.insert("x-forwarded-for", "1.1.1.1, 2.2.2.2".parse().unwrap());
        assert_eq!(client(peer, &headers, false), peer);
        assert_eq!(client(peer, &headers, true), IpAddr::from([2, 2, 2, 2]));
        assert_eq!(client(peer, &HeaderMap::new(), true), peer);
    }
}
