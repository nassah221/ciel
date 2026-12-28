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
    pendingItem && toPositiveNum(pendingItem.gpsOdometerKm) !== null
      ? toPositiveNum(pendingItem.gpsOdometerKm)
      : toPositiveNum(currentGpsOdometerKm);

  if (refOdo === null) return null;
  const lastEntry = ledger.entries[0];
  const lastGpsOdo = toPositiveNum(lastEntry?.gpsOdometerKm);
  if (lastGpsOdo === null) return null;
  const delta = refOdo - lastGpsOdo;
  return delta > 0.2 ? Math.round(delta * 10) / 10 : null;
};

const round1 = (v) => Math.round(v * 10) / 10;
const round2 = (v) => Math.round(v * 100) / 100;

/**
 * Parse a strictly positive finite number, treating null/undefined/empty/0 as null.
 * Avoids JS coercing Number(null) === 0 when comparing optional odometer readings.
 */
const toPositiveNum = (v) => {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? n : null;
};

const GENERIC_STATION_NAMES = new Set(['', 'fuel refill', 'refuel', 'fuel stop']);

const normalizeStationKey = (name) =>
  String(name || '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');

/**
 * Silent GPS-to-dashboard odometer calibration factor.
 * From >=2 entries with both `dashOdometerKm` and `gpsOdometerKm` spanning >=50 km,
 * returns `dashDelta / gpsDelta` clamped to [0.90, 1.10]. Defaults to 1.0.
 */
export const computeOdoCalibrationFactor = (entries) => {
  const list = Array.isArray(entries) ? entries : [];
  const paired = list
    .filter(
      (e) =>
        Number.isFinite(Number(e.dashOdometerKm)) &&
        Number(e.dashOdometerKm) > 0 &&
        Number.isFinite(Number(e.gpsOdometerKm)) &&
        Number(e.gpsOdometerKm) > 0,
    )
    .sort((a, b) => {
      const ta = a.loggedAt ? new Date(a.loggedAt).getTime() : 0;
      const tb = b.loggedAt ? new Date(b.loggedAt).getTime() : 0;
      if (ta !== tb) return ta - tb;
      return Number(a.gpsOdometerKm) - Number(b.gpsOdometerKm);
    });

  if (paired.length < 2) return 1;
  const first = paired[0];
  const last = paired[paired.length - 1];
  const dashDelta = Number(last.dashOdometerKm) - Number(first.dashOdometerKm);
  const gpsDelta = Number(last.gpsOdometerKm) - Number(first.gpsOdometerKm);
  if (dashDelta < 50 || gpsDelta < 50) return 1;

  const raw = dashDelta / gpsDelta;
  const clamped = Math.max(0.9, Math.min(1.1, raw));
  return Math.round(clamped * 10000) / 10000;
};

/**
 * Roll up consecutive partial fills (`fullTank === false`) into full-to-full cycles.
 * Returns cycles in newest-first order.
 */
