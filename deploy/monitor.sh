#!/usr/bin/env bash
# Watch the table and bring it back if it stops answering.
# DOCKER=1 bash deploy/monitor.sh   restart the container instead of systemd
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
PORT="${PORT:-8080}"
URL="${URL:-http://127.0.0.1:${PORT}/}"
INTERVAL="${INTERVAL:-30}"

if [[ -w /var/log/lantern-hall ]]; then
  LOG_DIR=/var/log/lantern-hall
else
  LOG_DIR="${LOG_DIR:-$ROOT/logs}"
  mkdir -p "$LOG_DIR"
fi
LOG="$LOG_DIR/monitor.log"

using_docker() {
  [[ "${DOCKER:-}" == "1" ]] && return 0
  command -v docker >/dev/null 2>&1 || return 1
  docker ps --format '{{.Names}}' 2>/dev/null | grep -qx 'lantern-hall'
}

restart() {
  echo "$(date -Is) down, restarting" >> "$LOG"
  if using_docker; then
    docker restart lantern-hall >> "$LOG" 2>&1 || true
  elif command -v systemctl >/dev/null 2>&1 && systemctl cat lantern-hall.service >/dev/null 2>&1; then
    systemctl restart lantern-hall.service >> "$LOG" 2>&1 || true
  else
    echo "$(date -Is) no service to restart" >> "$LOG"
  fi
}

echo "$(date -Is) watching $URL" >> "$LOG"
while true; do
  if ! curl -fsS --max-time 5 "$URL" >/dev/null 2>&1; then
    restart
  fi
  sleep "$INTERVAL"
done
