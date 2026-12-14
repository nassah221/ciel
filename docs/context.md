# Durable Engineering Context — Sinotrack ST-906L + Traccar Self-Host

Date: 2026-10-17 · Host: `<VPS_HOST>` (DigitalOcean droplet, Ubuntu 24.04, Docker + Compose)

> Secrets are NEVER written here. Traccar admin password and the notificator push key
> live only in `/root/traccar/conf/traccar.xml` on the droplet. Use placeholders
> `<TRACCAR_ADMIN_PW>` and `<NOTIFICATOR_TRACCAR_KEY>` when discussing them.

## 1. System Architecture & Live Topology (`<VPS_HOST>`)

```
                        ┌─────────────────────────── droplet <VPS_HOST> ───────────────────────────┐
                        │                                                                             │
 ST-906L trackers ──────┤ :5013  h02 protocol (Sinotrack *HQ dialect)                                  │
 (3 vehicles)           │         └─ Traccar (Docker) ── tracker-server.log                            │
                        │                        │                                                    │
 Traccar Manager app ───┤ :8082  Web UI / REST API / Manager WebView                                   │
 (phones)               │                                                                             │
 OsmAnd client ─────────┤ :5055  osmand protocol (phone client, if ever reinstalled)                     │
                        │                                                                             │
                        │   sinotrack-tee.service  (/root/sinotrack-tee.py, systemd, bidirectional)    │
                        │     ├─ upstream: tail tracker-server.log → forward to Sinotrack S6          │
                        │     └─ downstream: Sinotrack app S20 commands → Traccar /api/commands/send   │
                        │                                                                             │
                        │   database: H2 → /root/traccar/data/database.mv.db                          │
                        └─────────────────────────────────────────────────────────────────────────────┘
                                        │
                                        ▼
                     Sinotrack Server 6 (246.sinotrack.com, 45.112.204.246:8090)
                     — keeps the vendor Sinotrack app working in parallel
```

### Port map

| Port | Protocol | Purpose |
|------|----------|---------|
| 5013 | h02 | ST-906L trackers (`*HQ` dialect) |
| 5055 | osmand | Traccar Client app (phone) |
| 8082 | http | Web UI, REST API, Traccar Manager WebView |

### Live vehicles

| Device name | Traccar id | IMEI / uniqueId |
|---|---|---|
| My Passo | 1 | 7000000001 |
| GR-150 | 2 | 7000000002 |
| Member2 Passo | 6 | 7000000006 |
| Member3 | 7 | 7000000007 |
| Member4 | 8 | 7000000008 |

### User accounts

| User | id | Devices |
|---|---|---|
| admin@traccar.local | 1 | all |
| hassan@traccar.local | 2 | My Passo (1) |
| member2@traccar.local | 3 | GR-150 (2), Member2 Passo (6) |
| member3@traccar.local | 4 | Member3 (7) |
| member4@traccar.local | 5 | Member4 (8) |

### `sinotrack-tee.service` (`/root/sinotrack-tee.py`)

Bidirectional bridge so the **vendor Sinotrack app keeps working** alongside Traccar:

- **Upstream (tee → Sinotrack Server 6):** tails `tracker-server.log` out-of-band, parses
  fresh frames (age ≤ 5 min) of types `V8 / V4 / V1 / SMS`, and forwards them to
  `45.112.204.246:8090` over TCP.
- **R12 ACK watchdog:** enforces a 2.5 s ACK timeout. Guards against the **03:00Z
  half-open zombie socket** problem — Sinotrack's server keeps a dead connection open
  and silently drops frames; the watchdog forces reconnect.
- **Downstream (Sinotrack app → Traccar):** listens for `S20` Fuel Cut / Restore
  commands from the app and relays them into Traccar's `/api/commands/send`
  (types `engineStop` / `engineResume`).

Logs: `journalctl -u sinotrack-tee -f`.

## 2. ST-906L (`*HQ`) Protocol Reference — empirically verified

### Frame anatomy

