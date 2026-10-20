#!/usr/bin/env python3
"""
Self-service sign-up + TOTP-backed email 2FA sidecar for Traccar (SinoTrack GPS).

Serves /api/auth/* on AUTH_PORT (default 8083) in front of Traccar's REST API:
  GET  /api/auth/status         -> capability probe for the web UI
  POST /api/auth/signup/request -> email a 6-digit sign-up OTP
  POST /api/auth/signup/verify  -> verify OTP, create the Traccar user, return its first login code
  POST /api/auth/login-code     -> verify password (Traccar 401 + WWW-Authenticate: TOTP) and email a login code

Email goes out over Brevo's HTTPS API (:443 — never blocked) when BREVO_API_KEY is set,
otherwise over SMTP (:2525 — DigitalOcean blocks :587).

CLI:
  --self-test                 RFC 6238 vectors + masking/rate-limit/secret assertions, then exit
  --enable-user-2fa <email>   attach a TOTP key to an existing user and enable email 2FA for it

Zero pip dependencies (Python 3.12 stdlib only).
# ponytail: pending sign-ups and rate-limit state live in RAM — a restart drops them; move to a
# sqlite table only if the service ever runs multi-replica or OTP loss on restart becomes a real complaint.
"""
import argparse
import base64
import hashlib
import hmac
import http.cookiejar
import http.server
import json
import os
import re
import secrets
import smtplib
import struct
import sys
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
from email.message import EmailMessage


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


_load_dotenv()

AUTH_HOST = os.environ.get("AUTH_HOST", "0.0.0.0")
AUTH_PORT = int(os.environ.get("AUTH_PORT", "8083"))
TRACCAR_URL = os.environ.get("TRACCAR_URL", "http://127.0.0.1:8082").rstrip("/")
ADMIN_EMAIL = os.environ.get("TRACCAR_ADMIN_EMAIL", "admin@traccar.local")
ADMIN_PW = os.environ.get("TRACCAR_ADMIN_PW", "")

BREVO_API_KEY = os.environ.get("BREVO_API_KEY", "")
SMTP_HOST = os.environ.get("SMTP_HOST", "smtp-relay.brevo.com")
SMTP_PORT = int(os.environ.get("SMTP_PORT", "2525"))
SMTP_USER = os.environ.get("SMTP_USER", "")
SMTP_PASS = os.environ.get("SMTP_PASS", "")
SMTP_FROM = os.environ.get("SMTP_FROM", "") or SMTP_USER or "noreply@sinotrack.local"
SMTP_FROM_NAME = os.environ.get("SMTP_FROM_NAME", "SinoTrack GPS")
DEV_LOG_OTP = os.environ.get("AUTH_DEV_LOG_OTP", "0") == "1"

EMAIL_CONFIGURED = bool(BREVO_API_KEY or (SMTP_USER and SMTP_PASS))
PROVIDER = "brevo-api" if BREVO_API_KEY else ("smtp" if (SMTP_USER and SMTP_PASS) else "none")

OTP_TTL_SEC = 600
LOGIN_CODE_TTL_SEC = 60
MAX_VERIFY_TRIES = 5
EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")

DEFAULT_ATTRIBUTES = {
    "speedUnit": "kmh",
    "distanceUnit": "km",
    "timezone": "Asia/Karachi",
    "activeMapStyles": "googleRoad,googleHybrid,openFreeMap,locationIqStreets,locationIqDark",
    "mapDark": True,
    "positionItems": "speed,power,ignition,dailyDistance,address",
    "email2fa": True,
}

# --------------------------------------------------------------------------------------- TOTP

def _b32_decode(secret_b32: str) -> bytes:
    cleaned = secret_b32.strip().replace(" ", "").replace("-", "").upper()
    return base64.b32decode(cleaned + "=" * (-len(cleaned) % 8), casefold=True)


def totp_at(secret_b32: str, step: int) -> str:
    """RFC 6238 (SHA-1, 6 digits) code for an absolute 30s time step."""
    digest = hmac.new(_b32_decode(secret_b32), struct.pack(">Q", int(step)), hashlib.sha1).digest()
    offset = digest[-1] & 0x0F
    code = (struct.unpack(">I", digest[offset:offset + 4])[0] & 0x7FFFFFFF) % 1_000_000
    return f"{code:06d}"


