#!/usr/bin/env python3
"""
Tracker History Retention (60-day default) for the local Traccar stack.

Traccar 6.x removed ``database.historyDays`` from the server config. This
oneshot maintenance script enforces a rolling retention window (default 60
days) across:

1. ``tc_positions`` via Traccar's live REST endpoint:
       DELETE /api/positions?deviceId=<id>&from=1970-01-01T00:00:00Z&to=<toIso>
   with a strict ``tc_devices.positionId`` guard: if a vehicle has been
   offline/parked for > N days, ``to`` is clamped to ``lastFixTime - 1s`` so
   the row referenced by ``tc_devices.positionId`` is never deleted and the
   vehicle never disappears from ``GET /api/positions`` on the live map.

2. ``tc_positions`` and ``tc_events`` via H2 ``org.h2.tools.Shell`` over
   ``jdbc:h2:./data/database;AUTO_SERVER=TRUE``, guarding
   ``TC_DEVICES.POSITIONID`` and preserving each device's most recent
   ``commandResult`` event so live ``RCONF`` hydration in
   ``TrackerCommandPanel`` stays intact.

3. Daily ``/root/traccar/logs/tracker-server.log.YYYYMMDD`` files older than N
   days.

100% Python 3.12 stdlib. Run ``--self-test`` for offline unit verification or
``--dry-run`` to inspect the exact cutoffs and candidate row counts without
deleting anything.
"""

import argparse
import datetime
import glob
import http.cookiejar
import json
import os
import re
import subprocess
import sys
import urllib.parse
import urllib.request

DEFAULT_RETENTION_DAYS = 60
EPOCH_START_ISO = "1970-01-01T00:00:00Z"
LOG_DATE_RE = re.compile(r"tracker-server\.log\.(\d{8})$")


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


def parse_iso_utc(value):
    """Parse an ISO-8601 timestamp string into a timezone-aware UTC datetime."""
    if not value or not isinstance(value, str):
        return None
    txt = value.strip()
    if txt.endswith("Z"):
        txt = txt[:-1] + "+00:00"
    try:
        dt = datetime.datetime.fromisoformat(txt)
    except ValueError:
        return None
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=datetime.timezone.utc)
    return dt.astimezone(datetime.timezone.utc)


def format_iso_utc(dt):
    """Format a UTC datetime as ``YYYY-MM-DDTHH:MM:SSZ``."""
    utc_dt = dt.astimezone(datetime.timezone.utc).replace(microsecond=0)
    return utc_dt.strftime("%Y-%m-%dT%H:%M:%SZ")


def compute_cutoff_utc(now_utc, retention_days):
    """Return the UTC cutoff datetime for ``retention_days`` before ``now_utc``."""
    if retention_days < 1:
        raise ValueError("retention_days must be >= 1")
    return now_utc.astimezone(datetime.timezone.utc) - datetime.timedelta(
        days=retention_days
    )


def plan_device_position_prune(device, latest_position, cutoff_utc):
    """Compute the safe ``DELETE /api/positions`` window for one device.

    Invariant: ``GET /api/positions`` selects ``WHERE id IN (SELECT positionId
    FROM tc_devices)``. If a vehicle's latest position is older than
    ``cutoff_utc`` (e.g. parked/offline > 60 days), deleting all rows up to
    ``cutoff_utc`` would delete ``tc_devices.positionId`` and drop the vehicle
    from the live map. Clamping ``effective_to = min(cutoff_utc,
    last_fix_time - 1s)`` guarantees the latest position row is always kept.

    Returns ``(effective_to_utc, reason)`` where ``effective_to_utc`` is ``None``
    only if the clamp lands at or before ``1970-01-01T00:00:00Z``.
    """
    epoch_dt = datetime.datetime(1970, 1, 1, tzinfo=datetime.timezone.utc)
    effective_to = cutoff_utc
    reason = "cutoff"

    if isinstance(latest_position, dict):
        last_fix = parse_iso_utc(latest_position.get("fixTime"))
        if last_fix is not None and last_fix <= cutoff_utc:
            guarded = last_fix - datetime.timedelta(seconds=1)
            if guarded <= epoch_dt:
                return None, "skip_epoch_guard"
            effective_to = guarded
            reason = "clamped_to_preserve_latest_position"

    if effective_to <= epoch_dt:
        return None, "skip_epoch_guard"

    return effective_to, reason


