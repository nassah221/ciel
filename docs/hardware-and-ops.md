# ST-906L Hardware Quirks & VPS Caveats

Runnable VPS deploy/upgrade/repointing commands live in `README.md`; code-enforced defaults live in `deploy/traccar.xml.example`, `deploy/bootstrap-traccar-config.py`, `src/common/components/TrackerCommandPanel.jsx`, and `scripts/smoke-test.mjs`. Only empirically verified hardware quirks and production droplet caveats are recorded here:

## 1. ST-906L (`*HQ`) Firmware & TCP Quirks
- **`FBFFFBFF` Blind-Zone Livelock:** Flash-buffered frames clear bit 26 (`0x04000000`); without `h02.ack=true`, Traccar's `h02` decoder enters a 32s timeout / 60s duplicate-retry livelock.
- **`V4` Frame Absence of `io5`–`io8`:** `V4` packets omit `io5`–`io8`; Traccar 6.16+ JEXL runs `strict(true)` and bans `new(...)`, so computed attributes must guard `io7 ? ... : null` and avoid referencing undefined `alarm` on normal `V8` frames.
- **Inverted `ACCSMS` Firmware Polarity:** Empirically verified on live ST-906L firmware: `886<pw>` = ACCSMS **ON** and `887<pw>` = ACCSMS **OFF** (opposite of vendor PDFs). Always trust `RCONF` readback over manuals.
- **No-Arg Command Parser Wedge:** Bare keyword commands without arguments (e.g., `STATUS#`) can wedge the tracker's command parser; recover via `D101#` (restore defaults) and re-apply config. Safe bare commands: `RCONF`, `RESTART`, `D101#`–`D103#`.
- **Sticky TCP Socket on `8040000`:** Updating server IP/port writes NVRAM only; the tracker keeps its existing socket until `RESTART` is sent.
- **Phone Slots (`U1`–`U3`) & `TIME2`:** Preserve numbers verbatim in UI (never auto-rewrite `03xx` to `923xx`; note Pakistan SMS sender requires international `923xx` on-SIM). Never send `0` to `TIME2` (`809<pw>`).
- **Incoming Carrier SMS / USSD:** Packet captures confirm ST-906L drops non-command SMS locally on the modem (no TCP forwarding) and has no USSD (`*111#`) support.

## 2. Production Droplet & Database Caveats
- **Docker Bypasses UFW:** Never rely on plain `ufw allow` for container ports; use `ufw-docker allow <container>/<port>`.
- **`sinotrack-tee.service` Watchdog:** Enforces a 2.5s `R12` ACK timeout against Sinotrack Server 6 (`45.112.204.246:8090`) to recover from 03:00Z half-open zombie TCP sockets, forwarding fresh (`<= 5 min`) frames upstream and `S20` relay commands downstream.
- **Bind Mounts & Notification Templates:** Mount `traccar.xml` as a file-level bind mount (directory mounts shadow defaults). Velocity templates in `deploy/templates/notifications/en/` load only at container start (restart Traccar after edits).
- **`TC_EVENTS` Retention & `RCONF` Hydration:** Retention pruning must preserve `MAX(ID)` per device where `TYPE = 'commandResult'` so `TrackerCommandPanel` `RCONF` readback continues hydrating.
- **Traccar Manager / Client Collision:** Never run Traccar Client on a phone already using Traccar Manager (device-ID collision).
