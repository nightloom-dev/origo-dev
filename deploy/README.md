# Run Origo: the site, the relay and a node

| You have | Use | It starts |
| --- | --- | --- |
| No node | `compose.yml` | node, relay, site |
| A node already | `own-node.yml` | relay, site |

The relay lets a browser read a [Parano1d](https://github.com/ignotusnemo/parano1d) node and nothing more. The site asks
the relay under its own address, so one web server ([Caddy](https://caddyserver.com)) serves both.

```text
internet ── 9600 ───────> node (RPC on 127.0.0.1:9601, never published)
browser  ── 80, 443 ──> site ── /v1, /rpc ──> relay ──> RPC
```

## What the machine needs

- x86-64 with SSE4.1 and PCLMULQDQ. A virtual machine can hide them, so check before you build:

  ```bash
  grep -ow -m1 -e sse4_1 -e pclmulqdq /proc/cpuinfo    # prints both names
  ```

- 4 CPU cores, 8 GB of memory and an SSD for the node.
- Docker Engine 25 or later with Compose, and Git.
- TCP ports 9600 (other nodes), 80 and 443 (the site), open in the firewall. Nothing else.

## The checkpoint

The site checks the chain from a signed list of blocks, `/checkpoint.json`. It trusts only the signature of its publisher,
so you cannot make your own. The publisher's file belongs in `public/checkpoint.json` of this repository and is built into
the site. It is not published yet: until it is, the site runs but cannot verify anything.

If your clone has no such file and you got one from the publisher, put it there before the first start. After adding or
replacing it later, rebuild with `docker compose up -d --build`; without `--build` the old site keeps running.

## Settings

Write settings to the file `.env` in `deploy/`, one per line. Compose reads it on every command, so an update keeps them.
A variable typed in front of one command is forgotten by the next.

## Start without a node

```bash
git clone https://github.com/nightloom-dev/origo.git
cd origo/deploy
docker compose up -d
```

The first start builds the three images. The node is compiled from source with its proof matrices inside, so it takes a while;
later starts use the finished images. Every file downloaded for it is checked against a SHA-256 in `node.Dockerfile`.

The site is on `http://<this machine>/`, the app on `/app/`. If ports 80 or 443 are taken, choose others:

```bash
printf 'HTTP_PORT=8080\nHTTPS_PORT=8443\n' >> .env
docker compose up -d
```

## Start next to your own node

The machine needs Linux, Docker and Git; ports 80 and 443. The node must be built from the commit in `node.Dockerfile` or a
later one: the last release does not have `getSlotProof`. Its RPC must listen on the loopback address without a key, as
with `--rpc-listen 127.0.0.1:9601`.

```bash
git clone https://github.com/nightloom-dev/origo.git
cd origo/deploy
docker compose -f own-node.yml up -d
```

If the RPC of your node has another address, add it before you start, for example
`echo 'RELAY_NODE=http://127.0.0.1:1234' >> .env`. The relay listens on `127.0.0.1:8787` of the machine. For the
relay alone, behind a web server of your own, add `relay` to the command; that server has to pass `/v1/` and `/rpc` under
the address of the site and to set `X-Forwarded-For` to the address of the visitor.
Add `relay` to every later `up` command too, the update included: without it `site` starts as well and, with ports 80 and
443 taken by your web server, restarts again and again.

Both containers use the network of the machine, so `HTTP_PORT` does not apply here. Every command below takes
`-f own-node.yml` for this setup, and those about `node` do not apply.

## HTTPS

Point a domain at the machine and name it:

```bash
echo 'SITE_ADDRESS=relay.example.org' >> .env
docker compose up -d
```

Caddy gets a certificate from Let's Encrypt and renews it; ports 80 and 443 must be reachable from the internet. The
proxy is `Caddyfile`, a copy of which works in front of any other setup.

With `compose.yml`, give the domain an A record and no AAAA record. Its network is IPv4 only, so all visitors arriving over
IPv6 would look like one address and share one request limit.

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

Then ask the relay, on the machine itself:

```bash
curl http://localhost:8787/v1/tip
curl http://localhost/v1/tip    # the same answer through the site
```

It answers with the height and the hash of the last block. A new block comes about every 30 seconds, so the height grows.

The second line is for plain HTTP on port 80. With another `HTTP_PORT`, ask `http://localhost:<that port>/v1/tip`. With a
domain in `SITE_ADDRESS`, ask `https://<your domain>/v1/tip`, adding `:<port>` if you changed `HTTPS_PORT`.

The relay only reads. Anything else is refused before it reaches the node:

```bash
curl -i -H 'Content-Type: application/json' \
  -d '{"jsonrpc":"2.0","id":1,"method":"paranoid_walletSend","params":[]}' http://localhost:8787/rpc    # 403
```

## Record the answers for a site without a server

With the relay running and synced, from the root of the repository:

```bash
python3 deploy/record.py
```

It asks `http://localhost` and writes `public/recorded/`: the tip, the last 2916 headers and the coins of a few miner
addresses with their proofs, all of one block. Another relay or folder: `python3 deploy/record.py <address> <folder>`.
It sends `GET` requests only and prints the first block of the recording, for the publisher of the checkpoint.

## Limits

- 600 requests a minute from one IP address, then 429 with `Retry-After`.
- 16 slot proofs at the node and waiting for it, then 503 with `Retry-After`.
- A request body is at most 16 KiB; one slot proof request names at most 128 slots.

## What the owner of a relay sees

Every request carries the IP address of the visitor, and a lookup carries the Parano1d address or the slots looked up.
Whoever runs the machine could record them. This setup does not: the relay writes no address, IP or request to a log or to
disk, and Caddy has no access log and no log of proxy errors. A file dropped on the site is read in the browser. If you
add a log, a proxy or a CDN of your own in front, tell your visitors.

## Update and stop

```bash
git pull && docker compose up -d --build    # update
docker compose down                         # stop; the node data and the certificates stay in their volumes
```

Do not restart or recreate `node` with plain `docker` commands: the relay shares its network and has to follow it. Compose
takes care of that.

## When something is wrong

| What you see | What it means |
| --- | --- |
| `CPU UNSUPPORTED` in the log of `node`, which restarts again and again | The CPU lacks the instructions above, or the hypervisor hides them |
| `"p2p_connected_peers":0` for minutes | No way out to TCP 9600 or no DNS |
| 502 from the relay | The node is still starting, or has stopped; its log says why |
| `docker compose logs site` shows a certificate error | The domain does not point here, or ports 80 and 443 are closed |
| No answer on 8787 while `node` and `relay` run | The relay has lost the network of the node: `docker compose up -d --force-recreate` |

## The wallet of the node

The node creates a wallet in its volume on the first start. Nothing here uses it: it is empty, the node does not mine, and the
relay refuses every wallet method. Do not send coins to it.