export const computeFuelCycles = (entries, calibrationFactor = null) => {
  const list = Array.isArray(entries) ? entries : [];
  if (list.length === 0) return [];

  const cal =
    Number.isFinite(Number(calibrationFactor)) && Number(calibrationFactor) > 0
      ? Number(calibrationFactor)
      : computeOdoCalibrationFactor(list);

  // Sort chronologically (oldest first) preserving relative order on ties
  const ordered = list
    .map((entry, idx) => ({
      entry,
      idx,
      ts: entry.loggedAt ? new Date(entry.loggedAt).getTime() : 0,
    }))
    .sort((a, b) => (a.ts !== b.ts ? a.ts - b.ts : a.idx - b.idx))
    .map((x) => x.entry);

  const cycles = [];
  let prevFull = null;
  let pendingLiters = 0;
  let pendingPkr = 0;
  let pendingDistKm = 0;
  let partialCount = 0;

  for (const e of ordered) {
    const lit = Number(e.liters);
    const pkr = Number(e.totalPkr) || 0;
    const dist = Number(e.distanceKm);
    const isFull = e.fullTank !== false;

    if (!isFull) {
      if (Number.isFinite(lit) && lit > 0) pendingLiters += lit;
      if (pkr > 0) pendingPkr += pkr;
      if (Number.isFinite(dist) && dist > 0) pendingDistKm += dist;
      partialCount += 1;
      continue;
    }

    const totalLiters = pendingLiters + (Number.isFinite(lit) && lit > 0 ? lit : 0);
    const totalPkr = pendingPkr + (pkr > 0 ? pkr : 0);

    let cycleDist = null;
    if (e.distanceSource === 'trip' && Number.isFinite(dist) && dist > 0) {
      cycleDist = pendingDistKm + dist;
    } else if (prevFull) {
      const curDash = toPositiveNum(e.dashOdometerKm);
      const prevDash = toPositiveNum(prevFull.dashOdometerKm);
      const curGps = toPositiveNum(e.gpsOdometerKm);
      const prevGps = toPositiveNum(prevFull.gpsOdometerKm);

      if (curDash !== null && prevDash !== null && curDash > prevDash) {
        cycleDist = curDash - prevDash;
      } else if (curGps !== null && prevGps !== null && curGps > prevGps) {
        cycleDist = (curGps - prevGps) * cal;
      } else {
        const summed = pendingDistKm + (Number.isFinite(dist) && dist > 0 ? dist : 0);
        if (summed > 0) cycleDist = summed * cal;
      }
    } else if (Number.isFinite(dist) && dist > 0) {
      const summed = pendingDistKm + dist;
      const hasDash = toPositiveNum(e.dashOdometerKm) !== null;
      cycleDist = hasDash ? summed : summed * cal;
    }

    if (cycleDist && cycleDist > 0 && totalLiters > 0) {
      const kpl = cycleDist / totalLiters;
      if (kpl > 0.5 && kpl < 100) {
        cycles.push({
          entryId: e.id,
          closedAt: e.loggedAt || null,
          stationName: (e.stationName || 'Fuel Refill').trim(),
          distanceKm: round1(cycleDist),
          liters: round2(totalLiters),
          totalPkr: Math.round(totalPkr),
          kmPerLiter: round2(kpl),
          costPerKm: totalPkr > 0 ? round2(totalPkr / cycleDist) : null,
          includesPartials: partialCount > 0,
          partialCount,
        });
      }
    }

    prevFull = e;
    pendingLiters = 0;
    pendingPkr = 0;
    pendingDistKm = 0;
    partialCount = 0;
  }

  return cycles.reverse();
};

/**
 * Rank fuel stations with >=2 completed full-tank cycles by average km/L (top 3).
 */
export const computePumpStats = (cycles) => {
  const list = Array.isArray(cycles) ? cycles : [];
  if (list.length === 0) return [];

  const buckets = new Map();
  for (const c of list) {
    const key = normalizeStationKey(c.stationName);
    if (GENERIC_STATION_NAMES.has(key)) continue;
    const kpl = Number(c.kmPerLiter);
    if (!Number.isFinite(kpl) || kpl <= 0) continue;

    let b = buckets.get(key);
    if (!b) {
      b = {
        name: (c.stationName || '').trim(),
        sumKpl: 0,
        sumCost: 0,
        costCount: 0,
        count: 0,
      };
      buckets.set(key, b);
    }
    b.sumKpl += kpl;
    b.count += 1;
    if (Number.isFinite(Number(c.costPerKm)) && Number(c.costPerKm) > 0) {
      b.sumCost += Number(c.costPerKm);
      b.costCount += 1;
    }
  }

  return Array.from(buckets.values())
    .filter((b) => b.count >= 2)
    .map((b) => ({
      name: b.name,
      avgKmPerLiter: round1(b.sumKpl / b.count),
      avgCostPerKm: b.costCount > 0 ? round1(b.sumCost / b.costCount) : null,
      count: b.count,
    }))
    .sort((a, b) => {
      if (b.avgKmPerLiter !== a.avgKmPerLiter) return b.avgKmPerLiter - a.avgKmPerLiter;
      if (b.count !== a.count) return b.count - a.count;
      return a.name.localeCompare(b.name);
    })
    .slice(0, 3);
};

