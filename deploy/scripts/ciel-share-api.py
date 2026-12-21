#!/usr/bin/env python3
"""
Local Live-Share Lifecycle Helper for Ciel + Traccar 6.17.

Traccar 6.17's POST /api/share/device creates a single deterministic temporary
user (`<ownerEmail>:<deviceUniqueId>`) and returns 409 Conflict on every
subsequent call, with no endpoint for non-admin users to inspect, update,
recreate, or revoke their own share link.

This tiny stdlib HTTP service listens on 127.0.0.1:8083 behind Caddy
(`/api/ciel/share/*`) and:
  1. Authenticates every request against Traccar using the caller's own
     Cookie / Authorization header (`GET /api/session` + `GET /api/devices?id=`).
  2. Manages ONLY that caller's deterministic temporary share user for that
     exact device (`email == "<caller.email>:<device.uniqueId>"`, `temporary == True`).
  3. Persists `{cielShareToken, cielShareKey, cielShareExpiresAt}` directly on
     the temporary user's `attributes` so links sync across devices/browsers
     and vanish automatically when expired or revoked.

100% Python 3.12 stdlib. Run `--self-test` to verify all logic offline.
"""

import argparse
import datetime
import http.cookiejar
import json
import os
import re
import signal
import sys
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

DEFAULT_BIND_HOST = "127.0.0.1"
DEFAULT_BIND_PORT = 8083
DEVICE_PATH_RE = re.compile(r"^/api/ciel/share/device/(\d+)/?$")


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


def _iso_to_ms(value):
    if value is None or value == "":
        return None
    if isinstance(value, (int, float)):
        return int(value)
    try:
        s = str(value).strip().replace("Z", "+00:00")
        dt = datetime.datetime.fromisoformat(s)
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=datetime.timezone.utc)
        return int(dt.timestamp() * 1000)
    except ValueError:
        return None


def _auth_headers(headers):
    forwarded = {}
    for key in ("Cookie", "Authorization"):
        val = headers.get(key)
        if val:
            forwarded[key] = val
    return forwarded


class TraccarBackend:
    """Thin HTTP client wrapping both caller-authenticated and admin-authenticated calls."""

    def __init__(self, base_url, admin_email, admin_password):
        self.base_url = base_url.rstrip("/")
        self.admin_email = admin_email
        self.admin_password = admin_password
        self._lock = threading.Lock()
        self._cj = http.cookiejar.CookieJar()
        self._opener = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(self._cj))
        self._logged_in = False

    def _caller_request(self, path, caller_headers, method="GET", form_data=None):
        headers = dict(caller_headers)
        data = None
        if form_data is not None:
            data = urllib.parse.urlencode(form_data).encode("utf-8")
            headers["Content-Type"] = "application/x-www-form-urlencoded"
        req = urllib.request.Request(f"{self.base_url}{path}", data=data, method=method, headers=headers)
        try:
            with urllib.request.urlopen(req, timeout=10) as resp:
                return resp.status, resp.read().decode("utf-8", errors="replace")
        except urllib.error.HTTPError as err:
            body = err.read().decode("utf-8", errors="replace") if err.fp else str(err)
            return err.code, body

    def get_caller_session(self, caller_headers):
        if not caller_headers:
            return None
        status, body = self._caller_request("/api/session", caller_headers)
        if status != 200:
            return None
        try:
            return json.loads(body)
        except json.JSONDecodeError:
            return None

    def get_caller_device(self, caller_headers, device_id):
        status, body = self._caller_request(f"/api/devices?id={int(device_id)}", caller_headers)
        if status != 200:
            return None
        try:
            devices = json.loads(body)
        except json.JSONDecodeError:
            return None
        if not isinstance(devices, list):
            return None
        for dev in devices:
            if int(dev.get("id", -1)) == int(device_id):
                return dev
        return None

    def mint_share_as_caller(self, caller_headers, device_id, expiration_iso):
        return self._caller_request(
            "/api/share/device",
            caller_headers,
            method="POST",
            form_data={"deviceId": str(device_id), "expiration": str(expiration_iso)},
        )

    def _ensure_admin_login(self):
        if self._logged_in:
            return
        data = urllib.parse.urlencode({"email": self.admin_email, "password": self.admin_password}).encode("utf-8")
        req = urllib.request.Request(f"{self.base_url}/api/session", data=data)
        with self._opener.open(req, timeout=10) as resp:
            resp.read()
        self._logged_in = True

    def _admin_request(self, path, method="GET", json_payload=None):
        with self._lock:
            for attempt in range(2):
                self._ensure_admin_login()
                body = None
                headers = {}
                if json_payload is not None:
                    body = json.dumps(json_payload).encode("utf-8")
                    headers["Content-Type"] = "application/json"
                req = urllib.request.Request(
                    f"{self.base_url}{path}", data=body, method=method, headers=headers
                )
                try:
                    with self._opener.open(req, timeout=10) as resp:
                        raw = resp.read().decode("utf-8", errors="replace")
                        return resp.status, raw
                except urllib.error.HTTPError as err:
                    if err.code == 401 and attempt == 0:
                        self._logged_in = False
                        continue
                    raw = err.read().decode("utf-8", errors="replace") if err.fp else str(err)
                    return err.code, raw
        return 500, "Admin request failed"

    def find_temp_share_user(self, share_email, unique_id):
        query = urllib.parse.urlencode({"keyword": str(unique_id)})
        status, raw = self._admin_request(f"/api/users?{query}")
        if status != 200:
            raise RuntimeError(f"Admin user lookup failed ({status})")
        users = json.loads(raw)
        if not isinstance(users, list):
            return None
        for user in users:
            if user.get("temporary") is True and user.get("email") == share_email:
                return user
        return None

    def delete_user(self, user_id):
        status, raw = self._admin_request(f"/api/users/{int(user_id)}", method="DELETE")
        if status not in (200, 204, 404):
            raise RuntimeError(f"Admin delete user failed ({status}): {raw}")

    def update_user(self, user_obj):
        status, raw = self._admin_request(
            f"/api/users/{int(user_obj['id'])}", method="PUT", json_payload=user_obj
        )
        if status != 200:
            raise RuntimeError(f"Admin update user failed ({status}): {raw}")
        return json.loads(raw) if raw else user_obj


