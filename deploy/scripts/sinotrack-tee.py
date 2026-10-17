#!/usr/bin/env python3
"""
Bidirectional tee between Traccar (/root/traccar/logs/tracker-server.log + REST API)
and Sinotrack (45.112.204.246:8090):
1. Forwards fresh h02 frames (*HQ,<id>,V8/V4/V1/SMS,...#) to Sinotrack :8090.
2. Enforces application-layer R12 ACK within 2.5s on every send — if Sinotrack silently
   drops/zombies a TCP session (as observed at 03:00Z daily restart), immediately
   closes the socket, reconnects, and retries so no device ever gets stuck.
3. Listens on the Sinotrack sockets for server->tracker commands (e.g., S20 Fuel Cut/Resume
   from the Sinotrack app) and dispatches them to the tracker via Traccar REST API.
# ponytail: single target shard (45.112.204.246:8090); add per-device shard map only if a car is on another Sinotrack shard
"""
import datetime
import http.cookiejar
import json
import os
import re
import select
import socket
import sys
import time
import urllib.parse
import urllib.request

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

LOG_PATH = os.environ.get("TRACCAR_LOG_PATH", "/root/traccar/logs/tracker-server.log")
SINOTRACK_HOST = os.environ.get("SINOTRACK_HOST", "45.112.204.246")
SINOTRACK_PORT = int(os.environ.get("SINOTRACK_PORT", "8090"))
TRACCAR_URL = os.environ.get("TRACCAR_URL", "http://127.0.0.1:8082")
TRACCAR_EMAIL = os.environ.get("TRACCAR_ADMIN_EMAIL", "admin@traccar.local")
TRACCAR_PASS = os.environ.get("TRACCAR_ADMIN_PW", "")
if not TRACCAR_PASS:
    print("WARNING: TRACCAR_ADMIN_PW is not set in environment or /root/traccar/.env — command relay to Traccar API will fail until set.", file=sys.stderr, flush=True)

FRAME_RE = re.compile(r"h02 < [0-9.]+]\s*(\*HQ,(\d+),(V8|V4|V1|SMS),([^#]+)#)")

socks = {}        # uniqueId -> socket
sock_to_dev = {}  # socket -> uniqueId
dev_id_map = {}   # uniqueId -> traccar integer deviceId

cj = http.cookiejar.CookieJar()
opener = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(cj))

def now_str():
    return datetime.datetime.now(datetime.timezone.utc).strftime("%H:%M:%S")

def traccar_login():
    body = urllib.parse.urlencode({"email": TRACCAR_EMAIL, "password": TRACCAR_PASS}).encode()
    req = urllib.request.Request(
        f"{TRACCAR_URL}/api/session",
        data=body,
        headers={"Content-Type": "application/x-www-form-urlencoded"},
        method="POST",
    )
    with opener.open(req, timeout=5) as r:
        r.read()
    with opener.open(f"{TRACCAR_URL}/api/devices?all=true", timeout=5) as r:
        for d in json.loads(r.read().decode()):
            dev_id_map[d["uniqueId"]] = d["id"]

def send_to_traccar(unique_id: str, raw_cmd: str):
    for attempt in range(2):
        try:
            if unique_id not in dev_id_map:
                traccar_login()
            tc_id = dev_id_map.get(unique_id)
            if not tc_id:
                print(f"{now_str()} unknown uniqueId {unique_id}", flush=True)
                return
            payload = {"deviceId": tc_id, "type": "custom", "attributes": {"data": raw_cmd}}
            req = urllib.request.Request(
                f"{TRACCAR_URL}/api/commands/send",
                data=json.dumps(payload).encode(),
                headers={"Content-Type": "application/json"},
                method="POST",
            )
            with opener.open(req, timeout=5) as r:
                r.read()
            print(f"{now_str()} relayed Sinotrack cmd to Traccar dev {tc_id} ({unique_id}): {payload}", flush=True)
            return
        except Exception as e:
            if attempt == 0:
                try:
                    traccar_login()
                except Exception:
                    pass
            else:
                print(f"{now_str()} failed relaying cmd for {unique_id}: {e}", file=sys.stderr, flush=True)

