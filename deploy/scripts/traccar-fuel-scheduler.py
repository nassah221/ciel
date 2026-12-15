#!/usr/bin/env python3
"""
Scheduled Fuel Cutoff (Auto-Immobilizer) for the local Traccar server.

Reads a per-device schedule from ``device.attributes.fuelSchedule`` (written by
our UI) and drives the tracker relay through Traccar's own command API:

    in window + safe  ->  POST /api/commands/send  {"type": "engineStop"}
    window over       ->  POST /api/commands/send  {"type": "engineResume"}

Never talks to anything but our local Traccar instance. 100% Python 3.12
stdlib.

Schedule object (see docs/tracker-protocol-and-backend.md §4):

    {
      "enabled": true,
      "cutTime": "00:00",          # HH:MM, device timezone
      "restoreTime": "06:00",      # HH:MM, device timezone
      "days": [0,1,2,3,4,5,6],     # 0 = Sunday .. 6 = Saturday (JS Date.getDay)
      "waitForAccOff": true,
      "state": "idle",
      "lastCutWindow": "",         # "<window_date>_<cutTime>"
      "lastRestoreWindow": "",
      "lastActionAt": ""
    }

Run ``--self-test`` to exercise the decision logic without any network.
"""

import argparse
import datetime
import http.cookiejar
import json
import os
import signal
import sys
import time
import urllib.parse
import urllib.request
from zoneinfo import ZoneInfo

# --------------------------------------------------------------------------- #
# Config
# --------------------------------------------------------------------------- #

POLL_SEC = 20
DEFAULT_TZ = "Asia/Karachi"
FUEL_CUT_MASK = 134217728   # bit 27 cleared -> relay engaged (h02)
JT808_FUEL_CUT_MASK = 1024  # bit 10 set -> relay engaged (jt808 / MiCODUS)
ACC_OFF_COOLDOWN_SEC = 120  # settle time required after an observed drive
DEFAULT_DAYS = [0, 1, 2, 3, 4, 5, 6]

ALL_STATES = ("idle", "armed_waiting_acc_off", "cut_active", "restored")


def _load_dotenv():
    for candidate in (
        os.environ.get("TRACCAR_ENV_FILE", ""),
        "/root/traccar/.env",
        os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", ".env"),
    ):
        if candidate and os.path.isfile(candidate):
            with open(candidate, "r", encoding="utf-8") as fh:
                for raw in fh:
                    line = raw.strip()
                    if not line or line.startswith("#") or "=" not in line:
                        continue
                    k, v = line.split("=", 1)
                    os.environ.setdefault(k.strip(), v.strip().strip("'\""))
            break


# --------------------------------------------------------------------------- #
# Window math
# --------------------------------------------------------------------------- #

def hhmm_to_min(value, default=0):
    """'HH:MM' -> minutes since midnight. Tolerates 'H:MM' and junk."""
    try:
        hh, mm = str(value).strip().split(":")
        return (int(hh) % 24) * 60 + (int(mm) % 60)
    except (ValueError, AttributeError):
        return default


def js_weekday(d):
    """JS ``Date.getDay()`` mapping: 0 = Sunday .. 6 = Saturday."""
    return (d.weekday() + 1) % 7


def evaluate_window(now_dt, cut_time_str, restore_time_str, active_days):
    """Locate ``now_dt`` relative to one cut window.

    Returns ``(in_cut_window, window_active, window_key)``. ``window_key``
    identifies *which* calendar night the window belongs to, so a window is
    acted on exactly once regardless of the poll cadence.
    """
    cut_min = hhmm_to_min(cut_time_str)
    restore_min = hhmm_to_min(restore_time_str)
    now_min = now_dt.hour * 60 + now_dt.minute

    if cut_min < restore_min:
        # Same-day window, e.g. 00:00 -> 06:00 or 01:00 -> 05:30.
        if cut_min <= now_min < restore_min:
            in_cut_window = True
            window_date = now_dt.date()
        elif now_min >= restore_min:
            in_cut_window = False       # restore phase of today's window
            window_date = now_dt.date()
        else:
            in_cut_window = False       # before today's cut, last night is over
            window_date = (now_dt - datetime.timedelta(days=1)).date()
    else:
        # Cross-midnight window, e.g. 23:00 -> 06:00.
        if now_min >= cut_min:
            in_cut_window = True
            window_date = now_dt.date()
        elif now_min < restore_min:
            in_cut_window = True        # still inside last night's window
            window_date = (now_dt - datetime.timedelta(days=1)).date()
        else:
            in_cut_window = False       # restore phase of last night's window
            window_date = (now_dt - datetime.timedelta(days=1)).date()

    js_day = js_weekday(window_date)
    window_active = js_day in set(active_days)
    window_key = window_date.isoformat() + "_" + str(cut_time_str)
    return in_cut_window, window_active, window_key