```
*HQ,<id>,V8,<HHMMSS>,<A|V>,<lat>,N,<lon>,E,<spd_kn>,<course>,<DDMMYY>,<status_hex>,<mcc>,<mnc>,<lac>,<cid>,<io5_sat>,<io6_rssi>,<io7_volt_x10>,<io8_batt_pct>#
```

- `A` = valid GPS fix, `V` = void. Speed in **knots**. Lat/lon in raw NMEA-style
  `ddmm.mmmm` format (Traccar's h02 codec handles conversion).
- `status_hex` is a **32-bit bitmask** sent as hex (see below).

### `io5`–`io8` telemetry mapping (V8 frames only)

| Field | Meaning | Traccar computed attr |
|---|---|---|
| io5 | satellite count | `sat` |
| io6 | GSM RSSI | `rssi` |
| io7 | external voltage × 10 | `power` |
| io8 | internal battery % | `batteryLevel` |

**`V4` frames carry NO `io5`–`io8`** — the trailing fields are absent. Computed
attributes must therefore use **null-safe ternary guards**, e.g.
`io7 ? (io7 / 10) : null` for `power`, `io8 ? io8 : null` for `batteryLevel`.
Unguarded expressions evaluate to garbage or blank the attribute on every V4 frame.

Computed attributes in use (JEXL, on `io*` + `status` positions):
`power`, `batteryLevel`, `charge`, `sat`, `rssi`, `Status` (decoded status word),
`Telemetry` (composite voltage/batt/sat/rssi string), and a shortened `address`
(geofence-friendly). All io-based ones guard `io7 ? ... : null` etc.

### `status` 32-bit hex bitmask cheat-sheet (verified on-device)

| status hex | decimal | Meaning |
|---|---|---|
| `FFFFFBFF` | 4294966271 | Live frame, ACC Off, Fuel Normal |
| `FFFFDFFF` | 4294959103 | Live frame, **ACC On** (bit 13 = 0) |
| `FBFFFBFF` | 4227857407 | **Blind-zone / flash-buffered frame** (bit 26 = 0, mask `0x04000000`) |
| `F7FFFBFF` | 4160748543 | **Fuel Cutoff relay engaged** (bit 27 = 0, mask `0x08000000` / 134217728) |

Convention: bits **cleared** (0) are the active/triggering state; set bits are "ok".
`bit N = 1 << (31-N)` when reading the hex left-to-right (bit 0 = MSB).

⚠️ **`FBFFFBFF` blind-zone frames are the livelock trap:** buffered frames sent with
this status cause a 32 s timeout / 60 s duplicate-retry livelock in Traccar's h02
decoder unless **`<entry key='h02.ack'>true</entry>`** is set in `traccar.xml`.
This is the single most important Traccar-side config for ST-906L.

### Fuel Cutoff & Restore (S20)

Data channel (`S20`):
- Cut: `*HQ,<id>,S20,<HHMMSS>,1,1#` → Traccar command type `engineStop`
- Restore: `*HQ,<id>,S20,<HHMMSS>,1,0#` → Traccar command type `engineResume`
- Tracker reply: `*HQ,<id>,V4,S20,OK,<HHMMSS>,...#`

Both `sinotrack-tee` (down-channel) and Traccar's own saved commands can issue these.

### Sinotrack shard map (`pro.sinotrack.com/Config.js`)

| Shard | DNS | IP |
|---|---|---|
| Server 6 (Pro.SinoTrack) | 246.sinotrack.com | 45.112.204.246:8090 |
| Server 5 | …242 | — |
| Server 4 | …245 | — |
| Server 3 | …217 | — |
| Server 2 | …101 | — |
| Server 1 | www.sinotrack.com | …218 |

`isReplayFilterStaticPos: true` in Config.js — Sinotrack suppresses
stationary-position replay frames; mirrored behavior in tee = only forward
fresh (≤ 5 min) non-duplicate frames.

## 3. Do's and Don'ts Checklist

### Traccar config
- ✅ **DO** set `<entry key='h02.ack'>true</entry>` in `/root/traccar/conf/traccar.xml`.
  Without it, `FBFFFBFF` blind-zone frames livelock (32 s timeout / 60 s dup retry).
- ✅ **DO** back up `/root/traccar/data/database.mv.db` **before** any
  `docker compose pull` / image upgrade (H2 file DB; the container writes it directly).
- ❌ **DON'T** install the Traccar **Client** app on a phone that also uses Manager —
  device-id collision caused a past bug. Manager-only (osmand port 5055 unused now).
- ✅ **DO** map config as **file-level** bind mounts in `docker-compose.yml`
  (`- ./conf/traccar.xml:/opt/traccar/conf/traccar.xml`), not directory-level —
  dir-level mounts shadow the whole conf dir and hide defaults.
- ✅ **DO** reload Velocity email templates by restarting the container (templates
  are read at startup; a bind-mounted file edit alone won't hot-reload).

### Device linking / onboarding
- ✅ **DO** run `python3 /root/traccar/bootstrap-traccar-config.py` (from `deploy/bootstrap-traccar-config.py`) when linking a new device or provisioning a server: idempotently links every device to `admin`, the **8 computed attributes**, and the **2 saved commands** (`engineStop` / `engineResume`).
- ❌ **DON'T** manually re-create computed attributes per device — attributes are global and linked via `/api/permissions` by `bootstrap-traccar-config.py`.

### Tracker SMS / config channel (ST-906L)
- ✅ **DO** use **international sender format `U1`** (`923xxxxxxxxxx`) for SMS
  commands from Pakistan numbers — local `03xx` format silently fails.
- ⚠️ **The no-arg command grammar trap:** a bare command keyword with no value
  (e.g. sending `STATUS#`-style no-arg frames) can wedge the tracker's command
  parser; recovery = send `D101#` (restore defaults) then re-apply settings.
  Prefer always sending full `parameter,value` form.
- ⚠️ **`8040000` (server IP/port set) uses STICKY TCP sockets:** after changing,
  the tracker keeps the OLD connection until **`RESTART`** is issued — don't
  diagnose "didn't take" without sending `RESTART#` first.
- ✅ **DO** keep `TIME1` (`805`, tracking interval) vs `TIME2` (`809`, e.g.
  parking/heartbeat interval) straight. Verified on this firmware: `8870000` =
  ACCSMS **OFF**, `8860000` = **ON** — the published table is inverted for this
  build; trust read-back (`RCONF`) not the docs.
- ✅ **DO** verify applied settings with `RCONF` read-back after any `80xx` write.

### Firewall (Docker + UFW)
- ❌ **DON'T** trust plain `ufw allow` for container ports: Docker writes its own
  iptables rules and **bypasses UFW**. Use the `ufw-docker` helper
  (`ufw-docker allow <container>/<port>`) so container-port rules actually register.

### Secrets
- ❌ **DON'T** ever write the Traccar admin password or FCM/push keys into docs,
  scripts, or git. They live in `/root/traccar/conf/traccar.xml`
  (placeholders: `<TRACCAR_ADMIN_PW>`, `<NOTIFICATOR_TRACCAR_KEY>`).

## 4. Frontend UX Modernization & Server Config Additions (Live)
Full design spec: **`ux-plan.md`** (in `docs/ux-plan.md`).

### Key Server `traccar.xml` Entries (`deploy/traccar.xml.example`)
- `<entry key="h02.ack">true</entry>` — sends `*HQ,<id>,R12,<HHMMSS>#` ACK on `V8`/`V4` frames so buffered (`FBFFFBFF`) frames drain without 32s disconnect loops.
- `<entry key="web.cacheControl">no-cache</entry>` — stops Jetty from serving `Cache-Control: max-age=3600,public` on `/`, so Android WebView (`Traccar Manager`) always loads the latest `index.html` without clearing app data.
- `<entry key="coordinates.filter">true</entry>` + `<entry key="coordinates.minError">25</entry>` — filters out `< 25 m` stationary GPS coordinate jitter in `DistanceHandler.java` so parked heartbeats do not inflate `totalDistance` (`odometer`) or daily summaries.
- `<entry key="geocoder.format">%f</entry>` + `<entry key="geocoder.reuseDistance">0</entry>` — concise street/neighborhood address formatting with step-to-step reuse disabled (`geocoder.cacheSize=10000` + `coordinates.filter` handles stationary caching without step-to-step address creeping).

### Key Frontend Components (`src/`)
- **`src/common/components/SinotrackStatusCard.jsx`:**
  - **Whole-Sheet 3-Detent Draggable Surface (`Mini Peek` ↔ `Default 4-Cell` ↔ `Full Configured`):** Attaches pointer/touch drag listeners to the entire `<Card>` surface with a `6px` vertical drag-slop threshold and `onClickCapture` click suppression. Locks the sheet bottom to the navbar (`translateY = 0`) and scrubs `extraWrapRef` (`Half ↔ Full` with `bodyWrapRef` kept at `height: 'auto'` so the bottom action row never moves) or `bodyWrapRef` (`Half ↔ Collapsed`) 1:1 via DOM refs at 120fps.
  - **Unified Instrument Well & Container-Relative Fluid Typography (`cqi`):** Single recessed telemetry container (`#161F2E` dark / `#F3F6FA` light) with flush right-aligned badges (`→ E` compass, `Healthy`/`Charging`/`Weak`/`Alt Low`/`Power Cut`, `Relay OK`/`Fuel Cut`, drive time) and calculated subtitles (`Top today`, resting battery `%` estimate, backup battery `%`, `Last trip`).
- **`src/reports/CombinedReportPage.jsx` & `src/common/util/commandAuditLog.js`:**
  - **Unified 4-Tab Reports Hub (`Trips`, `Daily & Chart`, `Stops`, `Events`):** Replaces `Columns` / `Groups` / `SHOW` with 1-tap Vehicle & Period pills (`Today`, `Yesterday`, `7 Days`, `Month`, `Custom`), an always-on 4-cell Summary Well, and a sliding segmented tab bar.
  - **Animated Inline Sub-containers:** Tapping any Trip, Stop, or Event card smoothly unfolds an inline Map sub-container inside that card showing the `4px` speed-colored road route + directional arrows (`<MapRoutePath>` + `<MapRoutePoints>`).
  - **End-to-End Command & Reply Audit Trail (`Events` tab):** Records dispatched commands with live telemetry snapshots and pairs them via `SocketController.jsx` (`attachCommandReply` / `attachCommandPositionConfirmation`) when `commandResult` or ST-906L fuel-cut relay status bit 27 confirms execution.
- **`src/settings/DevicePage.jsx` & `src/main/MainMap.jsx`:** Visual 4×3 **Vehicle Icon & Map Pin** picker grid (`Car`, `Sedan`, `EV / Sport`, `SUV / Van`, `Truck`, `Motorcycle`, `Scooter`, `Bicycle`, `Bus`, `Camper`, `Person`, `Pin`), cleaned-up right map rail (removed `MapCurrentLocation` and `MapGeocoder`), and follow-by-default / pan-to-unstick Location Pin FAB (`PlaceRoundedIcon`).
## 5. 100% Reproducible VPS Provisioning (`deploy/`)
- `deploy/.env.example`: All environment variables (`TRACCAR_SSH_HOST`, `TRACCAR_ADMIN_PW`, `TRACCAR_PUSH_KEY`, `SINOTRACK_HOST`).
- `deploy/bootstrap-vps.sh`: 1-command full VPS setup from zero.
- `deploy/bootstrap-traccar-config.py`: Idempotent REST API provisioner that seeds all 9 JEXL Computed Attributes, 2 Saved Commands (`Cut Fuel` / `Restore Fuel`), 7 Push Notification rules, Server/User preferences, and Device/User permissions.
- `deploy/deploy-ui.sh`: 1-command UI builder and rsync deployer.
