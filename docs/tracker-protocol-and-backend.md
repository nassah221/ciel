# ST-906L Hardware Protocol, Notifications & Tenant Isolation

## 1. Live `RCONF` Hydration & Hardware Command Center (`src/common/components/SinotrackCommandPanel.jsx`)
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
  - Never run a loop in `bootstrap-traccar-config.py` that links all users to all devices or grants admin to tenant accounts.
- **Non-Admin Notification Toggling:**
  - Notification rules are seeded with `always: false` and linked to users (`tc_user_notification`) and devices (`tc_device_notification`).
  - Non-admin users toggle notifications per vehicle via `POST /api/permissions` and `DELETE /api/permissions` (`{ deviceId: activeDeviceId, notificationId }`) without needing administrator privileges or affecting other tenants' vehicles.
