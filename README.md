# Ciel — Self-Hosted Vehicle Telemetry & Fleet Stack

Self-hosted fleet telemetry stack (Traccar 6.17.0 + H02/JT808 trackers + React/MapLibre PWA + native Kotlin/Compose Android app).

## Quick Commands

```bash
npm run dev:mock       # Local UI with stateful in-memory mock API (http://127.0.0.1:4177)
npm run test:smoke     # Fast UI, token, protocol, and asset invariant checks
npm run test:backend   # Offline Python daemon self-tests (scheduler, retention, fuel detector)
npm run lint           # ESLint (--max-warnings 0)
npm run build          # Production Vite + Workbox PWA build
```

## VPS Deployment & Provisioning (`deploy/`)

1. Copy `deploy/.env.example` to `deploy/.env` and set `TRACCAR_SSH_HOST`, `TRACCAR_ADMIN_PW`, `TRACCAR_PUSH_KEY`, `TRACCAR_DOMAIN`.
2. **Bootstrap a new VPS:** open TCP `8082`, `5013`, `5055` (`ufw-docker`), then run `./deploy/bootstrap-vps.sh`.
3. **Deploy UI updates:** `./deploy/deploy-ui.sh` (runs `test:smoke`, `lint`, `build`, `rsync`, and `toggle-web.sh custom` without restarting Traccar).
4. **Provision/re-assert DB rules:** `python3 /root/traccar/bootstrap-traccar-config.py` (idempotently creates JEXL attributes, saved commands, push rules, and preferences).
5. **Instant UI rollback on VPS:** `/root/traccar/toggle-web.sh stock | custom | status`.

## Non-Destructive Server Upgrade / Rollback

1. Stop Traccar before touching `database.mv.db` (`AUTO_SERVER=TRUE`):
   ```bash
   ssh root@<VPS> 'cd /root/traccar && docker compose stop traccar && cp data/database.mv.db data/database.mv.db.bak-$(date +%Y%m%d-%H%M%S)'
   ```
2. Update the pinned image tag in `deploy/docker-compose.yml`, run `./deploy/bootstrap-vps.sh`, then verify `/api/server`, `bootstrap-traccar-config.py`, `ss -lntp | grep :5013`, and `systemctl is-active traccar-fuel-detector traccar-fuel-scheduler`.
3. Note: Liquibase migrations are one-way; roll back both the image tag and the `.bak-*` database copy together.

## Repointing Trackers Without SMS

```bash
/root/tc-cmd.sh <device-id> "8040000 <NEW_VPS_IP> 5013"
/root/tc-cmd.sh <device-id> "RESTART"   # Required for sticky socket switch
```
