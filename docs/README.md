# Traccar + Sinotrack ST-906L Modernized Fleet Stack

Self-hosted, 100% reproducible **Traccar 6.17.0 + Sinotrack ST-906L (`*HQ` / `h02`)** stack with:

1. **Material 3 Expressive Web & Mobile UI** (Google Maps-style pure-`translateY` draggable bottom sheet, 100% configurable `Popup Info` grid with **Daily Distance**, live `Parked · <duration>` / `Driving · <duration>` badge + expandable timeline, 4-state dynamic map pins, 1Password/Android Autofill login, dedicated Account page).
2. **Bidirectional Sinotrack Cloud Tee (`sinotrack-tee.py`)** (dual-feeds Sinotrack's `45.112.204.246:8090` shard so both Traccar Manager and the official Sinotrack app stay live simultaneously, with a `2.5s` `R12` ACK watchdog that heals daily `03:00Z` half-open zombie sockets and relays Fuel Cut/Restore commands both ways).
3. **Zero-Hardcoded-Config Provisioning (`deploy/`)** (all hostnames, credentials, and push keys live in `deploy/.env`; 1-command VPS bootstrap via `./deploy/bootstrap-vps.sh` and idempotent REST API database provisioning via `deploy/bootstrap-traccar-config.py`).

---

## Repository Layout

| Path                                            | Description                                                                                                                                                                                 |
| ----------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/` & `public/`                              | Custom `traccar-web` React 19 + MUI + MapLibre frontend source                                                                                                                              |
| `src/common/components/SinotrackStatusCard.jsx` | Pure-`translateY` draggable bottom sheet, configurable `positionItems` 2-col grid, `Daily Distance`, `Parked/Driving` duration pill + expandable timeline, 1-tap `Cut Fuel / Restore` modal |
| `src/main/MainPage.jsx` & `MainToolbar.jsx`     | Auto-select primary vehicle on load, unified floating search pill with status-ringed vehicle avatar, floating Center-on-Car button                                                          |
| `src/main/DeviceRow.jsx`                        | Vehicle list rows with tonal squircle avatars, live voltage badge, and compact age                                                                                                          |
| `src/map/MapPositionMarkers.jsx`                | True 4-state dynamic map pins (Grey = Offline, Red = Fuel Cut, Green = Driving/ACC On, Blue = Parked)                                                                                       |
| `src/other/PositionPage.jsx`                    | Grouped Material 3 telemetry details page with Jazz PK `410-01` & `0xFBFFFBFF` bitfield decoder                                                                                             |
| `deploy/.env.example`                           | Template for all environment variables (`TRACCAR_SSH_HOST`, `TRACCAR_ADMIN_PW`, `TRACCAR_PUSH_KEY`, `SINOTRACK_HOST`)                                                                       |
| `deploy/traccar.xml.example`                    | Sanitized Traccar server config (`h02.ack=true`, `web.cacheControl=no-cache`, `coordinates.filter=true`, `coordinates.minError=25`)                                                         |
| `deploy/docker-compose.yml`                     | Portable relative-path Docker Compose stack (server image pinned to `traccar/traccar:6.17.0`)                                                                                               |
| `deploy/bootstrap-vps.sh`                       | **1-Command Full VPS Provisioner** (sets up a brand-new VPS from zero)                                                                                                                      |
| `deploy/bootstrap-traccar-config.py`            | **Idempotent REST API Database Provisioner** (creates all 9 JEXL Computed Attributes, 2 Saved Commands, 9 Push Notification rules, Server/User preferences, and Device permissions)         |
| `deploy/deploy-ui.sh`                           | **1-Command UI Builder & Deployer** (`npm run build` + `rsync` + `toggle-web.sh custom`)                                                                                                    |
| `deploy/scripts/sinotrack-tee.py`               | Bidirectional Traccar ↔ Sinotrack bridge with `2.5s` `R12` ACK watchdog                                                                                                                     |
| `deploy/scripts/tc-cmd.sh`                      | Send raw TCP commands (`RCONF`, `8040000`, `RESTART`) to any tracker over its data socket without SMS                                                                                       |
| `deploy/templates/notifications/en/`            | Custom Velocity push notification templates (`ignitionOn.vm`, `ignitionOff.vm`, `commandResult.vm`, `deviceOverspeed.vm`, `alarm.vm`, `geofenceEnter.vm`, `geofenceExit.vm`)                |
| `docs/context.md` & `docs/ux-plan.md`           | Full protocol forensics, ST-906L frame anatomy, JEXL rules, and UX architecture                                                                                                             |

---

## Quick Start: Deploying UI Changes

```bash
# 1. Configure deploy/.env once (copy from deploy/.env.example)
cp deploy/.env.example deploy/.env

# 2. Build and deploy custom UI to your VPS in one command (~12s, zero container restart)
./deploy/deploy-ui.sh
```

Then tap **Settings → Reload UI** inside the Traccar Manager app (or refresh your browser).

---

## Migrating to a New VPS (Zero-Downtime Runbook)

If you ever switch VPS providers or move to a new IP (`<NEW_VPS_IP>`):

### Step 1 — Bootstrap the New VPS in One Command

1. Point `TRACCAR_SSH_HOST=root@<NEW_VPS_IP>` in `deploy/.env`.
2. Ensure TCP ports **`8082`**, **`5013`**, and **`5055`** are open in the new VPS firewall (`ufw allow 8082,5013,5055/tcp` / `ufw-docker`).
3. Run:
   ```bash
   ./deploy/bootstrap-vps.sh
   ```
   _(Optional: if you want to carry over full historical tracks, copy `/root/traccar/data/database.mv.db` from the old VPS to the new VPS before starting the container; otherwise `bootstrap-traccar-config.py` recreates all computed attributes, saved commands, notification rules, and preferences automatically on a fresh DB.)_

### Step 2 — Repoint Trackers Over TCP (No SMS Needed!)

Before shutting down the old VPS, use `/root/tc-cmd.sh` on the **old** VPS to repoint each connected tracker over its active TCP data socket, followed by `RESTART` (because `8040000` updates NVRAM first and only switches sockets after `RESTART`):

```bash
# On the old VPS: repoint Device 1 (My Passo), Device 2 (GR-150), Device 6 (Member2 Passo)
/root/tc-cmd.sh 1 "8040000 <NEW_VPS_IP> 5013"
/root/tc-cmd.sh 1 "RESTART"

/root/tc-cmd.sh 2 "8040000 <NEW_VPS_IP> 5013"
/root/tc-cmd.sh 2 "RESTART"

/root/tc-cmd.sh 6 "8040000 <NEW_VPS_IP> 5013"
/root/tc-cmd.sh 6 "RESTART"
```

Within ~30 seconds, all trackers will connect to `<NEW_VPS_IP>:5013` and resume dual-feeding Sinotrack via the new VPS's `sinotrack-tee.service`.

---

## Non-Destructive Server Upgrade & Rollback

The server image is pinned to **`traccar/traccar:6.17.0`** in `deploy/docker-compose.yml` (frontend `traccar-web` is merged at the same `v6.17.0` tag — never `:latest`). All state lives on the host, so the container is disposable.

```bash
# 0. Stop the container BEFORE copying the H2 database (never copy a live AUTO_SERVER DB)
ssh root@<VPS> 'cd /root/traccar && docker compose stop traccar
  cp data/database.mv.db data/database.mv.db.bak-$(date +%Y%m%d-%H%M%S)
  cp conf/traccar.xml conf/traccar.xml.bak-$(date +%Y%m%d-%H%M%S)'

# 1. Bump the tag in deploy/docker-compose.yml, then roll it out
./deploy/bootstrap-vps.sh          # re-uploads compose, pulls "$TRACCAR_IMAGE", `compose up -d`

# 2. Verify after the container is healthy
curl -s http://<VPS>:8082/api/server | head -c 200          # expect "version":"6.17.0"
ssh root@<VPS> 'python3 /root/traccar/bootstrap-traccar-config.py'   # idempotent: re-asserts the 9 attributes / 9 push rules
ssh root@<VPS> 'ss -lntp | grep :5013'                      # h02 ingest port still bound
ssh root@<VPS> 'systemctl is-active sinotrack-tee'          # dual-feed bridge still running
```

Liquibase migrations are **one-way**: if a release misbehaves, downgrade the tag and restore the DB.

```bash
# Rollback
ssh root@<VPS> 'cd /root/traccar && docker compose stop traccar
  cp data/database.mv.db.bak-<STAMP> data/database.mv.db'
# set image: traccar/traccar:6.16.0 in deploy/docker-compose.yml, then
./deploy/bootstrap-vps.sh          # or: docker compose up -d on the host
```

---

## Instant UI Rollback (`toggle-web.sh`)

```bash
/root/traccar/toggle-web.sh stock    # Switch to 100% stock upstream Traccar UI
/root/traccar/toggle-web.sh custom   # Switch to custom Sinotrack-modernized UI
/root/traccar/toggle-web.sh status   # Check active UI mode
```
