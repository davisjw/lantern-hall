#!/usr/bin/env bash
# Install Lantern Hall on Ubuntu: Node 22, a system user, systemd, and log rotation.
# Docker users can skip this and run: bash deploy/run.sh --docker
set -euo pipefail

if [[ "$(id -u)" -ne 0 ]]; then
  echo "Run as root: sudo bash deploy/install.sh" >&2
  exit 1
fi

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
APP_DIR=/opt/lantern-hall
LOG_DIR=/var/log/lantern-hall

export DEBIAN_FRONTEND=noninteractive
apt-get update
apt-get install -y ca-certificates curl logrotate

need_node=0
if ! command -v node >/dev/null 2>&1; then
  need_node=1
else
  major="$(node -p 'process.versions.node.split(".")[0]')"
  if [[ "$major" -lt 22 ]]; then
    need_node=1
  fi
fi
if [[ "$need_node" -eq 1 ]]; then
  curl -fsSL https://deb.nodesource.com/setup_22.x | bash -
  apt-get install -y nodejs
fi

if ! id lantern >/dev/null 2>&1; then
  useradd --system --home "$APP_DIR" --shell /usr/sbin/nologin lantern
fi

mkdir -p "$APP_DIR" "$LOG_DIR"
tar -C "$ROOT" \
  --exclude node_modules \
  --exclude .git \
  --exclude screenshots \
  --exclude artifacts \
  --exclude attachments \
  --exclude .vercel \
  --exclude logs \
  -cf - . | tar -C "$APP_DIR" -xf -
chown -R lantern:lantern "$APP_DIR" "$LOG_DIR"

sudo -u lantern bash -lc "cd '$APP_DIR' && npm ci && npm run build"

install -m 0644 "$APP_DIR/deploy/lantern-hall.service" /etc/systemd/system/lantern-hall.service
install -m 0644 "$APP_DIR/deploy/lantern-hall-monitor.service" /etc/systemd/system/lantern-hall-monitor.service
install -m 0644 "$APP_DIR/deploy/logrotate.conf" /etc/logrotate.d/lantern-hall
cat > /etc/cron.d/lantern-hall <<'EOF'
15 3 * * * root /opt/lantern-hall/deploy/rotate.sh >> /var/log/lantern-hall/rotate.log 2>&1
EOF
chmod 0644 /etc/cron.d/lantern-hall

systemctl daemon-reload
systemctl enable --now lantern-hall.service
systemctl enable --now lantern-hall-monitor.service
echo "Lantern Hall is installed. Open http://127.0.0.1:8080/"