def build_h2_event_prune_sql(cutoff_utc):
    """Build SQL that prunes ``TC_POSITIONS`` and ``TC_EVENTS`` before
    ``cutoff_utc`` while preserving ``TC_DEVICES.POSITIONID`` and each
    device's latest ``commandResult`` row (for ``RCONF``).
    """
    ts = cutoff_utc.astimezone(datetime.timezone.utc).strftime("%Y-%m-%d %H:%M:%S")
    return (
        f"DELETE FROM TC_POSITIONS "
        f"WHERE FIXTIME < TIMESTAMP '{ts}' "
        f"AND ID NOT IN ("
        f"SELECT POSITIONID FROM TC_DEVICES WHERE POSITIONID IS NOT NULL"
        f"); "
        f"DELETE FROM TC_EVENTS "
        f"WHERE EVENTTIME < TIMESTAMP '{ts}' "
        f"AND ID NOT IN ("
        f"SELECT MAX(ID) FROM TC_EVENTS WHERE TYPE = 'commandResult' GROUP BY DEVICEID"
        f");"
    )


def build_h2_count_sql(cutoff_utc):
    """Build read-only SQL counting candidate ``TC_POSITIONS`` and ``TC_EVENTS``
    rows older than ``cutoff_utc`` (respecting the ``POSITIONID`` and
    ``commandResult`` guards).
    """
    ts = cutoff_utc.astimezone(datetime.timezone.utc).strftime("%Y-%m-%d %H:%M:%S")
    return (
        f"SELECT 'CANDIDATE_POSITIONS=' || COUNT(*) FROM TC_POSITIONS "
        f"WHERE FIXTIME < TIMESTAMP '{ts}' "
        f"AND ID NOT IN ("
        f"SELECT POSITIONID FROM TC_DEVICES WHERE POSITIONID IS NOT NULL"
        f"); "
        f"SELECT 'CANDIDATE_EVENTS=' || COUNT(*) FROM TC_EVENTS "
        f"WHERE EVENTTIME < TIMESTAMP '{ts}' "
        f"AND ID NOT IN ("
        f"SELECT MAX(ID) FROM TC_EVENTS WHERE TYPE = 'commandResult' GROUP BY DEVICEID"
        f");"
    )


def select_expired_log_files(log_paths, cutoff_date):
    """Return log files matching ``tracker-server.log.YYYYMMDD`` strictly before
    ``cutoff_date`` (a ``datetime.date``). Active ``tracker-server.log`` is never
    selected.
    """
    expired = []
    for path in sorted(log_paths):
        m = LOG_DATE_RE.search(os.path.basename(path))
        if not m:
            continue
        try:
            file_date = datetime.datetime.strptime(m.group(1), "%Y%m%d").date()
        except ValueError:
            continue
        if file_date < cutoff_date:
            expired.append(path)
    return expired


class TraccarClient:
    def __init__(self, url, email, password):
        self.url = url.rstrip("/")
        self.email = email
        self.password = password
        self.opener = urllib.request.build_opener(
            urllib.request.HTTPCookieProcessor(http.cookiejar.CookieJar())
        )

    def _call(self, method, path, payload=None, timeout=60):
        data = None
        headers = {"Accept": "application/json"}
        if payload is not None:
            data = json.dumps(payload).encode("utf-8")
            headers["Content-Type"] = "application/json"
        req = urllib.request.Request(
            self.url + path, data=data, headers=headers, method=method
        )
        with self.opener.open(req, timeout=timeout) as resp:
            body = resp.read()
        return json.loads(body) if body.strip() else None

    def login(self):
        body = urllib.parse.urlencode(
            {"email": self.email, "password": self.password}
        ).encode("utf-8")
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

    def latest_positions(self):
        return self._call("GET", "/api/positions") or []

    def delete_positions(self, device_id, from_iso, to_iso):
        q = urllib.parse.urlencode(
            {"deviceId": device_id, "from": from_iso, "to": to_iso}
        )
        self._call("DELETE", f"/api/positions?{q}", timeout=120)


def _run_h2_shell(container_name, sql):
    cmd = [
        "docker",
        "exec",
        container_name,
        "sh",
        "-c",
        (
            "/opt/traccar/jre/bin/java -cp /opt/traccar/lib/h2-*.jar "
            "org.h2.tools.Shell "
            '-url "jdbc:h2:./data/database;AUTO_SERVER=TRUE" '
            '-user sa -sql "' + sql.replace('"', '\\"') + '"'
        ),
    ]
    return subprocess.run(cmd, capture_output=True, text=True, timeout=60)


