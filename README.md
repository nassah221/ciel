# Ciel

**Self-hosted vehicle telemetry, fuel analytics, and fleet control stack** built on Traccar 6.17.0, running in production for live H02 (`ST-906L`) and JT808 (`MiCODUS MV710G`) GPS hardware.

<p align="center">
  <img src="docs/screenshots/desktop-map-dark.png" alt="Ciel desktop live map and vehicle telemetry card" width="100%" />
</p>

## Why I Built This

Off-the-shelf GPS trackers ship with clunky vendor apps, undocumented firmware bugs, and unreliable cloud relays. Ciel replaces that with a self-hosted stack I own end to end: a React 19 + MapLibre GL PWA, a native Kotlin/Jetpack Compose Android app, four Python `systemd` daemons, and an idempotent Docker + Caddy VPS setup.

## Interface Highlights

| Live Telemetry & Studio Cutouts (Mobile PWA) | Garage, Fuel Well & Auto-Detected Stops |
| :---: | :---: |
| <img src="docs/screenshots/mobile-map-dark.png" alt="Ciel mobile live map with status card and headlight optics" width="320" /> | <img src="docs/screenshots/mobile-garage-dark.png" alt="Ciel mobile garage with fuel gauge and refuel detection" width="320" /> |

<p align="center">
  <img src="docs/screenshots/desktop-reports-dark.png" alt="Ciel daily driving snapshot and trip analytics" width="100%" />
</p>

## Architecture

```text
GPS Trackers (ST-906L / H02, MiCODUS MV710G / JT808 over TCP)
        │
        ▼
  Traccar 6.17.0 (Docker, H2 AUTO_SERVER)
        ├──► traccar-fuel-detector     At-the-pump stop detection (local OSM catalog + Overpass)
        ├──► traccar-fuel-scheduler    Scheduled immobilizer with driving/settle safety gates
        ├──► traccar-history-retention 60-day history & log pruning (preserves RCONF readback)
        └──► ciel-share-api            Ephemeral live-location share links (127.0.0.1:8083)
        │
        ▼
  Caddy Reverse Proxy (Auto-HTTPS, HSTS, Security Headers)
        ├──► React 19 + MapLibre GL PWA (src/)
        └──► Native Kotlin / Jetpack Compose Android App (android/)
```

## Engineering Highlights

- **Empirical Wire-Protocol & Firmware Debugging ([`docs/hardware-and-ops.md`](docs/hardware-and-ops.md)):** Packet-captured and resolved real tracker firmware quirks, including ST-906L `FBFFFBFF` flash-buffer livelocks, JT808 12-digit BCD `uniqueId` encoding, `0x8500` fuel-relay bitmask isolation, inverted `ACCSMS` command polarity, and sticky TCP socket recovery.
- **Single-Source-of-Truth Domain Specs (`specs/`):** Protocol bitmasks (`trackers.json`), alarm mappings (`alarms.json`), and vehicle profiles/lamp optics (`vehicles.json`) stay synced across web, Android, and Python services via `npm run check:specs`.
- **Safe Automation Daemons (`deploy/scripts/`):** Every background service ships with an offline deterministic self-test suite (`npm run test:backend`) covering cross-midnight immobilizer windows, driving/settle hold gates, JT808 vs. H02 relay isolation, and fuel stop detection.
- **Production Ops & Zero-Restart UI Deploys (`deploy/`):** Idempotent VPS provisioning (`bootstrap-vps.sh`), Caddy TLS + UFW/Fail2Ban hardening (`harden-vps.sh`), and zero-restart custom UI swaps with instant rollback (`toggle-web.sh stock | custom`).
- **Verification Discipline:** 1,190-check smoke suite (`test:smoke`), property tests (`test:props`), headless Chrome CDP geometry assertions across mobile/desktop + dark/light viewports (`test:geom`), and zero-warning ESLint.

## Try It Locally (No Hardware Required)

Ciel includes a stateful in-memory Traccar mock server and WebSocket simulator so you can run the full UI locally in seconds:

```bash
npm install
npm run dev:mock       # Opens on http://127.0.0.1:4177 with live mock telemetry
```

Other local QA commands:

```bash
npm run test:smoke     # 1,190 UI, token, protocol, and asset invariant checks
npm run test:backend   # Offline Python daemon self-tests (scheduler, retention, fuel detector, share API)
npm run test:props     # Property-based tests for fuel ledger & duration logic
npm run test:geom      # Headless Chrome CDP layout & geometry assertions
npm run lint           # ESLint (--max-warnings 0)
npm run build          # Production Vite + Workbox PWA build
```

## VPS Deployment & Provisioning (`deploy/`)

1. Copy `deploy/.env.example` to `deploy/.env` and set `TRACCAR_SSH_HOST`, `TRACCAR_ADMIN_PW`, `TRACCAR_PUSH_KEY`, and `TRACCAR_DOMAIN`.
2. **Bootstrap a new VPS:** open TCP `8082`, `5013`, and `5055` (`ufw-docker`), then run `./deploy/bootstrap-vps.sh`.
3. **Harden with Caddy HTTPS + UFW + Fail2Ban:** run `./deploy/harden-vps.sh`.
4. **Deploy UI updates:** `./deploy/deploy-ui.sh` (runs `test:smoke`, `lint`, `build`, `rsync`, and `toggle-web.sh custom` without restarting Traccar).
5. **Provision/re-assert DB rules:** `python3 /root/traccar/bootstrap-traccar-config.py` (idempotently creates JEXL attributes, saved commands, push rules, and preferences).
6. **Instant UI rollback on VPS:** `/root/traccar/toggle-web.sh stock | custom | status`.

## Non-Destructive Server Upgrade / Rollback

1. Stop Traccar before backing up `database.mv.db` (`AUTO_SERVER=TRUE`):
   ```bash
   ssh root@<VPS> 'cd /root/traccar && docker compose stop traccar && cp data/database.mv.db data/database.mv.db.bak-$(date +%Y%m%d-%H%M%S)'
   ```
2. Update the pinned image tag in `deploy/docker-compose.yml`, run `./deploy/bootstrap-vps.sh`, and verify `/api/server`, `bootstrap-traccar-config.py`, `ss -lntp | grep :5013`, and `systemctl is-active traccar-fuel-detector traccar-fuel-scheduler`.
3. Liquibase migrations are one-way; roll back both the image tag and the `.bak-*` database copy together.

## Repointing Trackers Without SMS

```bash
/root/tc-cmd.sh <device-id> "8040000 <NEW_VPS_IP> 5013"
/root/tc-cmd.sh <device-id> "RESTART"   # Required for sticky socket switch
```
