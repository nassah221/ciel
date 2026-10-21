import dayjs from 'dayjs';

const memCache = new Map();
const tripRouteCache = new Map();
const inFlightMap = new Map();
const SESSION_PREFIX = 'traccar_report_swr_v2:';
const MIN_PARK_ACC_OFF_MS = 5 * 60 * 1000; // 5 minutes of ACC OFF required to end a driving trip

export const buildReportCacheKey = (deviceId, period, fromIso, toIso) =>
  `${deviceId}:${period}:${(fromIso || '').slice(0, 13)}:${(toIso || '').slice(0, 13)}`;

/**
 * Coalesces trip segments and filters stops so ONLY an ACC OFF stretch >= 5 minutes
 * ends a driving trip. Traffic stops (deviceStopped with ACC ON) or brief < 5m stops
 * are merged into one continuous driving trip.
 */
export const coalesceTripsAndStops = (rawTrips = [], rawStops = [], rawEvents = []) => {
  const validTrips = Array.isArray(rawTrips)
    ? rawTrips.filter((t) => t && t.startTime && t.endTime)
    : [];
  const validStops = Array.isArray(rawStops)
    ? rawStops.filter((s) => s && s.startTime && s.endTime)
    : [];
  const validEvents = Array.isArray(rawEvents) ? rawEvents.filter((e) => e && e.eventTime) : [];

  const sortedTrips = [...validTrips].sort(
    (a, b) => new Date(a.startTime).getTime() - new Date(b.startTime).getTime(),
  );
  const sortedEvents = [...validEvents].sort(
    (a, b) => new Date(a.eventTime).getTime() - new Date(b.eventTime).getTime(),
  );

  // Extract all continuous [ignitionOn -> ignitionOff] engine-on sessions
  const accOnSessions = [];
  let pendingOnMs = null;

  for (let i = 0; i < sortedEvents.length; i += 1) {
    const ev = sortedEvents[i];
    if (ev.type === 'ignitionOn') {
      if (pendingOnMs == null) {
        pendingOnMs = new Date(ev.eventTime).getTime();
      }
    } else if (ev.type === 'ignitionOff') {
      const offMs = new Date(ev.eventTime).getTime();
      if (pendingOnMs != null && offMs >= pendingOnMs) {
        accOnSessions.push({ onMs: pendingOnMs, offMs });
        pendingOnMs = null;
      }
    }
  }
  if (pendingOnMs != null) {
    accOnSessions.push({ onMs: pendingOnMs, offMs: Date.now() });
  }

  const mergedTrips = [];
  for (let i = 0; i < sortedTrips.length; i += 1) {
    const curr = sortedTrips[i];
    if (mergedTrips.length === 0) {
      mergedTrips.push({ ...curr });
      continue;
    }

    const prev = mergedTrips[mergedTrips.length - 1];
    const gapStartMs = new Date(prev.endTime).getTime();
    const gapEndMs = new Date(curr.startTime).getTime();
    const gapMs = gapEndMs - gapStartMs;

    // Merge if gap < 5m (even if ACC turned off briefly), OR if gap < 45m while ACC stayed continuously ON
    const spannedByContinuousAccOn =
      gapMs < 45 * 60 * 1000 &&
      accOnSessions.some((s) => s.onMs <= gapStartMs + 90000 && s.offMs >= gapEndMs - 90000);
    const shouldBreakTrip = gapMs >= MIN_PARK_ACC_OFF_MS && !spannedByContinuousAccOn;
    if (!shouldBreakTrip) {
      const totalDist = (prev.distance || 0) + (curr.distance || 0);
      const startMs = new Date(prev.startTime).getTime();
      const endMs = new Date(curr.endTime).getTime();
      const totalDurMs = Math.max(1000, endMs - startMs);
      const avgKnots = (totalDist / (totalDurMs / 1000)) * 1.943844;

      mergedTrips[mergedTrips.length - 1] = {
        ...prev,
        endTime: curr.endTime,
        endPositionId: curr.endPositionId ?? prev.endPositionId,
        endLat: curr.endLat ?? prev.endLat,
        endLon: curr.endLon ?? prev.endLon,
        endAddress: curr.endAddress || prev.endAddress,
        distance: totalDist,
        duration: totalDurMs,
        maxSpeed: Math.max(prev.maxSpeed || 0, curr.maxSpeed || 0),
        averageSpeed: avgKnots,
        endOdometer: curr.endOdometer || prev.endOdometer,
      };
    } else {
      mergedTrips.push({ ...curr });
    }
  }

  // Filter stops: keep only stops >= 5m that do NOT fall inside a merged continuous trip
  const sortedStops = [...validStops].sort(
    (a, b) => new Date(a.startTime).getTime() - new Date(b.startTime).getTime(),
  );
  const filteredStops = sortedStops.filter((s) => {
    const sStart = new Date(s.startTime).getTime();
    const sEnd = new Date(s.endTime).getTime();
    if (sEnd - sStart < MIN_PARK_ACC_OFF_MS) return false;
    const insideMergedTrip = mergedTrips.some((t) => {
      const tStart = new Date(t.startTime).getTime();
      const tEnd = new Date(t.endTime).getTime();
      return sStart > tStart - 15000 && sEnd < tEnd + 15000;
    });
    return !insideMergedTrip;
  });

  return {
    trips: [...mergedTrips].reverse(),
    stops: [...filteredStops].reverse(),
  };
};

