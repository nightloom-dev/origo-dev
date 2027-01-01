//! Settings from the environment.

use std::net::SocketAddr;

use axum::http::Uri;

pub struct Config {
    /// `RELAY_LISTEN`: where the relay accepts requests.
    pub listen: SocketAddr,
    /// `RELAY_NODE`: the JSON-RPC address of the node.
    pub node: Uri,
    /// `RELAY_TRUST_PROXY=1`: the client address is the one a reverse proxy wrote into `X-Forwarded-For`.
    pub trust_proxy: bool,
}

impl Config {
    pub fn from_env() -> Result<Self, String> {
        let read =
            |name: &str, default: &str| std::env::var(name).unwrap_or_else(|_| default.into());
        let listen = read("RELAY_LISTEN", "127.0.0.1:8787");
        let node = read("RELAY_NODE", "http://127.0.0.1:9601");
        Ok(Self {
            listen: listen
                .parse()
                .map_err(|_| "RELAY_LISTEN is not an address with a port")?,
            node: node
                .parse()
                .ok()
                .filter(|uri: &Uri| uri.scheme_str() == Some("http") && uri.host().is_some())
                .ok_or("RELAY_NODE is not an http:// URL")?,
            trust_proxy: read("RELAY_TRUST_PROXY", "0") == "1",
        })
    }
}