def is_micodus_device(device, position):
    """Detect MiCODUS JT808/Huabao devices that use 0x8500 outputControl instead of 0x8105 engineStop."""
    attrs = (device or {}).get("attributes") or {}
    proto = (attrs.get("trackerProtocol") or (position or {}).get("protocol") or "").strip().lower()
    if proto in ("jt808", "huabao", "gt06"):
        return True
    model_hint = " ".join(
        str(x) for x in (attrs.get("trackerModel"), (device or {}).get("model")) if x
    ).lower()
    return any(tok in model_hint for tok in ("mv710", "mv810", "m710", "m810", "micodus", "jt808", "huabao"))


def build_fuel_command(device_id, device, position, action):
    """Build the `/api/commands/send` JSON payload for `engineStop` / `engineResume`."""
    if is_micodus_device(device, position):
        return {
            "deviceId": device_id,
            "type": "outputControl",
            "attributes": {"index": 1 if action == "engineStop" else 0},
        }
    return {"deviceId": device_id, "type": action}


def is_fuel_cut(position):
    """Relay engaged? Protocol-aware check across h02 (bit 27 cleared) and jt808/huabao (bit 10 set or blocked=True)."""
    if not position:
        return False
    attrs = position.get("attributes") or {}
    if attrs.get("blocked") is True:
        return True
    proto = (position.get("protocol") or "").lower()
    status = attrs.get("status")
    if proto in ("jt808", "huabao", "gt06"):
        return isinstance(status, int) and (status & JT808_FUEL_CUT_MASK) != 0
    return isinstance(status, int) and (status & FUEL_CUT_MASK) == 0


# --------------------------------------------------------------------------- #
# Decision logic (pure — no network, unit-testable)
# --------------------------------------------------------------------------- #

def decide_device(now_dt, device, position, sched, runtime):
    """Compute the next schedule state for one device.

    Returns ``(new_sched, action)`` where ``action`` is ``"engineStop"``,
    ``"engineResume"`` or ``None``. ``runtime`` is mutated in place with
    per-process ACC tracking (``saw_acc_on`` / ``acc_off_since``).
    """
    new = dict(sched)
    now_epoch = now_dt.timestamp()
    pos_attrs = (position or {}).get("attributes") or {}
    ignition = bool(pos_attrs.get("ignition"))
    try:
        speed_knots = float(position.get("speed") or 0.0) if position else 0.0
    except (TypeError, ValueError):
        speed_knots = 0.0
    moving = ignition or speed_knots > 0.5

    # Track driving/standstill for the ACC-off settle gate.
    if moving:
        runtime["saw_acc_on"] = True
        runtime["acc_off_since"] = None
    elif runtime.get("acc_off_since") is None:
        runtime["acc_off_since"] = now_epoch

    cut_time = sched.get("cutTime") or "00:00"
    restore_time = sched.get("restoreTime") or "06:00"
    days = sched.get("days")
    if not isinstance(days, list):
        days = DEFAULT_DAYS
    in_cut_window, window_active, window_key = evaluate_window(
        now_dt, cut_time, restore_time, days
    )

    # A disabled schedule must never immobilize; still runs the restore path
    # below so a device cut earlier today never stays cut.
    if in_cut_window and window_active and sched.get("enabled", False):
        if new.get("lastCutWindow") == window_key:
            # Already handled this window. Never re-cut — this is what makes a
            # manual user Restore stick for the rest of the night.
            return new, None

        if is_fuel_cut(position):
            # Someone (user or previous run) already immobilized it.
            new["state"] = "cut_active"
            new["lastCutWindow"] = window_key
            return new, None

        # Safe cut gate: only cut a device we can see, and only while parked.
        if position is None or position.get("valid") is False:
            return new, None
        if device.get("status") != "online":
            return new, None

        if bool(sched.get("waitForAccOff", True)):
            if moving:
                new["state"] = "armed_waiting_acc_off"
                return new, None
            # Already parked when the window opened => no settle wait. Only a
            # cooldown after an *observed* drive holds the cut back.
            if runtime.get("saw_acc_on"):
                off_since = runtime.get("acc_off_since")
                if off_since is not None and now_epoch - off_since < ACC_OFF_COOLDOWN_SEC:
                    new["state"] = "armed_waiting_acc_off"
                    return new, None

        new["lastCutWindow"] = window_key
        new["state"] = "cut_active"
        new["lastActionAt"] = now_dt.isoformat()
        return new, "engineStop"

    # Outside the window (or an inactive day / disabled schedule): restore.
    if new.get("lastCutWindow") == window_key and new.get("lastRestoreWindow") != window_key:
        new["lastRestoreWindow"] = window_key
        new["state"] = "restored"
        new["lastActionAt"] = now_dt.isoformat()
        return new, "engineResume"

    if new.get("state") not in ("idle", "restored"):
        new["state"] = "idle"
    return new, None


