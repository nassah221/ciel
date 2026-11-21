/**
 * Fuel Ledger & Pending Refuel state helpers.
 *
 * All data lives on `device.attributes.fuelLedger` so both the frontend UI and
 * the VPS `traccar-fuel-detector.py` daemon share one source of truth through
 * Traccar's standard `GET /api/devices` & `PUT /api/devices/:id` REST API,
 * preserving strict multi-tenant isolation.
 */

import fetchOrThrow from './fetchOrThrow';

export const DEFAULT_PRICE_PER_LITER = 275;
const MAX_ENTRIES = 100;
const MAX_PENDING = 10;
const MAX_SAVED_PUMPS = 25;
const MAX_DISMISSED = 20;
const PUMP_DEDUP_RADIUS_M = 60;

export const EMPTY_FUEL_LEDGER = Object.freeze({
  lastPricePerLiter: DEFAULT_PRICE_PER_LITER,
  pending: [],
  entries: [],
  savedPumps: [],
  dismissedStops: [],
});

export const getFuelLedger = (device) => {
  const raw = device?.attributes?.fuelLedger;
  if (!raw || typeof raw !== 'object') {
    return {
      ...EMPTY_FUEL_LEDGER,
      pending: [],
      entries: [],
      savedPumps: [],
      dismissedStops: [],
    };
  }
  return {
    lastPricePerLiter:
      Number.isFinite(Number(raw.lastPricePerLiter)) && Number(raw.lastPricePerLiter) > 0
        ? Number(raw.lastPricePerLiter)
        : DEFAULT_PRICE_PER_LITER,
    pending: Array.isArray(raw.pending) ? raw.pending : [],
    entries: Array.isArray(raw.entries) ? raw.entries : [],
    savedPumps: Array.isArray(raw.savedPumps) ? raw.savedPumps : [],
    dismissedStops: Array.isArray(raw.dismissedStops) ? raw.dismissedStops : [],
  };
};

export const getPendingRefuels = (device) => getFuelLedger(device).pending;

export const getTotalPendingCount = (devicesMap) => {
  if (!devicesMap || typeof devicesMap !== 'object') return 0;
  return Object.values(devicesMap).reduce((sum, dev) => sum + getPendingRefuels(dev).length, 0);
};

export const getDeviceGpsOdometerKm = (position) => {
  const meters = Number(position?.attributes?.totalDistance);
  if (!Number.isFinite(meters) || meters <= 0) return null;
  return Math.round((meters / 1000) * 10) / 10;
};

/** Distance in meters between two WGS84 points. */
export const haversineMeters = (lat1, lon1, lat2, lon2) => {
  const R = 6371000;
  const toRad = (deg) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
};

/**
 * Compute distance since the last full-tank (or latest) refuel for a new entry.
 * Prefers frozen pending distance when present, then GPS odometer delta.
 */
export const computeDistanceSinceLastFillKm = (
  ledger,
  currentGpsOdometerKm,
  pendingItem = null,
) => {
  if (
    pendingItem &&
    Number.isFinite(Number(pendingItem.distanceSinceLastKm)) &&
    Number(pendingItem.distanceSinceLastKm) > 0
  ) {
    return Math.round(Number(pendingItem.distanceSinceLastKm) * 10) / 10;
  }
  const refOdo =
    pendingItem && Number.isFinite(Number(pendingItem.gpsOdometerKm))
      ? Number(pendingItem.gpsOdometerKm)
      : currentGpsOdometerKm;

  if (!Number.isFinite(refOdo)) return null;
  const lastEntry = ledger.entries[0];
  if (!lastEntry || !Number.isFinite(Number(lastEntry.gpsOdometerKm))) return null;
  const delta = refOdo - Number(lastEntry.gpsOdometerKm);
  return delta > 0.2 ? Math.round(delta * 10) / 10 : null;
};

/**
 * Aggregate fuel statistics for Garage summary well.
 */
export const computeFuelStats = (entries) => {
  const list = Array.isArray(entries) ? entries : [];
  if (list.length === 0) {
    return {
      avgKmPerLiter: null,
      thisMonthPkr: 0,
      avgCostPerKm: null,
      lastKmPerLiter: null,
    };
  }

  const now = new Date();
  const curYear = now.getFullYear();
  const curMonth = now.getMonth();

  let thisMonthPkr = 0;
  let effSum = 0;
  let effCount = 0;
  let costKmSum = 0;
  let costKmCount = 0;
  let lastKmPerLiter = null;

  for (const e of list) {
    const dt = e.loggedAt ? new Date(e.loggedAt) : null;
    if (dt && dt.getFullYear() === curYear && dt.getMonth() === curMonth) {
      thisMonthPkr += Number(e.totalPkr) || 0;
    }
    if (Number.isFinite(Number(e.kmPerLiter)) && Number(e.kmPerLiter) > 0) {
      if (lastKmPerLiter === null) lastKmPerLiter = Number(e.kmPerLiter);
      effSum += Number(e.kmPerLiter);
      effCount += 1;
    }
    if (Number.isFinite(Number(e.costPerKm)) && Number(e.costPerKm) > 0) {
      costKmSum += Number(e.costPerKm);
      costKmCount += 1;
    }
  }

  return {
    avgKmPerLiter: effCount > 0 ? Math.round((effSum / effCount) * 10) / 10 : null,
    thisMonthPkr: Math.round(thisMonthPkr),
    avgCostPerKm: costKmCount > 0 ? Math.round((costKmSum / costKmCount) * 10) / 10 : null,
    lastKmPerLiter: lastKmPerLiter !== null ? Math.round(lastKmPerLiter * 10) / 10 : null,
  };
};

