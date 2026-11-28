#!/usr/bin/env python3
"""
Silent At-the-Pump Fuel Stop Detector for the local Traccar server.

Watches every online vehicle's ACC & speed state. When a vehicle stops with
ACC OFF for >= 60s inside either:
  1. A previously learned Saved Pump (`device.attributes.fuelLedger.savedPumps`), or
  2. An OpenStreetMap `amenity=fuel` POI within 55m (grid-cached locally),

it appends a Pending Refuel with the frozen GPS odometer to
`device.attributes.fuelLedger.pending` via `PUT /api/devices/:id`.

100% Python 3.12 stdlib. Run `--self-test` to verify all logic offline.
"""

import argparse
import datetime
import http.cookiejar
import json
import math
import os
import signal
import sys
import time
import urllib.parse
import urllib.request

POLL_SEC = 20
ACC_OFF_MIN_SEC = 60          # Golden moment: sitting at the pump with engine off
MAX_PARKED_SPEED_KN = 1.0
SAVED_PUMP_RADIUS_M = 60.0
LOCAL_CATALOG_RADIUS_M = 75.0
OSM_SEARCH_RADIUS_M = 55
DEDUP_RADIUS_M = 100.0
DEDUP_WINDOW_SEC = 45 * 60
MAX_PENDING = 10
OVERPASS_URL = "https://overpass-api.de/api/interpreter"
OVERPASS_TIMEOUT_SEC = 6
VPS_CATALOG_PATH = "/root/traccar/data/karachi-fuel-stations.json"
REPO_CATALOG_PATH = os.path.join(
    os.path.dirname(os.path.abspath(__file__)), "..", "data", "karachi-fuel-stations.json"
)
DEFAULT_CATALOG_PATH = VPS_CATALOG_PATH if os.path.isfile(VPS_CATALOG_PATH) else REPO_CATALOG_PATH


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


