#!/usr/bin/env bash
# ============================================================================
# Full VPS Bootstrap & Migration Script for Traccar + Sinotrack ST-906L Stack
# Provisions a brand-new Ubuntu VPS from zero to production in one command:
#   1. Uploads Docker Compose, Caddyfile, templates, data, scripts, & .env
#   2. Renders conf/traccar.xml from traccar.xml.example + TRACCAR_PUSH_KEY
#   3. Starts Traccar + Caddy containers & extracts stock web bundle backup (web-stock/)
#   4. Builds & deploys custom Sinotrack-modernized UI bundle (web-custom/)
#   5. Runs bootstrap-traccar-config.py to seed all JEXL attributes, commands, & prefs
#   6. Installs & starts systemd fuel & history-retention services
# ============================================================================
set -euo pipefail

REPO_ROOT="$(cd "$(dirname "$0")/.." && pwd)"
ENV_FILE="${1:-$REPO_ROOT/deploy/.env}"
if [ ! -f "$ENV_FILE" ] && [ -f "$REPO_ROOT/.env" ]; then
  ENV_FILE="$REPO_ROOT/.env"
fi
if [ ! -f "$ENV_FILE" ]; then
  echo "ERROR: Copy deploy/.env.example to deploy/.env and fill in your credentials first." >&2
  exit 1
fi

set -a
# shellcheck disable=SC1090
. "$ENV_FILE"
set +a

SSH_HOST="${TRACCAR_SSH_HOST:?Set TRACCAR_SSH_HOST in .env}"
SSH_KEY="${TRACCAR_SSH_KEY:-$HOME/.ssh/id_ed25519}"
REMOTE_DIR="${TRACCAR_REMOTE_DIR:-/root/traccar}"
TRACCAR_IMAGE="${TRACCAR_IMAGE:-traccar/traccar:6.17.0}"
SSH_OPTS="-i $SSH_KEY -o BatchMode=yes"

echo "==> 1. Preparing remote directories on $SSH_HOST:$REMOTE_DIR..."
ssh $SSH_OPTS "$SSH_HOST" "mkdir -p $REMOTE_DIR/{conf,data,logs,templates/notifications/en,web,web-stock,web-custom,caddy-data,caddy-config} && ([ -d $REMOTE_DIR/Caddyfile ] && rmdir $REMOTE_DIR/Caddyfile 2>/dev/null || true)"

echo "==> 2. Uploading .env, docker-compose.yml, Caddyfile, templates, data, and scripts..."
scp $SSH_OPTS "$ENV_FILE" "$SSH_HOST:$REMOTE_DIR/.env"
ssh $SSH_OPTS "$SSH_HOST" "chmod 600 $REMOTE_DIR/.env"
scp $SSH_OPTS "$REPO_ROOT/deploy/docker-compose.yml" "$SSH_HOST:$REMOTE_DIR/docker-compose.yml"
scp $SSH_OPTS "$REPO_ROOT/deploy/Caddyfile" "$SSH_HOST:$REMOTE_DIR/Caddyfile"
scp $SSH_OPTS "$REPO_ROOT/deploy/templates/notifications/en/"*.vm "$SSH_HOST:$REMOTE_DIR/templates/notifications/en/"
scp $SSH_OPTS "$REPO_ROOT/deploy/data/karachi-fuel-stations.json" "$SSH_HOST:$REMOTE_DIR/data/karachi-fuel-stations.json"
scp $SSH_OPTS "$REPO_ROOT/deploy/scripts/toggle-web.sh" "$SSH_HOST:$REMOTE_DIR/toggle-web.sh"
scp $SSH_OPTS "$REPO_ROOT/deploy/scripts/tc-cmd.sh" "$SSH_HOST:/root/tc-cmd.sh"
scp $SSH_OPTS "$REPO_ROOT/deploy/scripts/traccar-analyze.py" "$SSH_HOST:/root/traccar-analyze.py"
scp $SSH_OPTS "$REPO_ROOT/deploy/bootstrap-traccar-config.py" "$SSH_HOST:$REMOTE_DIR/bootstrap-traccar-config.py"
scp $SSH_OPTS "$REPO_ROOT/deploy/scripts/traccar-history-retention.py" "$SSH_HOST:/root/traccar-history-retention.py"
scp $SSH_OPTS "$REPO_ROOT/deploy/scripts/traccar-history-retention.service" "$SSH_HOST:/etc/systemd/system/traccar-history-retention.service"
scp $SSH_OPTS "$REPO_ROOT/deploy/scripts/traccar-history-retention.timer" "$SSH_HOST:/etc/systemd/system/traccar-history-retention.timer"
scp $SSH_OPTS "$REPO_ROOT/deploy/scripts/traccar-fuel-detector.py" "$SSH_HOST:/root/traccar-fuel-detector.py"
scp $SSH_OPTS "$REPO_ROOT/deploy/scripts/traccar-fuel-detector.service" "$SSH_HOST:/etc/systemd/system/traccar-fuel-detector.service"
scp $SSH_OPTS "$REPO_ROOT/deploy/scripts/traccar-fuel-scheduler.py" "$SSH_HOST:/root/traccar-fuel-scheduler.py"
scp $SSH_OPTS "$REPO_ROOT/deploy/scripts/traccar-fuel-scheduler.service" "$SSH_HOST:/etc/systemd/system/traccar-fuel-scheduler.service"

echo "==> 3. Rendering conf/traccar.xml with TRACCAR_PUSH_KEY..."
sed "s|\${TRACCAR_PUSH_KEY}|${TRACCAR_PUSH_KEY:-}|g" "$REPO_ROOT/deploy/traccar.xml.example" \
  | ssh $SSH_OPTS "$SSH_HOST" "cat > $REMOTE_DIR/conf/traccar.xml"

echo "==> 4. Extracting stock web UI (if needed) and starting Traccar + Caddy containers..."
ssh $SSH_OPTS "$SSH_HOST" "
  chmod +x $REMOTE_DIR/toggle-web.sh /root/tc-cmd.sh /root/traccar-analyze.py /root/traccar-history-retention.py /root/traccar-fuel-detector.py /root/traccar-fuel-scheduler.py
  if [ -z \"\$(ls -A $REMOTE_DIR/web-stock 2>/dev/null)\" ]; then
    docker pull $TRACCAR_IMAGE
    cid=\$(docker create $TRACCAR_IMAGE)
    docker cp \"\$cid:/opt/traccar/web/.\" $REMOTE_DIR/web-stock/
    docker rm \"\$cid\"
    rsync -a $REMOTE_DIR/web-stock/ $REMOTE_DIR/web/
  fi
  cd $REMOTE_DIR && docker compose up -d
"

echo "==> 5. Building and deploying custom Sinotrack-modernized Web UI..."
"$REPO_ROOT/deploy/deploy-ui.sh"

echo "==> 6. Waiting for Traccar REST API and running bootstrap-traccar-config.py..."
ssh $SSH_OPTS "$SSH_HOST" "
  for i in \$(seq 1 25); do
    if curl -sf http://127.0.0.1:8082/api/server >/dev/null 2>&1; then break; fi
    sleep 1
  done
  python3 $REMOTE_DIR/bootstrap-traccar-config.py
  systemctl disable --now sinotrack-tee.service >/dev/null 2>&1 || true
  systemctl daemon-reload
  systemctl enable --now traccar-history-retention.timer traccar-fuel-detector.service traccar-fuel-scheduler.service
"

echo "==> VPS bootstrap complete!"
