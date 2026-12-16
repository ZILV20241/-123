#!/usr/bin/env bash
set -euo pipefail

PROJECT=/srv/stone-radar
STAGE=${1:-/tmp/stone-radar-cloud}

sudo install -m 0644 "$STAGE/stone-radar.service" /etc/systemd/system/stone-radar.service

sudo cp /etc/caddy/Caddyfile "/etc/caddy/Caddyfile.before-stone-radar-$(date +%Y%m%d-%H%M%S)"
if ! grep -q "# BEGIN STONE RADAR" /etc/caddy/Caddyfile; then
  printf "\n" | sudo tee -a /etc/caddy/Caddyfile >/dev/null
  sudo tee -a /etc/caddy/Caddyfile < "$STAGE/radar.caddy" >/dev/null
else
  echo "Caddy marker already exists; keeping current radar block."
fi

sudo caddy validate --config /etc/caddy/Caddyfile
sudo systemctl daemon-reload
sudo systemctl enable --now stone-radar.service
sudo systemctl reload caddy

echo "Stone Radar cloud deployment completed."
