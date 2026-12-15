# ST-906L Hardware Protocol, Notifications & Tenant Isolation

## 1. Live `RCONF` Hydration & Hardware Command Center (`src/common/components/TrackerCommandPanel.jsx`)

- **Settings Navigation Order (`PageLayout.jsx`, `SettingsMenu.jsx`):**
  - Top Settings Submenu Pill Bar & Settings Drawer order: `Preferences` → **`Tracker Control`** (`/settings/tracker-control`) → **`Notifications`** (`/settings/notifications`) → `Vehicles` → `Account`.
  - `Tracker Control` renders **only** hardware controls (`initialSection="commands"`); `Notifications` renders **only** App Push Notifications + Speed Limit Alert (`initialSection="notifications"`).
- **Direct `RCONF` Parsing:**
  - Hydrates live state from the latest `RCONF` `commandResult` in `/api/reports/events` (and `position.attributes.result` / `localStorage`):
    - **Hardware Switches:** `POWER ALARM` (`011<pw>` / `010<pw>`), `SHAKE ALARM` (`181<pw>T10` / `180<pw>`), `GEO FENCE` (`211<pw>` / `210<pw>`), `SLEEP` (`SLEEP<pw> 5` / `SLEEP<pw> 0`), `ACCSMS` (`886<pw>` / `887<pw>`), `ACCCALL` (`888<pw>` / `889<pw>`).
    - **Cadence (`TIME1` & `TIME2`):** `805<pw> <sec>` (Driving ACC ON) and `809<pw> <sec>` (Parked ACC OFF; never send `0`).
    - **Phone Slots (`U1`, `U2`, `U3`):** Pre-filled and sent **verbatim as entered** (`<slot><pw> <phone>`, cleared via `D10<slot>#`)—**never** auto-convert `03xx` to `923xx`.
    - **Separated Bottom Cards:** Standalone cards for **`Tracker Timezone`** (`<Select>` dropdown sending `896<pw><tz>`, e.g. `E00` UTC or `E05` PKT), **`System & Network`** (`PIN`, `GPRS Mode 710<pw>`, `Reboot RESTART`), and **`Custom Command`**.
- **Hardware-to-Notification Dependency Greying (`rconfRequirement`):**
  - `Car Battery Disconnected` requires `POWER ALARM: ON`; `Vibration / Shock` requires `SHAKE ALARM: ON`.
  - When the tracker's hardware sensor is `OFF` in `RCONF`, the corresponding notification row in `/settings/notifications` automatically dims (`opacity: 0.5`), disables its switch, and displays an amber **`HARDWARE OFF`** badge.
- **Note on Incoming Carrier SMS / USSD:**
  - Verified empirically via raw TCP packet capture on `<VPS_HOST>:5013`: `ST-906L/4G` firmware parses incoming SMS messages locally on the modem and silently drops non-command texts (such as carrier OTPs) without forwarding them over TCP, and has no USSD (`*111#`) command.

## 2. Traccar 6.16 JEXL Computed Attributes & Velocity Templates (`deploy/bootstrap-traccar-config.py`)

- **Strict JEXL Sandbox Rules:**
  - Traccar 6.16 disables `new(...)` constructors in JEXL (`new("java.lang.Double", ...)` throws `JexlException$Method`). Always use native arithmetic (`io7 ? io7 / 10.0 : null`).
  - JEXL runs with `strict(true)`: referencing an undefined attribute like `alarm` on normal `V8` frames throws `JexlException$Variable: undefined variable alarm`. Because `ComputedAttributesHandler.java` only overwrites an attribute when the JEXL expression returns non-`null`, the `alarm` computed attribute must only evaluate `status`, `io7`, `io8`, and `ignition` (`((status ? ((status & 524288) != 0) : false) || (io7 ? (io7 * 1) < 50 : false)) ? 'powerCut' : ...`), returning `null` otherwise so hardware-decoded alarms are preserved.
- **Clean Push Notification Templates (`deploy/templates/notifications/en/*.vm`):**
  - `ignitionOn.vm`, `ignitionOff.vm`, `commandResult.vm`, `deviceOverspeed.vm`, and `alarm.vm` put Street Address + Time + Voltage (`14.0V`) first and strip raw `0xFFFFDBFF` status hex bitmasks.