/**
 * Aggregate fuel statistics for Garage summary well & smart analytics.
 */
export const computeFuelStats = (entries) => {
  const list = Array.isArray(entries) ? entries : [];
  if (list.length === 0) {
    return {
      avgKmPerLiter: null,
      weightedKmPerLiter: null,
      thisMonthPkr: 0,
      thisMonthLiters: 0,
      thisMonthFills: 0,
      avgCostPerKm: null,
      weightedCostPerKm: null,
      lastKmPerLiter: null,
      calibrationFactor: 1,
      efficiencyDriftPct: null,
      hasEfficiencyDrift: false,
      cycles: [],
      pumpStats: [],
    };
  }

  const now = new Date();
  const curYear = now.getFullYear();
  const curMonth = now.getMonth();

  let thisMonthPkr = 0;
  let thisMonthLiters = 0;
  let thisMonthFills = 0;
  let legacyEffSum = 0;
  let legacyEffCount = 0;
  let legacyCostSum = 0;
  let legacyCostCount = 0;
  let legacyLastKpl = null;

  for (const e of list) {
    const dt = e.loggedAt ? new Date(e.loggedAt) : null;
    if (dt && dt.getFullYear() === curYear && dt.getMonth() === curMonth) {
      thisMonthPkr += Number(e.totalPkr) || 0;
      thisMonthLiters += Number(e.liters) || 0;
      thisMonthFills += 1;
    }
    if (Number.isFinite(Number(e.kmPerLiter)) && Number(e.kmPerLiter) > 0) {
      if (legacyLastKpl === null) legacyLastKpl = Number(e.kmPerLiter);
      legacyEffSum += Number(e.kmPerLiter);
      legacyEffCount += 1;
    }
    if (Number.isFinite(Number(e.costPerKm)) && Number(e.costPerKm) > 0) {
      legacyCostSum += Number(e.costPerKm);
      legacyCostCount += 1;
    }
  }

  const calibrationFactor = computeOdoCalibrationFactor(list);
  const cycles = computeFuelCycles(list, calibrationFactor);
  const pumpStats = computePumpStats(cycles);

  // Recency-weighted baseline over last 5 full-to-full cycles (newest weighted highest)
  const recent = cycles.slice(0, 5);
  let wKplNum = 0;
  let wKplDen = 0;
  let wCostNum = 0;
  let wCostDen = 0;

  for (let i = 0; i < recent.length; i += 1) {
    const w = recent.length - i;
    const c = recent[i];
    if (Number.isFinite(c.kmPerLiter) && c.kmPerLiter > 0) {
      wKplNum += c.kmPerLiter * w;
      wKplDen += w;
    }
    if (Number.isFinite(c.costPerKm) && c.costPerKm > 0) {
      wCostNum += c.costPerKm * w;
      wCostDen += w;
    }
  }

  const weightedKmPerLiter = wKplDen > 0 ? round1(wKplNum / wKplDen) : null;
  const weightedCostPerKm = wCostDen > 0 ? round1(wCostNum / wCostDen) : null;

  const avgKmPerLiter =
    weightedKmPerLiter ?? (legacyEffCount > 0 ? round1(legacyEffSum / legacyEffCount) : null);
  const avgCostPerKm =
    weightedCostPerKm ?? (legacyCostCount > 0 ? round1(legacyCostSum / legacyCostCount) : null);
  const lastKmPerLiter =
    cycles.length > 0
      ? round1(cycles[0].kmPerLiter)
      : legacyLastKpl !== null
        ? round1(legacyLastKpl)
        : null;

  // Efficiency drift: compare avg of last 2 cycles vs prior baseline (requires >=4 cycles)
  let efficiencyDriftPct = null;
  if (cycles.length >= 4) {
    const recentAvg = (cycles[0].kmPerLiter + cycles[1].kmPerLiter) / 2;
    const priorSlice = cycles.slice(2, 8);
    const priorAvg = priorSlice.reduce((sum, c) => sum + c.kmPerLiter, 0) / priorSlice.length;
    if (priorAvg > 0) {
      efficiencyDriftPct = Math.round(((recentAvg - priorAvg) / priorAvg) * 100);
    }
  }

  return {
    avgKmPerLiter,
    weightedKmPerLiter,
    thisMonthPkr: Math.round(thisMonthPkr),
    thisMonthLiters: round1(thisMonthLiters),
    thisMonthFills,
    avgCostPerKm,
    weightedCostPerKm,
    lastKmPerLiter,
    calibrationFactor,
    efficiencyDriftPct,
    hasEfficiencyDrift: efficiencyDriftPct !== null && efficiencyDriftPct <= -12,
    cycles,
    pumpStats,
  };
};

