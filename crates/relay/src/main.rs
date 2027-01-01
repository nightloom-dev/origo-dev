//! A read-only relay between a browser and a Parano1d node.

use std::process::ExitCode;
use std::time::Duration;

use relay::{Config, Limits, Node};
use tokio::net::TcpListener;
use tokio::signal::unix::{SignalKind, signal};

/// Also how long an idle connection is kept open.
const HEAD_TIMEOUT: Duration = Duration::from_secs(30);
// Below the 10 seconds a container gets to stop by default.
const STOP_GRACE: Duration = Duration::from_secs(5);

#[tokio::main]
async fn main() -> ExitCode {
    match run().await {
        Ok(()) => ExitCode::SUCCESS,
        Err(error) => {
            eprintln!("relay: {error}");
            ExitCode::FAILURE
        }
    }
}

async fn run() -> Result<(), Box<dyn std::error::Error>> {
    let config = Config::from_env()?;
    let mut terminate = signal(SignalKind::terminate())?;
    let listener = TcpListener::bind(config.listen).await?;
    eprintln!("relay: listening on {}", listener.local_addr()?);
    let limits = Limits {
        trust_proxy: config.trust_proxy,
        ..Limits::default()
    };
    let app = relay::router(Node::new(config.node), limits);
    let stop = async move {
        terminate.recv().await;
    };
    relay::serve(listener, app, stop, HEAD_TIMEOUT, STOP_GRACE).await;
    eprintln!("relay: stopped");
    Ok(())
}