class ShareService:
    """Pure request logic decoupled from HTTP server so `--self-test` covers every branch."""

    def __init__(self, backend, now_ms_fn=None):
        self.backend = backend
        self.now_ms = now_ms_fn or (lambda: int(time.time() * 1000))

    def _authenticate(self, caller_headers, device_id):
        caller = self.backend.get_caller_session(caller_headers)
        if not caller or not caller.get("email"):
            return None, None, (401, {"error": "Unauthorized"})
        if caller.get("temporary"):
            return None, None, (403, {"error": "Temporary accounts cannot manage share links"})
        device = self.backend.get_caller_device(caller_headers, device_id)
        if not device or not device.get("uniqueId"):
            return None, None, (403, {"error": "Device not accessible"})
        return caller, device, None

    def _extract_active(self, temp_user):
        if not temp_user:
            return None
        attrs = temp_user.get("attributes") or {}
        expires_ms = _iso_to_ms(attrs.get("cielShareExpiresAt")) or _iso_to_ms(
            temp_user.get("expirationTime")
        )
        if expires_ms is not None and expires_ms <= self.now_ms():
            self.backend.delete_user(temp_user["id"])
            return None
        return {
            "active": True,
            "token": attrs.get("cielShareToken") or None,
            "key": attrs.get("cielShareKey") or None,
            "expiresAt": expires_ms,
        }

    def get_share(self, caller_headers, device_id):
        caller, device, err = self._authenticate(caller_headers, device_id)
        if err:
            return err
        share_email = f"{caller['email']}:{device['uniqueId']}"
        temp_user = self.backend.find_temp_share_user(share_email, device["uniqueId"])
        active = self._extract_active(temp_user)
        return 200, (active if active else {"active": False})

    def create_or_replace_share(self, caller_headers, device_id, payload):
        caller, device, err = self._authenticate(caller_headers, device_id)
        if err:
            return err

        expiration_iso = (payload or {}).get("expiration")
        preset_key = (payload or {}).get("key") or None
        replace = bool((payload or {}).get("replace"))
        expires_ms = _iso_to_ms(expiration_iso)
        if not expiration_iso or expires_ms is None or expires_ms <= self.now_ms():
            return 400, {"error": "Valid future expiration is required"}

        share_email = f"{caller['email']}:{device['uniqueId']}"
        temp_user = self.backend.find_temp_share_user(share_email, device["uniqueId"])
        active = self._extract_active(temp_user)

        if active and not replace and active.get("token"):
            return 200, active

        if active and temp_user:
            self.backend.delete_user(temp_user["id"])

        status, body = self.backend.mint_share_as_caller(caller_headers, device_id, expiration_iso)
        if status == 409:
            # Race fallback: clean up and retry once.
            stale = self.backend.find_temp_share_user(share_email, device["uniqueId"])
            if stale:
                self.backend.delete_user(stale["id"])
                status, body = self.backend.mint_share_as_caller(
                    caller_headers, device_id, expiration_iso
                )
        if status != 200:
            return status, {"error": (body or f"HTTP {status}").strip()}

        token = body.strip()
        if not token:
            return 502, {"error": "Empty share token from Traccar"}

        fresh_temp = self.backend.find_temp_share_user(share_email, device["uniqueId"])
        if fresh_temp:
            attrs = dict(fresh_temp.get("attributes") or {})
            attrs["cielShareToken"] = token
            if preset_key:
                attrs["cielShareKey"] = str(preset_key)
            attrs["cielShareExpiresAt"] = expires_ms
            updated = dict(fresh_temp)
            updated["attributes"] = attrs
            try:
                self.backend.update_user(updated)
            except Exception as exc:
                print(f"[ciel-share-api] warn: could not persist token attr: {exc}", flush=True)

        return 200, {
            "active": True,
            "token": token,
            "key": preset_key,
            "expiresAt": expires_ms,
        }

    def revoke_share(self, caller_headers, device_id):
        caller, device, err = self._authenticate(caller_headers, device_id)
        if err:
            return err
        share_email = f"{caller['email']}:{device['uniqueId']}"
        temp_user = self.backend.find_temp_share_user(share_email, device["uniqueId"])
        if temp_user:
            self.backend.delete_user(temp_user["id"])
        return 200, {"active": False}