/**
 * Estimate remaining fuel range, tank fill percentage, and days until next refuel.
 */
export const estimateRemainingFuel = (
  ledger,
  drivenSinceFillKm,
  tankLiters = 36,
  fallbackKmPerL = 14.5,
  precomputedStats = null,
) => {
  const entries = Array.isArray(ledger?.entries) ? ledger.entries : [];
  const stats = precomputedStats || computeFuelStats(entries);
  const cal = stats.calibrationFactor || 1;
  const tank =
    Number.isFinite(Number(tankLiters)) && Number(tankLiters) > 0 ? Number(tankLiters) : 36;
  const effectiveKmPerL = stats.weightedKmPerLiter || stats.avgKmPerLiter || fallbackKmPerL || 14.5;
  const fullTankRangeKm = Math.round(tank * effectiveKmPerL);
  const drivenKm =
    Number.isFinite(Number(drivenSinceFillKm)) && Number(drivenSinceFillKm) > 0
      ? round1(Number(drivenSinceFillKm) * cal)
      : 0;
  const remainingKm = Math.max(0, Math.round(fullTankRangeKm - drivenKm));
  const tankPct =
    fullTankRangeKm > 0
      ? Math.max(4, Math.min(100, Math.round((remainingKm / fullTankRangeKm) * 100)))
      : 4;

  // Estimate average daily km from recent entries spanning >= 3 days
  let avgDailyKm = null;
  let estDaysLeft = null;
  const recent = entries
    .slice(0, 10)
    .filter((e) => e.loggedAt && Number.isFinite(new Date(e.loggedAt).getTime()))
    .sort((a, b) => new Date(a.loggedAt).getTime() - new Date(b.loggedAt).getTime());

  if (recent.length >= 2) {
    const oldest = recent[0];
    const newest = recent[recent.length - 1];
    const spanDays =
      (new Date(newest.loggedAt).getTime() - new Date(oldest.loggedAt).getTime()) / 86400000;

    if (spanDays >= 3) {
      let totalDist = null;
      const oldDash = toPositiveNum(oldest.dashOdometerKm);
      const newDash = toPositiveNum(newest.dashOdometerKm);
      const oldGps = toPositiveNum(oldest.gpsOdometerKm);
      const newGps = toPositiveNum(newest.gpsOdometerKm);

      if (oldDash !== null && newDash !== null && newDash > oldDash) {
        totalDist = newDash - oldDash;
      } else if (oldGps !== null && newGps !== null && newGps > oldGps) {
        totalDist = (newGps - oldGps) * cal;
      } else {
        const summed = recent
          .slice(1)
          .reduce((acc, e) => acc + (Number(e.distanceKm) > 0 ? Number(e.distanceKm) : 0), 0);
        if (summed > 0) totalDist = summed * cal;
      }

      if (totalDist && totalDist > 0) {
        const daily = totalDist / spanDays;
        if (daily >= 2 && daily <= 500) {
          avgDailyKm = round1(daily);
          const days = remainingKm > 0 ? Math.max(1, Math.round(remainingKm / daily)) : 0;
          estDaysLeft = days <= 90 ? days : null;
        }
      }
    }
  }

  return {
    effectiveKmPerL,
    fullTankRangeKm,
    drivenKm,
    remainingKm,
    tankPct,
    avgDailyKm,
    estDaysLeft,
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
  distanceSource = null,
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

  const hasDistanceOverride =
    Number.isFinite(Number(distanceKmOverride)) && Number(distanceKmOverride) > 0;
  let distanceKm = hasDistanceOverride
    ? Math.round(Number(distanceKmOverride) * 10) / 10
    : computeDistanceSinceLastFillKm(ledger, gpsOdo, pendingItem);

  // If user entered dashboard odometer and previous entry also had one, prefer
  // the exact dashboard delta when GPS distance wasn't available.
  const cleanDashOdo =
    dashOdometerKm !== '' && dashOdometerKm !== null && Number.isFinite(Number(dashOdometerKm))
      ? Math.round(Number(dashOdometerKm) * 10) / 10
      : null;

  if (distanceKm === null && cleanDashOdo !== null) {
    const prevDash = ledger.entries.find((e) => toPositiveNum(e.dashOdometerKm) !== null);
    const prevDashVal = toPositiveNum(prevDash?.dashOdometerKm);
    if (prevDashVal !== null && cleanDashOdo > prevDashVal) {
      distanceKm = Math.round((cleanDashOdo - prevDashVal) * 10) / 10;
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
    ...(hasDistanceOverride && distanceSource === 'trip' ? { distanceSource: 'trip' } : {}),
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
  distanceKmOverride = null,
  distanceSource = null,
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

  const hasDistanceOverride =
    Number.isFinite(Number(distanceKmOverride)) && Number(distanceKmOverride) > 0;
  const nextDistanceSource = hasDistanceOverride && distanceSource === 'trip' ? 'trip' : null;

  // Preserve existing distanceKm when present; if Trip A override is provided, use it directly.
  // If Total ODO changed and there is an older entry with dashOdometerKm, recompute the delta.
  let distanceKm = hasDistanceOverride
    ? Math.round(Number(distanceKmOverride) * 10) / 10
    : Number.isFinite(Number(existing.distanceKm)) && Number(existing.distanceKm) > 0
      ? Math.round(Number(existing.distanceKm) * 10) / 10
      : null;

  if (!hasDistanceOverride && cleanDashOdo !== null && cleanDashOdo !== existing.dashOdometerKm) {
    const targetTs = new Date(nextLoggedAt).getTime() || 0;
    const olderWithDash = ledger.entries
      .filter(
        (e) =>
          e.id !== entryId &&
          toPositiveNum(e.dashOdometerKm) !== null &&
          (new Date(e.loggedAt).getTime() || 0) < targetTs,
      )
      .sort(
        (a, b) => (new Date(b.loggedAt).getTime() || 0) - (new Date(a.loggedAt).getTime() || 0),
      )[0];
    const olderDashVal = toPositiveNum(olderWithDash?.dashOdometerKm);
    if (olderDashVal !== null && cleanDashOdo > olderDashVal) {
      distanceKm = Math.round((cleanDashOdo - olderDashVal) * 10) / 10;
    }
  } else if (!hasDistanceOverride && existing.distanceSource === 'trip') {
    const targetTs = new Date(nextLoggedAt).getTime() || 0;
    const curGps = toPositiveNum(existing.gpsOdometerKm);
    const olderWithGps = ledger.entries
      .filter(
        (e) =>
          e.id !== entryId &&
          toPositiveNum(e.gpsOdometerKm) !== null &&
          (new Date(e.loggedAt).getTime() || 0) < targetTs,
      )
      .sort(
        (a, b) => (new Date(b.loggedAt).getTime() || 0) - (new Date(a.loggedAt).getTime() || 0),
      )[0];
    const olderGpsVal = toPositiveNum(olderWithGps?.gpsOdometerKm);
    if (curGps !== null && olderGpsVal !== null && curGps > olderGpsVal) {
      distanceKm = Math.round((curGps - olderGpsVal) * 10) / 10;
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
    dashOdometerKm: nextDistanceSource === 'trip' ? null : cleanDashOdo,
    distanceSource: nextDistanceSource,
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