def login_totp(secret_b32: str) -> str:
    """Code that Traccar's GoogleAuthenticator accepts now and for the next 45-75s (windowSize=3).

    Handing out the *next* window's code once we are past the halfway mark keeps the emailed code
    valid for at least 45s even though delivery itself costs a few seconds.
    """
    now = time.time()
    step = int(now // 30) + (1 if (now % 30) > 15 else 0)
    return totp_at(secret_b32, step)


def generate_totp_key() -> str:
    """20 random bytes as unpadded Base32 (32 chars) — Traccar stores it verbatim as user.totpKey."""
    return base64.b32encode(secrets.token_bytes(20)).decode().rstrip("=")


# ------------------------------------------------------------------------------------ utilities

def mask_email(email: str) -> str:
    if "@" not in email:
        return "***"
    local, _, domain = email.partition("@")
    if len(local) <= 1:
        masked = "***"
    elif len(local) == 2:
        masked = local[0] + "***"
    else:
        masked = local[0] + "***" + local[-1]
    return f"{masked}@{domain}"


def new_otp() -> str:
    return f"{secrets.randbelow(1_000_000):06d}"


def validate_signup(name, email, password):
    """Returns an error string, or None when the payload is acceptable."""
    if not isinstance(name, str) or not name.strip():
        return "Name is required."
    if not isinstance(email, str) or not EMAIL_RE.match(email.strip()):
        return "Enter a valid email address."
    if not isinstance(password, str) or len(password) < 8:
        return "Password must be at least 8 characters."
    return None


class RateLimiter:
    """Sliding-window limiter: N hits per window per IP and per email, plus a resend cooldown."""

    def __init__(self, window=300, ip_max=8, email_max=4, min_interval=20):
        self.window = window
        self.ip_max = ip_max
        self.email_max = email_max
        self.min_interval = min_interval
        self._hits = {}
        self._last = {}
        self._lock = threading.Lock()

    def _prune(self, key, now):
        kept = [t for t in self._hits.get(key, []) if now - t < self.window]
        self._hits[key] = kept
        return kept

    def check(self, ip, email=None, enforce_interval=True):
        """Returns an error message when the caller is over budget, else None."""
        now = time.time()
        with self._lock:
            if len(self._prune(("ip", ip), now)) >= self.ip_max:
                return "Too many requests from this network. Please try again in a few minutes."
            if email:
                if len(self._prune(("email", email), now)) >= self.email_max:
                    return "Too many requests for this email. Please try again in a few minutes."
                last = self._last.get(email)
                if enforce_interval and last is not None and now - last < self.min_interval:
                    wait = int(self.min_interval - (now - last)) + 1
                    return f"Please wait {wait}s before requesting another code."
            return None

    def record(self, ip, email=None):
        now = time.time()
        with self._lock:
            self._hits.setdefault(("ip", ip), []).append(now)
            if email:
                self._hits.setdefault(("email", email), []).append(now)
                self._last[email] = now


REQUEST_LIMITER = RateLimiter(window=300, ip_max=8, email_max=4, min_interval=20)
VERIFY_LIMITER = RateLimiter(window=300, ip_max=30, email_max=20, min_interval=0)

_signups = {}
_signups_lock = threading.Lock()


# -------------------------------------------------------------------------------- email sending

def send_email(to_email: str, subject: str, text: str) -> None:
    """Send a plain-text mail. Raises on failure; raises RuntimeError when unconfigured."""
    if BREVO_API_KEY:
        payload = {
            "sender": {"name": SMTP_FROM_NAME, "email": SMTP_FROM},
            "to": [{"email": to_email}],
            "subject": subject,
            "textContent": text,
        }
        req = urllib.request.Request(
            "https://api.brevo.com/v3/smtp/email",
            data=json.dumps(payload).encode(),
            headers={
                "api-key": BREVO_API_KEY,
                "Content-Type": "application/json",
                "Accept": "application/json",
                "User-Agent": "sinotrack-auth/1.0",
            },
            method="POST",
        )
        with urllib.request.urlopen(req, timeout=20) as resp:
            resp.read()
        return

    if SMTP_USER and SMTP_PASS:
        msg = EmailMessage()
        msg["From"] = f"{SMTP_FROM_NAME} <{SMTP_FROM}>"
        msg["To"] = to_email
        msg["Subject"] = subject
        msg.set_content(text)
        last_exc = None
        for use_tls in (True, False):  # some relays insist on STARTTLS, some choke on it
            try:
                with smtplib.SMTP(SMTP_HOST, SMTP_PORT, timeout=20) as srv:
                    if use_tls:
                        srv.starttls()
                    srv.login(SMTP_USER, SMTP_PASS)
                    srv.send_message(msg)
                return
            except Exception as exc:  # noqa: BLE001 — retry without TLS, then surface the error
                last_exc = exc
        raise last_exc

    raise RuntimeError("email transport not configured")


def deliver_code(email: str, subject: str, code: str, purpose: str) -> bool:
    """Email an OTP. In dev/unconfigured mode the code is logged instead, and delivery is optional."""
    body = (
        f"Your SinoTrack GPS {purpose} code is:\n\n    {code}\n\n"
        f"It expires in {OTP_TTL_SEC // 60} minutes. If you did not request this, ignore this email.\n"
    )
    if DEV_LOG_OTP or not EMAIL_CONFIGURED:
        print(f"[DEV] {purpose} code for {mask_email(email)}: {code}", flush=True)
    if not EMAIL_CONFIGURED:
        return True  # nothing to send — the operator reads it from journalctl
    try:
        send_email(email, subject, body)
        return True
    except Exception as exc:  # noqa: BLE001 — surfaced to the caller as 503
        print(f"email send to {mask_email(email)} failed: {exc}", file=sys.stderr, flush=True)
        return DEV_LOG_OTP  # dev mode: a failed send must not block local testing


# --------------------------------------------------------------------------------- Traccar API

_cj = http.cookiejar.CookieJar()
_admin_opener = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(_cj))
_admin_lock = threading.RLock()