def haversine_m(lat1, lon1, lat2, lon2):
    r = 6371000.0
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp = math.radians(lat2 - lat1)
    dl = math.radians(lon2 - lon1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2.0 * r * math.atan2(math.sqrt(a), math.sqrt(1.0 - a))


def _iso_to_epoch(iso_str):
    if not iso_str:
        return None
    try:
        s = str(iso_str).replace("Z", "+00:00")
        return datetime.datetime.fromisoformat(s).timestamp()
    except ValueError:
        return None


def _normalize_ledger(raw):
    if not isinstance(raw, dict):
        raw = {}
    return {
        "lastPricePerLiter": raw.get("lastPricePerLiter", 275),
        "pending": list(raw.get("pending") or []),
        "entries": list(raw.get("entries") or []),
        "savedPumps": list(raw.get("savedPumps") or []),
        "dismissedStops": list(raw.get("dismissedStops") or []),
    }


def load_local_catalog(path=None):
    candidates = [path] if path else [
        os.environ.get("FUEL_STATIONS_CATALOG", ""),
        VPS_CATALOG_PATH,
        REPO_CATALOG_PATH,
    ]
    for target in candidates:
        if not target or not os.path.isfile(target):
            continue
        try:
            with open(target, "r", encoding="utf-8") as fh:
                data = json.load(fh)
            return data if isinstance(data, list) else []
        except Exception:
            return []
    return []


def match_local_catalog(catalog, lat, lon):
    for p in catalog or []:
        plat, plon = p.get("lat"), p.get("lon")
        if plat is None or plon is None:
            continue
        if haversine_m(lat, lon, float(plat), float(plon)) <= LOCAL_CATALOG_RADIUS_M:
            return p.get("name") or p.get("brand") or "Fuel Station"
    return None


FUEL_ADDRESS_KEYWORDS = (
    "shell",
    "pso",
    "total parco",
    "hascol",
    "attock",
    "byco",
    "caltex",
    "petrol",
    "filling station",
    "fuel station",
    "service station",
    "cng",
)


def match_address_keyword(address):
    if not address:
        return None
    low = str(address).lower()
    for kw in FUEL_ADDRESS_KEYWORDS:
        if kw in low:
            # Return the first comma-separated segment as a clean station name
            first = str(address).split(",")[0].strip()
            return first or "Fuel Station"
    return None


def match_saved_pump(saved_pumps, lat, lon):
    for p in saved_pumps or []:
        plat, plon = p.get("lat"), p.get("lon")
        if plat is None or plon is None:
            continue
        if haversine_m(lat, lon, float(plat), float(plon)) <= SAVED_PUMP_RADIUS_M:
            return p.get("name") or "Saved Fuel Pump"
    return None


def is_recently_handled(ledger, lat, lon, now_epoch):
    """Return True if this pump stop is already pending, logged, or dismissed."""
    buckets = [
        (ledger.get("pending") or [], "detectedAt"),
        (ledger.get("entries") or [], "loggedAt"),
        (ledger.get("dismissedStops") or [], "at"),
    ]
    for items, ts_key in buckets:
        for item in items:
            ts = _iso_to_epoch(item.get(ts_key))
            if ts is None or abs(now_epoch - ts) > DEDUP_WINDOW_SEC:
                continue
            ilat, ilon = item.get("lat"), item.get("lon")
            if ilat is None or ilon is None:
                return True
            if haversine_m(lat, lon, float(ilat), float(ilon)) <= DEDUP_RADIUS_M:
                return True
    return False


class OsmFuelLookup:
    """Grid-cached (~110m) OpenStreetMap `amenity=fuel` lookup."""

    def __init__(self, fetcher=None):
        self._cache = {}
        self._fetcher = fetcher or self._overpass_fetch

    @staticmethod
    def _grid_key(lat, lon):
        return (round(lat, 3), round(lon, 3))

    @staticmethod
    def _overpass_fetch(lat, lon):
        query = (
            f'[out:json][timeout:5];'
            f'(node["amenity"="fuel"](around:{OSM_SEARCH_RADIUS_M},{lat:.6f},{lon:.6f});'
            f'way["amenity"="fuel"](around:{OSM_SEARCH_RADIUS_M},{lat:.6f},{lon:.6f}););'
            f'out center 1;'
        )
        data = urllib.parse.urlencode({"data": query}).encode("utf-8")
        req = urllib.request.Request(
            OVERPASS_URL,
            data=data,
            headers={"User-Agent": "traccar-sinotrack-fuel-detector/1.0"},
        )
        try:
            with urllib.request.urlopen(req, timeout=OVERPASS_TIMEOUT_SEC) as resp:
                payload = json.loads(resp.read().decode("utf-8"))
        except Exception:
            return None
        elements = payload.get("elements") or []
        if not elements:
            return False
        tags = elements[0].get("tags") or {}
        name = tags.get("name") or tags.get("brand") or tags.get("operator") or "Fuel Station"
        return name

    def find_station(self, lat, lon):
        key = self._grid_key(lat, lon)
        if key in self._cache:
            val = self._cache[key]
            return val if isinstance(val, str) else None
        res = self._fetcher(lat, lon)
        if res is not None:
            self._cache[key] = res
        return res if isinstance(res, str) else None


def evaluate_device_stop(device, position, tracker_state, now_epoch, osm_lookup, local_catalog=None):
    """Pure decision step for one device.

    Returns `(updated_ledger_or_None, new_pending_item_or_None)`.
    Mutates `tracker_state[dev_id]` with ACC-off start timestamp.
    """
    dev_id = device["id"]
    if device.get("status") != "online" or not position:
        tracker_state.pop(dev_id, None)
        return None, None

    attrs = position.get("attributes") or {}
    ignition = bool(attrs.get("ignition"))
    speed = float(position.get("speed") or 0.0)
    lat = position.get("latitude")
    lon = position.get("longitude")
    if lat is None or lon is None:
        return None, None

    state = tracker_state.setdefault(dev_id, {"acc_off_since": None, "saw_drive": False})
    if ignition or speed > MAX_PARKED_SPEED_KN:
        state["acc_off_since"] = None
        state["saw_drive"] = True
        return None, None

    if state["acc_off_since"] is None:
        state["acc_off_since"] = now_epoch
        return None, None

    stopped_sec = now_epoch - state["acc_off_since"]
    if not state["saw_drive"] or stopped_sec < ACC_OFF_MIN_SEC:
        return None, None

    ledger = _normalize_ledger((device.get("attributes") or {}).get("fuelLedger"))
    if is_recently_handled(ledger, lat, lon, now_epoch):
        return None, None

    station_name = match_saved_pump(ledger["savedPumps"], lat, lon)
    source = "saved"
    if not station_name:
        station_name = match_address_keyword(position.get("address"))
        source = "address"
    if not station_name and local_catalog:
        station_name = match_local_catalog(local_catalog, lat, lon)
        source = "catalog"
    if not station_name:
        station_name = osm_lookup.find_station(lat, lon)
        source = "osm"
    if not station_name:
        return None, None

    total_dist_m = attrs.get("totalDistance")
    gps_odo_km = round(float(total_dist_m) / 1000.0, 1) if total_dist_m else None

    dist_since_last = None
    if gps_odo_km is not None and ledger["entries"]:
        prev_odo = ledger["entries"][0].get("gpsOdometerKm")
        if prev_odo is not None and gps_odo_km > float(prev_odo):
            dist_since_last = round(gps_odo_km - float(prev_odo), 1)

    now_iso = datetime.datetime.fromtimestamp(now_epoch, tz=datetime.timezone.utc).isoformat()
    pending_item = {
        "id": f"pf_{int(now_epoch)}",
        "stationName": station_name,
        "lat": round(float(lat), 6),
        "lon": round(float(lon), 6),
        "detectedAt": now_iso,
        "stoppedDurationSec": int(stopped_sec),
        "gpsOdometerKm": gps_odo_km,
        "distanceSinceLastKm": dist_since_last,
        "source": source,
    }
    ledger["pending"] = ([pending_item] + ledger["pending"])[:MAX_PENDING]
    return ledger, pending_item


class TraccarClient:
    def __init__(self, base_url, email, password):
        self.base_url = base_url.rstrip("/")
        self.email = email
        self.password = password
        self.cj = http.cookiejar.CookieJar()
        self.opener = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(self.cj))

    def login(self):
        data = urllib.parse.urlencode({"email": self.email, "password": self.password}).encode()
        req = urllib.request.Request(f"{self.base_url}/api/session", data=data)
        with self.opener.open(req, timeout=10) as resp:
            resp.read()

    def get_json(self, path):
        with self.opener.open(f"{self.base_url}{path}", timeout=10) as resp:
            return json.loads(resp.read().decode("utf-8"))

    def put_json(self, path, payload):
        body = json.dumps(payload).encode("utf-8")
        req = urllib.request.Request(
            f"{self.base_url}{path}",
            data=body,
            method="PUT",
            headers={"Content-Type": "application/json"},
        )
        with self.opener.open(req, timeout=10) as resp:
            return json.loads(resp.read().decode("utf-8"))

    def post_json(self, path, payload):
        body = json.dumps(payload).encode("utf-8")
        req = urllib.request.Request(
            f"{self.base_url}{path}",
            data=body,
            method="POST",
            headers={"Content-Type": "application/json"},
        )
        with self.opener.open(req, timeout=10) as resp:
            return resp.read()

    def notify_device_owners(self, device_id, subject, body):
        """Send a push notification via Traccar 6.x to all users linked to `device_id`."""
        users = self.get_json(f"/api/users?deviceId={device_id}")
        msg = {"subject": subject, "body": body}
        for user in users:
            uid = user.get("id")
            if not uid:
                continue
            for channel in ("traccar", "web"):
                try:
                    self.post_json(f"/api/notifications/send/{channel}?userId={uid}", msg)
                except Exception:
                    pass


