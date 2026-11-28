#!/usr/bin/env python3
"""Cadence analyzer for h02 frames in the Traccar log.

Purpose: verify whether an SMS command took effect WITHOUT relying on the
tracker's SMS acknowledgement. A command that changes the upload interval,
enters sleep, or reboots the unit all leave a signature in the frame timing
we can see on our own server.

Usage: hq-analyze.py [logfile]
"""
import collections
import datetime
import re
import statistics
import sys

LOG = sys.argv[1] if len(sys.argv) > 1 else "/root/traccar/logs/tracker-server.log"

# "2026-10-16 09:36:30 INFO: [T996005d4: h02 < 154.198.113.98] *HQ,7026237392,V8,...#"
PAT = re.compile(r"(\d{4}-\d\d-\d\d \d\d:\d\d:\d\d).*?\bh02\b.*?(\*HQ,[^#]*#)")


def parse_ts(s):
    return datetime.datetime.strptime(s, "%Y-%m-%d %H:%M:%S")


rows = []
raw_samples = []
with open(LOG, errors="replace") as fh:
    for line in fh:
        if "*HQ," not in line:
            continue
        if len(raw_samples) < 3:
            raw_samples.append(line.rstrip())
        m = PAT.search(line)
        if not m:
            continue
        ts, frame = m.group(1), m.group(2)
        f = frame.removeprefix("*HQ,").removesuffix("#").split(",")
        if len(f) < 4 or f[1] != "V8":
            continue  # skip command/config replies (`*HQ,<id>,SMS,...`), not position data
        rows.append((ts, f[0], f[3], f[2]))  # timestamp, device id, fix flag, device clock

if not rows:
    print("No h02 frames matched. Sample raw lines containing '*HQ,':")
    for s in raw_samples:
        print("   " + s[:200])
    sys.exit(1)

print(f"parsed {len(rows)} h02 frames")
by = collections.defaultdict(list)
for ts, did, fix, clock in rows:
    by[did].append((parse_ts(ts), fix, clock))

for did, items in sorted(by.items()):
    items.sort()
    times = [t for t, _, _ in items]
    deltas = [(times[i + 1] - times[i]).total_seconds() for i in range(len(times) - 1)]
    fixes = collections.Counter(fx for _, fx, _ in items)
    print(f"\ndevice {did}: {len(times)} frames, {times[0]} -> {times[-1]}")
    print(f"  fix flags: {dict(fixes)}")
    if not deltas:
        continue
    med = statistics.median(deltas)
    print(f"  interval: min={min(deltas):.0f}s  median={med:.0f}s  max={max(deltas):.0f}s")
    hist = collections.Counter(int(round(d / 5.0) * 5) for d in deltas)
    print("  histogram (5s buckets): " + ", ".join(f"{k}s×{v}" for k, v in sorted(hist.items())))

    # Rolling interval strip: makes a config change visible at a glance.
    strip_count = min(60, len(deltas))
    strip = deltas[-strip_count:]
    print(f"  last {strip_count} intervals (s), starting {times[-strip_count-1].strftime('%H:%M:%S')}:")
    line = "   "
    for d in strip:
        line += f"{int(d):>4}"
    print(line)
    print("   " + " ".join(f"{t.strftime('%H:%M')}" for t in times[-strip_count:]))

    thresh = max(90.0, med * 3)
    gaps = [(times[i], times[i + 1], deltas[i]) for i in range(len(deltas)) if deltas[i] > thresh]
    print(f"  gaps > {thresh:.0f}s: {len(gaps)}")
    for a, b, d in gaps[-12:]:
        print(f"    {a.strftime('%H:%M:%S')} -> {b.strftime('%H:%M:%S')}   ({d:.0f}s)")

    print("  last 5 frames: " + ", ".join(f"{t.strftime('%H:%M:%S')}({fx})" for t, fx, _ in items[-5:]))
