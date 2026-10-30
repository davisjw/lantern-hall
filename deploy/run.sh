#!/usr/bin/env bash
# Start Lantern Hall.
#   bash deploy/run.sh            foreground, this checkout, port 8080
#   bash deploy/run.sh --docker   build and start the container
#   sudo bash deploy/run.sh --service   systemd unit from install.sh
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"
MODE="${1:-}"

if [[ "$MODE" == "--docker" ]]; then
  docker compose up -d --build
  docker compose ps
  exit 0
fi

if [[ "$MODE" == "--service" ]]; then
  systemctl start lantern-hall.service
  systemctl --no-pager --full status lantern-hall.service
  exit 0
fi

if [[ ! -x ./node_modules/.bin/vite ]]; then
  npm ci
  npm run build
fi

export HOST="${HOST:-0.0.0.0}"
export PORT="${PORT:-8080}"
exec node scripts/with-app-env.mjs ./node_modules/.bin/vite preview --host "$HOST" --port "$PORT" --strictPort