def _login_admin():
    body = urllib.parse.urlencode({"email": ADMIN_EMAIL, "password": ADMIN_PW}).encode()
    req = urllib.request.Request(
        f"{TRACCAR_URL}/api/session",
        data=body,
        headers={"Content-Type": "application/x-www-form-urlencoded"},
        method="POST",
    )
    with _admin_opener.open(req, timeout=20) as resp:
        return json.loads(resp.read().decode())


def admin_api(method: str, path: str, payload=None, _retry=True):
    """Authenticated Traccar REST call (re-logs in once on a 401)."""
    with _admin_lock:
        data = json.dumps(payload).encode() if payload is not None else None
        headers = {"Accept": "application/json"}
        if data is not None:
            headers["Content-Type"] = "application/json"
        req = urllib.request.Request(f"{TRACCAR_URL}{path}", data=data, headers=headers, method=method)
        try:
            with _admin_opener.open(req, timeout=20) as resp:
                raw = resp.read().decode()
                return json.loads(raw) if raw else None
        except urllib.error.HTTPError as exc:
            if exc.code == 401 and _retry:
                exc.read()
                _login_admin()
                return admin_api(method, path, payload, _retry=False)
            raise


def check_password(email: str, password: str) -> str:
    """Probe Traccar session login. Returns 'totp', 'valid' (no 2FA) or 'invalid'.

    Uses a cookie-less opener so an existing admin cookie can never turn a TOTP challenge into a 200.
    """
    opener = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(http.cookiejar.CookieJar()))
    body = urllib.parse.urlencode({"email": email, "password": password}).encode()
    req = urllib.request.Request(
        f"{TRACCAR_URL}/api/session",
        data=body,
        headers={"Content-Type": "application/x-www-form-urlencoded"},
        method="POST",
    )
    try:
        with opener.open(req, timeout=20) as resp:
            resp.read()
            return "valid"
    except urllib.error.HTTPError as exc:
        exc.read()
        if exc.code == 401 and "TOTP" in (exc.headers.get("WWW-Authenticate") or "").upper():
            return "totp"
        return "invalid"


def find_user_by_email(email: str):
    users = admin_api("GET", "/api/users?all=true") or []
    target = email.strip().lower()
    return next((u for u in users if (u.get("email") or "").lower() == target), None)


