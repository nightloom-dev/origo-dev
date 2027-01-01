# Run a node and the relay

Two containers: a [Parano1d](https://github.com/ignotusnemo/parano1d) node, which checks the chain for itself, and the relay,
which lets a browser read that node and nothing more.

```text
internet ── 9600 ──> node (RPC on 127.0.0.1:9601, never published)
browser  ── 8787 ──> relay ──> RPC
```

## What the machine needs

- x86-64 with SSE4.1 and PCLMULQDQ. A virtual machine can hide them, so check before you build:

  ```bash
  grep -ow -m1 -e sse4_1 -e pclmulqdq /proc/cpuinfo    # prints both names
  ```

- 4 CPU cores, 8 GB of memory and an SSD.
- Docker Engine 25 or later with Compose, and Git.
- TCP ports 9600 (other nodes) and 8787 (the relay), open in the firewall. Nothing else.

## Start

```bash
git clone https://github.com/nightloom-dev/origo.git
cd origo/deploy
docker compose up -d
```

The first start builds both images. The node is compiled from source with its proof matrices inside, so it takes a while;
later starts use the finished images. Every file downloaded for it is checked against a SHA-256 in `node.Dockerfile`.

## Wait for the network

```bash
docker compose ps
```

`node` is `health: starting` while it catches up and `healthy` once it has caught up with the network. To see the stage it
is at, `headers`, `state` or `tip`, and the number of peers:

```bash
docker compose exec node curl -s -H 'Content-Type: application/json' \
  -d '{"jsonrpc":"2.0","id":1,"method":"paranoid_getNodeStatus","params":[]}' http://127.0.0.1:9601
docker compose logs -f node
```

Then ask the relay:

```bash
curl http://localhost:8787/v1/tip
```

It answers with the height and the hash of the last block. A new block comes about every 30 seconds, so the height grows.

The relay only reads. Anything else is refused before it reaches the node:

```bash
curl -i -H 'Content-Type: application/json' \
  -d '{"jsonrpc":"2.0","id":1,"method":"paranoid_walletSend","params":[]}' http://localhost:8787/rpc    # 403
```

A site served over `https` can call only an `https` relay: put a reverse proxy with a certificate in front of port 8787.
Behind a proxy every request comes from the address of the proxy, so all visitors would share one limit of 600 requests a
minute. Make the proxy set `X-Forwarded-For`, close port 8787 to everyone else, and start with
`RELAY_TRUST_PROXY=1 docker compose up -d`, or put `RELAY_TRUST_PROXY=1` into `deploy/.env`.
Without a proxy leave it off: a client could name any address.

## Update and stop

```bash
git pull && docker compose up -d --build    # update
docker compose down                         # stop; the data of the node stays in its volume
```

Do not restart or recreate `node` with plain `docker` commands: the relay shares its network and has to follow it. Compose
takes care of that.

## When something is wrong

| What you see | What it means |
| --- | --- |
| `CPU UNSUPPORTED` in the log of `node`, which restarts again and again | The CPU lacks the instructions above, or the hypervisor hides them |
| `"p2p_connected_peers":0` for minutes | No way out to TCP 9600 or no DNS |
| 502 from the relay | The node is still starting, or has stopped; its log says why |
| No answer on 8787 while both containers run | The relay has lost the network of the node: `docker compose up -d --force-recreate` |

## The wallet of the node

The node creates a wallet in its volume on the first start. Nothing here uses it: it is empty, the node does not mine, and the
relay refuses every wallet method. Do not send coins to it.
