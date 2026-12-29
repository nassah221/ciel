import { useEffect, useMemo, useRef, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import dayjs from 'dayjs';
import { useTranslation } from '../../common/components/LocalizationProvider';
import { useAttributePreference } from '../../common/util/preferences';
import {
  distanceFromMeters,
  distanceUnitString,
  speedFromKnots,
  speedUnitString,
} from '../../common/util/converter';
import { formatDurationMs } from '../../common/util/duration';
import { triggerHaptic } from '../../common/util/haptics';
import { deviceEquality } from '../../common/util/deviceEquality';
import { COMMAND_AUDIT_EVENT } from '../../common/util/commandAuditLog';
import { computeFuelStats, getFuelLedger } from '../../common/util/fuelLedger';
import {
  buildReportCacheKey,
  coalesceTripsAndStops,
  getCachedReport,
  getCachedTripRoute,
  setCachedReport,
  setCachedTripRoute,
} from '../../common/util/reportCache';
import { getMap } from '../../map/core/mapInstance';
import { messagesActions } from '../../store';
import {
  computePeriodBounds,
  formatKm,
  inferInitialTab,
  normalizeUnifiedEvents,
} from './reportHelpers';

export const useCombinedReport = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const t = useTranslation();
  const dispatch = useDispatch();
  const [searchParams, setSearchParams] = useSearchParams();

  const devices = useSelector(
    (state) => state.devices.items,
    deviceEquality(['id', 'name', 'uniqueId', 'category', 'status']),
  );
  const selectedReduxDeviceId = useSelector((state) => state.devices.selectedId);
  const positionsByDevice = useSelector((state) => state.session.positions);
  const user = useSelector((state) => state.session.user);
  const geofences = useSelector((state) => state.geofences.items);

  const distanceUnit = useAttributePreference('distanceUnit');
  const speedUnit = useAttributePreference('speedUnit');
  const distUnitStr = distanceUnitString(distanceUnit, t);
  const spdUnitStr = speedUnitString(speedUnit, t);

  const deviceList = useMemo(
    () => Object.values(devices).sort((a, b) => a.name.localeCompare(b.name)),
    [devices],
  );

  const activeDeviceId = useMemo(() => {
    const paramId = Number(searchParams.get('deviceId'));
    if (paramId && devices[paramId]) return paramId;
    if (selectedReduxDeviceId && devices[selectedReduxDeviceId]) return selectedReduxDeviceId;
    return deviceList[0]?.id || null;
  }, [searchParams, devices, selectedReduxDeviceId, deviceList]);

  const initialPeriod = searchParams.get('period');
  const [period, setPeriod] = useState(() =>
    initialPeriod === 'today' || initialPeriod === 'yesterday' ? 'day' : initialPeriod || 'day',
  );
  const [stepOffset, setStepOffset] = useState(() => (initialPeriod === 'yesterday' ? -1 : 0));

  const fuelLedgerEntries = useMemo(() => {
    const dev = activeDeviceId ? devices[activeDeviceId] : null;
    return getFuelLedger(dev).entries;
  }, [devices, activeDeviceId]);

  const lastRefillEntry = useMemo(
    () =>
      fuelLedgerEntries.length > 0 && fuelLedgerEntries[0]?.loggedAt ? fuelLedgerEntries[0] : null,
    [fuelLedgerEntries],
  );

  const fuelCostPerKm = useMemo(
    () => computeFuelStats(fuelLedgerEntries).weightedCostPerKm,
    [fuelLedgerEntries],
  );

  useEffect(() => {
    if (period === 'sinceRefill' && !lastRefillEntry) {
      setPeriod('day');
      setStepOffset(0);
    }
  }, [period, lastRefillEntry]);

  const [dateModalOpen, setDateModalOpen] = useState(false);
  const [customFrom, setCustomFrom] = useState(() =>
    dayjs().subtract(7, 'day').format('YYYY-MM-DD'),
  );
  const [customTo, setCustomTo] = useState(() => dayjs().format('YYYY-MM-DD'));
  const [activeTab, setActiveTab] = useState(() =>
    inferInitialTab(location.pathname, searchParams),
  );
  const [eventFilter, setEventFilter] = useState('all');

  useEffect(() => {
    if (searchParams.get('tab') === 'garage') {
      navigate(`/garage${location.search}`, { replace: true });
      return;
    }
    setActiveTab(inferInitialTab(location.pathname, searchParams));
  }, [location.pathname, location.search, searchParams, navigate]);

  const [loading, setLoading] = useState(false);
  const revealedDatasetsRef = useRef(new Set());
  const datasetKey = `${activeTab}|${period}|${stepOffset}|${customFrom}|${customTo}|${loading}`;
  const revealDataset = useMemo(() => {
    if (loading) return false;
    if (revealedDatasetsRef.current.has(datasetKey)) return false;
    revealedDatasetsRef.current.add(datasetKey);
    return true;
  }, [datasetKey, loading]);

  const [trips, setTrips] = useState([]);
  const [dailyRows, setDailyRows] = useState([]);
  const [stops, setStops] = useState([]);
  const [events, setEvents] = useState([]);
  const [eventPositions, setEventPositions] = useState({});
  const [routePositions, setRoutePositions] = useState([]);
  const [auditLogs, setAuditLogs] = useState([]);
  const [localCommandsVersion, setLocalCommandsVersion] = useState(0);

  const [openMapKey, setOpenMapKey] = useState(null);
  const [renderedMapKey, setRenderedMapKey] = useState(null);
  const [switchingMapKey, setSwitchingMapKey] = useState(null);
  const [selectedTrip, setSelectedTrip] = useState(null);
  const [selectedTripRoute, setSelectedTripRoute] = useState(null);
  const [selectedPin, setSelectedPin] = useState(null);
  const closeMapTimerRef = useRef(null);
  const switchMapTimerRef = useRef(null);
  const [commandOpen, setCommandOpen] = useState(false);

  const toggleCardMap = (cardKey, { trip = null, pin = null }) => {
    clearTimeout(closeMapTimerRef.current);
    if (openMapKey === cardKey) {
      setOpenMapKey(null);
      closeMapTimerRef.current = setTimeout(() => {
        setRenderedMapKey(null);
        setSelectedTrip(null);
        setSelectedTripRoute(null);
        setSelectedPin(null);
      }, 280);
    } else {
      if (openMapKey && openMapKey !== cardKey) {
        setSwitchingMapKey(openMapKey);
        clearTimeout(switchMapTimerRef.current);
        switchMapTimerRef.current = setTimeout(() => setSwitchingMapKey(null), 80);
      }
      setSelectedTrip(trip);
      setSelectedPin(pin);
      setRenderedMapKey(cardKey);
      setOpenMapKey(cardKey);
    }
  };

  useEffect(
    () => () => {
      clearTimeout(closeMapTimerRef.current);
      clearTimeout(switchMapTimerRef.current);
    },
    [],
  );

  useEffect(() => {
    if (!openMapKey || dateModalOpen) return undefined;
    const onKeyDown = (event) => {
      if (event.key !== 'Escape') return;
      event.stopPropagation();
      clearTimeout(closeMapTimerRef.current);
      setOpenMapKey(null);
      closeMapTimerRef.current = setTimeout(() => {
        setRenderedMapKey(null);
        setSelectedTrip(null);
        setSelectedTripRoute(null);
        setSelectedPin(null);
      }, 280);
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [openMapKey, dateModalOpen]);

  useEffect(() => {
    if (!renderedMapKey) return undefined;
    const budget = openMapKey ? 300 : 210;
    let rafId;
    const start = performance.now();
    const tick = (now) => {
      getMap()?.resize();
      if (now - start < budget) {
        rafId = requestAnimationFrame(tick);
      }
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [openMapKey, renderedMapKey]);

  const bounds = useMemo(
    () =>
      computePeriodBounds(
        period,
        stepOffset,
        customFrom ? `${customFrom}T00:00:00` : '',
        customTo ? `${customTo}T23:59:59` : '',
        lastRefillEntry?.loggedAt || null,
      ),
    [period, stepOffset, customFrom, customTo, lastRefillEntry?.loggedAt],
  );

  const cacheKey = useMemo(
    () => buildReportCacheKey(activeDeviceId, period, bounds.from, bounds.to),
    [activeDeviceId, period, bounds.from, bounds.to],
  );

  const isCustomWindow =
    period === 'custom' ||
    period === 'sinceRefill' ||
    (stepOffset !== 0 && !(period === 'day' && stepOffset === -1));
  const hasStepper = period !== 'custom' && period !== 'sinceRefill';

  const stepPeriod = (delta) => {
    const next = delta < 0 ? stepOffset - 1 : Math.min(0, stepOffset + 1);
    if (next === stepOffset) return;
    setStepOffset(next);
    if (period !== 'custom' && period !== 'sinceRefill') {
      const windowBounds = computePeriodBounds(period, next);
      setCustomFrom(dayjs(windowBounds.from).format('YYYY-MM-DD'));
      setCustomTo(dayjs(windowBounds.to).format('YYYY-MM-DD'));
    }
  };

  const openDatePicker = () => {
    triggerHaptic('selection');
    setDateModalOpen(true);
  };

  const commitDateRange = (startIso, endIso) => {
    if (!startIso) return;
    let start = dayjs(startIso).startOf('day');
    let end = dayjs(endIso || startIso).startOf('day');
    if (end.isBefore(start, 'day')) [start, end] = [end, start];
    if (start.isSame(end, 'day')) {
      setPeriod('day');
      setStepOffset(start.diff(dayjs().startOf('day'), 'day'));
      setCustomFrom(start.format('YYYY-MM-DD'));
      setCustomTo(start.format('YYYY-MM-DD'));
      return;
    }
    setPeriod('custom');
    setStepOffset(0);
    setCustomFrom(start.format('YYYY-MM-DD'));
    setCustomTo(end.format('YYYY-MM-DD'));
  };

  const selectTab = (tabId) => {
    triggerHaptic('selection');
    setOpenMapKey(null);
    setActiveTab(tabId);
    const next = new URLSearchParams(searchParams);
    next.set('tab', tabId);
    setSearchParams(next, { replace: true });
  };

  useEffect(() => {
    if (!activeDeviceId) return undefined;
    let cancelled = false;

    setOpenMapKey(null);
    setRenderedMapKey(null);
    setSelectedTrip(null);
    setSelectedTripRoute(null);
    setSelectedPin(null);

    const cached = getCachedReport(cacheKey);
    if (cached) {
      setTrips(cached.trips || []);
      setDailyRows(cached.dailyRows || []);
      setStops(cached.stops || []);
      setEvents(cached.events || []);
      setEventPositions(cached.eventPositions || {});
      setRoutePositions(cached.routePositions || []);
      setAuditLogs(cached.auditLogs || []);
      setLoading(false);
      if (Date.now() - (cached.updatedAt || 0) < 30000) {
        return undefined;
      }
    } else {
      setLoading(true);
    }

    const qBase = new URLSearchParams({
      deviceId: String(activeDeviceId),
      from: bounds.from,
      to: bounds.to,
    });
    const qDaily = new URLSearchParams({
      deviceId: String(activeDeviceId),
      from: bounds.from,
      to: bounds.to,
      daily: 'true',
    });
    const headers = { Accept: 'application/json' };

    const loadFastAndBackground = async () => {
      try {
        const [tripsRes, dailyRes, stopsRes, eventsRes] = await Promise.all([
          fetch(`api/reports/trips?${qBase.toString()}`, { headers }).catch(() => null),
          fetch(`api/reports/summary?${qDaily.toString()}`, { headers }).catch(() => null),
          fetch(`api/reports/stops?${qBase.toString()}`, { headers }).catch(() => null),
          fetch(`api/reports/events?${qBase.toString()}`, { headers }).catch(() => null),
        ]);

        if (cancelled) return;

        const stage1Responses = [tripsRes, dailyRes, stopsRes, eventsRes];
        const failedRes = stage1Responses.filter((r) => !r || !r.ok);

        const [tripsData, dailyData, stopsData, eventsData] = await Promise.all([
          tripsRes?.ok ? tripsRes.json().catch(() => []) : [],
          dailyRes?.ok ? dailyRes.json().catch(() => []) : [],
          stopsRes?.ok ? stopsRes.json().catch(() => []) : [],
          eventsRes?.ok ? eventsRes.json().catch(() => []) : [],
        ]);

        if (cancelled) return;

        if (failedRes.length > 0) {
          const firstFailed = failedRes.find(Boolean);
          const errStatus = firstFailed ? `HTTP ${firstFailed.status}` : 'Network error';
          dispatch(
            messagesActions.push({
              message: `Unable to load report (${errStatus}) — please try again`,
              severity: 'error',
            }),
          );
          if (failedRes.length === stage1Responses.length) {
            setLoading(false);
            return;
          }
        }

        const { trips: safeTrips, stops: safeStops } = coalesceTripsAndStops(
          tripsData,
          stopsData,
          eventsData,
        );
        const safeDaily = Array.isArray(dailyData) ? [...dailyData].reverse() : [];
        const safeEvents = Array.isArray(eventsData) ? [...eventsData].reverse() : [];
        setTrips(safeTrips);
        setDailyRows(safeDaily);
        setStops(safeStops);
        setEvents(safeEvents);
        setLoading(false);

        if (failedRes.length === 0) {
          setCachedReport(cacheKey, {
            trips: safeTrips,
            dailyRows: safeDaily,
            stops: safeStops,
            events: safeEvents,
          });
        }

        const existingPosMap = { ...(cached?.eventPositions || {}) };
        const missingIds = Array.from(
          new Set(
            safeEvents.map((ev) => ev.positionId).filter((pid) => pid && !existingPosMap[pid]),
          ),
        ).slice(0, 64);

        const pPromise =
          missingIds.length > 0
            ? (() => {
                const pQuery = new URLSearchParams();
                missingIds.forEach((id) => pQuery.append('id', id));
                return fetch(`api/positions?${pQuery.toString()}`, { headers })
                  .then((r) => (r.ok ? r.json() : []))
                  .catch(() => []);
              })()
            : Promise.resolve([]);

        const auditPromise = fetch(
          `api/audit?from=${encodeURIComponent(bounds.from)}&to=${encodeURIComponent(bounds.to)}`,
          { headers },
        )
          .then((r) => (r.ok ? r.json() : []))
          .catch(() => []);

        const [pArr, auditData] = await Promise.all([pPromise, auditPromise]);
        if (cancelled) return;

        if (Array.isArray(pArr)) {
          pArr.forEach((p) => {
            if (p?.id) existingPosMap[p.id] = p;
          });
        }
        const safeAudit = Array.isArray(auditData) ? auditData : [];
        setEventPositions(existingPosMap);
        setAuditLogs(safeAudit);
        setCachedReport(cacheKey, {
          eventPositions: existingPosMap,
          auditLogs: safeAudit,
        });
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    loadFastAndBackground();
    return () => {
      cancelled = true;
    };
  }, [activeDeviceId, bounds.from, bounds.to, cacheKey, dispatch]);

  useEffect(() => {
    if (activeTab !== 'daily' || !activeDeviceId) return undefined;
    const cached = getCachedReport(cacheKey);
    if (cached?.routePositions?.length > 0) {
      setRoutePositions(cached.routePositions);
      return undefined;
    }
    const controller = new AbortController();
    const qBase = new URLSearchParams({
      deviceId: String(activeDeviceId),
      from: bounds.from,
      to: bounds.to,
    });
    fetch(`api/reports/route?${qBase.toString()}`, {
      headers: { Accept: 'application/json' },
      signal: controller.signal,
    })
      .then((r) => (r.ok ? r.json() : []))
      .then((data) => {
        if (Array.isArray(data)) {
          setRoutePositions(data);
          setCachedReport(cacheKey, { routePositions: data });
        }
      })
      .catch(() => {});
    return () => {
      controller.abort();
    };
  }, [activeTab, activeDeviceId, bounds.from, bounds.to, cacheKey]);

  useEffect(() => {
    const onAuditUpdate = () => setLocalCommandsVersion((v) => v + 1);
    window.addEventListener(COMMAND_AUDIT_EVENT, onAuditUpdate);
    return () => window.removeEventListener(COMMAND_AUDIT_EVENT, onAuditUpdate);
  }, []);

  useEffect(() => {
    if (!selectedTrip || !activeDeviceId) {
      setSelectedTripRoute(null);
      return undefined;
    }
    const cachedTrip = getCachedTripRoute(
      activeDeviceId,
      selectedTrip.startTime,
      selectedTrip.endTime,
    );
    if (cachedTrip) {
      setSelectedTripRoute(cachedTrip);
      return undefined;
    }

    const tStart = new Date(selectedTrip.startTime).getTime() - 60000;
    const tEnd = new Date(selectedTrip.endTime).getTime() + 60000;
    const cachedSlice = routePositions.filter((p) => {
      const ms = new Date(p.fixTime).getTime();
      return ms >= tStart && ms <= tEnd;
    });
    if (cachedSlice.length > 0) {
      setSelectedTripRoute(cachedSlice);
    }

    let cancelled = false;
    const loadTripRoute = async () => {
      const q = new URLSearchParams({
        deviceId: String(activeDeviceId),
        from: selectedTrip.startTime,
        to: selectedTrip.endTime,
      });
      const res = await fetch(`api/reports/route?${q.toString()}`, {
        headers: { Accept: 'application/json' },
      }).catch(() => null);
      if (res?.ok && !cancelled) {
        const data = await res.json().catch(() => []);
        if (Array.isArray(data) && data.length > 0) {
          setCachedTripRoute(activeDeviceId, selectedTrip.startTime, selectedTrip.endTime, data);
          setSelectedTripRoute(data);
        }
      }
    };
    loadTripRoute();
    return () => {
      cancelled = true;
    };
  }, [selectedTrip, activeDeviceId, routePositions]);

  const summaryStats = useMemo(() => {
    const distFromDaily = dailyRows.reduce((acc, r) => acc + (Number(r.distance) || 0), 0);
    const distFromTrips = trips.reduce((acc, r) => acc + (Number(r.distance) || 0), 0);
    const totalMeters = Math.max(distFromDaily, distFromTrips);

    const driveMsFromDaily = dailyRows.reduce((acc, r) => acc + (Number(r.engineHours) || 0), 0);
    const driveMsFromTrips = trips.reduce((acc, r) => acc + (Number(r.duration) || 0), 0);
    const totalDriveMs = Math.max(driveMsFromDaily, driveMsFromTrips);

    const maxSpeedKnots = Math.max(
      0,
      ...dailyRows.map((r) => Number(r.maxSpeed) || 0),
      ...trips.map((r) => Number(r.maxSpeed) || 0),
      ...routePositions.map((p) => Number(p.speed) || 0),
    );
    const avgSpeeds = trips.map((r) => Number(r.averageSpeed) || 0).filter((v) => v > 0);
    const avgSpeedKnots =
      avgSpeeds.length > 0
        ? avgSpeeds.reduce((a, b) => a + b, 0) / avgSpeeds.length
        : dailyRows[0]?.averageSpeed || 0;

    const longestStopMs = Math.max(0, ...stops.map((s) => Number(s.duration) || 0));
    const daysSpan = Math.max(
      1,
      Math.ceil((new Date(bounds.to).getTime() - new Date(bounds.from).getTime()) / 86400000),
    );

    const totalKm = distanceFromMeters(totalMeters, distanceUnit);
    const perDayKm = totalKm / daysSpan;

    return {
      totalKmNum: totalKm,
      totalDistStr: formatKm(totalKm),
      perDayStr: `${perDayKm.toFixed(1)} ${distUnitStr} / day`,
      driveTimeStr: formatDurationMs(totalDriveMs),
      tripCount: trips.length,
      maxSpeedNum: Math.round(speedFromKnots(maxSpeedKnots, speedUnit)),
      maxSpeedStr: `${Math.round(speedFromKnots(maxSpeedKnots, speedUnit))}`,
      avgSpeedStr: `Avg ${Math.round(speedFromKnots(avgSpeedKnots, speedUnit))} ${spdUnitStr}`,
      stopCount: stops.length,
      longestStopStr: longestStopMs > 0 ? `Longest ${formatDurationMs(longestStopMs)}` : 'No stops',
    };
  }, [
    dailyRows,
    trips,
    stops,
    routePositions,
    bounds.from,
    bounds.to,
    distanceUnit,
    speedUnit,
    distUnitStr,
    spdUnitStr,
  ]);

  const trafficSnapshot = useMemo(() => {
    const moving = [];
    for (const p of routePositions) {
      const kmh = speedFromKnots(Number(p.speed) || 0, 'kmh');
      if (kmh >= 2) {
        const rawTs = p.fixTime || p.deviceTime || p.serverTime;
        const ts = rawTs ? new Date(rawTs).getTime() : NaN;
        moving.push({
          kmh,
          displaySpeed: speedFromKnots(Number(p.speed) || 0, speedUnit),
          ts: Number.isFinite(ts) ? ts : null,
        });
      }
    }
    if (moving.length < 5) return null;

    let slowW = 0;
    let cityW = 0;
    let openW = 0;
    let totalW = 0;
    let weightedSpeedSum = 0;

    for (let i = 0; i < moving.length; i += 1) {
      const cur = moving[i];
      const prev = i > 0 ? moving[i - 1] : null;
      let w = 10;
      if (prev && cur.ts !== null && prev.ts !== null && cur.ts > prev.ts) {
        w = Math.min(120, Math.max(1, (cur.ts - prev.ts) / 1000));
      }
      if (cur.kmh < 20) slowW += w;
      else if (cur.kmh <= 50) cityW += w;
      else openW += w;

      totalW += w;
      weightedSpeedSum += cur.displaySpeed * w;
    }

    if (totalW <= 0) return null;

    let slowPct = Math.round((slowW / totalW) * 100);
    let cityPct = Math.round((cityW / totalW) * 100);
    let openPct = Math.round((openW / totalW) * 100);
    const pctDiff = 100 - (slowPct + cityPct + openPct);
    if (pctDiff !== 0) {
      if (cityW >= slowW && cityW >= openW) cityPct += pctDiff;
      else if (slowW >= openW) slowPct += pctDiff;
      else openPct += pctDiff;
    }

    let peakRow = null;
    for (const r of dailyRows) {
      if ((Number(r.distance) || 0) > (Number(peakRow?.distance) || 0)) peakRow = r;
    }
    const peakDay =
      peakRow && Number(peakRow.distance) > 0
        ? {
            value: `${formatKm(distanceFromMeters(peakRow.distance, distanceUnit))} ${distUnitStr}`,
            label: dayjs(peakRow.startTime).isSame(dayjs(), 'day')
              ? 'Today'
              : dayjs(peakRow.startTime).format('ddd, MMM D'),
          }
        : null;

    let longest = null;
    for (const tr of trips) {
      if ((Number(tr.distance) || 0) > (Number(longest?.distance) || 0)) longest = tr;
    }
    const longestTrip =
      longest && Number(longest.distance) > 0
        ? {
            value: `${formatKm(distanceFromMeters(longest.distance, distanceUnit))} ${distUnitStr}`,
            label: formatDurationMs(longest.duration),
          }
        : null;

    const bandLabels =
      speedUnit === 'mph'
        ? { slowLabel: '<12 mph', cityLabel: '12–31 mph', openLabel: '31+ mph' }
        : speedUnit === 'kn'
          ? { slowLabel: '<11 kn', cityLabel: '11–27 kn', openLabel: '27+ kn' }
          : { slowLabel: '<20 km/h', cityLabel: '20–50 km/h', openLabel: '50+ km/h' };

    return {
      slowPct,
      cityPct,
      openPct,
      ...bandLabels,
      movingAvgSpeed: Math.round(weightedSpeedSum / totalW),
      peakDay,
      longestTrip,
    };
  }, [routePositions, dailyRows, trips, distanceUnit, speedUnit, distUnitStr]);

  const unifiedEvents = useMemo(() => {
    void localCommandsVersion;
    return normalizeUnifiedEvents({
      bounds,
      activeDeviceId,
      events,
      eventPositions,
      auditLogs,
      devices,
      geofences,
      speedUnit,
      spdUnitStr,
      user,
    });
  }, [
    bounds,
    activeDeviceId,
    events,
    eventPositions,
    auditLogs,
    localCommandsVersion,
    devices,
    geofences,
    speedUnit,
    spdUnitStr,
    user,
  ]);

  const filteredEvents = useMemo(() => {
    if (eventFilter === 'all') return unifiedEvents;
    return unifiedEvents.filter((e) => e.category === eventFilter);
  }, [unifiedEvents, eventFilter]);

  const eventCounts = useMemo(
    () => ({
      all: unifiedEvents.length,
      commands: unifiedEvents.filter((e) => e.category === 'commands').length,
      alarms: unifiedEvents.filter((e) => e.category === 'alarms').length,
      ignition: unifiedEvents.filter((e) => e.category === 'ignition').length,
      geofences: unifiedEvents.filter((e) => e.category === 'geofences').length,
    }),
    [unifiedEvents],
  );

  const handleExportCsv = () => {
    let headers;
    let rows;
    const devName = devices[activeDeviceId]?.name || 'Vehicle';

    if (activeTab === 'trips') {
      headers = [
        'Start Time',
        'End Time',
        'Duration',
        `Distance (${distUnitStr})`,
        `Avg Speed (${spdUnitStr})`,
        `Top Speed (${spdUnitStr})`,
        'Start Address',
        'End Address',
      ];
      rows = trips.map((tr) => [
        tr.startTime,
        tr.endTime,
        formatDurationMs(tr.duration),
        distanceFromMeters(tr.distance || 0, distanceUnit).toFixed(2),
        Math.round(speedFromKnots(tr.averageSpeed || 0, speedUnit)),
        Math.round(speedFromKnots(tr.maxSpeed || 0, speedUnit)),
        `"${(tr.startAddress || '').replace(/"/g, '""')}"`,
        `"${(tr.endAddress || '').replace(/"/g, '""')}"`,
      ]);
    } else if (activeTab === 'daily') {
      headers = [
        'Date',
        `Distance (${distUnitStr})`,
        'Drive Time',
        `Avg Speed (${spdUnitStr})`,
        `Top Speed (${spdUnitStr})`,
      ];
      rows = dailyRows.map((dr) => [
        dayjs(dr.startTime).format('YYYY-MM-DD'),
        distanceFromMeters(dr.distance || 0, distanceUnit).toFixed(2),
        formatDurationMs(dr.engineHours),
        Math.round(speedFromKnots(dr.averageSpeed || 0, speedUnit)),
        Math.round(speedFromKnots(dr.maxSpeed || 0, speedUnit)),
      ]);
    } else if (activeTab === 'stops') {
      headers = ['Start Time', 'End Time', 'Duration', 'Address', 'Latitude', 'Longitude'];
      rows = stops.map((st) => [
        st.startTime,
        st.endTime,
        formatDurationMs(st.duration),
        `"${(st.address || '').replace(/"/g, '""')}"`,
        st.latitude,
        st.longitude,
      ]);
    } else {
      headers = ['Time', 'Category', 'Title', 'Command / Detail', 'Reply', 'Address'];
      rows = filteredEvents.map((ev) => [
        ev.eventTime,
        ev.category,
        `"${(ev.title || '').replace(/"/g, '""')}"`,
        `"${(ev.sentCommandCode || ev.detail || '').replace(/"/g, '""')}"`,
        `"${(ev.replyText || '').replace(/"/g, '""')}"`,
        `"${(ev.address || '').replace(/"/g, '""')}"`,
      ]);
    }

    const tabLabel =
      { trips: 'Trips', daily: 'Daily', stops: 'Stops', events: 'Events' }[activeTab] || 'Events';
    if (rows.length === 0) {
      dispatch(messagesActions.push({ message: 'Nothing to export', severity: 'info' }));
      return;
    }

    const csv = [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${devName.toLowerCase().replace(/\s+/g, '-')}-${activeTab}-${dayjs().format('YYYY-MM-DD')}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    triggerHaptic('confirm');
    dispatch(messagesActions.push({ message: `Exported ${tabLabel} CSV`, severity: 'success' }));
  };

  const telemetryChartData = useMemo(() => {
    if (routePositions.length < 2) return null;
    const maxSamples = 48;
    const step = Math.max(1, Math.floor(routePositions.length / maxSamples));
    const sampled = [];
    for (let i = 0; i < routePositions.length; i += step) {
      const p = routePositions[i];
      const spd = speedFromKnots(p.speed || 0, speedUnit);
      const attrs = p.attributes || {};
      const volt =
        attrs.power != null
          ? Number(attrs.power)
          : attrs.io7 != null
            ? Number(attrs.io7) / 10.0
            : null;
      sampled.push({
        time: p.fixTime,
        speed: spd,
        voltage: volt,
      });
    }
    const peakSpd = Math.max(0, ...sampled.map((s) => s.speed));
    const maxSpd = Math.max(40, peakSpd);
    const volts = sampled.map((s) => s.voltage).filter((v) => v != null && v > 0);
    const minVolt = volts.length ? Math.min(11.5, ...volts) : 11.5;
    const maxVolt = volts.length ? Math.max(14.6, ...volts) : 14.6;

    const w = 340;
    const h = 76;
    const speedPoints = sampled
      .map((s, idx) => {
        const x = (idx / Math.max(1, sampled.length - 1)) * w;
        const y = h - (Math.min(maxSpd, s.speed) / maxSpd) * (h - 12) - 4;
        return `${x.toFixed(1)},${y.toFixed(1)}`;
      })
      .join(' ');

    const voltSamples = sampled.filter((s) => s.voltage != null && s.voltage > 0);
    const voltPoints =
      voltSamples.length > 1
        ? sampled
            .map((s, idx) => {
              if (s.voltage == null || s.voltage <= 0) return null;
              const x = (idx / Math.max(1, sampled.length - 1)) * w;
              const norm = (s.voltage - minVolt) / Math.max(0.5, maxVolt - minVolt);
              const y = h - Math.max(0, Math.min(1, norm)) * (h - 14) - 6;
              return `${x.toFixed(1)},${y.toFixed(1)}`;
            })
            .filter(Boolean)
            .join(' ')
        : null;

    return {
      speedPoints,
      voltPoints,
      maxSpd: Math.round(peakSpd),
      minVolt: volts.length ? Math.min(...volts).toFixed(1) : null,
      maxVolt: volts.length ? Math.max(...volts).toFixed(1) : null,
      startTime: sampled[0]?.time,
      endTime: sampled[sampled.length - 1]?.time,
    };
  }, [routePositions, speedUnit]);

  const tabHasData =
    activeTab === 'trips'
      ? trips.length > 0
      : activeTab === 'daily'
        ? dailyRows.length > 0 || routePositions.length > 0
        : activeTab === 'stops'
          ? stops.length > 0
          : activeTab === 'events'
            ? filteredEvents.length > 0
            : true;
  const showRefetchOverlay = loading && tabHasData && activeTab !== 'garage';

  return {
    navigate,
    searchParams,
    setSearchParams,
    deviceList,
    activeDeviceId,
    positionsByDevice,
    distanceUnit,
    speedUnit,
    distUnitStr,
    spdUnitStr,
    period,
    setPeriod,
    stepOffset,
    setStepOffset,
    lastRefillEntry,
    fuelCostPerKm,
    dateModalOpen,
    setDateModalOpen,
    activeTab,
    selectTab,
    eventFilter,
    setEventFilter,
    loading,
    showRefetchOverlay,
    revealDataset,
    trips,
    dailyRows,
    stops,
    routePositions,
    filteredEvents,
    eventCounts,
    summaryStats,
    trafficSnapshot,
    telemetryChartData,
    bounds,
    isCustomWindow,
    hasStepper,
    stepPeriod,
    openDatePicker,
    commitDateRange,
    handleExportCsv,
    openMapKey,
    renderedMapKey,
    switchingMapKey,
    selectedTrip,
    selectedTripRoute,
    selectedPin,
    toggleCardMap,
    commandOpen,
    setCommandOpen,
    onCommandDispatched: () => setLocalCommandsVersion((v) => v + 1),
  };
};