# --------------------------------------------------------------------------- #
# Traccar client
# --------------------------------------------------------------------------- #

class Traccar:
    def __init__(self, url, email, password):
        self.url = url.rstrip("/")
        self.email = email
        self.password = password
        self.opener = urllib.request.build_opener(
            urllib.request.HTTPCookieProcessor(http.cookiejar.CookieJar())
        )

    def _call(self, method, path, payload=None):
        data = None
        headers = {}
        if payload is not None:
            data = json.dumps(payload).encode()
            headers["Content-Type"] = "application/json"
        req = urllib.request.Request(
            self.url + path, data=data, headers=headers, method=method
        )
        with self.opener.open(req, timeout=15) as resp:
            body = resp.read()
        return json.loads(body) if body.strip() else None

    def login(self):
        body = urllib.parse.urlencode(
            {"email": self.email, "password": self.password}
        ).encode()
        req = urllib.request.Request(
            self.url + "/api/session",
            data=body,
            headers={"Content-Type": "application/x-www-form-urlencoded"},
            method="POST",
        )
        with self.opener.open(req, timeout=15) as resp:
            resp.read()

    def devices(self):
        return self._call("GET", "/api/devices?all=true") or []

    def positions(self):
        return self._call("GET", "/api/positions") or []

    def put_device(self, device, sched):
        fresh = self._call("GET", f"/api/devices/{device['id']}") or device
        body = dict(fresh)
        body["attributes"] = {**(fresh.get("attributes") or {}), "fuelSchedule": sched}
        self._call("PUT", f"/api/devices/{device['id']}", body)

    def send_command(self, device_id, cmd_type, device=None, position=None):
        payload = build_fuel_command(device_id, device, position, cmd_type)
        self._call("POST", "/api/commands/send", payload)


# --------------------------------------------------------------------------- #
# Poll loop
# --------------------------------------------------------------------------- #

def utc_now_str():
    return datetime.datetime.now(datetime.timezone.utc).strftime("%H:%M:%S")


def log(msg):
    print(f"{utc_now_str()} {msg}", flush=True)


def poll_once(tc, runtime):
    devices = tc.devices()
    positions = {p.get("deviceId"): p for p in tc.positions() if p}
    for device in devices:
        attrs = device.get("attributes") or {}
        sched = attrs.get("fuelSchedule")
        if not isinstance(sched, dict):
            continue
        did = device["id"]
        try:
            tz = ZoneInfo(attrs.get("timezone") or DEFAULT_TZ)
        except Exception:
            tz = ZoneInfo(DEFAULT_TZ)
        now_dt = datetime.datetime.now(tz)
        rt = runtime.setdefault(did, {"saw_acc_on": False, "acc_off_since": None})

        pos = positions.get(did)
        new_sched, action = decide_device(
            now_dt, device, pos, sched, rt
        )
        if action:
            log(f"device {did} ({device.get('name')}): {action}")
            try:
                tc.send_command(did, action, device=device, position=pos)
            except Exception as exc:  # keep polling, retry next tick
                log(f"device {did}: {action} failed: {exc}")
                continue
        if new_sched != sched:
            try:
                tc.put_device(device, new_sched)
            except Exception as exc:
                log(f"device {did}: attribute save failed: {exc}")