def is_fresh(msg_type: str, rest: str) -> bool:
    if msg_type != "V8":
        return True
    try:
        hhmmss = rest.split(",", 1)[0]
        now = datetime.datetime.now(datetime.timezone.utc)
        ft = now.replace(hour=int(hhmmss[0:2]), minute=int(hhmmss[2:4]), second=int(hhmmss[4:6]))
        diff = abs((now - ft).total_seconds())
        if diff > 43200:
            diff = 86400 - diff
        return diff <= 300
    except Exception:
        return True

def drop_sock(dev_id: str):
    s = socks.pop(dev_id, None)
    if s is not None:
        sock_to_dev.pop(s, None)
        try:
            s.close()
        except Exception:
            pass

def drain_incoming(timeout=0.2, expect_dev=None) -> bool:
    if not sock_to_dev:
        time.sleep(timeout)
        return False
    got_ack = False
    deadline = time.monotonic() + timeout
    while True:
        rem = max(0.0, deadline - time.monotonic())
        rlist, _, _ = select.select(list(sock_to_dev.keys()), [], [], rem)
        if not rlist:
            break
        for s in rlist:
            dev_id = sock_to_dev.get(s, "?")
            try:
                data = s.recv(1024)
                if not data:
                    print(f"{now_str()} sinotrack closed socket for {dev_id}", flush=True)
                    drop_sock(dev_id)
                    continue
                txt = data.decode("ascii", errors="replace").strip()
                for cmd in re.findall(r"\*HQ,[^#]+#", txt):
                    if ",R12," in cmd:
                        print(f"{now_str()} ack {dev_id} <- {cmd}", flush=True)
                        if dev_id == expect_dev:
                            got_ack = True
                    else:
                        print(f"{now_str()} *** CMD FROM SINOTRACK APP for {dev_id}: {cmd} ***", flush=True)
                        send_to_traccar(dev_id, cmd)
            except Exception as e:
                print(f"{now_str()} recv error {dev_id}: {e}", flush=True)
                drop_sock(dev_id)
        if expect_dev and got_ack:
            break
    return got_ack

def forward(dev_id: str, raw_frame: str):
    payload = raw_frame.encode("ascii")
    for attempt in range(2):
        s = socks.get(dev_id)
        try:
            if s is None:
                s = socket.create_connection((SINOTRACK_HOST, SINOTRACK_PORT), timeout=5)
                s.setblocking(False)
                socks[dev_id] = s
                sock_to_dev[s] = dev_id
            s.sendall(payload)
            print(f"{now_str()} tee {dev_id} -> {SINOTRACK_HOST}:{SINOTRACK_PORT} | {raw_frame[:46]}...", flush=True)
            if drain_incoming(2.5, expect_dev=dev_id):
                return
            print(f"{now_str()} no R12 ack for {dev_id} within 2.5s (zombie socket), reconnecting...", flush=True)
            drop_sock(dev_id)
        except Exception as e:
            drop_sock(dev_id)
            if attempt == 1:
                print(f"tee {dev_id} error: {e}", file=sys.stderr, flush=True)

def seed_latest():
    if not os.path.exists(LOG_PATH):
        return
    latest = {}
    with open(LOG_PATH, "r", errors="replace") as f:
        for line in f:
            for m in FRAME_RE.finditer(line):
                frame, dev_id, msg_type, rest = m.groups()
                if msg_type == "V8" and is_fresh(msg_type, rest):
                    latest[dev_id] = frame
    for dev_id, frame in latest.items():
        forward(dev_id, frame)

def main():
    try:
        traccar_login()
    except Exception:
        pass
    seed_latest()
    while not os.path.exists(LOG_PATH):
        time.sleep(1)
    with open(LOG_PATH, "r", errors="replace") as f:
        f.seek(0, os.SEEK_END)
        inode = os.fstat(f.fileno()).st_ino
        while True:
            line = f.readline()
            if line:
                for m in FRAME_RE.finditer(line):
                    frame, dev_id, msg_type, rest = m.groups()
                    if is_fresh(msg_type, rest):
                        forward(dev_id, frame)
            else:
                drain_incoming(0.4)
                try:
                    if os.stat(LOG_PATH).st_ino != inode:
                        break
                except FileNotFoundError:
                    pass

if __name__ == "__main__":
    while True:
        try:
            main()
        except Exception as e:
            print(f"loop error: {e}", file=sys.stderr, flush=True)
            time.sleep(2)