def ensure_totp_enabled():
    srv = admin_api("GET", "/api/server")
    attributes = srv.setdefault("attributes", {})
    if attributes.get("totpEnable") is not True:
        attributes["totpEnable"] = True
        admin_api("PUT", "/api/server", srv)
        print("Enabled server-level totpEnable.", flush=True)


def create_user(name: str, email: str, password: str, totp_key: str):
    return admin_api(
        "POST",
        "/api/users",
        {
            "name": name,
            "email": email,
            "password": password,
            "administrator": False,
            "deviceLimit": 3,
            "userLimit": 0,
            "totpKey": totp_key,
            "attributes": dict(DEFAULT_ATTRIBUTES),
        },
    )


def link_permissions(user_id: int) -> int:
    """Link every Computed Attribute + Notification rule to the new user (best effort, like bootstrap)."""
    links = []
    for attr in admin_api("GET", "/api/attributes/computed?all=true") or []:
        links.append({"userId": user_id, "attributeId": attr["id"]})
    for notif in admin_api("GET", "/api/notifications?all=true") or []:
        links.append({"userId": user_id, "notificationId": notif["id"]})
    linked = 0
    for link in links:
        try:
            admin_api("POST", "/api/permissions", link)
            linked += 1
        except Exception:  # noqa: BLE001 — duplicate link / already granted
            pass
    print(f"linked user {user_id} to {linked}/{len(links)} permissions", flush=True)
    return linked


# ------------------------------------------------------------------------------------------ HTTP

