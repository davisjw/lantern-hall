#!/usr/bin/env bash
# Rotate Lantern Hall logs and cycle the process so it reopens them.
#   bash deploy/rotate.sh           rotate logs larger than 1 MiB, then restart
#   bash deploy/rotate.sh --force   rotate every log, then restart
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
FORCE=0
if [[ "${1:-}" == "--force" ]]; then
  FORCE=1
fi

if [[ -d /var/log/lantern-hall ]]; then
  LOG_DIR=/var/log/lantern-hall
else
  LOG_DIR="${LOG_DIR:-$ROOT/logs}"
  mkdir -p "$LOG_DIR"
fi

shopt -s nullglob
for file in "$LOG_DIR"/*.log; do
  size="$(stat -c%s "$file" 2>/dev/null || echo 0)"
  if [[ "$FORCE" -eq 1 || "$size" -gt 1048576 ]]; then
    stamp="$(date +%Y%m%d-%H%M%S)"
    cp "$file" "$file.$stamp"
    : > "$file"
    gzip -f "$file.$stamp" || true
  fi
done
find "$LOG_DIR" -name '*.log.*.gz' -mtime +14 -delete 2>/dev/null || true

using_docker() {
  [[ "${DOCKER:-}" == "1" ]] && return 0
  command -v docker >/dev/null 2>&1 || return 1
  docker ps --format '{{.Names}}' 2>/dev/null | grep -qx 'lantern-hall'
}

if using_docker; then
  docker restart lantern-hall
elif command -v systemctl >/dev/null 2>&1 && systemctl cat lantern-hall.service >/dev/null 2>&1; then
  systemctl restart lantern-hall.service
else
  echo "Logs rotated. No running service to cycle."
fi
