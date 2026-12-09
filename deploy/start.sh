#!/usr/bin/env bash
set -eu

node apps/demo-target/server.ts &
demo=$!
node apps/qa-worker/server.ts &
worker=$!
node node_modules/next/dist/bin/next start apps/web --hostname 0.0.0.0 --port "${PORT:-3000}" &
web=$!

cleanup() {
  kill "$web" "$worker" "$demo" 2>/dev/null || true
  wait "$web" "$worker" "$demo" 2>/dev/null || true
}
trap cleanup EXIT
trap 'exit 0' TERM INT
wait -n "$web" "$worker" "$demo"
