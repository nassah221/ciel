#!/usr/bin/env bash
# ============================================================================
# Zero-Hardcoded-IP HTTPS (Caddy) & VPS Security Hardening Script
# Usage:
#   ./deploy/harden-vps.sh
# Reads TRACCAR_SSH_HOST, TRACCAR_SSH_KEY, TRACCAR_REMOTE_DIR, and
# TRACCAR_DOMAIN from deploy/.env (or environment).
# ============================================================================
set -euo pipefail

REPO_ROOT="$(cd "$(dirname "$0")/.." && pwd)"
ENV_FILE="${1:-$REPO_ROOT/deploy/.env}"
if [ ! -f "$ENV_FILE" ] && [ -f "$REPO_ROOT/.env" ]; then
  ENV_FILE="$REPO_ROOT/.env"
fi
if [ ! -f "$ENV_FILE" ]; then
  echo "ERROR: Missing deploy/.env. Copy deploy/.env.example and set TRACCAR_SSH_HOST & TRACCAR_DOMAIN." >&2
  exit 1
fi

set -a
# shellcheck disable=SC1090
. "$ENV_FILE"
set +a

SSH_HOST="${TRACCAR_SSH_HOST:?Set TRACCAR_SSH_HOST (e.g. root@<VPS_HOST>) in deploy/.env}"
SSH_KEY="${TRACCAR_SSH_KEY:-$HOME/.ssh/id_ed25519}"
REMOTE_DIR="${TRACCAR_REMOTE_DIR:-/root/traccar}"
TRACCAR_DOMAIN="${TRACCAR_DOMAIN:?Set TRACCAR_DOMAIN (e.g. my-fleet-tag.duckdns.org) in deploy/.env before hardening}"
SSH_OPTS="-i $SSH_KEY -o BatchMode=yes"

echo "==> 1. Verifying DNS resolution for $TRACCAR_DOMAIN..."
if command -v getent >/dev/null 2>&1; then
  RESOLVED_IP="$(getent ahosts "$TRACCAR_DOMAIN" | awk 'NR==1{print $1}')"
else
  RESOLVED_IP="$(dig +short A "$TRACCAR_DOMAIN" | grep -E '^[0-9.]+$' | head -n 1 || true)"
fi
if [ -z "${RESOLVED_IP:-}" ]; then
  echo "ERROR: $TRACCAR_DOMAIN does not resolve to an A record yet. Point it to your VPS first." >&2
  exit 1
fi
echo "    $TRACCAR_DOMAIN -> $RESOLVED_IP"

echo "==> 2. Uploading Caddyfile, hardened docker-compose.yml, and .env..."
ssh $SSH_OPTS "$SSH_HOST" "mkdir -p $REMOTE_DIR/caddy-data $REMOTE_DIR/caddy-config"
scp $SSH_OPTS "$ENV_FILE" "$SSH_HOST:$REMOTE_DIR/.env"
ssh $SSH_OPTS "$SSH_HOST" "chmod 600 $REMOTE_DIR/.env"
scp $SSH_OPTS "$REPO_ROOT/deploy/Caddyfile" "$SSH_HOST:$REMOTE_DIR/Caddyfile"
scp $SSH_OPTS "$REPO_ROOT/deploy/docker-compose.yml" "$SSH_HOST:$REMOTE_DIR/docker-compose.yml"

echo "==> 3. Starting Traccar (127.0.0.1:8082 only) + Caddy automatic HTTPS..."
ssh $SSH_OPTS "$SSH_HOST" "cd $REMOTE_DIR && docker compose up -d"

echo "==> 4. Configuring UFW firewall, Fail2Ban, and unattended-upgrades..."
ssh $SSH_OPTS "$SSH_HOST" "bash -s" <<'REMOTE_EOF'
set -euo pipefail
export DEBIAN_FRONTEND=noninteractive

apt-get update -qq
apt-get install -y -qq ufw fail2ban unattended-upgrades

# Lock down SSH daemon safely (validate config before reload)
cat >/etc/ssh/sshd_config.d/99-hardening.conf <<'SSHD_EOF'
PasswordAuthentication no
KbdInteractiveAuthentication no
PermitRootLogin prohibit-password
PubkeyAuthentication yes
MaxAuthTries 4
SSHD_EOF
sshd -t
systemctl reload ssh || systemctl reload sshd

# Enable Fail2Ban SSH jail
systemctl enable --now fail2ban

# Enable automatic security updates
dpkg-reconfigure -f noninteractive unattended-upgrades || true

# Configure UFW: deny all incoming by default, close public 8082, keep HTTPS + tracker ports open
ufw --force default deny incoming
ufw --force default allow outgoing
ufw allow 22/tcp comment 'SSH'
ufw allow 80/tcp comment 'Caddy ACME HTTP'
ufw allow 443/tcp comment 'Caddy HTTPS'
ufw allow 443/udp comment 'Caddy HTTP/3'
ufw allow 5013/tcp comment 'ST-906L H02 Tracker'
ufw allow 5015/tcp comment 'MiCODUS Huabao JT808 Tracker'
ufw allow 5055/tcp comment 'OsmAnd GPS protocol'
ufw route allow proto tcp to any port 5013 comment 'ST-906L H02 Tracker (Docker)'
ufw route allow proto tcp to any port 5015 comment 'MiCODUS Huabao JT808 Tracker (Docker)'
ufw route allow proto tcp to any port 5055 comment 'OsmAnd GPS protocol (Docker)'
ufw delete allow 8082/tcp >/dev/null 2>&1 || true
ufw route delete allow proto tcp to any port 8082 >/dev/null 2>&1 || true
ufw --force enable
ufw status verbose
REMOTE_EOF

echo "==> 5. Waiting for Caddy TLS handshake on https://$TRACCAR_DOMAIN/api/server..."
for i in $(seq 1 30); do
  if curl -sf --max-time 5 "https://$TRACCAR_DOMAIN/api/server" >/dev/null 2>&1; then
    echo "    HTTPS verified (HTTP 200 OK)!"
    exit 0
  fi
  sleep 2
done

echo "WARNING: HTTPS check did not return 200 within 60s. Check 'docker logs caddy' on the VPS." >&2
exit 1
