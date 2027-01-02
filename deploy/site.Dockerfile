# The site and the web server in front of it and of the relay. The build context is the root of the repository.

FROM rust:1.96.0-slim-trixie@sha256:c37af730be4fd8104cbf9aedbd6ab259e51ca2d5437817a0f8680edf66ac6c28 AS core
# The same toolchain as the image, and the target of the verifier, which rust-toolchain.toml would add on a developer's machine.
ENV RUSTUP_TOOLCHAIN=1.96.0
RUN rustup target add wasm32-unknown-unknown
WORKDIR /src
COPY Cargo.toml Cargo.lock ./
COPY crates crates
COPY vendor vendor
RUN cargo build --locked --release --target wasm32-unknown-unknown -p wasm

FROM node:24-trixie-slim@sha256:fc3d17e5f2086c620cceb5410af6a7b1e44e6e3079865fbd991101784c896fe6 AS site
WORKDIR /src
COPY package.json package-lock.json ./
RUN npm ci
COPY tsconfig.json vite.config.ts index.html ./
COPY app app
COPY public public
COPY src src
# The page for developers names the commit of the node.
COPY vendor/upstream.json vendor/
COPY --from=core /src/target/wasm32-unknown-unknown/release/origo_core.wasm src/core/
RUN npx vite build

FROM caddy:2-alpine@sha256:003a97808e781aa9f7e75cc2f43d34d461099031faf5e20faefb9f61126836f0
COPY deploy/Caddyfile /etc/caddy/Caddyfile
COPY --from=site /src/dist /srv