def run_self_test():
    # 1. Haversine sanity (same point = 0, ~40m offset)
    assert haversine_m(24.8138, 67.0301, 24.8138, 67.0301) == 0.0
    assert 30 < haversine_m(24.8138, 67.0301, 24.8142, 67.0301) < 55

    # 2. Grid-cached OSM lookup hits fetcher once per cell
    calls = []
    def fake_osm(lat, lon):
        calls.append((lat, lon))
        return "PSO Clifton" if abs(lat - 24.8138) < 0.01 else False

    osm = OsmFuelLookup(fetcher=fake_osm)
    tracker_state = {}
    t0 = 1732194000.0

    dev = {
        "id": 1,
        "name": "My Passo",
        "status": "online",
        "attributes": {
            "fuelLedger": {
                "lastPricePerLiter": 275,
                "pending": [],
                "entries": [{"gpsOdometerKm": 14535.8, "loggedAt": "2026-11-10T10:00:00+00:00"}],
                "savedPumps": [],
                "dismissedStops": [],
            }
        },
    }
    pos_driving = {
        "deviceId": 1,
        "latitude": 24.8138,
        "longitude": 67.0301,
        "speed": 15.0,
        "attributes": {"ignition": True, "totalDistance": 14820400},
    }
    pos_parked = {
        "deviceId": 1,
        "latitude": 24.8138,
        "longitude": 67.0301,
        "speed": 0.0,
        "attributes": {"ignition": False, "totalDistance": 14820400},
    }

    # Drive observed first
    assert evaluate_device_stop(dev, pos_driving, tracker_state, t0, osm) == (None, None)
    # ACC OFF at t0+20 -> starts timer, not yet 60s
    assert evaluate_device_stop(dev, pos_parked, tracker_state, t0 + 20, osm) == (None, None)
    # ACC OFF at t0+60 (40s elapsed) -> still waiting
    assert evaluate_device_stop(dev, pos_parked, tracker_state, t0 + 60, osm) == (None, None)
    # ACC OFF at t0+85 (65s elapsed) -> golden moment triggers!
    updated, pending = evaluate_device_stop(dev, pos_parked, tracker_state, t0 + 85, osm)
    assert updated is not None and pending is not None
    assert pending["stationName"] == "PSO Clifton"
    assert pending["source"] == "osm"
    assert pending["gpsOdometerKm"] == 14820.4
    assert pending["distanceSinceLastKm"] == 284.6
    assert len(calls) == 1

    # 3. Duplicate suppression while still pending
    dev["attributes"]["fuelLedger"] = updated
    assert evaluate_device_stop(dev, pos_parked, tracker_state, t0 + 120, osm) == (None, None)

    # 4. Dismissed stop suppression
    dev["attributes"]["fuelLedger"]["pending"] = []
    dev["attributes"]["fuelLedger"]["dismissedStops"] = [
        {"at": pending["detectedAt"], "lat": 24.8138, "lon": 67.0301}
    ]
    assert evaluate_device_stop(dev, pos_parked, tracker_state, t0 + 150, osm) == (None, None)

    # 5. Saved pump local match bypasses OSM completely
    dev["attributes"]["fuelLedger"]["dismissedStops"] = []
    dev["attributes"]["fuelLedger"]["savedPumps"] = [
        {"name": "My Usual Shell", "lat": 24.8600, "lon": 67.0700}
    ]
    pos_shell_drive = {
        "deviceId": 1, "latitude": 24.8600, "longitude": 67.0700, "speed": 10.0,
        "attributes": {"ignition": True, "totalDistance": 14900000},
    }
    pos_shell_park = {
        "deviceId": 1, "latitude": 24.8601, "longitude": 67.0700, "speed": 0.0,
        "attributes": {"ignition": False, "totalDistance": 14900000},
    }
    evaluate_device_stop(dev, pos_shell_drive, tracker_state, t0 + 5000, osm)
    evaluate_device_stop(dev, pos_shell_park, tracker_state, t0 + 5020, osm)
    upd2, pend2 = evaluate_device_stop(dev, pos_shell_park, tracker_state, t0 + 5090, osm)
    assert pend2 is not None and pend2["stationName"] == "My Usual Shell"
    assert pend2["source"] == "saved"
    assert len(calls) == 1  # OSM was NOT called for saved pump

    # 6. Local Karachi catalog rehearsal: Pakistan State Oil - Tauheed Commercial (Tauheed Commercial Area)
    catalog = load_local_catalog()
    pos_hf_drive = {
        "deviceId": 1, "latitude": 24.80870, "longitude": 67.03684, "speed": 18.0,
        "attributes": {"ignition": True, "totalDistance": 15025000},
    }
    pos_hf_park = {
        "deviceId": 1, "latitude": 24.80795, "longitude": 67.03684, "speed": 0.0,
        "attributes": {"ignition": False, "totalDistance": 15025000},
    }
    evaluate_device_stop(dev, pos_hf_drive, tracker_state, t0 + 9000, osm, catalog)
    evaluate_device_stop(dev, pos_hf_park, tracker_state, t0 + 9020, osm, catalog)
    upd3, pend3 = evaluate_device_stop(dev, pos_hf_park, tracker_state, t0 + 9090, osm, catalog)
    assert pend3 is not None
    assert pend3["stationName"] == "Pakistan State Oil - Tauheed Commercial"
    assert pend3["source"] == "catalog"
    assert len(calls) == 1  # Zero Overpass calls needed!

    print("traccar-fuel-detector self-test: ALL PASSED")


