#!/usr/bin/env python3
"""
Idempotent REST API provisioner for Traccar + Sinotrack ST-906L fleet setup.
Recreates 100% of database-backed configuration on any fresh or existing Traccar server:
  1. First-run admin user bootstrap (if fresh DB has 0 users)
  2. Server & User preferences (Google Road/Hybrid map styles, Popup Info tiles, Asia/Karachi timezone, km/h)
  3. All 9 JEXL Computed Attributes (io5->sat, io6->rssi, io7->power/charge, io8->batteryLevel, alarm, Status, Telemetry, color)
  4. Both Saved Commands (Cut Fuel -> engineStop, Restore Fuel -> engineResume)
  5. All 9 Push Notification rules (ignitionOn, ignitionOff, geofenceEnter, geofenceExit, commandResult, deviceOverspeed, alarm x3 -> web + traccar push)
  6. Links every device & user to all Computed Attributes and Notification rules, both Saved Commands, and the admin user

Usage:
  TRACCAR_URL=http://127.0.0.1:8082 TRACCAR_ADMIN_EMAIL=admin@traccar.local TRACCAR_ADMIN_PW=... \
    python3 deploy/bootstrap-traccar-config.py
"""
import http.cookiejar
import json
import os
import sys
import urllib.error
import urllib.parse
import urllib.request


def load_dotenv():
    for candidate in (
        os.environ.get("TRACCAR_ENV_FILE", ""),
        "/root/traccar/.env",
        os.path.join(os.path.dirname(os.path.abspath(__file__)), ".env"),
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


load_dotenv()

TRACCAR_URL = os.environ.get("TRACCAR_URL", "http://127.0.0.1:8082").rstrip("/")
ADMIN_EMAIL = os.environ.get("TRACCAR_ADMIN_EMAIL", "admin@traccar.local")
ADMIN_PW = os.environ.get("TRACCAR_ADMIN_PW", "")
TIMEZONE = os.environ.get("TRACCAR_TIMEZONE", "Asia/Karachi")
SPEED_UNIT = os.environ.get("TRACCAR_SPEED_UNIT", "kmh")
DISTANCE_UNIT = os.environ.get("TRACCAR_DISTANCE_UNIT", "km")
POPUP_ITEMS = os.environ.get(
    "TRACCAR_POPUP_ITEMS",
    "speed,power,ignition,dailyDistance,address",
)

if not ADMIN_PW:
    print("ERROR: Set TRACCAR_ADMIN_PW environment variable or in .env", file=sys.stderr)
    sys.exit(1)

cj = http.cookiejar.CookieJar()
opener = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(cj))


def api(method: str, path: str, payload=None):
    data = json.dumps(payload).encode() if payload is not None else None
    headers = {"Accept": "application/json"}
    if data is not None:
        headers["Content-Type"] = "application/json"
    req = urllib.request.Request(f"{TRACCAR_URL}{path}", data=data, headers=headers, method=method)
    with opener.open(req, timeout=10) as resp:
        raw = resp.read().decode()
        return json.loads(raw) if raw else None


def login_or_bootstrap():
    body = urllib.parse.urlencode({"email": ADMIN_EMAIL, "password": ADMIN_PW}).encode()
    req = urllib.request.Request(
        f"{TRACCAR_URL}/api/session",
        data=body,
        headers={"Content-Type": "application/x-www-form-urlencoded"},
        method="POST",
    )
    try:
        with opener.open(req, timeout=10) as r:
            return json.loads(r.read().decode())
    except urllib.error.HTTPError as e:
        if e.code == 401:
            print("Fresh database detected (401 on login) — registering initial admin user...")
            api(
                "POST",
                "/api/users",
                {"name": "Admin", "email": ADMIN_EMAIL, "password": ADMIN_PW, "administrator": True},
            )
            with opener.open(req, timeout=10) as r:
                return json.loads(r.read().decode())
        raise