def run():
    _load_dotenv()
    url = os.environ.get("TRACCAR_URL", "http://127.0.0.1:8082")
    email = os.environ.get("TRACCAR_ADMIN_EMAIL", "admin@traccar.local")
    password = os.environ.get("TRACCAR_ADMIN_PW", "")
    if not password:
        print(
            "ERROR: TRACCAR_ADMIN_PW is not set (env or /root/traccar/.env).",
            file=sys.stderr,
            flush=True,
        )
        return 1

    tc = Traccar(url, email, password)
    runtime = {}
    stop = {"flag": False}

    def _stop(*_):
        stop["flag"] = True

    signal.signal(signal.SIGTERM, _stop)
    signal.signal(signal.SIGINT, _stop)

    log(f"fuel scheduler up: {url} poll={POLL_SEC}s")
    logged_in = False
    while not stop["flag"]:
        try:
            if not logged_in:
                tc.login()
                logged_in = True
            poll_once(tc, runtime)
        except Exception as exc:
            logged_in = False
            log(f"poll failed: {exc}")
        for _ in range(POLL_SEC):
            if stop["flag"]:
                break
            time.sleep(1)
    log("fuel scheduler stopped")
    return 0


# --------------------------------------------------------------------------- #
# Self-test
# --------------------------------------------------------------------------- #

PASS_MASK = 0xFFFFFFFF        # all bits set -> relay ok
CUT_STATUS = PASS_MASK & ~FUEL_CUT_MASK  # bit 27 cleared -> immobilized


def _dev(status="online", did=1):
    return {"id": did, "name": f"dev{did}", "status": status, "attributes": {}}


def _pos(ignition=False, speed=0.0, status=None, valid=True, did=1, protocol=None, blocked=None):
    attrs = {"ignition": ignition}
    if status is not None:
        attrs["status"] = status
    if blocked is not None:
        attrs["blocked"] = blocked
    pos = {"deviceId": did, "valid": valid, "speed": speed, "attributes": attrs}
    if protocol is not None:
        pos["protocol"] = protocol
    return pos


def _dt(y, m, d, hh, mm, ss=0, tz="Asia/Karachi"):
    return datetime.datetime(y, m, d, hh, mm, ss, tzinfo=ZoneInfo(tz))


def _base_sched(**over):
    sched = {
        "enabled": True,
        "cutTime": "23:00",
        "restoreTime": "06:00",
        "days": list(DEFAULT_DAYS),
        "waitForAccOff": True,
        "state": "idle",
        "lastCutWindow": "",
        "lastRestoreWindow": "",
        "lastActionAt": "",
    }
    sched.update(over)
    return sched