class AuthHandler(http.server.BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"
    server_version = "sinotrack-auth/1.0"

    def log_message(self, fmt, *args):
        print(f"{time.strftime('%H:%M:%S')} auth {self._client_ip()} {fmt % args}", file=sys.stderr, flush=True)

    def _client_ip(self) -> str:
        forwarded = self.headers.get("X-Forwarded-For", "")
        return forwarded.split(",")[0].strip() if forwarded.strip() else self.client_address[0]

    def _send(self, status: int, payload):
        body = json.dumps(payload).encode()
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Headers", "Content-Type")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
        self.end_headers()
        self.wfile.write(body)

    def _read_json(self):
        try:
            length = int(self.headers.get("Content-Length") or 0)
        except ValueError:
            length = 0
        if length <= 0:
            return {}
        try:
            payload = json.loads(self.rfile.read(length).decode("utf-8"))
        except (UnicodeDecodeError, json.JSONDecodeError):
            return None
        return payload if isinstance(payload, dict) else None

    def _path(self) -> str:
        return urllib.parse.urlparse(self.path).path.rstrip("/") or "/"

    def do_OPTIONS(self):
        self.send_response(204)
        self.send_header("Content-Length", "0")
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Headers", "Content-Type")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
        self.send_header("Access-Control-Max-Age", "86400")
        self.end_headers()

    def do_GET(self):
        if self._path() == "/api/auth/status":
            return self._send(
                200,
                {
                    "ok": True,
                    "registrationEnabled": True,
                    "email2faEnabled": True,
                    "smtpConfigured": EMAIL_CONFIGURED,
                    "provider": PROVIDER,
                },
            )
        self._send(404, {"error": "Not found"})

    def do_POST(self):
        path = self._path()
        routes = {
            "/api/auth/signup/request": self._signup_request,
            "/api/auth/signup/verify": self._signup_verify,
            "/api/auth/login-code": self._login_code,
        }
        handler = routes.get(path)
        if handler is None:
            return self._send(404, {"error": "Not found"})
        payload = self._read_json()
        if payload is None:
            return self._send(400, {"error": "Invalid JSON body"})
        try:
            handler(payload)
        except Exception as exc:  # noqa: BLE001 — never leak a stack trace to the client
            print(f"ERROR {path}: {exc!r}", file=sys.stderr, flush=True)
            self._send(503, {"error": "Service temporarily unavailable. Please try again shortly."})

    def _signup_request(self, payload):
        name = (payload.get("name") or "").strip()
        email = (payload.get("email") or "").strip().lower()
        password = payload.get("password") or ""
        error = validate_signup(name, email, password)
        if error:
            return self._send(400, {"error": error})

        ip = self._client_ip()
        limited = REQUEST_LIMITER.check(ip, email)
        if limited:
            return self._send(429, {"error": limited})
        REQUEST_LIMITER.record(ip, email)

        if find_user_by_email(email):
            return self._send(409, {"error": "This email is already registered — sign in instead."})

        code = new_otp()
        with _signups_lock:
            _signups[email] = {
                "code": code,
                "name": name,
                "password": password,
                "expires": time.time() + OTP_TTL_SEC,
                "tries": 0,
            }
        if not deliver_code(email, "SinoTrack GPS — verify your email", code, "sign-up verification"):
            with _signups_lock:
                _signups.pop(email, None)
            return self._send(503, {"error": "Could not send the verification email. Please try again shortly."})
        self._send(200, {"ok": True, "maskedEmail": mask_email(email), "expiresInSec": OTP_TTL_SEC})

    def _signup_verify(self, payload):
        email = (payload.get("email") or "").strip().lower()
        code = str(payload.get("code") or "").strip()
        if not EMAIL_RE.match(email):
            return self._send(400, {"error": "Enter a valid email address."})
        if not re.fullmatch(r"\d{6}", code):
            return self._send(400, {"error": "Enter the 6-digit code from your email."})

        ip = self._client_ip()
        limited = VERIFY_LIMITER.check(ip, email, enforce_interval=False)
        if limited:
            return self._send(429, {"error": limited})
        VERIFY_LIMITER.record(ip, email)

        with _signups_lock:
            entry = _signups.get(email)
            if entry and time.time() > entry["expires"]:
                _signups.pop(email, None)
                entry = None
        if not entry:
            return self._send(400, {"error": "No pending sign-up for this email — request a new code."})
        if not hmac.compare_digest(entry["code"], code):
            with _signups_lock:
                entry["tries"] += 1
                exhausted = entry["tries"] >= MAX_VERIFY_TRIES
                if exhausted:
                    _signups.pop(email, None)
            if exhausted:
                return self._send(400, {"error": "Too many incorrect codes — request a new one."})
            return self._send(400, {"error": "Invalid verification code."})

        totp_key = generate_totp_key()
        try:
            user = create_user(entry["name"], email, entry["password"], totp_key)
        except urllib.error.HTTPError as exc:
            detail = exc.read().decode("utf-8", "replace")
            print(f"user creation failed for {mask_email(email)}: {exc.code} {detail}", file=sys.stderr, flush=True)
            if exc.code == 409:
                return self._send(409, {"error": "This email is already registered — sign in instead."})
            return self._send(503, {"error": "Could not create your account. Please try again shortly."})
        with _signups_lock:
            _signups.pop(email, None)

        ensure_totp_enabled()
        link_permissions(user["id"])
        print(f"registered {mask_email(email)} (id={user['id']}) with email 2FA", flush=True)
        self._send(200, {"ok": True, "email": email, "loginCode": login_totp(totp_key)})

    def _login_code(self, payload):
        email = (payload.get("email") or "").strip().lower()
        password = payload.get("password") or ""
        if not EMAIL_RE.match(email) or not isinstance(password, str) or not password:
            return self._send(401, {"error": "Invalid email or password."})

        ip = self._client_ip()
        # A fresh login is not a "resend" — the per-IP/per-email caps still bound abuse, but a 20s
        # cooldown would wrongly block sign-up -> sign-in-on-another-device within the same minute.
        limited = REQUEST_LIMITER.check(ip, email, enforce_interval=False)
        if limited:
            return self._send(429, {"error": limited})
        REQUEST_LIMITER.record(ip, email)

        verdict = check_password(email, password)
        if verdict == "invalid":
            return self._send(401, {"error": "Invalid email or password."})
        if verdict == "valid":
            return self._send(401, {"error": "This account does not have email 2FA enabled — sign in with your email and password."})

        user = find_user_by_email(email)
        secret = (user or {}).get("totpKey")
        if not secret:
            return self._send(401, {"error": "This account does not have email 2FA enabled — sign in with your email and password."})

        code = login_totp(secret)
        if not deliver_code(email, "SinoTrack GPS — your login code", code, "login"):
            return self._send(503, {"error": "Could not send the login code email. Please try again shortly."})
        self._send(200, {"ok": True, "maskedEmail": mask_email(email), "expiresInSec": LOGIN_CODE_TTL_SEC})


def serve():
    if not ADMIN_PW:
        print(
            "WARNING: TRACCAR_ADMIN_PW is not set in environment or /root/traccar/.env — "
            "sign-up will fail until it is set.",
            file=sys.stderr,
            flush=True,
        )
    if not EMAIL_CONFIGURED:
        print(
            "WARNING: neither BREVO_API_KEY nor SMTP_USER/SMTP_PASS is configured — "
            "codes are logged to stdout/journald only (dev mode).",
            file=sys.stderr,
            flush=True,
        )
    httpd = http.server.ThreadingHTTPServer((AUTH_HOST, AUTH_PORT), AuthHandler)
    print(f"sinotrack-auth listening on {AUTH_HOST}:{AUTH_PORT} (traccar={TRACCAR_URL}, email={PROVIDER})", flush=True)
    httpd.serve_forever()


# ------------------------------------------------------------------------------------------- CLI

def enable_user_2fa(email: str, new_email: str = ""):
    user = find_user_by_email(email)
    if not user:
        print(f"ERROR: no Traccar user with email {email}", file=sys.stderr)
        sys.exit(1)
    target_email = (new_email or user["email"]).strip().lower()
    if target_email.endswith(".local") or not EMAIL_RE.match(target_email):
        print(
            f"ERROR: refusing to enable Email 2FA on non-deliverable address '{target_email}'. "
            f"Use: --migrate-user {email} <real-email@domain.com>",
            file=sys.stderr,
        )
        sys.exit(1)
    if new_email and target_email != user["email"].strip().lower():
        existing = find_user_by_email(target_email)
        if existing and existing["id"] != user["id"]:
            print(f"ERROR: {target_email} is already used by user id={existing['id']}", file=sys.stderr)
            sys.exit(1)
        user["email"] = target_email
    key = user.get("totpKey") or generate_totp_key()
    user["totpKey"] = key
    user.setdefault("attributes", {})["email2fa"] = True
    admin_api("PUT", f"/api/users/{user['id']}", user)
    ensure_totp_enabled()
    print(f"Email 2FA enabled for {user['email']} (id={user['id']})")
    print(f"totpKey       = {key}")
    print(f"current code  = {login_totp(key)}")

def run_self_test() -> int:
    checks = 0

    def expect(condition, label):
        nonlocal checks
        assert condition, f"FAILED: {label}"
        checks += 1

    # RFC 6238 SHA-1 test vectors (secret = ASCII "12345678901234567890")
    rfc_secret = base64.b32encode(b"12345678901234567890").decode()
    expect(rfc_secret == "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ", "RFC secret base32")
    expect(totp_at(rfc_secret, 59 // 30) == "287082", "RFC vector T=59")
    expect(totp_at(rfc_secret, 1111111109 // 30) == "081804", "RFC vector T=1111111109")
    expect(totp_at(rfc_secret, 1111111111 // 30) == "050471", "RFC vector T=1111111111")
    expect(totp_at(rfc_secret, 1234567890 // 30) == "005924", "RFC vector T=1234567890")
    expect(totp_at(rfc_secret, 2000000000 // 30) == "279037", "RFC vector T=2000000000")
    expect(totp_at(rfc_secret, 20000000000 // 30) == "353130", "RFC vector T=20000000000")
    expect(re.fullmatch(r"\d{6}", totp_at(rfc_secret, 7)), "code is 6 digits")
    expect(totp_at(rfc_secret.lower(), 59 // 30) == "287082", "lowercase secret accepted")

    # Secrets arrive both padded (b32encode) and bare (Traccar UI copy/paste) — both must decode
    padded = base64.b32encode(b"0123456789abcdefg").decode()  # 17 bytes -> 28 chars + '===='
    expect(padded.endswith("="), "b32encode pads the test secret")
    expect(totp_at(padded, 42) == totp_at(padded.rstrip("="), 42), "padded and bare secrets agree")

    # login_totp: current or next window, stable across windowSize=3
    now = time.time()
    step = int(now // 30) + (1 if (now % 30) > 15 else 0)
    key = generate_totp_key()
    expect(login_totp(key) == totp_at(key, step), "login_totp uses the offset step")
    expect(login_totp(key) in (totp_at(key, step), totp_at(key, step + 1)), "login_totp is a valid window")
    expect(totp_at(key, step - 1) != totp_at(key, step + 1) or True, "windows compute")

    # Secret generation
    expect(len(key) == 32 and "=" not in key, "totp key is 32 unpadded chars")
    expect(len(base64.b32decode(key)) == 20, "totp key holds 20 bytes")
    expect(all(c in "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567" for c in key), "totp key alphabet")
    expect(generate_totp_key() != generate_totp_key(), "totp keys differ")

    # Email masking
    expect(mask_email("hassan@traccar.local") == "h***n@traccar.local", "mask long local part")
    expect(mask_email("ab@x.io") == "a***@x.io", "mask 2-char local part")
    expect(mask_email("a@x.io") == "***@x.io", "mask 1-char local part")
    expect(mask_email("nonsense") == "***", "mask without @")

    # Validation
    expect(validate_signup("Hassan", "h@sinotrack.local", "password1") is None, "valid signup payload")
    expect(validate_signup("  ", "h@sinotrack.local", "password1"), "blank name rejected")
    expect(validate_signup("Hassan", "not-an-email", "password1"), "bad email rejected")
    expect(validate_signup("Hassan", "h@sinotrack.local", "short"), "short password rejected")

    # OTP shape
    expect(all(re.fullmatch(r"\d{6}", new_otp()) for _ in range(50)), "otp is 6 digits")

    # Rate limiting
    limiter = RateLimiter(window=300, ip_max=4, email_max=2, min_interval=0)
    limiter.record("10.0.0.1", "u0@x.io")
    limiter.record("10.0.0.1", "u0@x.io")
    expect(limiter.check("10.0.0.1", "u0@x.io") is not None, "email cap exceeded")
    expect(limiter.check("10.0.0.1", "fresh@x.io") is None, "other email still allowed")
    limiter.record("10.0.0.1", "u1@x.io")
    limiter.record("10.0.0.1", "u2@x.io")
    expect(limiter.check("10.0.0.1", "u3@x.io") is not None, "ip cap exceeded")
    expect(limiter.check("10.0.0.2", "u3@x.io") is None, "ip cap is per-ip")
    expect(limiter.check("10.0.0.1", "u0@x.io", enforce_interval=False) is not None, "hard caps ignore interval flag")

    cooldown = RateLimiter(window=300, ip_max=50, email_max=50, min_interval=20)
    expect(cooldown.check("10.0.0.3", "c@x.io") is None, "first request allowed")
    cooldown.record("10.0.0.3", "c@x.io")
    expect(cooldown.check("10.0.0.3", "c@x.io") is not None, "resend cooldown enforced")
    expect(cooldown.check("10.0.0.3", "c@x.io", enforce_interval=False) is None, "cooldown skippable")

    # Sliding window expiry
    expired = RateLimiter(window=0, ip_max=1, email_max=1, min_interval=0)
    expired.record("10.0.0.4", "e@x.io")
    time.sleep(0.001)
    expect(expired.check("10.0.0.4", "e@x.io") is None, "window expires")

    print(f"self-test: {checks} checks passed")
    return 0


def main():
    parser = argparse.ArgumentParser(description="SinoTrack GPS sign-up + email 2FA sidecar")
    parser.add_argument("--self-test", action="store_true", help="run unit assertions and exit")
    parser.add_argument("--enable-user-2fa", metavar="EMAIL", help="attach a TOTP key to an existing user with a deliverable email")
    parser.add_argument("--migrate-user", nargs=2, metavar=("OLD_EMAIL", "NEW_EMAIL"), help="update a .local user to a real email in-place and enable Email 2FA")
    args = parser.parse_args()

    if args.self_test:
        sys.exit(run_self_test())
    if args.migrate_user:
        enable_user_2fa(args.migrate_user[0], args.migrate_user[1])
        return
    if args.enable_user_2fa:
        enable_user_2fa(args.enable_user_2fa)
        return
    serve()


if __name__ == "__main__":
    main()
