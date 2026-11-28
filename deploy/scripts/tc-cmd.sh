#!/bin/sh
# Send an h02 command to a Traccar device over its own data connection and show
# the device's reply. No SMS involved.
#
# usage:  TRACCAR_ADMIN_PW='...' tc-cmd.sh <deviceId> "<command text>"
# e.g.    TRACCAR_ADMIN_PW='...' tc-cmd.sh 1 "RCONF"          # non-mutating read
#
# Device ids: 1 = My Passo (7026244993), 2 = Brother Car (7026237392)
#
# NOTE: long replies (RCONF) arrive SPLIT across several log lines. Collecting
# only `tail -1` silently drops fields (TIME1/TIME2/TIME ZONE live late in the
# string), so we concatenate every new reply fragment instead.
set -e
if [ -f "${TRACCAR_ENV_FILE:-/root/traccar/.env}" ]; then
  set -a
  # shellcheck disable=SC1090
  . "${TRACCAR_ENV_FILE:-/root/traccar/.env}"
  set +a
fi

DEV="${1:?usage: tc-cmd.sh <deviceId> \"<command text>\"}"
CMD="${2:?usage: tc-cmd.sh <deviceId> \"<command text>\"}"
: "${TRACCAR_ADMIN_PW:?set TRACCAR_ADMIN_PW env var or in /root/traccar/.env}"
TRACCAR_URL="${TRACCAR_URL:-http://127.0.0.1:8082}"
TRACCAR_ADMIN_EMAIL="${TRACCAR_ADMIN_EMAIL:-admin@traccar.local}"
LOG="${TRACCAR_LOG_PATH:-/root/traccar/logs/tracker-server.log}"
MATCH='h02 < .*SMS,'

CJ=$(mktemp)
REPLY_FILE=$(mktemp)
trap 'rm -f "$CJ" "$REPLY_FILE"' EXIT
curl -s -c "$CJ" -X POST --data-urlencode "email=$TRACCAR_ADMIN_EMAIL" --data-urlencode "password=$TRACCAR_ADMIN_PW" \
     "$TRACCAR_URL/api/session" >/dev/null

BEFORE=$(grep -cE "$MATCH" "$LOG" || true)
printf 'sending to device %s: %s\n' "$DEV" "$CMD"
PAYLOAD=$(python3 -c 'import json,sys; print(json.dumps({"deviceId": int(sys.argv[1]), "type": "custom", "attributes": {"data": sys.argv[2]}}))' "$DEV" "$CMD")
curl -s -b "$CJ" -X POST -H 'Content-Type: application/json' \
     -d "$PAYLOAD" \
     -o "$REPLY_FILE" -w '  api HTTP %{http_code}\n' \
     "$TRACCAR_URL/api/commands/send"

i=0
while [ "$i" -lt 15 ]; do
  sleep 1
  AFTER=$(grep -cE "$MATCH" "$LOG" || true)
  if [ "$AFTER" -gt "$BEFORE" ]; then
    # A long reply (RCONF) arrives as several fragments/log lines. Wait for the
    # rest to land before collecting, or we capture only the head and silently
    # lose TIME1/TIME2/TIME ZONE.
    sleep 3
    REPLY=$(grep -E "$MATCH" "$LOG" | tail -n +$((BEFORE + 1)) | sed 's/.*\] //' | tr -d '\n')
    echo "  device replied: $REPLY"
    exit 0
  fi
  i=$((i + 1))
done
echo "  no device reply within 15s (device offline or asleep)"