def prune_h2_events(container_name, cutoff_utc, dry_run=False):
    """Count candidate rows and (when not ``dry_run``) prune ``TC_POSITIONS``
    and ``TC_EVENTS`` via H2 ``AUTO_SERVER=TRUE``. Returns ``(ok, message)``.
    """
    count_proc = _run_h2_shell(container_name, build_h2_count_sql(cutoff_utc))
    if count_proc.returncode != 0:
        stderr = (count_proc.stderr or count_proc.stdout or "").strip().splitlines()
        tail = stderr[-1] if stderr else f"exit {count_proc.returncode}"
        return False, f"H2 AUTO_SERVER query failed ({tail})"

    counts = [
        line.strip()
        for line in (count_proc.stdout or "").splitlines()
        if "CANDIDATE_" in line
    ]
    count_str = ", ".join(counts) if counts else "0 candidates"

    if dry_run:
        return True, f"DRY-RUN [{count_str}] | SQL: {build_h2_event_prune_sql(cutoff_utc)}"

    del_proc = _run_h2_shell(container_name, build_h2_event_prune_sql(cutoff_utc))
    if del_proc.returncode != 0:
        stderr = (del_proc.stderr or del_proc.stdout or "").strip().splitlines()
        tail = stderr[-1] if stderr else f"exit {del_proc.returncode}"
        return False, f"H2 AUTO_SERVER delete failed ({tail})"

    return True, f"pruned TC_POSITIONS + TC_EVENTS via H2 AUTO_SERVER [{count_str}]"


def run_retention(days, dry_run=False, log_dir="/root/traccar/logs", container="traccar"):
    _load_dotenv()
    url = os.environ.get("TRACCAR_URL", "http://127.0.0.1:8082")
    email = os.environ.get("TRACCAR_ADMIN_EMAIL", "admin@traccar.local")
    password = os.environ.get("TRACCAR_ADMIN_PW", "")
    if not password:
        print(
            "ERROR: TRACCAR_ADMIN_PW is not set (env or /root/traccar/.env).",
            file=sys.stderr,
        )
        return 1

    now_utc = datetime.datetime.now(datetime.timezone.utc)
    cutoff_utc = compute_cutoff_utc(now_utc, days)
    cutoff_iso = format_iso_utc(cutoff_utc)

    print(
        f"==> Traccar history retention: days={days} cutoff={cutoff_iso} dry_run={dry_run}",
        flush=True,
    )

    tc = TraccarClient(url, email, password)
    tc.login()
    devices = tc.devices()
    positions_by_device = {
        p.get("deviceId"): p for p in tc.latest_positions() if isinstance(p, dict)
    }

    # Run H2 count/prune first so dry-run reports candidate counts before REST deletes
    ok_h2, msg_h2 = prune_h2_events(container, cutoff_utc, dry_run=dry_run)
    print(f"  - h2_sql: {msg_h2}", flush=True)

    pruned_devices = 0
    if ok_h2 and not dry_run:
        print(
            "  - rest_positions: skipped (TC_POSITIONS already pruned via H2 SQL)",
            flush=True,
        )
    else:
        if ok_h2 and dry_run:
            print(
                "  - rest_positions: [DRY-RUN] skipped when H2 SQL succeeds; fallback plan:",
                flush=True,
            )
        for dev in devices:
            did = dev.get("id")
            name = dev.get("name") or f"device-{did}"
            latest_pos = positions_by_device.get(did)
            effective_to, reason = plan_device_position_prune(dev, latest_pos, cutoff_utc)
            if effective_to is None:
                print(f"  - device {did} ({name}): skipped ({reason})", flush=True)
                continue
            to_iso = format_iso_utc(effective_to)
            if dry_run:
                print(
                    f"  - [DRY-RUN] device {did} ({name}): DELETE /api/positions "
                    f"from={EPOCH_START_ISO} to={to_iso} ({reason})",
                    flush=True,
                )
            else:
                tc.delete_positions(did, EPOCH_START_ISO, to_iso)
                print(
                    f"  - device {did} ({name}): pruned positions <= {to_iso} ({reason})",
                    flush=True,
                )
            pruned_devices += 1

    if os.path.isdir(log_dir):
        candidates = glob.glob(os.path.join(log_dir, "tracker-server.log.*"))
        expired_logs = select_expired_log_files(candidates, cutoff_utc.date())
        for path in expired_logs:
            if dry_run:
                print(f"  - [DRY-RUN] remove log {path}", flush=True)
            else:
                try:
                    os.remove(path)
                    print(f"  - removed expired log {path}", flush=True)
                except OSError as exc:
                    print(f"  - failed removing {path}: {exc}", flush=True)
    else:
        expired_logs = []

    status = "OK" if ok_h2 else "FAILED_H2_SQL"
    print(
        f"==> Retention {status}: devices_checked={len(devices)} "
        f"devices_pruned={pruned_devices} expired_logs={len(expired_logs)}",
        flush=True,
    )
    return 0 if ok_h2 else 1