const upsertSavedPump = (savedPumps, stationName, lat, lon) => {
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return savedPumps;
  const exists = savedPumps.some(
    (p) => haversineMeters(p.lat, p.lon, lat, lon) <= PUMP_DEDUP_RADIUS_M,
  );
  if (exists) return savedPumps;
  return [{ name: stationName || 'Saved Fuel Pump', lat, lon }, ...savedPumps].slice(
    0,
    MAX_SAVED_PUMPS,
  );
};

const persistFuelLedger = async (device, nextLedger) => {
  const payload = {
    ...device,
    attributes: {
      ...(device.attributes || {}),
      fuelLedger: nextLedger,
    },
  };
  const response = await fetchOrThrow(`/api/devices/${device.id}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return response.json();
};

/**
 * Save a new refuel entry (and resolve any matching pending item).
 */
export const saveRefuelEntry = async ({
  device,
  position,
  pendingItem = null,
  stationName,
  totalPkr,
  liters,
  pricePerLiter,
  fullTank = true,
  dashOdometerKm = null,
  distanceKmOverride = null,
}) => {
  const ledger = getFuelLedger(device);
  const pkr = Math.round(Number(totalPkr));
  const lit = Math.round(Number(liters) * 100) / 100;
  const rate =
    Number.isFinite(Number(pricePerLiter)) && Number(pricePerLiter) > 0
      ? Math.round(Number(pricePerLiter) * 10) / 10
      : lit > 0
        ? Math.round((pkr / lit) * 10) / 10
        : ledger.lastPricePerLiter;

  const lat = pendingItem?.lat ?? position?.latitude ?? null;
  const lon = pendingItem?.lon ?? position?.longitude ?? null;
  const gpsOdo = pendingItem?.gpsOdometerKm ?? getDeviceGpsOdometerKm(position);

  let distanceKm =
    Number.isFinite(Number(distanceKmOverride)) && Number(distanceKmOverride) > 0
      ? Math.round(Number(distanceKmOverride) * 10) / 10
      : computeDistanceSinceLastFillKm(ledger, gpsOdo, pendingItem);

  // If user entered dashboard odometer and previous entry also had one, prefer
  // the exact dashboard delta when GPS distance wasn't available.
  const cleanDashOdo =
    dashOdometerKm !== '' && dashOdometerKm !== null && Number.isFinite(Number(dashOdometerKm))
      ? Math.round(Number(dashOdometerKm) * 10) / 10
      : null;

  if (distanceKm === null && cleanDashOdo !== null) {
    const prevDash = ledger.entries.find((e) => Number.isFinite(Number(e.dashOdometerKm)));
    if (prevDash && cleanDashOdo > Number(prevDash.dashOdometerKm)) {
      distanceKm = Math.round((cleanDashOdo - Number(prevDash.dashOdometerKm)) * 10) / 10;
    }
  }

  const kmPerLiter =
    fullTank && distanceKm && lit > 0 ? Math.round((distanceKm / lit) * 100) / 100 : null;
  const costPerKm = distanceKm && pkr > 0 ? Math.round((pkr / distanceKm) * 100) / 100 : null;

  const newEntry = {
    id: `fl_${Date.now()}`,
    loggedAt: pendingItem?.detectedAt || new Date().toISOString(),
    stationName: (stationName || pendingItem?.stationName || 'Fuel Refill').trim(),
    lat,
    lon,
    totalPkr: pkr,
    liters: lit,
    pricePerLiter: rate,
    fullTank: Boolean(fullTank),
    gpsOdometerKm: gpsOdo,
    distanceKm,
    dashOdometerKm: cleanDashOdo,
    kmPerLiter,
    costPerKm,
  };

  const nextPending = pendingItem
    ? ledger.pending.filter((p) => p.id !== pendingItem.id)
    : ledger.pending;

  const nextLedger = {
    ...ledger,
    lastPricePerLiter: rate,
    pending: nextPending.slice(0, MAX_PENDING),
    entries: [newEntry, ...ledger.entries].slice(0, MAX_ENTRIES),
    // Never save coordinates from manual logs (user may be logging from Home/Office).
    // Only persist `savedPumps` when resolving an already-verified pump stop.
    savedPumps: pendingItem
      ? upsertSavedPump(ledger.savedPumps, newEntry.stationName, pendingItem.lat, pendingItem.lon)
      : ledger.savedPumps,
  };

  return persistFuelLedger(device, nextLedger);
};

/**
 * Permanently dismiss a Pending Refuel ("Not fuel" / "Skip").
 */
export const dismissPendingRefuel = async (device, pendingItem) => {
  const ledger = getFuelLedger(device);
  const nextPending = ledger.pending.filter((p) => p.id !== pendingItem.id);
  const nextDismissed = [
    {
      at: pendingItem.detectedAt || new Date().toISOString(),
      lat: pendingItem.lat ?? null,
      lon: pendingItem.lon ?? null,
    },
    ...ledger.dismissedStops,
  ].slice(0, MAX_DISMISSED);

  return persistFuelLedger(device, {
    ...ledger,
    pending: nextPending,
    dismissedStops: nextDismissed,
  });
};

/**
 * Delete a logged refuel entry by id.
 */
export const deleteRefuelEntry = async (device, entryId) => {
  const ledger = getFuelLedger(device);
  return persistFuelLedger(device, {
    ...ledger,
    entries: ledger.entries.filter((e) => e.id !== entryId),
  });
};

export const formatPkrCompact = (amount) => {
  const n = Number(amount) || 0;
  if (n >= 10000) return `Rs. ${(n / 1000).toFixed(1)}k`;
  return `Rs. ${Math.round(n).toLocaleString()}`;
};
