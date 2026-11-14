export const PARK_WATCH_KIND = 'parkWatch';
export const DEFAULT_PARK_WATCH_RADIUS_M = 100;
export const ZONE_RADIUS_PRESETS = [100, 250, 500, 1000];
export const ZONE_NAME_PRESETS = ['Home', 'Work', 'School', 'Gym'];

export const isParkWatch = (geofence) =>
  Boolean(
    geofence && (geofence.attributes?.kind === PARK_WATCH_KIND || geofence.name === 'Park Watch'),
  );

const CIRCLE_RE =
  /CIRCLE\s*\(\s*([+-]?\d+(?:\.\d+)?)\s+([+-]?\d+(?:\.\d+)?)\s*,\s*([+-]?\d+(?:\.\d+)?)\s*\)/i;

export const parseCircleArea = (area) => {
  if (typeof area !== 'string') return null;
  const match = area.match(CIRCLE_RE);
  if (!match) return null;
  const latitude = Number(match[1]);
  const longitude = Number(match[2]);
  const radius = Number(match[3]);
  if (
    !Number.isFinite(latitude) ||
    !Number.isFinite(longitude) ||
    !Number.isFinite(radius) ||
    radius <= 0
  ) {
    return null;
  }
  return { latitude, longitude, radius };
};

export const formatCircleArea = (latitude, longitude, radius) => {
  const clampedRadius = Math.max(25, Math.round(Number(radius) || DEFAULT_PARK_WATCH_RADIUS_M));
  return `CIRCLE (${Number(latitude).toFixed(6)} ${Number(longitude).toFixed(6)}, ${clampedRadius})`;
};

export const formatRadiusLabel = (meters) => {
  const m = Math.round(Number(meters) || 0);
  if (m >= 1000) {
    const km = m / 1000;
    return `${Number.isInteger(km) ? km : km.toFixed(1)} km`;
  }
  return `${m} m`;
};

export const distanceMeters = (lat1, lon1, lat2, lon2) => {
  const toRad = (deg) => (deg * Math.PI) / 180;
  const R = 6371000;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
};

export const isPositionInsideGeofence = (geofence, latitude, longitude) => {
  if (latitude == null || longitude == null) return false;
  const circle = parseCircleArea(geofence?.area);
  if (!circle) return false;
  return distanceMeters(latitude, longitude, circle.latitude, circle.longitude) <= circle.radius;
};

export const findContainingSavedZones = (geofencesMap, latitude, longitude) => {
  if (!geofencesMap || latitude == null || longitude == null) return [];
  return Object.values(geofencesMap)
    .filter((g) => !isParkWatch(g) && !g.attributes?.hide)
    .map((g) => ({ geofence: g, circle: parseCircleArea(g.area) }))
    .filter(
      ({ circle }) =>
        circle &&
        distanceMeters(latitude, longitude, circle.latitude, circle.longitude) <= circle.radius,
    )
    .sort((a, b) => a.circle.radius - b.circle.radius)
    .map(({ geofence }) => geofence);
};

export const findParkWatchForDevice = (geofencesMap, deviceId) => {
  if (!geofencesMap || deviceId == null) return null;
  const allWatches = Object.values(geofencesMap).filter(isParkWatch);
  return (
    allWatches.find((g) => Number(g.attributes?.deviceId) === Number(deviceId)) ||
    allWatches.find((g) => g.attributes?.deviceId == null) ||
    null
  );
};
