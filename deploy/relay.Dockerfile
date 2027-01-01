# The relay. The build context is the root of the repository.

FROM rust:1.96.0-slim-trixie@sha256:c37af730be4fd8104cbf9aedbd6ab259e51ca2d5437817a0f8680edf66ac6c28 AS build
# The image already has this toolchain. Without the variable rustup follows rust-toolchain.toml and downloads the tools
# for development as well.
ENV RUSTUP_TOOLCHAIN=1.96.0
WORKDIR /src
COPY Cargo.toml Cargo.lock ./
COPY crates crates
COPY vendor vendor
RUN cargo build --locked --release -p relay

FROM debian:trixie-slim@sha256:faa19aad47c2bab02ff384beff2e98af8a452d6a089015a639b502e123d48979
COPY --from=build /src/target/release/relay /usr/local/bin/relay
USER 10001:10001
# The loopback address of a container cannot be published.
ENV RELAY_LISTEN=0.0.0.0:8787
EXPOSE 8787
ENTRYPOINT ["relay"]