/**
 * Computes continuous trip start & parked-since timestamps from events so
 * deviceStopped / deviceMoving or < 5m ACC OFF stops never reset the active driving trip.
 */
export const computeContinuousIgnitionTiming = (rawEvents = []) => {
  const sorted = (Array.isArray(rawEvents) ? rawEvents : [])
    .filter((e) => e && e.eventTime && (e.type === 'ignitionOn' || e.type === 'ignitionOff'))
    .sort((a, b) => new Date(a.eventTime).getTime() - new Date(b.eventTime).getTime());

  let lastIgnitionOn = null;
  let lastIgnitionOff = null;
  for (let i = sorted.length - 1; i >= 0; i -= 1) {
    if (!lastIgnitionOn && sorted[i].type === 'ignitionOn') lastIgnitionOn = sorted[i].eventTime;
    if (!lastIgnitionOff && sorted[i].type === 'ignitionOff') lastIgnitionOff = sorted[i].eventTime;
    if (lastIgnitionOn && lastIgnitionOff) break;
  }

  // Walk backwards to find the start of the continuous drive (skipping < 5m ACC OFF gaps)
  let continuousDriveStart = lastIgnitionOn;
  let i = sorted.length - 1;
  while (i >= 0 && sorted[i].type !== 'ignitionOn') {
    i -= 1;
  }
  while (i >= 0) {
    const onEvt = sorted[i];
    continuousDriveStart = onEvt.eventTime;
    // Look for the preceding ignitionOff
    let prevOffIdx = i - 1;
    while (prevOffIdx >= 0 && sorted[prevOffIdx].type !== 'ignitionOff') {
      prevOffIdx -= 1;
    }
    if (prevOffIdx < 0) break;
    const offMs = new Date(sorted[prevOffIdx].eventTime).getTime();
    const onMs = new Date(onEvt.eventTime).getTime();
    if (onMs - offMs >= MIN_PARK_ACC_OFF_MS) {
      // True >= 5m park break found; stop walking back
      break;
    }
    // Otherwise (< 5m ACC OFF), find the earlier ignitionOn and keep walking back!
    let prevOnIdx = prevOffIdx - 1;
    while (prevOnIdx >= 0 && sorted[prevOnIdx].type !== 'ignitionOn') {
      prevOnIdx -= 1;
    }
    if (prevOnIdx < 0) break;
    i = prevOnIdx;
  }

  return {
    lastIgnitionOn,
    lastIgnitionOff,
    continuousDriveStart: continuousDriveStart || lastIgnitionOn,
  };
};

export const getCachedReport = (key) => {
  if (memCache.has(key)) {
    return memCache.get(key);
  }
  try {
    const raw = sessionStorage.getItem(SESSION_PREFIX + key);
    if (raw) {
      const parsed = JSON.parse(raw);
      memCache.set(key, parsed);
      return parsed;
    }
  } catch {
    // ignore storage errors
  }
  return null;
};