def self_test():
    checks = 0

    def ok(cond, label):
        nonlocal checks
        checks += 1
        assert cond, f"FAIL: {label}"
        print(f"  ok  {label}")

    print("evaluate_window — same-day 00:00 -> 06:00")
    in_cut, active, key = evaluate_window(_dt(2026, 10, 21, 3, 0), "00:00", "06:00", DEFAULT_DAYS)
    ok(in_cut and active and key == "2026-10-21_00:00", "03:00 is inside today's window")
    in_cut, active, key = evaluate_window(_dt(2026, 10, 21, 0, 0), "00:00", "06:00", DEFAULT_DAYS)
    ok(in_cut and key == "2026-10-21_00:00", "00:00 opens the window (inclusive)")
    in_cut, active, key = evaluate_window(_dt(2026, 10, 21, 5, 59), "00:00", "06:00", DEFAULT_DAYS)
    ok(in_cut and key == "2026-10-21_00:00", "05:59 still inside")
    in_cut, active, key = evaluate_window(_dt(2026, 10, 21, 6, 0), "00:00", "06:00", DEFAULT_DAYS)
    ok(not in_cut and key == "2026-10-21_00:00", "06:00 closes the window (exclusive)")
    in_cut, active, key = evaluate_window(_dt(2026, 10, 21, 7, 30), "00:00", "06:00", DEFAULT_DAYS)
    ok(not in_cut and key == "2026-10-21_00:00", "07:30 = restore phase, today's window")
    in_cut, active, key = evaluate_window(_dt(2026, 10, 20, 23, 0), "00:00", "06:00", DEFAULT_DAYS)
    ok(not in_cut and key == "2026-10-20_00:00", "23:00 precedes today's cut -> last night's key")
    in_cut, active, key = evaluate_window(_dt(2026, 10, 21, 2, 0), "01:00", "05:30", DEFAULT_DAYS)
    ok(in_cut and key == "2026-10-21_01:00", "01:00 -> 05:30 same-day window")

    print("evaluate_window — cross-midnight 23:00 -> 06:00")
    in_cut, active, key = evaluate_window(_dt(2026, 10, 20, 23, 30), "23:00", "06:00", DEFAULT_DAYS)
    ok(in_cut and key == "2026-10-20_23:00", "23:30 opens tonight's window")
    in_cut, active, key = evaluate_window(_dt(2026, 10, 21, 2, 0), "23:00", "06:00", DEFAULT_DAYS)
    ok(in_cut and key == "2026-10-20_23:00", "02:00 belongs to last night's window")
    in_cut, active, key = evaluate_window(_dt(2026, 10, 21, 5, 59), "23:00", "06:00", DEFAULT_DAYS)
    ok(in_cut and key == "2026-10-20_23:00", "05:59 still last night's window")
    in_cut, active, key = evaluate_window(_dt(2026, 10, 21, 6, 0), "23:00", "06:00", DEFAULT_DAYS)
    ok(not in_cut and key == "2026-10-20_23:00", "06:00 restore phase, same key")
    in_cut, active, key = evaluate_window(_dt(2026, 10, 21, 12, 0), "23:00", "06:00", DEFAULT_DAYS)
    ok(not in_cut and key == "2026-10-20_23:00", "noon = restore phase of last night")
    in_cut, active, key = evaluate_window(_dt(2026, 10, 21, 22, 59), "23:00", "06:00", DEFAULT_DAYS)
    ok(not in_cut and key == "2026-10-20_23:00", "22:59 before tonight's cut")
    in_cut, active, key = evaluate_window(_dt(2026, 10, 21, 23, 0), "23:00", "06:00", DEFAULT_DAYS)
    ok(in_cut and key == "2026-10-21_23:00", "23:00 opens tonight's window")

    print("weekday mapping (Mon..Sun -> 1..6,0)")
    expected = {"2026-10-19": 1, "2026-10-20": 2, "2026-10-21": 3, "2026-10-22": 4,
                "2026-10-23": 5, "2026-10-24": 6, "2026-10-25": 0}
    for iso, js in expected.items():
        d = datetime.date.fromisoformat(iso)
        ok(js_weekday(d) == js, f"{iso} ({d.strftime('%a')}) -> {js}")
    # window activity is judged on the window's own date, not "now"
    _, active, key = evaluate_window(_dt(2026, 10, 21, 2, 0), "23:00", "06:00", [2])
    ok(active and key.startswith("2026-10-20"), "Tue-only schedule active at Wed 02:00 (Mon->Tue night)")

    print("cut gate — driving holds, then 120s settle, then cut")
    rt = {"saw_acc_on": False, "acc_off_since": None}
    sched = _base_sched()
    new, action = decide_device(_dt(2026, 10, 20, 23, 5), _dev(), _pos(ignition=True, speed=12.0), sched, rt)
    ok(action is None and new["state"] == "armed_waiting_acc_off", "driving at cutTime -> armed, no cut")
    ok(new["lastCutWindow"] == "", "no window consumed while driving")
    new, action = decide_device(_dt(2026, 10, 20, 23, 6), _dev(), _pos(ignition=False, speed=0.0), sched, rt)
    ok(action is None and new["state"] == "armed_waiting_acc_off", "engine just off -> still waiting")
    new, action = decide_device(_dt(2026, 10, 20, 23, 7), _dev(), _pos(ignition=False, speed=0.0), sched, rt)
    ok(action is None, "119s after ACC OFF -> still waiting")
    new, action = decide_device(_dt(2026, 10, 20, 23, 8), _dev(), _pos(ignition=False, speed=0.0), sched, rt)
    ok(action == "engineStop" and new["state"] == "cut_active", "120s after ACC OFF -> engineStop")
    ok(new["lastCutWindow"] == "2026-10-20_23:00" and new["lastActionAt"], "cut window + action time stamped")

    print("cut gate — already parked when the window opens")
    rt = {"saw_acc_on": False, "acc_off_since": None}
    new, action = decide_device(_dt(2026, 10, 21, 0, 0), _dev(), _pos(ignition=False, speed=0.0), _base_sched(cutTime="00:00"), rt)
    ok(action == "engineStop", "parked all evening -> immediate cut at 00:00")
    rt = {"saw_acc_on": False, "acc_off_since": None}
    new, action = decide_device(_dt(2026, 10, 21, 0, 1), _dev(), _pos(ignition=False, speed=0.8), _base_sched(cutTime="00:00"), rt)
    ok(action is None and new["state"] == "armed_waiting_acc_off", "creeping (speed > 0.5 kn) -> hold")

    print("cut gate — safety railings")
    rt = {"saw_acc_on": False, "acc_off_since": None}
    new, action = decide_device(_dt(2026, 10, 21, 1, 0), _dev(status="offline"), _pos(), _base_sched(cutTime="00:00"), rt)
    ok(action is None and new["state"] == "idle", "offline device is never cut")
    rt = {"saw_acc_on": False, "acc_off_since": None}
    new, action = decide_device(_dt(2026, 10, 21, 1, 0), _dev(), None, _base_sched(cutTime="00:00"), rt)
    ok(action is None, "no position -> no cut")
    rt = {"saw_acc_on": False, "acc_off_since": None}
    new, action = decide_device(_dt(2026, 10, 21, 1, 0), _dev(), _pos(status=CUT_STATUS), _base_sched(cutTime="00:00"), rt)
    ok(action is None and new["state"] == "cut_active" and new["lastCutWindow"] == "2026-10-21_00:00",
       "already immobilized -> adopt, never re-send")
    rt = {"saw_acc_on": False, "acc_off_since": None}
    new, action = decide_device(_dt(2026, 10, 21, 1, 0), _dev(), _pos(), _base_sched(enabled=False), rt)
    ok(action is None and new["state"] == "idle", "disabled schedule never cuts")
    rt = {"saw_acc_on": False, "acc_off_since": None}
    new, action = decide_device(_dt(2026, 10, 21, 1, 0), _dev(), _pos(), _base_sched(days=[], cutTime="00:00"), rt)
    ok(action is None and new["state"] == "idle", "no selected days -> never cuts")

    print("manual override — user Restore sticks for the rest of the window")
    rt = {"saw_acc_on": True, "acc_off_since": 0}
    new, action = decide_device(_dt(2026, 10, 21, 3, 0), _dev(), _pos(ignition=False, status=PASS_MASK),
                                _base_sched(lastCutWindow="2026-10-20_23:00"), rt)
    ok(action is None and new == _base_sched(lastCutWindow="2026-10-20_23:00"),
       "lastCutWindow == window_key -> no re-cut, no mutation")

    print("morning restore at 06:00")
    rt = {"saw_acc_on": False, "acc_off_since": None}
    cut_sched = _base_sched(state="cut_active", lastCutWindow="2026-10-20_23:00")
    new, action = decide_device(_dt(2026, 10, 21, 5, 59), _dev(), _pos(status=CUT_STATUS), cut_sched, rt)
    ok(action is None, "05:59 still inside -> no restore")
    new, action = decide_device(_dt(2026, 10, 21, 6, 0), _dev(), _pos(status=CUT_STATUS), cut_sched, rt)
    ok(action == "engineResume" and new["state"] == "restored", "06:00 -> engineResume")
    ok(new["lastRestoreWindow"] == "2026-10-20_23:00", "restore window stamped")
    new2, action = decide_device(_dt(2026, 10, 21, 6, 0, 5), _dev(), _pos(status=PASS_MASK), new, rt)
    ok(action is None and new2["state"] == "restored", "restore fires once")
    new3, action = decide_device(_dt(2026, 10, 21, 6, 0, 5), _dev(), _pos(),
                                 _base_sched(state="armed_waiting_acc_off",
                                             lastCutWindow="2026-10-20_23:00",
                                             lastRestoreWindow="2026-10-20_23:00"), rt)
    ok(action is None and new3["state"] == "idle", "stale armed state clears to idle")
    next_day = _base_sched(state="restored", lastCutWindow="2026-10-20_23:00",
                           lastRestoreWindow="2026-10-20_23:00")
    new, action = decide_device(_dt(2026, 10, 21, 23, 30), _dev(), _pos(), next_day, rt)
    ok(action == "engineStop" and new["lastCutWindow"] == "2026-10-21_23:00", "next night cuts again")

    print("cut gate — waitForAccOff disabled")
    rt = {"saw_acc_on": True, "acc_off_since": None}
    new, action = decide_device(_dt(2026, 10, 20, 23, 1), _dev(), _pos(ignition=True, speed=40.0),
                                _base_sched(waitForAccOff=False), rt)
    ok(action == "engineStop", "waitForAccOff=false cuts even while moving")

    print("poll_once — failed send_command skips put_device and retries")
    class FakeTc:
        def __init__(self):
            self.sent = []
            self.puts = []
            self.fail = True
        def devices(self):
            return [{
                "id": 1, "name": "dev1", "status": "online",
                "attributes": {"fuelSchedule": _base_sched(cutTime="00:00", restoreTime="00:00", waitForAccOff=False)},
            }]
        def positions(self):
            return [_pos(status=PASS_MASK)]
        def send_command(self, did, action, device=None, position=None):
            self.sent.append((did, action))
            if self.fail:
                raise RuntimeError("command failed")
        def put_device(self, dev, sched):
            self.puts.append((dev["id"], sched))
    fake_tc = FakeTc()
    poll_once(fake_tc, {})
    ok(len(fake_tc.sent) == 1 and len(fake_tc.puts) == 0, "send_command error skips put_device")
    fake_tc.fail = False
    poll_once(fake_tc, {})
    ok(len(fake_tc.sent) == 2 and len(fake_tc.puts) == 1, "next tick retries send_command and saves schedule")

    print("jt808 / MiCODUS — protocol-aware relay & bitmask isolation")
    ok(not is_fuel_cut(_pos(protocol="jt808", status=0x00000042, blocked=False)),
       "jt808 normal armed (0x42) is NOT fuel cut")
    ok(not is_fuel_cut(_pos(protocol="jt808", status=0x00010042)),
       "jt808 door open (0x10042) is NOT fuel cut")
    ok(is_fuel_cut(_pos(protocol="jt808", status=0x00000442)),
       "jt808 bit 10 set (0x442) IS fuel cut")
    ok(is_fuel_cut(_pos(protocol="jt808", blocked=True)),
       "jt808 blocked=True without status IS fuel cut")
    rt = {"saw_acc_on": False, "acc_off_since": None}
    new, action = decide_device(
        _dt(2026, 10, 21, 0, 0), _dev(), _pos(protocol="jt808", status=0x00000042, blocked=False),
        _base_sched(cutTime="00:00"), rt,
    )
    ok(action == "engineStop" and new["state"] == "cut_active",
       "jt808 parked in cut window triggers engineStop (not false-adopted)")
    ok(build_fuel_command(9, {"model": "MV710G"}, _pos(protocol="jt808"), "engineStop")
       == {"deviceId": 9, "type": "outputControl", "attributes": {"index": 1}},
       "jt808 engineStop maps to outputControl index=1 (0x8500)")
    ok(build_fuel_command(9, {"model": "MV710G"}, _pos(protocol="jt808"), "engineResume")
       == {"deviceId": 9, "type": "outputControl", "attributes": {"index": 0}},
       "jt808 engineResume maps to outputControl index=0 (0x8500)")
    ok(build_fuel_command(1, {"model": "ST-906L"}, _pos(protocol="h02"), "engineStop")
       == {"deviceId": 1, "type": "engineStop"},
       "h02 engineStop stays standard engineStop")

    print(f"\nPASS — {checks}/{checks} assertions")
    return 0


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[1])
    parser.add_argument("--self-test", action="store_true", help="run decision-logic unit assertions and exit")
    args = parser.parse_args(argv)
    if args.self_test:
        return self_test()
    return run()


if __name__ == "__main__":
    sys.exit(main())
