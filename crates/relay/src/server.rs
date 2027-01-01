//! Serving and stopping.

use std::future::Future;
use std::io;
use std::net::SocketAddr;
use std::pin::pin;
use std::time::Duration;

use axum::extract::ConnectInfo;
use axum::{Extension, Router};
use hyper_util::rt::{TokioExecutor, TokioIo, TokioTimer};
use hyper_util::server::conn::auto::Builder;
use hyper_util::service::TowerToHyperService;
use tokio::net::TcpListener;
use tokio::sync::watch;

/// Serves `app` until `stop` resolves. A connection is closed if it does not send the headers of its next request within
/// `head_timeout`, so silent and half-sent requests do not pile up. After `stop`, open connections get `grace` to finish.
pub async fn serve(
    listener: TcpListener,
    app: Router,
    stop: impl Future<Output = ()>,
    head_timeout: Duration,
    grace: Duration,
) {
    // `axum::serve` gives hyper no timer, and without one no timeout of hyper works.
    let mut server = Builder::new(TokioExecutor::new()).http1_only();
    server
        .http1()
        .timer(TokioTimer::new())
        .header_read_timeout(head_timeout);
    // Every connection holds a receiver: it hears the stop through it, and drops it when it ends.
    let (stopping, stopped) = watch::channel(());
    let mut stop = pin!(stop);
    loop {
        let accepted = tokio::select! {
            accepted = listener.accept() => accepted,
            () = &mut stop => break,
        };
        match accepted {
            Ok((stream, peer)) => {
                let app = app
                    .clone()
                    .layer(Extension(ConnectInfo::<SocketAddr>(peer)));
                let connection = server
                    .serve_connection(TokioIo::new(stream), TowerToHyperService::new(app))
                    .into_owned();
                let mut stopped = stopped.clone();
                tokio::spawn(async move {
                    let mut connection = pin!(connection);
                    // A connection that fails is the business of its client only.
                    tokio::select! {
                        _ = connection.as_mut() => return,
                        _ = stopped.changed() => {}
                    }
                    connection.as_mut().graceful_shutdown();
                    let _ = connection.await;
                });
            }
            Err(error) => pause_after(&error).await,
        }
    }
    drop(listener);
    drop(stopped);
    let _ = stopping.send(());
    // Without a limit, one client that sent half a request and fell silent would keep the process alive.
    let _ = tokio::time::timeout(grace, stopping.closed()).await;
}

/// An error that is not of one connection, such as too many open files, would repeat at once: wait before the next try.
async fn pause_after(error: &io::Error) {
    use io::ErrorKind::{ConnectionAborted, ConnectionRefused, ConnectionReset};

    if !matches!(
        error.kind(),
        ConnectionAborted | ConnectionRefused | ConnectionReset
    ) {
        tokio::time::sleep(Duration::from_secs(1)).await;
    }
}