COMPUTED_ATTRIBUTES = [
    {
        "description": "ST-906L External Car Battery Voltage (io7 / 10)",
        "attribute": "power",
        "expression": "io7 ? (io7 * 1.0) / 10.0 : null",
        "type": "number",
    },
    {
        "description": "ST-906L Internal Backup Battery % (io8)",
        "attribute": "batteryLevel",
        "expression": "io8 ? io8 * 1 : null",
        "type": "number",
    },
    {
        "description": "ST-906L GPS Satellites (io5)",
        "attribute": "sat",
        "expression": "io5 && io5.length() <= 3 ? io5 * 1 : null",
        "type": "number",
    },
    {
        "description": "ST-906L GSM Signal CSQ 0-31 (io6)",
        "attribute": "rssi",
        "expression": "io6 ? io6 * 1 : null",
        "type": "number",
    },
    {
        "description": "ST-906L External Power Connected (io7 > 12.0V)",
        "attribute": "charge",
        "expression": "io7 ? (io7 * 1) > 120 : null",
        "type": "boolean",
    },
    {
        "description": "Compact Status (Ignition, Fuel Cut & Car Voltage)",
        "attribute": "Status",
        "expression": '((status != null && (status & 134217728) == 0) ? "FUEL CUT · " : "") + (ignition ? "ACC ON" : "ACC OFF") + ((status != null && (status & 134217728) == 0) ? "" : " · RELAY OK") + (io7 ? " · " + ((io7 * 1.0) / 10.0) + " V" : "")',
        "type": "string",
    },
    {
        "description": "Sinotrack Power Cut & Low Battery Alarm",
        "attribute": "alarm",
        "expression": '((status != null && (status & 524288) == 0) || (io7 ? (io7 * 1) < 50 : false)) ? "powerCut" : ((io8 ? (io8 * 1) <= 20 : false) ? "lowBattery" : (!ignition && (io7 ? ((io7 * 1) >= 50 && (io7 * 1) < 116) : false) ? "lowPower" : null))',
        "type": "string",
    },
    {
        "description": "Compact Telemetry (Satellites, Signal & Backup Battery)",
        "attribute": "Telemetry",
        "expression": '(io5 && io5.length() <= 3 ? io5 + " sat" : "") + (io6 ? " · " + io6 + "/31 CSQ" : "") + (io8 ? " · " + io8 + "%" : "")',
        "type": "string",
    },
    {
        "description": "Dynamic Map Marker Color (Parked=blue, Moving/ACC=green, FuelCut=red)",
        "attribute": "color",
        "expression": '(status != null && (status & 134217728) == 0) ? "error" : (ignition || speed > 1) ? "success" : "info"',
        "type": "string",
    },
    {
        "description": "Trip Motion Driven by Ignition ACC State (Only ACC OFF > 5m ends trip)",
        "attribute": "motion",
        "expression": "ignition != null ? ignition : speed > 1.0",
        "type": "boolean",
        "priority": -1,
    },
]

SAVED_COMMANDS = [
    {"description": "Cut Fuel (Immobilize)", "type": "engineStop", "textChannel": False, "attributes": {}},
    {"description": "Restore Fuel (Resume)", "type": "engineResume", "textChannel": False, "attributes": {}},
]

NOTIFICATIONS = [
    {"type": "ignitionOn", "always": False, "notificators": "web,traccar", "attributes": {"uiKey": "ignitionOn", "priority": True}},
    {"type": "ignitionOff", "always": False, "notificators": "web,traccar", "attributes": {"uiKey": "ignitionOff", "priority": True}},
    {"type": "geofenceEnter", "always": False, "notificators": "web,traccar", "attributes": {"uiKey": "geofenceEnter", "priority": True}},
    {"type": "geofenceExit", "always": False, "notificators": "web,traccar", "attributes": {"uiKey": "geofenceExit", "priority": True}},
    {"type": "commandResult", "always": False, "notificators": "web,traccar", "attributes": {"uiKey": "commandResult", "priority": True}},
    {"type": "deviceOverspeed", "always": False, "notificators": "web,traccar", "attributes": {"uiKey": "deviceOverspeed", "priority": True}},
    {"type": "alarm", "always": False, "notificators": "web,traccar", "attributes": {"alarms": "powerCut", "uiKey": "powerCut", "priority": True}},
    {"type": "alarm", "always": False, "notificators": "web,traccar", "attributes": {"alarms": "lowBattery,lowPower", "uiKey": "lowBattery", "priority": True}},
    {"type": "alarm", "always": False, "notificators": "web,traccar", "attributes": {"alarms": "vibration,sos", "uiKey": "vibration", "priority": True}},
]


def notification_key(notification):
    """Identify a rule by (type, uiKey|alarms) so the three `alarm` rules stay distinct."""
    attributes = notification.get("attributes") or {}
    return (
        notification["type"],
        attributes.get("uiKey") or attributes.get("alarms") or notification["type"],
    )