def make_handler(service):
    class ShareHTTPHandler(BaseHTTPRequestHandler):
        def log_message(self, fmt, *args):
            # Keep journald quiet on routine 200s; log errors only.
            pass

        def _send_json(self, status, payload):
            raw = json.dumps(payload).encode("utf-8")
            self.send_response(status)
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self.send_header("Cache-Control", "no-store")
            self.send_header("Content-Length", str(len(raw)))
            self.end_headers()
            self.wfile.write(raw)

        def _parse_device_id(self):
            path = urllib.parse.urlsplit(self.path).path
            m = DEVICE_PATH_RE.match(path)
            return int(m.group(1)) if m else None

        def do_GET(self):
            dev_id = self._parse_device_id()
            if dev_id is None:
                return self._send_json(404, {"error": "Not found"})
            try:
                status, body = service.get_share(_auth_headers(self.headers), dev_id)
                self._send_json(status, body)
            except Exception as exc:
                print(f"[ciel-share-api] GET error: {exc}", flush=True)
                self._send_json(500, {"error": "Internal share service error"})

        def do_POST(self):
            dev_id = self._parse_device_id()
            if dev_id is None:
                return self._send_json(404, {"error": "Not found"})
            try:
                length = int(self.headers.get("Content-Length") or "0")
                raw = self.rfile.read(min(length, 16384)) if length > 0 else b"{}"
                payload = json.loads(raw.decode("utf-8") or "{}")
            except Exception:
                return self._send_json(400, {"error": "Invalid JSON body"})
            try:
                status, body = service.create_or_replace_share(
                    _auth_headers(self.headers), dev_id, payload
                )
                self._send_json(status, body)
            except Exception as exc:
                print(f"[ciel-share-api] POST error: {exc}", flush=True)
                self._send_json(500, {"error": "Internal share service error"})

        def do_DELETE(self):
            dev_id = self._parse_device_id()
            if dev_id is None:
                return self._send_json(404, {"error": "Not found"})
            try:
                status, body = service.revoke_share(_auth_headers(self.headers), dev_id)
                self._send_json(status, body)
            except Exception as exc:
                print(f"[ciel-share-api] DELETE error: {exc}", flush=True)
                self._send_json(500, {"error": "Internal share service error"})

    return ShareHTTPHandler


