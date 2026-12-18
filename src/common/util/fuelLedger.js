/**
 * Fuel Ledger & Pending Refuel state helpers.
 *
 * All data lives on `device.attributes.fuelLedger` so both the frontend UI and
 * the VPS `traccar-fuel-detector.py` daemon share one source of truth through
 * Traccar's standard `GET /api/devices` & `PUT /api/devices/:id` REST API,
 * preserving strict multi-tenant isolation.
 */

import fetchOrThrow from './fetchOrThrow.js';
import { distanceMeters } from './geofenceMath.js';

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
    (p) => distanceMeters(p.lat, p.lon, lat, lon) <= PUMP_DEDUP_RADIUS_M,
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
 * Build the next fuel ledger snapshot for a refuel entry without network I/O.
 */
export const buildNextFuelLedger = ({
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

  return {
    ...ledger,
    lastPricePerLiter: rate,
    pending: nextPending.slice(0, MAX_PENDING),
    entries: [newEntry, ...ledger.entries]
      .sort((a, b) => (new Date(b.loggedAt).getTime() || 0) - (new Date(a.loggedAt).getTime() || 0))
      .slice(0, MAX_ENTRIES),
    // Never save coordinates from manual logs (user may be logging from Home/Office).
    // Only persist `savedPumps` when resolving an already-verified pump stop.
    savedPumps: pendingItem
      ? upsertSavedPump(ledger.savedPumps, newEntry.stationName, pendingItem.lat, pendingItem.lon)
      : ledger.savedPumps,
  };
};

/**
 * Save a new refuel entry (and resolve any matching pending item).
 */
export const saveRefuelEntry = async (params) =>
  persistFuelLedger(params.device, buildNextFuelLedger(params));

/**
 * Build the next fuel ledger snapshot with an existing refuel entry updated (without network I/O).
 */
export const buildUpdatedFuelLedger = ({
  device,
  entryId,
  stationName,
  totalPkr,
  liters,
  pricePerLiter,
  fullTank = true,
  dashOdometerKm = null,
  loggedAt = null,
}) => {
  const ledger = getFuelLedger(device);
  const existingIdx = ledger.entries.findIndex((e) => e.id === entryId);
  if (existingIdx < 0) return ledger;

  const existing = ledger.entries[existingIdx];
  const pkr = Math.round(Number(totalPkr));
  const lit = Math.round(Number(liters) * 100) / 100;
  const rate =
    Number.isFinite(Number(pricePerLiter)) && Number(pricePerLiter) > 0
      ? Math.round(Number(pricePerLiter) * 10) / 10
      : lit > 0
        ? Math.round((pkr / lit) * 10) / 10
        : existing.pricePerLiter || ledger.lastPricePerLiter;

  const cleanDashOdo =
    dashOdometerKm !== '' && dashOdometerKm !== null && Number.isFinite(Number(dashOdometerKm))
      ? Math.round(Number(dashOdometerKm) * 10) / 10
      : null;

  const nextLoggedAt =
    loggedAt && Number.isFinite(new Date(loggedAt).getTime())
      ? new Date(loggedAt).toISOString()
      : existing.loggedAt;

  // Preserve existing distanceKm when present; if dashboard odo changed and there is an
  // older entry with dashOdometerKm, recompute delta when distanceKm wasn't GPS-derived.
  let distanceKm =
    Number.isFinite(Number(existing.distanceKm)) && Number(existing.distanceKm) > 0
      ? Math.round(Number(existing.distanceKm) * 10) / 10
      : null;

  if (cleanDashOdo !== null && cleanDashOdo !== existing.dashOdometerKm) {
    const olderWithDash = ledger.entries.find(
      (e) =>
        e.id !== entryId &&
        Number.isFinite(Number(e.dashOdometerKm)) &&
        (new Date(e.loggedAt).getTime() || 0) < (new Date(nextLoggedAt).getTime() || 0),
    );
    if (olderWithDash && cleanDashOdo > Number(olderWithDash.dashOdometerKm)) {
      distanceKm = Math.round((cleanDashOdo - Number(olderWithDash.dashOdometerKm)) * 10) / 10;
    }
  }

  const kmPerLiter =
    fullTank && distanceKm && lit > 0 ? Math.round((distanceKm / lit) * 100) / 100 : null;
  const costPerKm = distanceKm && pkr > 0 ? Math.round((pkr / distanceKm) * 100) / 100 : null;

  const updatedEntry = {
    ...existing,
    loggedAt: nextLoggedAt,
    stationName: (stationName || existing.stationName || 'Fuel Refill').trim(),
    totalPkr: pkr,
    liters: lit,
    pricePerLiter: rate,
    fullTank: Boolean(fullTank),
    dashOdometerKm: cleanDashOdo,
    distanceKm,
    kmPerLiter,
    costPerKm,
  };

  const nextEntries = ledger.entries
    .map((e) => (e.id === entryId ? updatedEntry : e))
    .sort((a, b) => (new Date(b.loggedAt).getTime() || 0) - (new Date(a.loggedAt).getTime() || 0))
    .slice(0, MAX_ENTRIES);

  return {
    ...ledger,
    lastPricePerLiter: nextEntries[0]?.id === entryId ? rate : ledger.lastPricePerLiter,
    entries: nextEntries,
  };
};

/**
 * Update an existing refuel entry by id.
 */
export const updateRefuelEntry = async (params) =>
  persistFuelLedger(params.device, buildUpdatedFuelLedger(params));

/**
 * Build the next fuel ledger snapshot with a pending item dismissed (without network I/O).
 */
export const buildDismissedFuelLedger = (device, pendingItem) => {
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

  return {
    ...ledger,
    pending: nextPending,
    dismissedStops: nextDismissed,
  };
};

/**
 * Build the next fuel ledger snapshot restoring a previously dismissed pending item (Undo).
 */
export const buildRestoredFuelLedger = (device, pendingItem) => {
  const ledger = getFuelLedger(device);
  const deduped = ledger.pending.filter((p) => p.id !== pendingItem.id);
  const nextPending = [pendingItem, ...deduped]
    .sort(
      (a, b) => (new Date(b.detectedAt).getTime() || 0) - (new Date(a.detectedAt).getTime() || 0),
    )
    .slice(0, MAX_PENDING);

  let removedStop = false;
  const nextDismissed = ledger.dismissedStops.filter((stop) => {
    if (removedStop) return true;
    const sameTime = Boolean(pendingItem.detectedAt && stop.at === pendingItem.detectedAt);
    const sameCoords =
      pendingItem.lat != null &&
      pendingItem.lon != null &&
      stop.lat === pendingItem.lat &&
      stop.lon === pendingItem.lon;
    if (sameTime || sameCoords) {
      removedStop = true;
      return false;
    }
    return true;
  });

  return {
    ...ledger,
    pending: nextPending,
    dismissedStops: nextDismissed,
  };
};

/**
 * Permanently dismiss a Pending Refuel ("Not fuel" / "Skip").
 */
export const dismissPendingRefuel = async (device, pendingItem) =>
  persistFuelLedger(device, buildDismissedFuelLedger(device, pendingItem));

/**
 * Restore a dismissed Pending Refuel (e.g. from the Undo toast).
 */
export const restorePendingRefuel = async (device, pendingItem) =>
  persistFuelLedger(device, buildRestoredFuelLedger(device, pendingItem));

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
