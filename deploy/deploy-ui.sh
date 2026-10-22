#!/usr/bin/env bash
# ============================================================================
# One-command build & deploy of custom Sinotrack-modernized Traccar Web UI
# Usage:
#   ./deploy/deploy-ui.sh
# Reads TRACCAR_SSH_HOST, TRACCAR_SSH_KEY, TRACCAR_REMOTE_DIR from .env or env.
# ============================================================================
set -euo pipefail

REPO_ROOT="$(cd "$(dirname "$0")/.." && pwd)"
if [ -f "$REPO_ROOT/deploy/.env" ]; then
  set -a
  # shellcheck disable=SC1091
  . "$REPO_ROOT/deploy/.env"
  set +a
elif [ -f "$REPO_ROOT/.env" ]; then
  set -a
  # shellcheck disable=SC1091
  . "$REPO_ROOT/.env"
  set +a
fi

SSH_HOST="${TRACCAR_SSH_HOST:?Set TRACCAR_SSH_HOST (e.g. root@<VPS_HOST>) in .env or environment}"
SSH_KEY="${TRACCAR_SSH_KEY:-$HOME/.ssh/id_ed25519}"
REMOTE_DIR="${TRACCAR_REMOTE_DIR:-/root/traccar}"
SSH_OPTS="-i $SSH_KEY -o BatchMode=yes"

echo "==> Running smoke tests, lint, and production build..."
cd "$REPO_ROOT"
npm run test:smoke
npm run lint
npm run build

echo "==> Syncing build/ -> $SSH_HOST:$REMOTE_DIR/web-custom/..."
rsync -azc --delete -e "ssh $SSH_OPTS" "$REPO_ROOT/build/" "$SSH_HOST:$REMOTE_DIR/web-custom/"

if [ -d "$REPO_ROOT/deploy/templates/notifications/en" ]; then
  echo "==> Syncing notification templates -> $SSH_HOST:$REMOTE_DIR/templates/notifications/en/..."
  rsync -azc -e "ssh $SSH_OPTS" "$REPO_ROOT/deploy/templates/notifications/en/"*.vm "$SSH_HOST:$REMOTE_DIR/templates/notifications/en/"
fi

echo "==> Activating custom UI on $SSH_HOST..."
ssh $SSH_OPTS "$SSH_HOST" "$REMOTE_DIR/toggle-web.sh custom"
echo "==> Done!"