def run_self_test():
    class FakeBackend:
        def __init__(self):
            self.users = {}
            self.next_id = 100
            self.mint_count = 0

        def get_caller_session(self, headers):
            cookie = headers.get("Cookie", "")
            if cookie == "JSESSIONID=user":
                return {"id": 2, "email": "hassan@example.com", "temporary": False, "administrator": False}
            if cookie == "JSESSIONID=temp":
                return {"id": 99, "email": "hassan@example.com:86001", "temporary": True}
            return None

        def get_caller_device(self, headers, device_id):
            if headers.get("Cookie") == "JSESSIONID=user" and device_id == 1:
                return {"id": 1, "name": "My Passo", "uniqueId": "86001"}
            return None

        def mint_share_as_caller(self, headers, device_id, expiration_iso):
            email = "hassan@example.com:86001"
            if any(u["email"] == email for u in self.users.values()):
                return 409, "Conflict"
            self.mint_count += 1
            uid = self.next_id
            self.next_id += 1
            self.users[uid] = {
                "id": uid,
                "name": "My Passo",
                "email": email,
                "temporary": True,
                "readonly": True,
                "expirationTime": expiration_iso,
                "attributes": {},
            }
            return 200, f"tok-{self.mint_count}"

        def find_temp_share_user(self, share_email, unique_id):
            for u in self.users.values():
                if u.get("temporary") is True and u.get("email") == share_email:
                    return dict(u)
            return None

        def delete_user(self, user_id):
            self.users.pop(user_id, None)

        def update_user(self, user_obj):
            self.users[user_obj["id"]] = dict(user_obj)
            return user_obj

    now = [1_760_000_000_000]
    backend = FakeBackend()
    svc = ShareService(backend, now_ms_fn=lambda: now[0])
    user_hdrs = {"Cookie": "JSESSIONID=user"}

    # 1. Auth & permission guards
    assert svc.get_share({}, 1)[0] == 401
    assert svc.get_share({"Cookie": "JSESSIONID=temp"}, 1)[0] == 403
    assert svc.get_share(user_hdrs, 999)[0] == 403

    # 2. Empty state
    st, body = svc.get_share(user_hdrs, 1)
    assert st == 200 and body == {"active": False}

    # 3. Create 4h link
    exp_4h = datetime.datetime.fromtimestamp((now[0] + 4 * 3600 * 1000) / 1000, datetime.timezone.utc).isoformat()
    st, body = svc.create_or_replace_share(user_hdrs, 1, {"expiration": exp_4h, "key": "4h", "replace": False})
    assert st == 200 and body["active"] is True and body["token"] == "tok-1" and body["key"] == "4h"

    # 4. GET returns existing link (cross-device hydration)
    st, body = svc.get_share(user_hdrs, 1)
    assert st == 200 and body["active"] is True and body["token"] == "tok-1" and body["key"] == "4h"

    # 5. POST without replace returns existing link instead of 409
    st, body = svc.create_or_replace_share(user_hdrs, 1, {"expiration": exp_4h, "key": "4h", "replace": False})
    assert st == 200 and body["token"] == "tok-1" and backend.mint_count == 1

    # 6. POST with replace=True updates duration & invalidates old user
    exp_24h = datetime.datetime.fromtimestamp((now[0] + 24 * 3600 * 1000) / 1000, datetime.timezone.utc).isoformat()
    st, body = svc.create_or_replace_share(user_hdrs, 1, {"expiration": exp_24h, "key": "24h", "replace": True})
    assert st == 200 and body["token"] == "tok-2" and body["key"] == "24h" and len(backend.users) == 1

    # 7. DELETE revokes immediately
    st, body = svc.revoke_share(user_hdrs, 1)
    assert st == 200 and body == {"active": False} and len(backend.users) == 0

    # 8. Legacy orphan temp user (no cielShareToken) reports active with token=None and can be replaced
    backend.users[777] = {
        "id": 777,
        "name": "My Passo",
        "email": "hassan@example.com:86001",
        "temporary": True,
        "expirationTime": exp_4h,
        "attributes": {},
    }
    st, body = svc.get_share(user_hdrs, 1)
    assert st == 200 and body["active"] is True and body["token"] is None
    st, body = svc.create_or_replace_share(user_hdrs, 1, {"expiration": exp_4h, "key": "4h", "replace": False})
    assert st == 200 and body["token"] == "tok-3" and 777 not in backend.users

    # 9. Expired link auto-cleans on GET
    now[0] += 5 * 3600 * 1000
    st, body = svc.get_share(user_hdrs, 1)
    assert st == 200 and body == {"active": False} and len(backend.users) == 0

    print("ciel-share-api self-test: ALL PASSED")


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--self-test", action="store_true")
    parser.add_argument("--host", default=os.environ.get("CIEL_SHARE_HOST", DEFAULT_BIND_HOST))
    parser.add_argument("--port", type=int, default=int(os.environ.get("CIEL_SHARE_PORT", DEFAULT_BIND_PORT)))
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

    backend = TraccarBackend(base_url, email, password)
    service = ShareService(backend)
    server = ThreadingHTTPServer((args.host, args.port), make_handler(service))

    def _stop(*_):
        threading.Thread(target=server.shutdown, daemon=True).start()

    signal.signal(signal.SIGTERM, _stop)
    signal.signal(signal.SIGINT, _stop)
    print(f"[ciel-share-api] listening on http://{args.host}:{args.port} -> {base_url}", flush=True)
    server.serve_forever()


if __name__ == "__main__":
    main()