# --------------------------------------------------------------------------- #
# Self-test
# --------------------------------------------------------------------------- #


def self_test():
    now = datetime.datetime(2026, 10, 21, 12, 0, 0, tzinfo=datetime.timezone.utc)
    cutoff = compute_cutoff_utc(now, 60)
    assert format_iso_utc(cutoff) == "2026-08-22T12:00:00Z", format_iso_utc(cutoff)

    # 1. Active vehicle (latest fix today) -> prunes right up to cutoff_utc
    dev = {"id": 1, "name": "My Passo"}
    pos_recent = {"id": 500, "deviceId": 1, "fixTime": "2026-10-21T11:55:00.000+00:00"}
    eff_to, reason = plan_device_position_prune(dev, pos_recent, cutoff)
    assert eff_to == cutoff and reason == "cutoff", (eff_to, reason)

    # 2. Offline vehicle (latest fix 90 days ago, before cutoff) -> clamps to
    #    last_fix - 1s so tc_devices.positionId row is NEVER deleted!
    pos_stale = {"id": 100, "deviceId": 2, "fixTime": "2026-07-15T08:30:00Z"}
    eff_to_stale, reason_stale = plan_device_position_prune(dev, pos_stale, cutoff)
    assert format_iso_utc(eff_to_stale) == "2026-07-15T08:29:59Z", format_iso_utc(
        eff_to_stale
    )
    assert reason_stale == "clamped_to_preserve_latest_position", reason_stale

    # 3. Vehicle with no positions yet -> still safe to run cutoff query
    eff_none, reason_none = plan_device_position_prune(dev, None, cutoff)
    assert eff_none == cutoff and reason_none == "cutoff"

    # 4. H2 SQL preserves TC_DEVICES.POSITIONID and latest commandResult per device,
    #    and leaves TC_ACTIONS untouched.
    sql = build_h2_event_prune_sql(cutoff)
    assert "TIMESTAMP '2026-08-22 12:00:00'" in sql, sql
    assert "SELECT POSITIONID FROM TC_DEVICES WHERE POSITIONID IS NOT NULL" in sql
    assert (
        "SELECT MAX(ID) FROM TC_EVENTS WHERE TYPE = 'commandResult' GROUP BY DEVICEID"
        in sql
    )
    assert "TC_ACTIONS" not in sql, sql

    count_sql = build_h2_count_sql(cutoff)
    assert "CANDIDATE_POSITIONS=" in count_sql and "CANDIDATE_EVENTS=" in count_sql

    # 5. Log rotation selector only picks dated logs strictly before cutoff.date()
    logs = [
        "/root/traccar/logs/tracker-server.log",
        "/root/traccar/logs/tracker-server.log.20260821",
        "/root/traccar/logs/tracker-server.log.20260822",
        "/root/traccar/logs/tracker-server.log.20261020",
    ]
    expired = select_expired_log_files(logs, cutoff.date())
    assert expired == ["/root/traccar/logs/tracker-server.log.20260821"], expired

    print("OK: all 13 retention self-test assertions passed.")
    return 0


def main():
    parser = argparse.ArgumentParser(
        description="Prune Traccar tracker history older than N days (default 60)."
    )
    parser.add_argument(
        "--days",
        type=int,
        default=int(os.environ.get("TRACCAR_RETENTION_DAYS", DEFAULT_RETENTION_DAYS)),
        help="Retention threshold in days (default: 60).",
    )
    parser.add_argument(
        "--dry-run",
        action="store_true",
        help="Print planned prune windows and candidate counts without deleting data.",
    )
    parser.add_argument(
        "--self-test",
        action="store_true",
        help="Run offline unit assertions and exit.",
    )
    args = parser.parse_args()

    if args.self_test:
        return self_test()
    return run_retention(days=args.days, dry_run=args.dry_run)


if __name__ == "__main__":
    sys.exit(main())