def main():
    parser = argparse.ArgumentParser(description="Silent At-the-Pump Fuel Stop Detector")
    parser.add_argument("--self-test", action="store_true", help="Run offline self-tests")
    args = parser.parse_args()
    if args.self_test:
        run_self_test()
        return

    _load_dotenv()
    base_url = os.environ.get("TRACCAR_URL", "http://127.0.0.1:8082")
    email = os.environ.get("TRACCAR_ADMIN_EMAIL", "admin@traccar.local")
    password = os.environ.get("TRACCAR_ADMIN_PW", "")
    if not password:
        sys.exit("TRACCAR_ADMIN_PW is required")

    client = TraccarClient(base_url, email, password)
    osm = OsmFuelLookup()
    catalog = load_local_catalog()
    tracker_state = {}
    stop_flag = False

    def _stop(*_):
        nonlocal stop_flag
        stop_flag = True

    signal.signal(signal.SIGTERM, _stop)
    signal.signal(signal.SIGINT, _stop)

    print(
        f"[fuel-detector] watching {base_url} every {POLL_SEC}s "
        f"(catalog={len(catalog)} stations)",
        flush=True,
    )

    logged_in = False
    while not stop_flag:
        try:
            if not logged_in:
                client.login()
                logged_in = True
            devices = client.get_json("/api/devices?all=true")
            positions = {p["deviceId"]: p for p in client.get_json("/api/positions")}
            now_epoch = time.time()
            for dev in devices:
                pos = positions.get(dev["id"])
                updated_ledger, pending = evaluate_device_stop(
                    dev, pos, tracker_state, now_epoch, osm, catalog
                )
                if updated_ledger and pending:
                    fresh = client.get_json(f"/api/devices/{dev['id']}") or dev
                    fresh_attrs = dict(fresh.get("attributes") or {})
                    fresh_ledger = _normalize_ledger(fresh_attrs.get("fuelLedger"))
                    if not any(p.get("id") == pending["id"] for p in fresh_ledger["pending"]):
                        fresh_ledger["pending"] = ([pending] + fresh_ledger["pending"])[:MAX_PENDING]
                    fresh_attrs["fuelLedger"] = fresh_ledger
                    payload = dict(fresh)
                    payload["attributes"] = fresh_attrs
                    client.put_json(f"/api/devices/{dev['id']}", payload)
                    dist_part = (
                        f" (+{pending['distanceSinceLastKm']:.0f} km since last fill)"
                        if pending.get("distanceSinceLastKm")
                        else ""
                    )
                    client.notify_device_owners(
                        dev["id"],
                        f"{dev['name']} · At {pending['stationName']}",
                        f"Refueling? Tap to log liters & PKR{dist_part}.",
                    )
                    print(
                        f"[fuel-detector] pending refuel + push sent for {dev['name']} at "
                        f"{pending['stationName']} ({pending['source']})",
                        flush=True,
                    )
        except Exception as exc:
            logged_in = False
            print(f"[fuel-detector] poll error: {exc}", flush=True)
        time.sleep(POLL_SEC)


if __name__ == "__main__":
    main()
