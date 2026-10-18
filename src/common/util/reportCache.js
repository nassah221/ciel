const memCache = new Map();
const tripRouteCache = new Map();
const SESSION_PREFIX = 'traccar_report_swr_v1:';

export const buildReportCacheKey = (deviceId, period, fromIso, toIso) =>
  `${deviceId}:${period}:${(fromIso || '').slice(0, 13)}:${(toIso || '').slice(0, 13)}`;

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
    // Persist lightweight datasets to sessionStorage (skip large raw routePositions array)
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

    return setCachedReport(key, {
      trips: Array.isArray(tripsData) ? [...tripsData].reverse() : [],
      dailyRows: Array.isArray(dailyData) ? [...dailyData].reverse() : [],
      stops: Array.isArray(stopsData) ? [...stopsData].reverse() : [],
      events: Array.isArray(eventsData) ? [...eventsData].reverse() : [],
    });
  } catch {
    return null;
  }
};