## 3. Strict Multi-Tenant Isolation & Per-Device Notification Permissions

- **Tenant Separation (`deploy/bootstrap-traccar-config.py`):**
  - `admin@traccar.local` (`id=1`): server administrator.
  - `hassan@traccar.local` (`id=2`, `administrator: false`): linked **only** to `My Passo` (`id=1`).
  - `member2@traccar.local` (`id=3`, `administrator: false`): linked **only** to `GR-150` (`id=2`) and `Member2 Passo` (`id=6`). Migrated in place from `legacy-member@traccar.local` (same `id`, same password hash, same permissions).
  - `member3@traccar.local` (`id=4`, `administrator: false`, `deviceLimit: 0`): linked **only** to `Member3` (`id=7`, `7000000007`).
  - `member4@traccar.local` (`id=5`, `administrator: false`, `deviceLimit: 0`): linked **only** to `Member4` (`id=8`, `7000000008`).
  - `member5@traccar.local` (`id=8`, `administrator: false`, `deviceLimit: 0`): linked **only** to `Alto` (`id=9`, `019100000001` — 12-digit even-length BCD so Traccar's `Jt808ProtocolDecoder.encodeId` encodes BCD instead of 6-byte binary IMEI; `model: "MV710G"`, `decoder.timezone: "UTC"`, `trackerProtocol: "jt808"`, `trackerModel: "mv710g"`, `vehicleModel: "suzuki-alto-2012-silver"`). Fuel relay control uses Traccar `outputControl` (`0x8500`, `attributes: { index: 1 }` cut / `index: 0` restore) rather than `engineStop`/`engineResume` (`0x8105` `0xf0`/`0xf1`, which `MV710G_ED_V3` ignores).
  - Top-level non-admin vehicle owners receive `userLimit: 5` so they can create and manage up to 5 shared driver accounts themselves; created shared drivers remain strictly at `userLimit: 0, deviceLimit: 0`.
  - Never run a loop in `bootstrap-traccar-config.py` that links all users to all devices or grants admin to tenant accounts.
- **Non-Admin Notification Toggling:**
  - Notification rules are seeded with `always: false` and linked to users (`tc_user_notification`) and devices (`tc_device_notification`).
  - Non-admin users toggle notifications per vehicle via `POST /api/permissions` and `DELETE /api/permissions` (`{ deviceId: activeDeviceId, notificationId }`) without needing administrator privileges or affecting other tenants' vehicles.
- **Server Geofences & 1-Tap Park Watch (`geofenceEnter` / `geofenceExit`):**
  - `deploy/bootstrap-traccar-config.py` seeds `geofenceEnter` and `geofenceExit` (`always: false`, `notificators: "web,traccar"`) alongside the 7 core alert rules, with plain-text Velocity templates (`deploy/templates/notifications/en/geofenceEnter.vm` and `geofenceExit.vm`).
  - Every Saved Zone and temporary `Park Watch` (`attributes.kind = "parkWatch"`, `CIRCLE (lat lon, 100)`) links explicitly to its target vehicle(s) in `tc_device_geofence` via `/api/permissions`, and `armParkWatch` ensures `geofenceExit` is linked so push alerts fire even when the app is closed.
  - Initial parked-heartbeat `geofenceEnter` events on temporary `Park Watch` rings are suppressed in `SocketController.jsx` and `EventsDrawer.jsx` so arming a guard while parked never triggers false arrival noise; ST-906L firmware switch `211/210` (`GEO FENCE` in `RCONF`) remains an independent SIM-SMS hardware toggle in Tracker Control.

## 4. Scheduled Fuel Cutoff (Auto-Immobilizer)

- **Runtime (`deploy/scripts/traccar-fuel-scheduler.py`, Python 3.12 stdlib only):** long-lived poller that connects **only** to our local Traccar (`TRACCAR_URL`, default `http://127.0.0.1:8082`) as `TRACCAR_ADMIN_EMAIL` / `TRACCAR_ADMIN_PW`. Every `POLL_SEC = 20`s it calls `GET /api/devices?all=true` + `GET /api/positions` and drives the relay through Traccar's own `POST /api/commands/send` (`engineStop` / `engineResume` for `h02` devices; `outputControl` with `attributes: { index: 1 | 0 }` for MiCODUS `jt808` devices). It never writes to the tracker or the vendor cloud directly.
- **Schedule store — `device.attributes.fuelSchedule` (written by the UI, read back via `PUT /api/devices/:id`):**
  ```json
  {
    "enabled": true,
    "cutTime": "00:00",
    "restoreTime": "06:00",
    "days": [0, 1, 2, 3, 4, 5, 6],
    "waitForAccOff": true,
    "state": "idle",
    "lastCutWindow": "",
    "lastRestoreWindow": "",
    "lastActionAt": ""
  }
  ```
  - `days` uses JS `Date.getDay()` numbering (`0` = Sunday … `6` = Saturday); default is every day.
  - `cutTime` / `restoreTime` are 24h `"HH:MM"` in `device.attributes.timezone` (fallback `Asia/Karachi`).
  - `state` ∈ `idle` | `armed_waiting_acc_off` | `cut_active` | `restored`. `lastCutWindow` / `lastRestoreWindow` are idempotency keys `"<window_date>_<cutTime>"` so each night is acted on exactly once.
- **Window math (`evaluate_window`):** both **same-day** (`00:00`→`06:00`, `01:00`→`05:30`) and **cross-midnight** (`23:00`→`06:00`) windows resolve to `(in_cut_window, window_active, window_key)`. `window_date` is the _night the window belongs to_ — for `23:00`→`06:00`, anything before `06:00` maps back to the previous calendar day, so the weekday is judged on the night that started it, not on the morning.
- **Safety gates before any fuel cut:**
  - `device.status == "online"` and a valid position are required — a device we cannot see is never immobilized.
  - Already-immobilized (`blocked === true`, `(status & 1024) != 0` on `jt808`/`huabao`/`gt06`, or `(status & 134217728) == 0` on `h02`) → the window is adopted (`lastCutWindow` set, `state = cut_active`), no command is re-sent.
  - `waitForAccOff` (default `true`): while `ignition` is true or `speed > 0.5` kn the device is held in `armed_waiting_acc_off`. Once ACC goes off, a **120s** settle cooldown must elapse _only if a drive was actually observed_ in this run; a car already parked when `cutTime` arrives is cut immediately. Setting `waitForAccOff: false` cuts regardless of motion.
- **Manual override wins:** once `lastCutWindow == window_key`, the scheduler will not re-cut for the rest of that window — a user tapping **Restore Fuel** during the night stays restored.
- **Morning restore:** when the window closes (`not in_cut_window`), a device whose `lastCutWindow == window_key` and `lastRestoreWindow != window_key` gets the protocol-appropriate restore command (`engineResume` on `h02`, `outputControl` `index: 0` on MiCODUS `jt808`) and `state = restored`; any other non-terminal state falls back to `idle`. A disabled schedule or a non-scheduled weekday also runs the restore path, so fuel is never left cut overnight.
- **Self-test:** `python3 deploy/scripts/traccar-fuel-scheduler.py --self-test` runs 53 assertions over window math, weekday mapping, the ACC-off hold/cooldown, immediate cut while parked, manual-override protection, the `06:00` restore, and MiCODUS `jt808` bitmask + `outputControl` mapping — no network touched. (Main's acceptance gate.)
- **Deploy / run:**
  ```sh
  scp deploy/scripts/traccar-fuel-scheduler.py    root@<host>:/root/traccar-fuel-scheduler.py
  scp deploy/scripts/traccar-fuel-scheduler.service root@<host>:/etc/systemd/system/traccar-fuel-scheduler.service
  ssh root@<host> 'chmod +x /root/traccar-fuel-scheduler.py && systemctl daemon-reload && systemctl enable --now traccar-fuel-scheduler'
  ```
  `EnvironmentFile=-/root/traccar/.env`, `Restart=always`, `RestartSec=5`. Logs: `journalctl -u traccar-fuel-scheduler -f`.

## 5. 60-Day Tracker History Retention (`deploy/scripts/traccar-history-retention.py`)

- **Why a dedicated retention job is required:** Traccar 6.x removed `database.historyDays` from `Keys.java` (`TaskClearHistory` no longer exists). Without scheduled pruning, `TC_POSITIONS` (~8.3k rows/day across 5 vehicles), `TC_EVENTS`, and `/root/traccar/logs/tracker-server.log.YYYYMMDD` grow unbounded.
- **Runtime (`deploy/scripts/traccar-history-retention.py`, Python 3.12 stdlib only):**
  - Runs daily at `03:15 UTC` via `traccar-history-retention.timer` (`--days 60` default; supports `--dry-run` and `--self-test`).
  - **Positions (`DELETE /api/positions` + H2 SQL):** Prunes positions older than 60 days while enforcing the **`tc_devices.positionId` safety guard**:
    - Over REST: clamps `to = min(cutoff, lastPosition.fixTime - 1s)` per device so a parked/offline vehicle (> 60 days without a new GPS fix) never has its `tc_devices.positionId` row deleted and never vanishes from `GET /api/positions` on the live map.
    - Over H2 SQL (`DELETE FROM TC_POSITIONS WHERE FIXTIME < cutoff AND ID NOT IN (SELECT POSITIONID FROM TC_DEVICES WHERE POSITIONID IS NOT NULL)`): guards `POSITIONID` directly at the database level.
  - **Events (`TC_EVENTS`):** Traccar 6.16 has no `DELETE /api/events` REST endpoint. With `<entry key="database.url">jdbc:h2:./data/database;AUTO_SERVER=TRUE</entry>` in `conf/traccar.xml`, the script invokes H2's `org.h2.tools.Shell` inside the running `traccar` container to delete `TC_EVENTS` older than 60 days while preserving `SELECT MAX(ID) FROM TC_EVENTS WHERE TYPE = 'commandResult' GROUP BY DEVICEID` so live `RCONF` hydration in `TrackerCommandPanel` never loses a vehicle's last hardware config snapshot. (`TC_ACTIONS` audit rows are left untouched; note that H2 reuses freed pages in-place within `database.mv.db` rather than shrinking the file on disk after `DELETE`.)
- **Self-test & Dry-run:**
  ```sh
  python3 deploy/scripts/traccar-history-retention.py --self-test
  python3 deploy/scripts/traccar-history-retention.py --days 60 --dry-run
  ```
- **Deploy / enable timer:**
  ```sh
  scp deploy/scripts/traccar-history-retention.py      root@<host>:/root/traccar-history-retention.py
  scp deploy/scripts/traccar-history-retention.service root@<host>:/etc/systemd/system/traccar-history-retention.service
  scp deploy/scripts/traccar-history-retention.timer   root@<host>:/etc/systemd/system/traccar-history-retention.timer
  ssh root@<host> 'chmod +x /root/traccar-history-retention.py && systemctl daemon-reload && systemctl enable --now traccar-history-retention.timer'
  ```

## 6. Silent At-the-Pump Fuel Detector & Fuel Ledger (`deploy/scripts/traccar-fuel-detector.py`)

- **Design Philosophy:** Runs silently in the background for all tenants with zero onboarding UI. When a vehicle stops at a petrol pump and shuts off the engine (`ACC OFF`), the detector catches the driver during the **60–90s wait at the pump** (engine off, pump screen + dashboard odo right in front of them), freezes the GPS odometer at that timestamp, persists a non-ephemeral **Pending Refuel**, and fires a push notification.
- **Data Store — `device.attributes.fuelLedger` (shared by VPS daemon + UI via `PUT /api/devices/:id`):**
  ```json
  {
    "lastPricePerLiter": 275,
    "pending": [{ "id": "pf_...", "stationName": "Pakistan State Oil - Tauheed Commercial", "lat": 24.80795, "lon": 67.03684, "detectedAt": "...", "stoppedDurationSec": 90, "gpsOdometerKm": 14820.4, "distanceSinceLastKm": 284.6, "source": "catalog" }],
    "entries": [{ "id": "fl_...", "loggedAt": "...", "stationName": "...", "totalPkr": 5000, "liters": 18.18, "pricePerLiter": 275.0, "fullTank": true, "gpsOdometerKm": 14820.4, "distanceKm": 284.6, "dashOdometerKm": null, "kmPerLiter": 15.65, "costPerKm": 17.57 }],
    "savedPumps": [{ "name": "Pakistan State Oil - Tauheed Commercial", "lat": 24.80795, "lon": 67.03684 }],
    "dismissedStops": [{ "at": "...", "lat": 24.80795, "lon": 67.03684 }]
  }
  ```
  - Bounded caps: `entries` ≤ 100, `pending` ≤ 10, `savedPumps` ≤ 25, `dismissedStops` ≤ 20. Preserves strict multi-tenant isolation without any DB schema migrations.
- **4-Tier Zero-Hardcoding Station Detection (`evaluate_device_stop`):**
  1. **Self-learned `savedPumps` (`60m` Haversine):** Instant, zero network. Auto-populated every time a user saves a refuel.
  2. **Traccar reverse-geocoded `position.address` keywords:** Instant, zero extra API calls (matches `shell`, `pso`, `total parco`, `hascol`, `attock`, `byco`, `caltex`, `petrol`, `filling station`, `fuel station`, `service station`, `cng`).
  3. **Local Karachi station catalog (`deploy/data/karachi-fuel-stations.json`, `75m`):** `0.05 ms` local lookup, immune to public Overpass `502 Gateway Timeout` errors.
  4. **Grid-cached OpenStreetMap Overpass fallback (`amenity=fuel`, `55m`):** Cached by `~110m` grid cell for pumps outside the local catalog.
- **Lifecycle:**
  1. **Drive observed:** Daemon tracks `saw_drive = True` once `ignition == True` or `speed > 1.0 kn` (prevents firing on cold daemon restart for already-parked cars).
  2. **Pump stop (`ACC OFF` ≥ 60s, `speed ≤ 1.0 kn`):** Checks the 4 tiers above and suppresses duplicates if a pending, logged, or dismissed stop exists within `100m` and `45 min`.
  3. **Persist & Notify:** Writes the Pending Refuel (with frozen `totalDistance / 1000` km) via `PUT /api/devices/:id` and sends a push to linked device owners via `POST /api/notifications/send/traccar` & `web`.
  4. **Foreground & Non-Ephemeral UI:**
     - `SocketController.jsx` detects newly arrived `pending` IDs and triggers in-app toast + OS notification + chime (deep-linking to `/reports/combined?deviceId=<id>&tab=garage`).
     - If the push is swiped away, the pending item stays visible in two calm places: the amber CTA strip in `StatusCard.jsx` (only rendered when ≥ 1 pending) and the `PENDING` queue in **Reports → Garage** (`GarageTab.jsx`, with a subtle amber dot on the `Reports` nav tab in `BottomMenu.jsx`).
  5. **Resolution:** Tapping `Log` opens the 5-second `FuelLogSheet.jsx` (`Rs 1k/2k/3k/5k` quick presets, bi-directional `PKR ↔ Liters ↔ Rate/L`, `Full tank` switch, optional `Dashboard Odo / Trip A`). Saving clears the pending item, updates `km/L` & `cost/km`, and auto-learns the pump into `savedPumps`. `Cancel` closes the dialog without losing the pending item; `Skip` on the Garage card permanently dismisses false stops into `dismissedStops`.
- **Self-test, Local Dev & Ops:**
  ```sh
  # Offline self-test (Haversine, 60s ACC-off gate, dedup/dismissal, savedPump & Tauheed Commercial Station catalog)
  python3 deploy/scripts/traccar-fuel-detector.py --self-test

  # Local UI dev without a live Traccar backend on :8082 (no 502 Bad Gateway)
  npm run dev:mock

  # Production service logs & status on VPS
  ssh root@<host> 'systemctl status traccar-fuel-detector --no-pager && journalctl -u traccar-fuel-detector -n 20 --no-pager'
  ```
