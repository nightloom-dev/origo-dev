# A Parano1d node, built from source: the last release does not have `getSlotProof`.
#
# The steps are those of docs/developers/build.md and scripts/build_release.sh in the same commit, for the node and its
# command line only. Everything downloaded by URL is checked against the SHA-256 written here.

FROM rust:1.96.0-slim-trixie@sha256:c37af730be4fd8104cbf9aedbd6ab259e51ca2d5437817a0f8680edf66ac6c28 AS sources
# The commit is the one in vendor/upstream.json, so the node and the browser follow the same rules.
ADD --checksum=sha256:0348b4db0e93d26af6bbacf8d014a03b454558bdc6e4dba007b0bf2690b78270 \
    https://github.com/ignotusnemo/parano1d/archive/6a483f5d9510a7cceec9dbc9df73793f5eda38d2.tar.gz /downloads/source.tar.gz
# The proof matrices. The chain went through three generations of them, and a release build needs a part of each.
ADD --checksum=sha256:3f0e7e320b501e8e50eb529fbcf8679790cb7b8901a484e99fd6d54bb4460231 \
    https://github.com/ignotusnemo/parano1d/releases/download/v2.1.0/history-step-pack-v1.tar.gz /downloads/
ADD --checksum=sha256:d81c68dce6bc9076b11757fe0dff79dd179ff484724df3a2b17e129fc9e06888 \
    https://github.com/ignotusnemo/parano1d/releases/download/v2.1.0/history-step-pack-v2.tar.gz /downloads/
ADD --checksum=sha256:bbf76ff032181d1cce204f8efe52f437f47aa9cf686b5b5c6a2560c4650233ef \
    https://github.com/ignotusnemo/parano1d/releases/download/v2.1.0/history-step-pack-v21.tar.gz /downloads/
RUN mkdir /src /packs \
    && tar -xzf /downloads/source.tar.gz -C /src --strip-components=1 \
    && for pack in v1 v2 v21; do tar -xzf "/downloads/history-step-pack-$pack.tar.gz" -C /packs; done \
    && rm -r /downloads

FROM sources AS build
RUN apt-get update \
    && apt-get install -y --no-install-recommends build-essential clang libclang-dev cmake pkg-config \
    && rm -rf /var/lib/apt/lists/*
WORKDIR /src
# The image already has this toolchain: without the variable rustup would download rustfmt for it.
ENV RUSTUP_TOOLCHAIN=1.96.0
# The build checks the matrices against pinned digests. Those of the second pack come from its own list, which is covered by
# the SHA-256 of the archive above.
RUN export $(cat /packs/history-step-pack-v2/pins.env) \
    && RUSTFLAGS="-C target-cpu=x86-64" \
    NOID_HISTORY_STEP_PACK_DIR=/packs/history-step-pack-v1 \
    NOID_HISTORY_STEP_RUNTIME_METADATA_RELEASE_DIGEST=ad463bd76e27df3c0f414f4fd7640cfb5c45cc7f3a09e44a2f7bc7a8b869485b \
    NOID_V2_PACK_DIR=/packs/history-step-pack-v2 \
    NOID_RETIREMENT_KEYS_DIR=/packs/history-step-pack-v2/retirement-keys \
    NOID_V21_PACK_DIR=/packs/history-step-pack-v21 \
    NOID_V21_RELEASE_BANK=6c280ae869afc25e31d46d73b42870512991b78c9498bc7e5ef939bc07e5ed5e \
    cargo build --locked --release --target x86_64-unknown-linux-gnu \
    -p noid_node --bins --features retired-v2-history

FROM debian:trixie-slim@sha256:faa19aad47c2bab02ff384beff2e98af8a452d6a089015a639b502e123d48979
# curl asks the node for its state in the health check.
RUN apt-get update \
    && apt-get install -y --no-install-recommends curl \
    && rm -rf /var/lib/apt/lists/* \
    && install -d -o 10001 -g 10001 -m 0700 /data
COPY --from=build /src/target/x86_64-unknown-linux-gnu/release/parano1d \
    /src/target/x86_64-unknown-linux-gnu/release/parano1d-cli /usr/local/bin/
COPY --chmod=755 run-node.sh /usr/local/bin/run-node
USER 10001:10001
VOLUME /data
EXPOSE 9600
ENTRYPOINT ["run-node"]
CMD ["--config", "/data/parano1d.toml", "--data-dir", "/data/node", "--mode", "node", "--rpc-listen", "127.0.0.1:9601"]