def main():
    admin = login_or_bootstrap()
    print(f"Authenticated as {admin['email']} (id={admin['id']})")

    # 1. Server & User Preferences
    prefs = {
        "activeMapStyles": "googleRoad,googleHybrid,locationIqStreets,openFreeMap,osm",
        "positionItems": POPUP_ITEMS,
        "speedUnit": SPEED_UNIT,
        "distanceUnit": DISTANCE_UNIT,
        "timezone": TIMEZONE,
    }
    srv = api("GET", "/api/server")
    srv.setdefault("attributes", {}).update(prefs)
    srv["map"] = "googleRoad"
    api("PUT", "/api/server", srv)
    print("Updated /api/server preferences.")

    users = api("GET", "/api/users")
    for u in users:
        u.setdefault("attributes", {}).update(prefs)
        u["attributes"].pop("devicePrimary", None)
        u["attributes"].pop("deviceSecondary", None)
        u["map"] = "googleRoad"
        api("PUT", f"/api/users/{u['id']}", u)
        print(f"Updated preferences for user {u['email']} (id={u['id']}, admin={u.get('administrator', False)}).")

    # 2. Computed Attributes
    existing_attrs = {a["attribute"]: a for a in api("GET", "/api/attributes/computed?all=true")}
    attr_ids = []
    for spec in COMPUTED_ATTRIBUTES:
        cur = existing_attrs.get(spec["attribute"])
        if cur:
            spec_with_id = {**cur, **spec}
            res = api("PUT", f"/api/attributes/computed/{cur['id']}", spec_with_id)
            attr_ids.append(res["id"])
        else:
            res = api("POST", "/api/attributes/computed", spec)
            attr_ids.append(res["id"])
    print(f"Synced {len(attr_ids)} JEXL Computed Attributes: {attr_ids}")

    # 3. Saved Commands
    existing_cmds = {c["type"]: c for c in api("GET", "/api/commands?all=true")}
    cmd_ids = []
    for spec in SAVED_COMMANDS:
        cur = existing_cmds.get(spec["type"])
        if cur:
            spec_with_id = {**cur, **spec}
            res = api("PUT", f"/api/commands/{cur['id']}", spec_with_id)
            cmd_ids.append(res["id"])
        else:
            res = api("POST", "/api/commands", spec)
            cmd_ids.append(res["id"])
    print(f"Synced {len(cmd_ids)} Saved Commands: {cmd_ids}")

    # 4. Notifications (keyed by type + uiKey/alarms so the 3 `alarm` rules stay distinct)
    existing_notifs = {notification_key(n): n for n in api("GET", "/api/notifications?all=true")}
    for spec in NOTIFICATIONS:
        cur = existing_notifs.get(notification_key(spec))
        if cur:
            merged_attrs = {**(cur.get("attributes") or {}), **spec["attributes"]}
            api("PUT", f"/api/notifications/{cur['id']}", {**cur, **spec, "attributes": merged_attrs})
        else:
            api("POST", "/api/notifications", spec)
    # Ensure any extra user-created notification rules (e.g. deviceOffline) also carry FCM high priority
    for n in api("GET", "/api/notifications?all=true"):
        attrs = n.get("attributes") or {}
        if not attrs.get("priority"):
            api("PUT", f"/api/notifications/{n['id']}", {**n, "attributes": {**attrs, "priority": True}})
    wanted_notifs = {notification_key(spec) for spec in NOTIFICATIONS}
    notif_ids = [
        n["id"] for n in api("GET", "/api/notifications?all=true") if notification_key(n) in wanted_notifs
    ]
    print(f"Synced {len(notif_ids)} Push Notification rules (priority=True): {notif_ids}")

    # 5. Link every device & user to all Computed Attributes, Notification rules and Saved Commands
    devices = api("GET", "/api/devices?all=true")
    for d in devices:
        did = d["id"]
        if not d.get("category"):
            d["category"] = "motorcycle" if "150" in d["name"] else "car"
            api("PUT", f"/api/devices/{did}", d)
        for link in (
            [{"deviceId": did, "attributeId": aid} for aid in attr_ids]
            + [{"deviceId": did, "notificationId": nid} for nid in notif_ids]
            + [{"deviceId": did, "commandId": cid} for cid in cmd_ids]
        ):
            try:
                api("POST", "/api/permissions", link)
            except Exception:
                pass  # duplicate link
        print(
            f"Linked device '{d['name']}' (id={did}, uniqueId={d['uniqueId']}) to "
            f"{len(attr_ids)} attributes, {len(notif_ids)} notifications, and {len(cmd_ids)} commands."
        )

    for u in users:
        for link in (
            [{"userId": u["id"], "attributeId": aid} for aid in attr_ids]
            + [{"userId": u["id"], "notificationId": nid} for nid in notif_ids]
        ):
            try:
                api("POST", "/api/permissions", link)
            except Exception:
                pass  # duplicate link
        print(
            f"Linked user {u['email']} (id={u['id']}) to "
            f"{len(attr_ids)} attributes and {len(notif_ids)} notifications."
        )

    # 6. Share each user's geofences with their own managed sub-users (e.g. hassan -> zainab),
    #    never with admin or other tenants.
    for u in users:
        if u.get("administrator"):
            continue
        uid = u["id"]
        managed_users = [sub for sub in (api("GET", f"/api/users?userId={uid}") or []) if not sub.get("administrator")]
        if not managed_users:
            continue
        user_geofences = api("GET", f"/api/geofences?userId={uid}") or []
        for g in user_geofences:
            gid = g["id"]
            for sub in managed_users:
                try:
                    api("POST", "/api/permissions", {"userId": sub["id"], "geofenceId": gid})
                except Exception:
                    pass
        if user_geofences:
            print(
                f"Shared geofences {[g['id'] for g in user_geofences]} from {u['email']} "
                f"to managed accounts {[sub['email'] for sub in managed_users]}."
            )


if __name__ == "__main__":
    main()
