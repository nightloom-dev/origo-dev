#!/bin/sh
# Runs the node and starts it again when it stops on its own.
#
# Docker could restart the container instead, but a restarted container gets a new network namespace, and the relay would
# stay in the old one: running, and out of reach.
set -eu

parano1d --check-hardware

stopping=
stop() {
  stopping=1
  # SIGINT is the only signal on which the node closes its database.
  kill -INT "$node" 2>/dev/null || true
}
trap stop INT TERM

while [ -z "$stopping" ]; do
  parano1d "$@" &
  node=$!
  wait "$node" || true
  [ -z "$stopping" ] || break
  echo "run-node: the node has stopped, starting it again in 5 seconds" >&2
  sleep 5
done
# The signal has ended the first `wait`, not the node.
wait "$node" || true
