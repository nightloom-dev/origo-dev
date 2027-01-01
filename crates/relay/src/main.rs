//! A read-only relay between a browser and a Parano1d node.

use std::process::ExitCode;

use relay::{Config, Node};
use tokio::net::TcpListener;
use tokio::signal::unix::{SignalKind, signal};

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
    axum::serve(listener, relay::router(Node::new(config.node)))
        .with_graceful_shutdown(async move {
            terminate.recv().await;
        })
        .await?;
    eprintln!("relay: stopped");
    Ok(())
}
