#!/usr/bin/env bash
set -euo pipefail
TRACCAR_DIR="${TRACCAR_REMOTE_DIR:-/root/traccar}"
MODE="${1:-status}"
case "$MODE" in
  stock)
    rsync -ac --delete "$TRACCAR_DIR/web-stock/" "$TRACCAR_DIR/web/"
    echo "Switched $TRACCAR_DIR/web -> STOCK upstream UI (instant, no restart needed)"
    ;;
  custom)
    rsync -ac --delete "$TRACCAR_DIR/web-custom/" "$TRACCAR_DIR/web/"
    echo "Switched $TRACCAR_DIR/web -> CUSTOM Sinotrack-modernized UI (instant, no restart needed)"
    ;;
  status)
    if diff -rq "$TRACCAR_DIR/web" "$TRACCAR_DIR/web-stock" >/dev/null 2>&1; then
      echo "Current UI: STOCK"
    else
      echo "Current UI: CUSTOM"
    fi
    ;;
  *)
    echo "Usage: $0 {stock|custom|status}"
    exit 1
    ;;
esac