export const setCachedReport = (key, partial) => {
  const prev = getCachedReport(key) || {};
  const merged = {
    ...prev,
    ...partial,
    updatedAt: Date.now(),
  };
  memCache.set(key, merged);
  try {
    const light = {
      trips: merged.trips || [],
      dailyRows: merged.dailyRows || [],
      stops: merged.stops || [],
      events: merged.events || [],
      eventPositions: merged.eventPositions || {},
      auditLogs: merged.auditLogs || [],
      updatedAt: merged.updatedAt,
    };
    sessionStorage.setItem(SESSION_PREFIX + key, JSON.stringify(light));
  } catch {
    // ignore quota errors
  }
  return merged;
};

export const getCachedTripRoute = (deviceId, startTime, endTime) =>
  tripRouteCache.get(`${deviceId}:${startTime}:${endTime}`) || null;

export const setCachedTripRoute = (deviceId, startTime, endTime, positions) => {
  tripRouteCache.set(`${deviceId}:${startTime}:${endTime}`, positions);
};

export const prefetchReportFast = async (deviceId, period, fromIso, toIso) => {
  if (!deviceId || !fromIso || !toIso) return null;
  const key = buildReportCacheKey(deviceId, period, fromIso, toIso);
  const existing = getCachedReport(key);
  if (existing && Date.now() - (existing.updatedAt || 0) < 45000) {
    return existing;
  }
  if (inFlightMap.has(key)) {
    return inFlightMap.get(key);
  }

  const promise = (async () => {
    const qBase = new URLSearchParams({
      deviceId: String(deviceId),
      from: fromIso,
      to: toIso,
    });
    const qDaily = new URLSearchParams({
      deviceId: String(deviceId),
      from: fromIso,
      to: toIso,
      daily: 'true',
    });
    const headers = { Accept: 'application/json' };

    try {
      const [tripsRes, dailyRes, stopsRes, eventsRes] = await Promise.all([
        fetch(`/api/reports/trips?${qBase.toString()}`, { headers }).catch(() => null),
        fetch(`/api/reports/summary?${qDaily.toString()}`, { headers }).catch(() => null),
        fetch(`/api/reports/stops?${qBase.toString()}`, { headers }).catch(() => null),
        fetch(`/api/reports/events?${qBase.toString()}`, { headers }).catch(() => null),
      ]);

      const [tripsData, dailyData, stopsData, eventsData] = await Promise.all([
        tripsRes?.ok ? tripsRes.json().catch(() => []) : [],
        dailyRes?.ok ? dailyRes.json().catch(() => []) : [],
        stopsRes?.ok ? stopsRes.json().catch(() => []) : [],
        eventsRes?.ok ? eventsRes.json().catch(() => []) : [],
      ]);

      const { trips, stops } = coalesceTripsAndStops(tripsData, stopsData, eventsData);
      const dailyRows = Array.isArray(dailyData) ? [...dailyData].reverse() : [];
      const events = Array.isArray(eventsData) ? [...eventsData].reverse() : [];

      const saved = setCachedReport(key, {
        trips,
        dailyRows,
        stops,
        events,
      });

      if (period === '7d') {
        const startOfTodayIso = dayjs().startOf('day').toISOString();
        const startOfTodayMs = new Date(startOfTodayIso).getTime();
        const todayKey = buildReportCacheKey(deviceId, 'today', startOfTodayIso, toIso);
        setCachedReport(todayKey, {
          trips: trips.filter(
            (t) => new Date(t.endTime || t.startTime).getTime() >= startOfTodayMs,
          ),
          dailyRows: dailyRows.filter(
            (r) => new Date(r.startTime).getTime() >= startOfTodayMs - 3600000,
          ),
          stops: stops.filter(
            (s) => new Date(s.endTime || s.startTime).getTime() >= startOfTodayMs,
          ),
          events: events.filter((e) => new Date(e.eventTime).getTime() >= startOfTodayMs),
        });
      }

      return saved;
    } catch {
      return null;
    } finally {
      inFlightMap.delete(key);
    }
  })();

  inFlightMap.set(key, promise);
  return promise;
};
