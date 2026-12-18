import { useEffect, useMemo, useRef, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import dayjs from 'dayjs';
import {
  Box,
  Typography,
  IconButton,
  CircularProgress,
  LinearProgress,
  Tooltip,
  useTheme,
} from '@mui/material';
import ChevronLeftRoundedIcon from '@mui/icons-material/ChevronLeftRounded';
import ChevronRightRoundedIcon from '@mui/icons-material/ChevronRightRounded';
import ReplayRoundedIcon from '@mui/icons-material/ReplayRounded';
import PlaceRoundedIcon from '@mui/icons-material/PlaceRounded';
import AddRoundedIcon from '@mui/icons-material/AddRounded';
import CloseRoundedIcon from '@mui/icons-material/CloseRounded';
import FileDownloadRoundedIcon from '@mui/icons-material/FileDownloadRounded';
import LocalGasStationRoundedIcon from '@mui/icons-material/LocalGasStationRounded';
import BarChartRoundedIcon from '@mui/icons-material/BarChartRounded';
import ShowChartRoundedIcon from '@mui/icons-material/ShowChartRounded';

import PageLayout from '../common/components/PageLayout';
import LiquidSegmentedBar from '../common/components/LiquidSegmentedBar';
import M3DatePickerModal from '../common/components/M3DatePickerModal';
import TelemetryNumber from '../common/components/TelemetryNumber';
import ReportsMenu from './components/ReportsMenu';
import { triggerHaptic } from '../common/util/haptics';
import { formatDurationMs } from '../common/util/duration';
import AddressValue from '../common/components/AddressValue';
import VehicleSelect from '../common/components/VehicleSelect';
import { messagesActions } from '../store';
import { useTranslation } from '../common/components/LocalizationProvider';
import { useAttributePreference } from '../common/util/preferences';
import {
  distanceFromMeters,
  distanceUnitString,
  speedFromKnots,
  speedUnitString,
} from '../common/util/converter';
import MapView, { map } from '../map/core/MapView';
import MapGeofence from '../map/MapGeofence';
import MapMarkers from '../map/MapMarkers';
import MapRoutePath from '../map/MapRoutePath';
import MapRoutePoints from '../map/MapRoutePoints';
import MapCamera from '../map/MapCamera';
import MapScale from '../map/MapScale';
import { deviceEquality } from '../common/util/deviceEquality';
import TrackerCommandPanel from '../common/components/TrackerCommandPanel';
import { isParkWatch } from '../common/util/geofenceTypes';
import { COMMAND_AUDIT_EVENT, getRecordedCommands } from '../common/util/commandAuditLog';
import { getFuelLedger } from '../common/util/fuelLedger';
import {
  buildReportCacheKey,
  coalesceTripsAndStops,
  getCachedReport,
  getCachedTripRoute,
  setCachedReport,
  setCachedTripRoute,
} from '../common/util/reportCache';

// ---------------------------------------------------------------------------
// Touch target system (WCAG 2.5.5 / Material 48dp guidance)
// ---------------------------------------------------------------------------
// Every control needs a >= 44 x 44 px hit area. `hitArea` grows the touch
// target with an invisible pseudo-element so the *visual* size (and therefore
// the density of the report cards) is preserved. The host element must be
// positioned (MUI `ButtonBase` already is) so the expander is anchored to it.
// Use it only where the control has no interactive neighbour within 44 px;
// inside a horizontal scroller the pseudo-element would be clipped, so those
// controls are grown for real with `minHeight`.
const MIN_TAP_SIZE = 44;

const hitArea = {
  '&::after': {
    content: '""',
    position: 'absolute',
    top: '50%',
    left: '50%',
    transform: 'translate(-50%, -50%)',
    width: `max(100%, ${MIN_TAP_SIZE}px)`,
    height: `max(100%, ${MIN_TAP_SIZE}px)`,
  },
};

const formatDateTimeShort = (iso) => {
  if (!iso) return '—';
  const d = dayjs(iso);
  if (d.isSame(dayjs(), 'day')) return `Today · ${d.format('h:mm A')}`;
  if (d.isSame(dayjs().subtract(1, 'day'), 'day')) return `Yesterday · ${d.format('h:mm A')}`;
  return d.format('MMM D · h:mm A');
};

const formatTimeOnly = (iso) => (iso ? dayjs(iso).format('h:mm A') : '—');

// One distance format for the whole page: whole units above 100, one decimal below.
const formatKm = (km) => (km >= 100 ? Math.round(km).toLocaleString() : km.toFixed(1));

const computePeriodBounds = (
  periodKey,
  offsetSteps = 0,
  customFrom = '',
  customTo = '',
  lastRefillAt = null,
) => {
  const now = dayjs();
  switch (periodKey) {
    // A single 'day' scope covers both. `today` / `yesterday` stay valid as
    // aliases so old `?period=` URLs still land on the right day instead of
    // silently falling through to 'day'.
    case 'today':
    case 'yesterday':
    case 'day': {
      const steps = periodKey === 'yesterday' ? offsetSteps - 1 : offsetSteps;
      const base = now.add(steps, 'day');
      return {
        from: base.startOf('day').toISOString(),
        to: steps === 0 ? now.toISOString() : base.endOf('day').toISOString(),
        label: base.format('ddd, MMM D'),
        dateStr: base.format('YYYY-MM-DD'),
      };
    }
    case 'sinceRefill': {
      const refillStart = lastRefillAt ? dayjs(lastRefillAt) : null;
      if (refillStart && refillStart.isValid()) {
        return {
          from: refillStart.toISOString(),
          to: now.toISOString(),
          label: `Since refill · ${refillStart.format('MMM D')}`,
          dateStr: refillStart.format('YYYY-MM-DD'),
        };
      }
      return {
        from: now.startOf('day').toISOString(),
        to: now.toISOString(),
        label: now.format('ddd, MMM D'),
        dateStr: now.format('YYYY-MM-DD'),
      };
    }
    case '7d': {
      const end = offsetSteps === 0 ? now : now.add(offsetSteps * 7, 'day').endOf('day');
      const start = end.subtract(6, 'day').startOf('day');
      return {
        from: start.toISOString(),
        to: end.toISOString(),
        label: `${start.format('MMM D')} – ${end.format('MMM D')}`,
      };
    }
    case 'month': {
      const base = now.add(offsetSteps, 'month');
      const start = base.startOf('month');
      const end = offsetSteps === 0 ? now : base.endOf('month');
      return {
        from: start.toISOString(),
        to: end.toISOString(),
        label: base.format('MMM YYYY'),
      };
    }
    case 'custom':
    default: {
      const f = customFrom
        ? dayjs(customFrom).startOf('day')
        : now.subtract(6, 'day').startOf('day');
      const t = customTo ? dayjs(customTo).endOf('day') : now.endOf('day');
      return {
        from: f.isValid() ? f.toISOString() : now.subtract(6, 'day').startOf('day').toISOString(),
        to: t.isValid() ? t.toISOString() : now.toISOString(),
        label: f.isSame(t, 'day')
          ? f.format('ddd, MMM D')
          : `${f.format('MMM D')} – ${t.format('MMM D')}`,
      };
    }
  }
};

const inferInitialTab = (pathname, searchParams) => {
  const qTab = searchParams.get('tab');
  if (['trips', 'daily', 'stops', 'events'].includes(qTab)) return qTab;
  if (pathname.endsWith('/summary') || pathname.endsWith('/chart')) return 'daily';
  if (pathname.endsWith('/stops')) return 'stops';
  if (pathname.endsWith('/events') || pathname.endsWith('/audit')) return 'events';
  return 'trips';
};

const TripMetricCell = ({ label, value, unit, divider, first = false }) => (
  <Box
    aria-label={`${label}: ${value}${unit ? ` ${unit}` : ''}`}
    sx={{
      pl: first ? 0 : '10px',
      pr: '8px',
      minWidth: 0,
      borderRight: divider || 'none',
    }}
  >
    <Typography
      sx={{
        fontSize: '0.62rem',
        fontWeight: 600,
        color: 'text.secondary',
        lineHeight: 1.15,
      }}
    >
      {label}
    </Typography>
    <Box
      sx={{
        display: 'flex',
        alignItems: 'baseline',
        gap: '2px',
        mt: '2px',
        fontVariantNumeric: 'tabular-nums',
        whiteSpace: 'nowrap',
      }}
    >
      <Box
        component="span"
        sx={{
          fontSize: '0.78rem',
          fontWeight: 800,
          color: 'text.primary',
          lineHeight: 1.2,
        }}
      >
        {value}
      </Box>
      {unit ? (
        <Box
          component="span"
          sx={{
            fontSize: '0.62rem',
            fontWeight: 600,
            color: 'text.secondary',
            lineHeight: 1.2,
          }}
        >
          {unit}
        </Box>
      ) : null}
    </Box>
  </Box>
);

const CombinedReportPage = () => {
  const theme = useTheme();
  const tok = theme.tokens;
  const navigate = useNavigate();
  const location = useLocation();
  const t = useTranslation();
  const [searchParams, setSearchParams] = useSearchParams();

  const devices = useSelector(
    (state) => state.devices.items,
    deviceEquality(['id', 'name', 'uniqueId', 'category', 'status']),
  );
  const selectedReduxDeviceId = useSelector((state) => state.devices.selectedId);
  const dispatch = useDispatch();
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

  // Resolve active deviceId (URL param -> Redux selectedId -> first available vehicle)
  const activeDeviceId = useMemo(() => {
    const paramId = Number(searchParams.get('deviceId'));
    if (paramId && devices[paramId]) return paramId;
    if (selectedReduxDeviceId && devices[selectedReduxDeviceId]) return selectedReduxDeviceId;
    return deviceList[0]?.id || null;
  }, [searchParams, devices, selectedReduxDeviceId, deviceList]);

  // `today` / `yesterday` are legacy aliases for the single `day` scope: they
  // resolve to a step offset instead of a second set of pill + stepper labels.
  const initialPeriod = searchParams.get('period');
  const [period, setPeriod] = useState(() =>
    initialPeriod === 'today' || initialPeriod === 'yesterday' ? 'day' : initialPeriod || 'day',
  );
  const [stepOffset, setStepOffset] = useState(() => (initialPeriod === 'yesterday' ? -1 : 0));

  const lastRefillEntry = useMemo(() => {
    const dev = activeDeviceId ? devices[activeDeviceId] : null;
    const entries = getFuelLedger(dev).entries;
    return entries.length > 0 && entries[0]?.loggedAt ? entries[0] : null;
  }, [devices, activeDeviceId]);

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

  // Sync tab or redirect legacy `?tab=garage` deep-links to top-level `/garage`
  useEffect(() => {
    if (searchParams.get('tab') === 'garage') {
      navigate(`/garage${location.search}`, { replace: true });
      return;
    }
    setActiveTab(inferInitialTab(location.pathname, searchParams));
  }, [location.pathname, location.search, searchParams, navigate]);

  // Report datasets
  const [loading, setLoading] = useState(false);
  // Keyframe gate: the tab bodies unmount on every flip, which replayed
  // `sectionReveal` / `barGrowUp` from zero. Play them once per dataset instead.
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

  // Inline card map sub-container state (openMapKey controls 0fr<->1fr; renderedMapKey stays alive during 280ms close)
  const [openMapKey, setOpenMapKey] = useState(null);
  const [renderedMapKey, setRenderedMapKey] = useState(null);
  const [switchingMapKey, setSwitchingMapKey] = useState(null);
  const [selectedTrip, setSelectedTrip] = useState(null);
  const [selectedTripRoute, setSelectedTripRoute] = useState(null);
  const [selectedPin, setSelectedPin] = useState(null);
  const closeMapTimerRef = useRef(null);
  const switchMapTimerRef = useRef(null);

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
        // Card -> card handoff: only one MapLibre canvas exists, so the outgoing
        // card's <MapView> unmounts this same commit. Snap its box shut instead of
        // animating a 200ms hollow collapse (MEDIUM #10).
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

  // Shneiderman Rule 6 (easy reversal): Escape collapses the expanded card
  // preview without touching the page. The date picker handles its own Escape.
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

  // Resize the single MapLibre canvas for exactly as long as the box animates:
  // 280ms open (+ margin) vs 200ms close (+ margin).
  useEffect(() => {
    if (!renderedMapKey) return undefined;
    const budget = openMapKey ? 300 : 210;
    let rafId;
    const start = performance.now();
    const tick = (now) => {
      map.resize();
      if (now - start < budget) {
        rafId = requestAnimationFrame(tick);
      }
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [openMapKey, renderedMapKey]);
  // Inline Quick Command Drawer state
  const [commandOpen, setCommandOpen] = useState(false);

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

  // Stepping off the current window means the row no longer shows a named preset,
  // so it reports (and can be refined as) a Custom range. Keep the picker's range
  // in sync with whatever window is on screen so "Custom" opens the same dates.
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
      const window = computePeriodBounds(period, next);
      setCustomFrom(dayjs(window.from).format('YYYY-MM-DD'));
      setCustomTo(dayjs(window.to).format('YYYY-MM-DD'));
    }
  };

  // Opening the picker never mutates the current window, so Cancel is a no-op.
  const openDatePicker = () => {
    triggerHaptic('selection');
    setDateModalOpen(true);
  };

  // One commit path for the picker, its quick presets and the daily bars: a
  // single day maps to the `day` scope (so ‹ › stepping still works), anything
  // longer becomes a custom window.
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

  // Two-stage SWR report loader:
  // 1. Serves cached data in 0ms (zero spinner on repeat visits or after Map prefetch).
  // 2. Stage 1 fetches only lightweight trips/daily/stops/events and unblocks UI immediately.
  // 3. Stage 2 resolves event positions & audit logs in the background without blocking.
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
        // Stage 1: Fast lightweight endpoints only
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

        // Stage 2: Non-blocking background enrichment (event positions + audit log)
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

  // Lazy-load full period route ONLY when user opens the "Daily & Chart" tab (for voltage curve)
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

  // Fetch individual trip route when a Trip card is tapped (with per-trip cache)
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

  // Aggregate Period Summary Metrics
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

  // Build Unified Events & Commands Feed (merging local command audit log + server /api/audit + /api/reports/events)
  const unifiedEvents = useMemo(() => {
    // Cache-buster: the local audit log lives in localStorage (see
    // getRecordedCommands below), so a dispatched command must recompute this memo.
    void localCommandsVersion;
    const fromMs = new Date(bounds.from).getTime();
    const toMs = new Date(bounds.to).getTime() + 60000;

    const localCmds = getRecordedCommands(
      activeDeviceId,
      devices[activeDeviceId]?.attributes,
    ).filter((c) => {
      const tMs = new Date(c.eventTime).getTime();
      return tMs >= fromMs && tMs <= toMs;
    });

    // Separate commandResult events so we can pair them with sent commands or show standalone
    const commandResultEvents = events.filter((e) => e.type === 'commandResult');
    const pairedResultIds = new Set();

    const cmdEntries = localCmds.map((cmd) => {
      const cmdMs = new Date(cmd.eventTime).getTime();
      const matchingReply = commandResultEvents.find((ev) => {
        if (pairedResultIds.has(ev.id)) return false;
        const evMs = new Date(ev.eventTime).getTime();
        return evMs >= cmdMs - 5000 && evMs <= cmdMs + 10 * 60 * 1000;
      });
      if (matchingReply) pairedResultIds.add(matchingReply.id);

      const rawFinalReply = cmd.replyText || matchingReply?.attributes?.result || null;
      const finalReplyText =
        rawFinalReply &&
        (String(rawFinalReply).includes('ID:') || String(rawFinalReply).includes('MODE:'))
          ? 'Settings synced'
          : rawFinalReply;
      const finalReplyTime = cmd.replyTime || matchingReply?.eventTime || null;
      const replyLatencySec =
        cmd.replyLatencySec ||
        (finalReplyTime
          ? Math.max(1, Math.round((new Date(finalReplyTime).getTime() - cmdMs) / 1000))
          : null);

      return {
        id: cmd.id,
        category: 'commands',
        isCommand: true,
        tone: cmd.tone || 'info',
        title: cmd.title,
        eventTime: cmd.eventTime,
        sentCommandCode: cmd.code,
        sentBy: cmd.userName || 'Admin',
        deliveryStatus: finalReplyText ? 'ACK' : cmd.status || 'Sent',
        replyText: finalReplyText,
        replyTime: finalReplyTime,
        replyLatencySec,
        latitude: cmd.latitude,
        longitude: cmd.longitude,
        address: cmd.address,
        speed: cmd.speed,
        voltage: cmd.voltage,
      };
    });

    // Also include server /api/audit command actions not already in localCmds
    auditLogs
      .filter(
        (a) =>
          a.actionType === 'command' &&
          (!a.objectId || Number(a.objectId) === Number(activeDeviceId)),
      )
      .forEach((a) => {
        const aMs = new Date(a.actionTime).getTime();
        const duplicate = cmdEntries.some(
          (c) => Math.abs(new Date(c.eventTime).getTime() - aMs) < 15000,
        );
        if (!duplicate) {
          cmdEntries.push({
            id: `audit-${a.id || a.actionTime}`,
            category: 'commands',
            isCommand: true,
            tone: 'info',
            title: 'Command Dispatched',
            eventTime: a.actionTime,
            sentCommandCode: 'GPRS Command',
            sentBy: user?.name || `User #${a.userId || 1}`,
            deliveryStatus: 'Logged',
            replyText: null,
            latitude: null,
            longitude: null,
            address: null,
          });
        }
      });

    // Map server events
    const evtEntries = events
      .filter((ev) => !pairedResultIds.has(ev.id))
      .map((ev) => {
        const pos = ev.positionId ? eventPositions[ev.positionId] : null;
        const pAttrs = pos?.attributes || {};
        const voltage =
          pAttrs.power != null
            ? Number(pAttrs.power)
            : pAttrs.io7 != null
              ? Number(pAttrs.io7) / 10.0
              : null;

        if (ev.type === 'commandResult') {
          return {
            id: `ev-${ev.id}`,
            category: 'commands',
            isCommand: true,
            tone: 'info',
            title: 'Tracker Command Reply',
            eventTime: ev.eventTime,
            sentCommandCode: 'Tracker Response',
            sentBy: devices[activeDeviceId]?.name || 'Tracker',
            deliveryStatus: 'ACK',
            replyText: (() => {
              const raw = String(ev.attributes?.result || 'OK');
              return raw.includes('ID:') || raw.includes('MODE:') ? 'Settings synced' : raw;
            })(),
            latitude: pos?.latitude ?? null,
            longitude: pos?.longitude ?? null,
            address: pos?.address || null,
            speed: pos?.speed ?? null,
            voltage,
          };
        }

        let category = 'other';
        let tone = 'info';
        let title;
        let detail = '';

        switch (ev.type) {
          case 'alarm': {
            category = 'alarms';
            tone = 'error';
            const alarmKey = ev.attributes?.alarm || 'general';
            const alarmLabels = {
              powerCut: 'Battery Unplugged',
              powerOff: 'Battery Unplugged',
              shock: 'Shock Alarm',
              vibration: 'Shock Alarm',
              tampering: 'Shock Alarm',
              door: 'Door Opened',
              movement: 'Movement Alert',
              tow: 'Movement Alert',
              overspeed: 'Speed Limit',
              sos: 'SOS Emergency',
              lowBattery: 'Backup Battery Low',
              lowPower: 'Car Battery Weak',
              accident: 'Collision Alert',
              gpsAntennaCut: 'GPS Antenna Tamper',
              removing: 'Tamper Alarm',
            };
            title = alarmLabels[alarmKey] || 'Security Alert';
            break;
          }
          case 'deviceOverspeed': {
            category = 'alarms';
            tone = 'warning';
            const spd = ev.attributes?.speed
              ? `${Math.round(speedFromKnots(ev.attributes.speed, speedUnit))} ${spdUnitStr}`
              : '';
            title = `Overspeed${spd ? ` · ${spd}` : ''}`;
            break;
          }
          case 'ignitionOn':
            category = 'ignition';
            tone = 'success';
            title = 'Engine Started';
            break;
          case 'ignitionOff':
            category = 'ignition';
            tone = 'info';
            title = 'Vehicle Parked';
            break;
          case 'deviceMoving':
            category = 'ignition';
            tone = 'success';
            title = 'Vehicle Started Moving';
            break;
          case 'deviceStopped':
            category = 'ignition';
            tone = 'info';
            title = 'Vehicle Stopped';
            break;
          case 'geofenceEnter': {
            category = 'geofences';
            tone = 'success';
            const gf = geofences[ev.geofenceId];
            if (isParkWatch(gf)) {
              title = 'Park Watch Armed';
            } else {
              title = `Entered ${gf?.name || `Zone #${ev.geofenceId}`}`;
            }
            break;
          }
          case 'geofenceExit': {
            category = 'geofences';
            tone = 'warning';
            const gf = geofences[ev.geofenceId];
            if (isParkWatch(gf)) {
              title = 'Park Watch Triggered';
            } else {
              title = `Left ${gf?.name || `Zone #${ev.geofenceId}`}`;
            }
            break;
          }
          case 'deviceOnline':
            category = 'other';
            tone = 'success';
            title = 'Tracker Connected (Online)';
            break;
          case 'deviceOffline':
            category = 'other';
            tone = 'warning';
            title = 'Tracker Disconnected (Offline)';
            break;
          default:
            title = ev.type.replace(/([A-Z])/g, ' $1').replace(/^./, (c) => c.toUpperCase());
            if (ev.attributes && Object.keys(ev.attributes).length > 0) {
              detail = JSON.stringify(ev.attributes);
            }
            break;
        }

        return {
          id: `ev-${ev.id}`,
          category,
          isCommand: false,
          tone,
          title,
          detail,
          eventTime: ev.eventTime,
          latitude: pos?.latitude ?? null,
          longitude: pos?.longitude ?? null,
          address: pos?.address || null,
          speed: pos?.speed ?? null,
          voltage,
        };
      });

    return [...cmdEntries, ...evtEntries].sort(
      (a, b) => new Date(b.eventTime).getTime() - new Date(a.eventTime).getTime(),
    );
  }, [
    bounds.from,
    bounds.to,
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

  // CSV Export of current active tab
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

  // Sample route points for Speed & Battery Voltage chart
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
    // Scale floor keeps a flat curve readable; the reported peak stays the
    // real maximum so the legend never overstates the data.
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

  const hairline = tok.hairline;
  // Tactile × M3 planes: the page is the ground, cards are raised decks (ring +
  // crisp drop, never a CSS border — the ring lives in `tok.shadow.card`), wells
  // sink into the card with no edge at all, and only internal dividers draw a
  // hairline (0.5px in dark so the lines never glow).
  const surfaceBg = tok.surface.deck;
  const wellBg = tok.surface.well;
  const pageBg = tok.surface.page;
  const divider = `${tok.lineWidth} solid ${tok.hairline}`;
  const cardBase = {
    backgroundColor: surfaceBg,
    backgroundImage: tok.surface.cardSheen,
    border: 'none',
    boxShadow: tok.shadow.card,
  };
  // Selectable cards: the open card swaps its ring for the accent ring, and only
  // a closed card squeezes/hovers — pressing inside an open inline map must not
  // shove the map.
  const selectableCard = (isSel, interactive = true) => ({
    ...cardBase,
    boxShadow: isSel ? tok.shadow.cardSelected : tok.shadow.card,
    cursor: interactive ? 'pointer' : 'default',
    transition: `box-shadow ${tok.motion.duration.fast}ms ${tok.motion.easing}, background-color ${tok.motion.duration.fast}ms ${tok.motion.easing}, transform ${tok.motion.duration.fast}ms ${tok.motion.easing}`,
    ...(interactive &&
      !isSel && {
        '@media (hover: hover) and (pointer: fine)': {
          '&:hover': { backgroundColor: tok.surface.hover },
        },
        '&:active:not(:has(button:active))': { transform: tok.press.card },
      }),
  });
  const raisedControl = {
    border: 'none',
    backgroundColor: tok.control.fill,
    boxShadow: tok.shadow.button,
  };

  const toneColor = (tone) => {
    switch (tone) {
      case 'error':
        return tok.crimson.text;
      case 'success':
        return tok.emerald.text;
      case 'warning':
        return tok.amber.text;
      default:
        return tok.accent.text;
    }
  };
  const tabIndex = Math.max(0, ['trips', 'daily', 'stops', 'events', 'garage'].indexOf(activeTab));

  const renderInlineMapSubcontainer = (cardKey) => {
    const isOpen = openMapKey === cardKey;
    const isRendered = renderedMapKey === cardKey;
    const isSwitchingOut = switchingMapKey === cardKey;
    return (
      <div
        onClick={(e) => e.stopPropagation()}
        role="presentation"
        inert={!isOpen}
        style={{
          display: 'grid',
          gridTemplateRows: isOpen ? '1fr' : '0fr',
          opacity: isOpen ? 1 : 0,
          pointerEvents: isOpen ? 'auto' : 'none',
          transition: isSwitchingOut
            ? 'grid-template-rows 0ms linear, opacity 0ms linear'
            : isOpen
              ? `grid-template-rows ${tok.motion.duration.modal}ms ${tok.motion.easing}, opacity ${tok.motion.duration.fast}ms ${tok.motion.easing}`
              : `grid-template-rows ${tok.motion.duration.swap}ms ${tok.motion.easing}, opacity ${tok.motion.duration.exit}ms ${tok.motion.easing}`,
        }}
      >
        <div style={{ overflow: 'hidden', minHeight: 0 }}>
          <Box sx={{ pt: '6px' }}>
            <Box
              className="inline-report-map"
              sx={{
                position: 'relative',
                height: 'clamp(230px, 34vh, 285px)',
                borderRadius: '12px',
                overflow: 'hidden',
                border: 'none',
                transform: isOpen ? 'scale(1)' : 'scale(0.985)',
                transition: isOpen
                  ? `transform ${tok.motion.duration.modal}ms ${tok.motion.easing}`
                  : `transform ${tok.motion.duration.swap}ms ${tok.motion.easing}`,
              }}
            >
              {isRendered && (
                <>
                  <MapView>
                    <MapGeofence />
                    {selectedTrip && selectedTripRoute?.length > 0 && (
                      <>
                        <MapRoutePath positions={selectedTripRoute} />
                        <MapRoutePoints positions={selectedTripRoute} />
                      </>
                    )}
                    {selectedTrip && (
                      <MapMarkers
                        markers={[
                          {
                            latitude: selectedTripRoute?.[0]?.latitude ?? selectedTrip.startLat,
                            longitude: selectedTripRoute?.[0]?.longitude ?? selectedTrip.startLon,
                            image: 'start-success',
                          },
                          {
                            latitude:
                              selectedTripRoute?.[selectedTripRoute.length - 1]?.latitude ??
                              selectedTrip.endLat,
                            longitude:
                              selectedTripRoute?.[selectedTripRoute.length - 1]?.longitude ??
                              selectedTrip.endLon,
                            image: 'finish-error',
                          },
                        ].filter((m) => m.latitude != null && m.longitude != null)}
                      />
                    )}
                    {selectedPin && (
                      <MapMarkers
                        markers={[
                          {
                            latitude: selectedPin.latitude,
                            longitude: selectedPin.longitude,
                            image: 'default-info',
                          },
                        ]}
                      />
                    )}
                    {selectedTrip && selectedTripRoute?.length > 0 && (
                      <MapCamera positions={selectedTripRoute} />
                    )}
                    {selectedPin && (
                      <MapCamera
                        latitude={selectedPin.latitude}
                        longitude={selectedPin.longitude}
                      />
                    )}
                  </MapView>
                  <MapScale />
                  <IconButton
                    size="small"
                    aria-label="Collapse map preview"
                    title="Collapse map preview"
                    onClick={(e) => {
                      e.stopPropagation();
                      toggleCardMap(cardKey, {});
                    }}
                    sx={{
                      position: 'absolute',
                      top: 8,
                      right: 8,
                      zIndex: 5,
                      // Sibling of the MapLibre control pills: same 36px glass
                      // squircle, same surface / border / shadow / icon colour.
                      width: 36,
                      height: 36,
                      borderRadius: '12px',
                      '--omp-btn-rest-bg': tok.surface.glass,
                      backgroundColor: tok.surface.glass,
                      border: 'none',
                      color: tok.text.primary,
                      boxShadow: tok.shadow.deck,
                      backdropFilter: 'blur(10px)',
                      '@media (hover: hover) and (pointer: fine)': {
                        '&:hover': {
                          backgroundColor: tok.surface.glass,
                        },
                      },
                      '&:active:not(:disabled)': { transform: tok.press.icon },
                      ...hitArea,
                    }}
                  >
                    <CloseRoundedIcon sx={{ fontSize: 16 }} />
                  </IconButton>
                </>
              )}
            </Box>
          </Box>
        </div>
      </div>
    );
  };

  // Keep the previous rows on screen while a new window loads (SWR refetch):
  // only a cold tab with nothing to show gets the centred spinner.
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
  const tabBodySx = {
    opacity: showRefetchOverlay ? 0.55 : 1,
    pointerEvents: showRefetchOverlay ? 'none' : 'auto',
    transition: `opacity ${tok.motion.duration.fast}ms ${tok.motion.easing}`,
  };

  return (
    <PageLayout menu={<ReportsMenu />} breadcrumbs={['Trips']}>
      <Box
        className="page-scroll-shell"
        sx={{
          backgroundColor: pageBg,
        }}
      >
        <Box
          className="page-card-stack"
          sx={{
            containerType: 'inline-size',
          }}
        >
          {/* ROW 1: Vehicle · Date range · Export — one aligned control band */}
          <Box
            sx={{
              display: 'flex',
              alignItems: 'center',
              gap: '6px',
              width: '100%',
              minWidth: 0,
            }}
          >
            <VehicleSelect
              devices={deviceList}
              value={activeDeviceId}
              onChange={(deviceId) => {
                const next = new URLSearchParams(searchParams);
                next.set('deviceId', String(deviceId));
                setSearchParams(next, { replace: true });
              }}
            />

            {/* Replay-style date stepper: ‹ | [calendar] range | › */}
            <Box
              sx={{
                display: 'inline-flex',
                alignItems: 'center',
                height: 36,
                flex: '1 1 auto',
                minWidth: 0,
                borderRadius: '999px',
                ...raisedControl,
              }}
            >
              {hasStepper && (
                <IconButton
                  size="small"
                  aria-label="Previous period"
                  title="Previous period"
                  onClick={() => stepPeriod(-1)}
                  sx={{
                    ...hitArea,
                    width: 28,
                    height: '100%',
                    p: 0,
                    borderRadius: 0,
                    borderTopLeftRadius: '999px',
                    borderBottomLeftRadius: '999px',
                    border: 'none',
                    background: 'transparent',
                    color: 'text.secondary',
                    flexShrink: 0,
                    transition: `background-color ${tok.motion.duration.fast}ms ${tok.motion.easing}, transform ${tok.motion.duration.fast}ms ${tok.motion.easing}`,
                    '@media (hover: hover) and (pointer: fine)': {
                      '&:hover': { backgroundColor: tok.control.fillHover },
                    },
                    '&:active:not(:disabled)': { transform: tok.press.button },
                  }}
                >
                  <ChevronLeftRoundedIcon sx={{ fontSize: 18 }} />
                </IconButton>
              )}
              <Box
                component="button"
                type="button"
                aria-label="Pick report date"
                title="Pick report date"
                onClick={openDatePicker}
                sx={{
                  ...hitArea,
                  position: 'relative',
                  appearance: 'none',
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '6px',
                  height: '100%',
                  flex: '1 1 auto',
                  minWidth: 0,
                  px: '6px',
                  border: 'none',
                  borderRadius: !hasStepper ? '999px' : 0,
                  background: 'transparent',
                  borderLeft: hasStepper ? divider : 'none',
                  borderRight: hasStepper ? divider : 'none',
                  fontFamily: 'inherit',
                  fontSize: '0.7rem',
                  fontWeight: 700,
                  fontVariantNumeric: 'tabular-nums',
                  whiteSpace: 'nowrap',
                  color: 'text.primary',
                  transition: `background-color ${tok.motion.duration.fast}ms ${tok.motion.easing}, transform ${tok.motion.duration.fast}ms ${tok.motion.easing}`,
                  '@media (hover: hover) and (pointer: fine)': {
                    '&:hover': { backgroundColor: tok.control.fillHover },
                  },
                  '&:active': { transform: tok.press.button },
                }}
              >
                {period === 'sinceRefill' && (
                  <LocalGasStationRoundedIcon
                    sx={{ fontSize: 14, color: tok.accent.text, flexShrink: 0 }}
                  />
                )}
                <Box
                  component="span"
                  sx={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}
                >
                  {bounds.label}
                </Box>
              </Box>
              {hasStepper && (
                <IconButton
                  size="small"
                  aria-label="Next period"
                  title="Next period"
                  disabled={stepOffset >= 0}
                  onClick={() => stepPeriod(1)}
                  sx={{
                    ...hitArea,
                    width: 28,
                    height: '100%',
                    p: 0,
                    borderRadius: 0,
                    borderTopRightRadius: '999px',
                    borderBottomRightRadius: '999px',
                    border: 'none',
                    background: 'transparent',
                    color: 'text.secondary',
                    flexShrink: 0,
                    transition: `background-color ${tok.motion.duration.fast}ms ${tok.motion.easing}, transform ${tok.motion.duration.fast}ms ${tok.motion.easing}`,
                    '@media (hover: hover) and (pointer: fine)': {
                      '&:hover': { backgroundColor: tok.control.fillHover },
                    },
                    '&:active:not(:disabled)': { transform: tok.press.button },
                    '&.Mui-disabled': { color: 'text.disabled', opacity: 0.4 },
                  }}
                >
                  <ChevronRightRoundedIcon sx={{ fontSize: 18 }} />
                </IconButton>
              )}
            </Box>

            <Tooltip title="Export current view to CSV">
              <IconButton
                size="small"
                aria-label="Export current view to CSV"
                onClick={handleExportCsv}
                sx={{
                  ...hitArea,
                  width: 36,
                  height: 36,
                  p: 0,
                  borderRadius: '999px',
                  border: 'none',
                  '--omp-btn-rest-bg': tok.control.fill,
                  backgroundColor: tok.control.fill,
                  boxShadow: tok.shadow.button,
                  color: 'text.primary',
                  flexShrink: 0,
                  transition: `background-color ${tok.motion.duration.fast}ms ${tok.motion.easing}, transform ${tok.motion.duration.fast}ms ${tok.motion.easing}`,
                  '@media (hover: hover) and (pointer: fine)': {
                    '&:hover': { backgroundColor: tok.control.fillHover },
                  },
                  '&:active:not(:disabled)': { transform: tok.press.icon },
                }}
              >
                <FileDownloadRoundedIcon sx={{ fontSize: 18 }} />
              </IconButton>
            </Tooltip>
          </Box>

          {/* ROW 2: Quick Period Filter Pills (Today · Yesterday · Last 7 days · Last Month · Custom) */}
          <Box
            sx={{
              display: 'flex',
              alignItems: 'center',
              width: '100%',
              minWidth: 0,
            }}
          >
            <Box
              sx={{
                display: 'flex',
                alignItems: 'center',
                gap: 0.5,
                width: '100%',
                maxWidth: '100%',
                minWidth: 0,
              }}
            >
              {[
                {
                  id: 'today',
                  label: 'Today',
                  active: period === 'day' && stepOffset === 0,
                  onSelect: () => {
                    setPeriod('day');
                    setStepOffset(0);
                  },
                },
                {
                  id: 'yesterday',
                  label: 'Yesterday',
                  active: period === 'day' && stepOffset === -1,
                  onSelect: () => {
                    setPeriod('day');
                    setStepOffset(-1);
                  },
                },
                {
                  id: '7d',
                  label: '7 Days',
                  active: period === '7d' && stepOffset === 0,
                  onSelect: () => {
                    setPeriod('7d');
                    setStepOffset(0);
                  },
                },
                {
                  id: 'month',
                  label: 'Month',
                  active: period === 'month' && stepOffset === 0,
                  onSelect: () => {
                    setPeriod('month');
                    setStepOffset(0);
                  },
                },
                {
                  id: 'custom',
                  label: 'Custom',
                  active: isCustomWindow,
                  onSelect: openDatePicker,
                },
              ].map((p) => {
                const { active } = p;
                return (
                  <Box
                    key={p.id}
                    component="button"
                    type="button"
                    aria-pressed={active}
                    onClick={() => {
                      triggerHaptic('selection');
                      p.onSelect();
                    }}
                    sx={{
                      ...hitArea,
                      position: 'relative',
                      appearance: 'none',
                      cursor: 'pointer',
                      flex: '1 1 auto',
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      height: 34,
                      minHeight: 34,
                      px: 1,
                      borderRadius: '999px',
                      border: 'none',
                      background: active ? tok.surface.skyGlassLens : tok.control.fill,
                      color: active ? tok.text.onSkyGlassLens : 'text.secondary',
                      boxShadow: active ? tok.shadow.skyGlassLens : tok.shadow.button,
                      fontFamily: 'inherit',
                      fontSize: '0.72rem',
                      fontWeight: active ? 700 : 600,
                      whiteSpace: 'nowrap',
                      transition: `transform ${tok.motion.duration.fast}ms ${tok.motion.easing}, background-color ${tok.motion.duration.fast}ms ${tok.motion.easing}, color ${tok.motion.duration.fast}ms ${tok.motion.easing}`,
                      '@media (hover: hover) and (pointer: fine)': {
                        '&:hover': {
                          background: active
                            ? tok.surface.skyGlassLensHover
                            : tok.control.fillHover,
                          color: active ? tok.text.onSkyGlassLens : 'text.primary',
                        },
                      },
                      '&:active': {
                        transform: tok.press.button,
                      },
                    }}
                  >
                    {p.label}
                  </Box>
                );
              })}
            </Box>
          </Box>

          <M3DatePickerModal
            open={dateModalOpen}
            mode="range"
            rangeStart={bounds.from}
            rangeEnd={bounds.to}
            maxDate={dayjs().format('YYYY-MM-DD')}
            onClose={() => setDateModalOpen(false)}
            onSelectRange={commitDateRange}
            refillPreset={
              lastRefillEntry
                ? {
                    active: period === 'sinceRefill',
                    meta: dayjs(lastRefillEntry.loggedAt).format('MMM D'),
                    onSelect: () => {
                      triggerHaptic('selection');
                      setPeriod('sinceRefill');
                      setStepOffset(0);
                    },
                  }
                : null
            }
          />

          {/* ROW 3: Period Summary Ciel Signature Deck (4 Core Metrics at a Glance) */}
          <Box
            data-testid="reports-summary-well"
            sx={{
              borderRadius: '20px',
              background: tok.surface.cielDeck,
              border: `1px solid ${tok.surface.cielDeckBorder}`,
              boxShadow: tok.shadow.cielDeck,
              color: tok.text.onCielDeck,
              overflow: 'hidden',
            }}
          >
            {/* Hero figure: distance is the period's headline number. */}
            <Box
              sx={{
                p: '14px 16px',
                borderBottom: `${tok.lineWidth} solid ${tok.surface.cielDeckHairline}`,
              }}
            >
              <Typography
                sx={{ fontSize: '0.68rem', fontWeight: 600, color: tok.text.onCielDeckMuted }}
              >
                Distance
              </Typography>
              <Box sx={{ display: 'flex', alignItems: 'baseline', gap: 0.5, mt: 0.5 }}>
                <Typography
                  sx={{
                    fontFamily: '"Geist", -apple-system, BlinkMacSystemFont, sans-serif',
                    fontSize: '2.1rem',
                    fontWeight: 800,
                    fontVariantNumeric: 'tabular-nums',
                    lineHeight: 1.08,
                    letterSpacing: '-0.025em',
                    color: tok.text.onCielDeck,
                  }}
                >
                  <TelemetryNumber
                    value={summaryStats.totalKmNum}
                    format={
                      summaryStats.totalKmNum >= 100
                        ? { maximumFractionDigits: 0 }
                        : { minimumFractionDigits: 1, maximumFractionDigits: 1 }
                    }
                  />
                </Typography>
                <Typography
                  component="span"
                  sx={{
                    fontSize: '0.82rem',
                    fontWeight: 700,
                    color: tok.text.onCielDeckMuted,
                    fontVariantNumeric: 'tabular-nums',
                  }}
                >
                  {distUnitStr}
                </Typography>
              </Box>
              <Typography
                sx={{
                  fontSize: '0.66rem',
                  color: tok.text.onCielDeckMuted,
                  mt: 0.5,
                  fontVariantNumeric: 'tabular-nums',
                }}
              >
                {summaryStats.perDayStr}
              </Typography>
            </Box>

            {/* Quiet secondary stats — same reading order, one shared column. */}
            <Box
              sx={{
                display: 'grid',
                gridTemplateColumns: 'repeat(3, minmax(0, 1fr))',
              }}
            >
              <Box
                sx={{
                  p: '12px 16px',
                  borderRight: `${tok.lineWidth} solid ${tok.surface.cielDeckHairline}`,
                  minWidth: 0,
                }}
              >
                <Typography
                  sx={{ fontSize: '0.66rem', fontWeight: 600, color: tok.text.onCielDeckMuted }}
                >
                  Drive time
                </Typography>
                <Typography
                  sx={{
                    fontFamily: '"Geist", -apple-system, BlinkMacSystemFont, sans-serif',
                    fontSize: '0.95rem',
                    fontWeight: 700,
                    fontVariantNumeric: 'tabular-nums',
                    color: tok.text.onCielDeck,
                    lineHeight: 1.2,
                    mt: 0.5,
                  }}
                >
                  {summaryStats.driveTimeStr}
                </Typography>
                <Typography
                  sx={{
                    fontSize: '0.64rem',
                    color: tok.text.onCielDeckMuted,
                    mt: 0.5,
                    fontVariantNumeric: 'tabular-nums',
                  }}
                >
                  {summaryStats.tripCount} {summaryStats.tripCount === 1 ? 'trip' : 'trips'}
                </Typography>
              </Box>

              <Box
                sx={{
                  p: '12px 16px',
                  borderRight: `${tok.lineWidth} solid ${tok.surface.cielDeckHairline}`,
                  minWidth: 0,
                }}
              >
                <Typography
                  sx={{ fontSize: '0.66rem', fontWeight: 600, color: tok.text.onCielDeckMuted }}
                >
                  Top speed
                </Typography>
                <Typography
                  sx={{
                    fontFamily: '"Geist", -apple-system, BlinkMacSystemFont, sans-serif',
                    fontSize: '0.95rem',
                    fontWeight: 700,
                    fontVariantNumeric: 'tabular-nums',
                    lineHeight: 1.2,
                    color: tok.text.onCielDeck,
                    mt: 0.5,
                  }}
                >
                  <TelemetryNumber value={summaryStats.maxSpeedNum} />{' '}
                  <Box
                    component="span"
                    sx={{ fontSize: '0.72rem', fontWeight: 600, color: tok.text.onCielDeckMuted }}
                  >
                    {spdUnitStr}
                  </Box>
                </Typography>
                <Typography
                  sx={{
                    fontSize: '0.64rem',
                    color: tok.text.onCielDeckMuted,
                    mt: 0.5,
                    fontVariantNumeric: 'tabular-nums',
                  }}
                >
                  {summaryStats.avgSpeedStr}
                </Typography>
              </Box>

              <Box sx={{ p: '12px 16px', minWidth: 0 }}>
                <Typography
                  sx={{ fontSize: '0.66rem', fontWeight: 600, color: tok.text.onCielDeckMuted }}
                >
                  Parked stops
                </Typography>
                <Typography
                  sx={{
                    fontFamily: '"Geist", -apple-system, BlinkMacSystemFont, sans-serif',
                    fontSize: '0.95rem',
                    fontWeight: 700,
                    fontVariantNumeric: 'tabular-nums',
                    color: tok.text.onCielDeck,
                    lineHeight: 1.2,
                    mt: 0.5,
                  }}
                >
                  <TelemetryNumber value={summaryStats.stopCount} />{' '}
                  <Box
                    component="span"
                    sx={{ fontSize: '0.72rem', fontWeight: 600, color: tok.text.onCielDeckMuted }}
                  >
                    {summaryStats.stopCount === 1 ? 'stop' : 'stops'}
                  </Box>
                </Typography>
                <Typography
                  sx={{
                    fontSize: '0.64rem',
                    color: tok.text.onCielDeckMuted,
                    mt: 0.5,
                    fontVariantNumeric: 'tabular-nums',
                  }}
                >
                  {summaryStats.longestStopStr}
                </Typography>
              </Box>
            </Box>
          </Box>

          {/* ROW 4: 4 Historical Tabs with Shared Liquid Pill Sliding Lens */}
          <LiquidSegmentedBar
            items={[
              { id: 'trips', label: 'Trips' },
              { id: 'daily', label: 'Daily' },
              { id: 'stops', label: 'Stops' },
              { id: 'events', label: 'Events' },
            ]}
            activeIndex={tabIndex}
            onSelect={(tab) => selectTab(tab.id)}
            ariaLabel="Trip history sections"
            height={36}
            fontSize="0.76rem"
          />
          {loading && !showRefetchOverlay && (
            <Box sx={{ display: 'flex', justifyContent: 'center', py: 4 }}>
              <CircularProgress size={26} />
            </Box>
          )}
          {showRefetchOverlay && (
            <LinearProgress
              aria-label="Refreshing report"
              sx={{
                height: 2,
                borderRadius: '999px',
                backgroundColor: tok.accent.soft,
                '& .MuiLinearProgress-bar': {
                  backgroundColor: tok.accent.solid,
                  borderRadius: '999px',
                },
              }}
            />
          )}

          {/* ================= TAB 1: TRIPS ================= */}
          {(!loading || showRefetchOverlay) && activeTab === 'trips' && (
            <Box
              className="card-stack"
              sx={{
                animation: revealDataset
                  ? `sectionReveal ${tok.motion.duration.base}ms ${tok.motion.easing} both`
                  : 'none',
                ...tabBodySx,
              }}
            >
              {trips.length === 0 ? (
                <Box
                  sx={{
                    p: 2,
                    borderRadius: '16px',
                    ...cardBase,
                    textAlign: 'center',
                  }}
                >
                  <Typography sx={{ fontWeight: 700, fontSize: '0.9rem' }}>
                    No trips recorded in this period
                  </Typography>
                </Box>
              ) : (
                trips.map((trip, idx) => {
                  const cardKey = `trip-${trip.startTime}-${idx}`;
                  const isSel = openMapKey === cardKey;
                  const distKm = formatKm(distanceFromMeters(trip.distance || 0, distanceUnit));
                  const avgSpd = Math.round(speedFromKnots(trip.averageSpeed || 0, speedUnit));
                  const maxSpd = Math.round(speedFromKnots(trip.maxSpeed || 0, speedUnit));
                  const firstRoutePos = routePositions[0];
                  const lastRoutePos =
                    routePositions[routePositions.length - 1] ||
                    positionsByDevice?.[activeDeviceId];
                  const startLat = trip.startLat ?? firstRoutePos?.latitude;
                  const startLon = trip.startLon ?? firstRoutePos?.longitude;
                  const startAddr = trip.startAddress || firstRoutePos?.address;
                  const endLat = trip.endLat ?? lastRoutePos?.latitude;
                  const endLon = trip.endLon ?? lastRoutePos?.longitude;
                  const endAddr = trip.endAddress || lastRoutePos?.address;
                  return (
                    <Box
                      key={cardKey}
                      onClick={() => toggleCardMap(cardKey, { trip })}
                      sx={{
                        p: '12px 14px',
                        borderRadius: '16px',
                        ...selectableCard(isSel),
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 1,
                      }}
                    >
                      <Box
                        component="button"
                        type="button"
                        aria-expanded={isSel}
                        onClick={(e) => {
                          e.stopPropagation();
                          toggleCardMap(cardKey, { trip });
                        }}
                        sx={{
                          appearance: 'none',
                          background: 'transparent',
                          border: 'none',
                          p: 0,
                          m: 0,
                          width: '100%',
                          borderRadius: '8px',
                          cursor: 'pointer',
                          fontFamily: 'inherit',
                          color: 'inherit',
                          textAlign: 'left',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          gap: 1,
                          '&:focus-visible': {
                            outline: `2px solid ${tok.focusRing}`,
                            outlineOffset: '2px',
                          },
                        }}
                      >
                        <Typography
                          sx={{
                            fontWeight: 600,
                            fontSize: '0.78rem',
                            color: tok.text.secondary,
                            fontVariantNumeric: 'tabular-nums',
                          }}
                        >
                          {formatDateTimeShort(trip.startTime)} → {formatTimeOnly(trip.endTime)}
                        </Typography>
                        <Typography
                          component="span"
                          sx={{
                            fontFamily: '"Geist", -apple-system, BlinkMacSystemFont, sans-serif',
                            fontWeight: 800,
                            fontSize: '0.86rem',
                            color: 'text.primary',
                            fontVariantNumeric: 'tabular-nums',
                            whiteSpace: 'nowrap',
                            flexShrink: 0,
                          }}
                        >
                          {distKm} {distUnitStr}
                        </Typography>
                      </Box>

                      {/* Start -> End Flight-Itinerary Route Timeline */}
                      <Box
                        sx={{
                          display: 'grid',
                          gridTemplateColumns: '14px minmax(0, 1fr)',
                          columnGap: '8px',
                          alignItems: 'stretch',
                        }}
                      >
                        <Box
                          sx={{
                            display: 'flex',
                            flexDirection: 'column',
                            alignItems: 'center',
                            py: '5px',
                          }}
                        >
                          <Box
                            sx={{
                              width: 8,
                              height: 8,
                              borderRadius: '50%',
                              backgroundColor: tok.emerald.solid,
                              flexShrink: 0,
                            }}
                          />
                          <Box
                            sx={{
                              width: 0,
                              flex: 1,
                              my: '3px',
                              borderLeft: `1.5px dashed ${tok.hairlineStrong}`,
                            }}
                          />
                          <Box
                            sx={{
                              width: 8,
                              height: 8,
                              borderRadius: '50%',
                              backgroundColor: tok.accent.solid,
                              flexShrink: 0,
                            }}
                          />
                        </Box>
                        <Box
                          sx={{ display: 'flex', flexDirection: 'column', gap: 0.75, minWidth: 0 }}
                        >
                          <Typography
                            sx={{
                              fontSize: '0.78rem',
                              fontWeight: 600,
                              overflow: 'hidden',
                              textOverflow: 'ellipsis',
                              whiteSpace: 'nowrap',
                            }}
                            title={startAddr || ''}
                          >
                            <AddressValue
                              latitude={startLat}
                              longitude={startLon}
                              originalAddress={startAddr}
                            />
                          </Typography>
                          <Typography
                            sx={{
                              fontSize: '0.78rem',
                              fontWeight: 600,
                              overflow: 'hidden',
                              textOverflow: 'ellipsis',
                              whiteSpace: 'nowrap',
                            }}
                            title={endAddr || ''}
                          >
                            <AddressValue
                              latitude={endLat}
                              longitude={endLon}
                              originalAddress={endAddr}
                            />
                          </Typography>
                        </Box>
                      </Box>

                      {/* Animated Inline Map Sub-container inside Trip Card */}
                      {renderInlineMapSubcontainer(cardKey)}

                      <Box
                        sx={{
                          display: 'grid',
                          gridTemplateColumns: 'minmax(0, 1fr) auto',
                          alignItems: 'center',
                          columnGap: '10px',
                          mt: 0.5,
                          pt: 1.1,
                          borderTop: divider,
                        }}
                      >
                        <Box
                          data-testid="trip-metric-well"
                          sx={{
                            minWidth: 0,
                            display: 'grid',
                            gridTemplateColumns: 'repeat(3, minmax(0, 1fr))',
                          }}
                        >
                          <TripMetricCell
                            first
                            label="Time"
                            value={formatDurationMs(trip.duration)}
                            divider={divider}
                          />
                          <TripMetricCell
                            label="Avg"
                            value={avgSpd}
                            unit={spdUnitStr}
                            divider={divider}
                          />
                          <TripMetricCell label="Top" value={maxSpd} unit={spdUnitStr} />
                        </Box>

                        <Box
                          component="button"
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            navigate(
                              `/replay?deviceId=${activeDeviceId}&from=${encodeURIComponent(
                                trip.startTime,
                              )}&to=${encodeURIComponent(trip.endTime)}`,
                            );
                          }}
                          sx={{
                            appearance: 'none',
                            cursor: 'pointer',
                            position: 'relative',
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: 0.5,
                            height: 34,
                            px: '14px',
                            borderRadius: '999px',
                            border: 'none',
                            backgroundColor: tok.accent.solid,
                            color: tok.accent.onSolid,
                            boxShadow: tok.shadow.primary,
                            fontFamily: 'inherit',
                            fontSize: '0.7rem',
                            fontWeight: 700,
                            flexShrink: 0,
                            transition: `transform ${tok.motion.duration.fast}ms ${tok.motion.easing}, filter ${tok.motion.duration.fast}ms ${tok.motion.easing}`,
                            '@media (hover: hover) and (pointer: fine)': {
                              '&:hover': { filter: 'brightness(1.06)' },
                            },
                            '&:active': { transform: tok.press.button },
                            ...hitArea,
                          }}
                          title="Replay this trip"
                        >
                          <ReplayRoundedIcon sx={{ fontSize: 16 }} />
                          <span>Replay</span>
                        </Box>
                      </Box>
                    </Box>
                  );
                })
              )}
            </Box>
          )}

          {/* ================= TAB 2: DAILY & CHART ================= */}
          {(!loading || showRefetchOverlay) && activeTab === 'daily' && (
            <Box
              className="card-stack"
              sx={{
                animation: revealDataset
                  ? `sectionReveal ${tok.motion.duration.base}ms ${tok.motion.easing} both`
                  : 'none',
                ...tabBodySx,
              }}
            >
              {dailyRows.length > 0 && (
                <Box
                  sx={{
                    p: 1.75,
                    borderRadius: '16px',
                    ...cardBase,
                  }}
                >
                  <Box
                    sx={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 1,
                      mb: 1.5,
                    }}
                  >
                    <BarChartRoundedIcon sx={{ fontSize: 17, color: tok.accent.text }} />
                    <Typography
                      sx={{
                        fontSize: '0.82rem',
                        fontWeight: 800,
                        fontVariantNumeric: 'tabular-nums',
                      }}
                    >
                      Daily Distance
                    </Typography>
                    <Box
                      component="span"
                      sx={{
                        fontSize: '0.66rem',
                        fontWeight: 600,
                        color: 'text.secondary',
                        fontVariantNumeric: 'tabular-nums',
                      }}
                    >
                      {distUnitStr}
                    </Box>
                  </Box>
                  <Box
                    sx={{
                      display: 'grid',
                      gridTemplateColumns: `repeat(${Math.min(14, dailyRows.length)}, minmax(0, 1fr))`,
                      alignItems: 'end',
                      gap: 0.5,
                      height: 108,
                      pt: 2,
                    }}
                  >
                    {[...dailyRows]
                      .slice(0, 14)
                      .reverse()
                      .map((row, i, arr) => {
                        const peakKm = Math.max(
                          0,
                          ...arr.map((r) => distanceFromMeters(r.distance || 0, distanceUnit)),
                        );
                        const val = distanceFromMeters(row.distance || 0, distanceUnit);
                        const maxVal = Math.max(1, peakKm);
                        // A zero-distance day draws no bar — a minimum-height
                        // stub would invent data that isn't there.
                        const pct = val > 0 ? Math.max(4, Math.round((val / maxVal) * 100)) : 0;
                        const isToday = dayjs(row.startTime).isSame(dayjs(), 'day');
                        const showLabel = val > 0 && (isToday || val === peakKm);
                        const dayName = dayjs(row.startTime).format('ddd, MMM D');
                        return (
                          <Box
                            key={row.startTime || i}
                            component="button"
                            type="button"
                            aria-label={`${dayName}: ${formatKm(val)} ${distUnitStr}`}
                            onClick={() => {
                              triggerHaptic('selection');
                              commitDateRange(row.startTime, row.startTime);
                              selectTab('trips');
                            }}
                            sx={{
                              appearance: 'none',
                              border: 'none',
                              background: 'transparent',
                              p: 0,
                              borderRadius: '10px',
                              fontFamily: 'inherit',
                              color: 'inherit',
                              cursor: 'pointer',
                              display: 'flex',
                              flexDirection: 'column',
                              alignItems: 'center',
                              justifyContent: 'flex-end',
                              height: '100%',
                              gap: 0.5,
                              transition: `background-color ${tok.motion.duration.fast}ms ${tok.motion.easing}`,
                              '@media (hover: hover) and (pointer: fine)': {
                                '&:hover': { backgroundColor: tok.control.fillHover },
                              },
                              '&:focus-visible': {
                                outline: `2px solid ${tok.focusRing}`,
                                outlineOffset: '2px',
                              },
                            }}
                          >
                            <Typography
                              sx={{
                                fontSize: '0.66rem',
                                fontWeight: 700,
                                color: isToday ? tok.accent.text : 'text.secondary',
                                fontVariantNumeric: 'tabular-nums',
                                lineHeight: 1.4,
                                // Reserve the label row so every bar column keeps
                                // the same vertical alignment (zero layout shift).
                                visibility: showLabel ? 'visible' : 'hidden',
                              }}
                            >
                              {showLabel ? formatKm(val) : '\u00a0'}
                            </Typography>
                            <Box
                              sx={{
                                width: '100%',
                                maxWidth: 28,
                                height: `${pct}%`,
                                borderRadius: '6px',
                                // One accent per chart: ordinary days stay quiet
                                // neutral, only today carries the accent.
                                backgroundColor: isToday ? tok.accent.fill : tok.neutral.fill,
                                transformOrigin: 'bottom',
                                animation: revealDataset
                                  ? `barGrowUp ${tok.motion.duration.modal}ms ${tok.motion.easing} both`
                                  : 'none',
                                animationDelay: revealDataset ? `${Math.min(i, 8) * 25}ms` : '0ms',
                              }}
                            />
                            <Typography
                              sx={{
                                fontSize: '0.66rem',
                                fontWeight: isToday ? 800 : 600,
                                color: isToday ? 'text.primary' : 'text.secondary',
                              }}
                            >
                              {isToday ? 'Today' : dayjs(row.startTime).format('ddd')}
                            </Typography>
                          </Box>
                        );
                      })}
                  </Box>
                </Box>
              )}

              {/* Speed & Car Battery Voltage Telemetry Curve */}
              {telemetryChartData && (
                <Box
                  sx={{
                    p: 1.75,
                    borderRadius: '16px',
                    ...cardBase,
                  }}
                >
                  <Box
                    sx={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 1,
                      mb: 1,
                    }}
                  >
                    <ShowChartRoundedIcon sx={{ fontSize: 17, color: tok.accent.text }} />
                    <Typography
                      sx={{
                        fontSize: '0.82rem',
                        fontWeight: 800,
                        fontVariantNumeric: 'tabular-nums',
                      }}
                    >
                      Telemetry History
                    </Typography>
                  </Box>

                  <svg
                    viewBox="0 0 340 82"
                    style={{ width: '100%', height: 92, overflow: 'visible' }}
                  >
                    <line x1="0" y1="74" x2="340" y2="74" stroke={hairline} strokeWidth="1" />
                    <polyline
                      fill="none"
                      stroke={tok.accent.text}
                      strokeWidth="2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      points={telemetryChartData.speedPoints}
                    />
                    {telemetryChartData.voltPoints && (
                      <polyline
                        fill="none"
                        stroke={tok.emerald.text}
                        strokeWidth="1.75"
                        strokeDasharray="4 3"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        points={telemetryChartData.voltPoints}
                      />
                    )}
                  </svg>

                  <Box
                    sx={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      flexWrap: 'wrap',
                      gap: 1,
                      mt: 0.5,
                    }}
                  >
                    <Box
                      sx={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 0.5,
                        fontSize: '0.7rem',
                        fontWeight: 700,
                        color: tok.accent.text,
                        fontVariantNumeric: 'tabular-nums',
                      }}
                    >
                      <svg width="16" height="8" aria-hidden="true">
                        <line
                          x1="0"
                          y1="4"
                          x2="16"
                          y2="4"
                          stroke={tok.accent.text}
                          strokeWidth="2"
                          strokeLinecap="round"
                        />
                      </svg>
                      <span>
                        Speed (peak {telemetryChartData.maxSpd} {spdUnitStr})
                      </span>
                    </Box>
                    {telemetryChartData.minVolt && (
                      <Box
                        sx={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 0.5,
                          fontSize: '0.7rem',
                          fontWeight: 700,
                          color: tok.emerald.text,
                          fontVariantNumeric: 'tabular-nums',
                        }}
                      >
                        <svg width="16" height="8" aria-hidden="true">
                          <line
                            x1="0"
                            y1="4"
                            x2="16"
                            y2="4"
                            stroke={tok.emerald.text}
                            strokeWidth="1.75"
                            strokeDasharray="4 3"
                            strokeLinecap="round"
                          />
                        </svg>
                        <span>
                          Battery ({telemetryChartData.minVolt} V – {telemetryChartData.maxVolt} V)
                        </span>
                      </Box>
                    )}
                  </Box>
                </Box>
              )}

              {/* Day-by-Day Breakdown Cards */}
              {dailyRows.length === 0 ? (
                <Box
                  sx={{
                    p: 2,
                    borderRadius: '16px',
                    ...cardBase,
                    textAlign: 'center',
                  }}
                >
                  <Typography sx={{ fontWeight: 700, fontSize: '0.9rem' }}>
                    No daily summary rows for this period
                  </Typography>
                </Box>
              ) : (
                dailyRows.map((row, idx) => {
                  const distVal = formatKm(distanceFromMeters(row.distance || 0, distanceUnit));
                  const dayTripsMaxKnots = trips
                    .filter((tr) => dayjs(tr.startTime).isSame(dayjs(row.startTime), 'day'))
                    .reduce((mx, tr) => Math.max(mx, tr.maxSpeed || 0), 0);
                  const maxSpd = Math.round(
                    speedFromKnots(Math.max(row.maxSpeed || 0, dayTripsMaxKnots), speedUnit),
                  );
                  const avgSpd = Math.round(speedFromKnots(row.averageSpeed || 0, speedUnit));
                  const isToday = dayjs(row.startTime).isSame(dayjs(), 'day');
                  return (
                    <Box
                      key={`${row.startTime}-${idx}`}
                      sx={{
                        p: '12px 14px',
                        borderRadius: '16px',
                        ...cardBase,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 1,
                      }}
                    >
                      <Box>
                        <Typography
                          sx={{
                            fontWeight: 800,
                            fontSize: '0.84rem',
                            fontVariantNumeric: 'tabular-nums',
                          }}
                        >
                          {isToday
                            ? `Today · ${dayjs(row.startTime).format('MMM D')}`
                            : dayjs(row.startTime).format('ddd · MMM D, YYYY')}
                        </Typography>
                        <Typography
                          sx={{
                            fontSize: '0.7rem',
                            color: 'text.secondary',
                            mt: 0.5,
                            fontVariantNumeric: 'tabular-nums',
                          }}
                        >
                          {formatDurationMs(row.engineHours)} drive time · Avg {avgSpd} {spdUnitStr}{' '}
                          · Top {maxSpd} {spdUnitStr}
                        </Typography>
                      </Box>
                      <Typography
                        sx={{
                          fontWeight: 800,
                          fontSize: '1.08rem',
                          color: isToday ? tok.accent.text : 'text.primary',
                          fontVariantNumeric: 'tabular-nums',
                          flexShrink: 0,
                        }}
                      >
                        {distVal} {distUnitStr}
                      </Typography>
                    </Box>
                  );
                })
              )}
            </Box>
          )}

          {/* ================= TAB 3: STOPS ================= */}
          {(!loading || showRefetchOverlay) && activeTab === 'stops' && (
            <Box
              className="card-stack"
              sx={{
                animation: revealDataset
                  ? `sectionReveal ${tok.motion.duration.base}ms ${tok.motion.easing} both`
                  : 'none',
                ...tabBodySx,
              }}
            >
              {stops.length === 0 ? (
                <Box
                  sx={{
                    p: 2,
                    borderRadius: '16px',
                    ...cardBase,
                    textAlign: 'center',
                  }}
                >
                  <Typography sx={{ fontWeight: 700, fontSize: '0.9rem' }}>
                    No parking stops recorded in this period
                  </Typography>
                </Box>
              ) : (
                stops.map((stop, idx) => {
                  const cardKey = `stop-${stop.startTime}-${idx}`;
                  const isSel = openMapKey === cardKey;
                  return (
                    <Box
                      key={cardKey}
                      onClick={() => toggleCardMap(cardKey, { pin: stop })}
                      sx={{
                        p: '12px 14px',
                        borderRadius: '16px',
                        ...selectableCard(isSel),
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 0.5,
                      }}
                    >
                      <Box
                        sx={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          gap: 1,
                        }}
                      >
                        <Typography
                          sx={{
                            fontWeight: 800,
                            fontSize: '0.82rem',
                            fontVariantNumeric: 'tabular-nums',
                            minWidth: 0,
                            whiteSpace: 'normal',
                          }}
                        >
                          {formatDateTimeShort(stop.startTime)} → {formatTimeOnly(stop.endTime)}
                        </Typography>
                        <Typography
                          component="span"
                          sx={{
                            fontFamily: '"Geist", -apple-system, BlinkMacSystemFont, sans-serif',
                            fontWeight: 800,
                            fontSize: '0.82rem',
                            color: 'text.primary',
                            fontVariantNumeric: 'tabular-nums',
                            whiteSpace: 'nowrap',
                            flexShrink: 0,
                          }}
                        >
                          {formatDurationMs(stop.duration)}
                        </Typography>
                      </Box>

                      <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5, minWidth: 0 }}>
                        <PlaceRoundedIcon
                          sx={{ fontSize: 16, color: 'text.secondary', flexShrink: 0 }}
                        />
                        <Typography
                          sx={{
                            fontSize: '0.78rem',
                            fontWeight: 600,
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            whiteSpace: 'nowrap',
                          }}
                          title={stop.address || ''}
                        >
                          <AddressValue
                            latitude={stop.latitude}
                            longitude={stop.longitude}
                            originalAddress={stop.address}
                          />
                        </Typography>
                      </Box>
                      {renderInlineMapSubcontainer(cardKey)}
                    </Box>
                  );
                })
              )}
            </Box>
          )}

          {/* ================= TAB 4: EVENTS (Command Audit + Alarms + Ignition) ================= */}
          {(!loading || showRefetchOverlay) && activeTab === 'events' && (
            <Box
              className="card-stack"
              sx={{
                animation: revealDataset
                  ? `sectionReveal ${tok.motion.duration.base}ms ${tok.motion.easing} both`
                  : 'none',
                ...tabBodySx,
              }}
            >
              <Box
                sx={{
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'stretch',
                  gap: 1,
                  width: '100%',
                  minWidth: 0,
                }}
              >
                <Box
                  sx={{
                    display: 'flex',
                    alignItems: 'center',
                    flexWrap: 'wrap',
                    gap: '6px',
                    rowGap: '8px',
                    width: '100%',
                    minWidth: 0,
                  }}
                >
                  {[
                    { id: 'all', label: 'All', count: eventCounts.all, showAlways: true },
                    { id: 'commands', label: 'Commands', count: eventCounts.commands },
                    { id: 'alarms', label: 'Alarms', count: eventCounts.alarms },
                    { id: 'ignition', label: 'Ignition', count: eventCounts.ignition },
                    { id: 'geofences', label: 'Geofences', count: eventCounts.geofences },
                  ].map((f) => {
                    const active = eventFilter === f.id;
                    const showCount = f.showAlways || f.count > 0;
                    return (
                      <Box
                        key={f.id}
                        component="button"
                        type="button"
                        aria-pressed={active}
                        onClick={() => setEventFilter(f.id)}
                        sx={{
                          appearance: 'none',
                          cursor: 'pointer',
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '5px',
                          height: 34,
                          minHeight: 34,
                          px: 1.5,
                          borderRadius: '999px',
                          border: 'none',
                          background: active ? tok.surface.skyGlassLens : tok.control.fill,
                          color: active ? tok.text.onSkyGlassLens : 'text.secondary',
                          boxShadow: active ? tok.shadow.skyGlassLens : tok.shadow.button,
                          fontFamily: 'inherit',
                          fontSize: '0.72rem',
                          fontWeight: active ? 700 : 600,
                          whiteSpace: 'nowrap',
                          fontVariantNumeric: 'tabular-nums',
                          transition: `transform ${tok.motion.duration.fast}ms ${tok.motion.easing}, background-color ${tok.motion.duration.fast}ms ${tok.motion.easing}, color ${tok.motion.duration.fast}ms ${tok.motion.easing}`,
                          '@media (hover: hover) and (pointer: fine)': {
                            '&:hover': {
                              background: active
                                ? tok.surface.skyGlassLensHover
                                : tok.control.fillHover,
                              color: active ? tok.text.onSkyGlassLens : 'text.primary',
                            },
                          },
                          '&:active': { transform: tok.press.button },
                        }}
                      >
                        <span>{f.label}</span>
                        {showCount && (
                          <Box
                            component="span"
                            sx={{
                              fontSize: '0.68rem',
                              fontWeight: 600,
                              opacity: active ? 0.88 : 0.68,
                            }}
                          >
                            {f.count}
                          </Box>
                        )}
                      </Box>
                    );
                  })}
                </Box>

                <Box
                  component="button"
                  type="button"
                  aria-expanded={commandOpen}
                  onClick={() => setCommandOpen((v) => !v)}
                  sx={{
                    appearance: 'none',
                    cursor: 'pointer',
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 0.5,
                    height: 40,
                    px: 1.5,
                    borderRadius: '999px',
                    alignSelf: 'stretch',
                    border: 'none',
                    backgroundColor: tok.accent.solid,
                    color: tok.accent.onSolid,
                    boxShadow: tok.shadow.primary,
                    fontFamily: 'inherit',
                    fontSize: '0.72rem',
                    fontWeight: 800,
                    flexShrink: 0,
                    transition: `transform ${tok.motion.duration.fast}ms ${tok.motion.easing}, filter ${tok.motion.duration.fast}ms ${tok.motion.easing}`,
                    '@media (hover: hover) and (pointer: fine)': {
                      '&:hover': { filter: 'brightness(1.06)' },
                    },
                    '&:active': { transform: tok.press.button },
                    ...hitArea,
                  }}
                >
                  <AddRoundedIcon
                    sx={{
                      fontSize: 16,
                      transform: commandOpen ? 'rotate(45deg)' : 'rotate(0deg)',
                      transition: `transform ${tok.motion.duration.fast}ms ${tok.motion.easing}`,
                    }}
                  />
                  <span>Command</span>
                </Box>
              </Box>

              {/* Smoothly Animated Inline Tracker Command & Alert Console */}
              <div
                inert={!commandOpen}
                style={{
                  display: 'grid',
                  gridTemplateRows: commandOpen ? '1fr' : '0fr',
                  opacity: commandOpen ? 1 : 0,
                  marginBottom: commandOpen ? 0 : '-12px',
                  borderRadius: '16px',
                  backgroundColor: surfaceBg,
                  boxShadow: commandOpen ? tok.shadow.cardSelected : 'none',
                  pointerEvents: commandOpen ? 'auto' : 'none',
                  transition: commandOpen
                    ? `grid-template-rows ${tok.motion.duration.modal}ms ${tok.motion.easing}, opacity ${tok.motion.duration.fast}ms ${tok.motion.easing}, margin-bottom ${tok.motion.duration.modal}ms ${tok.motion.easing}, box-shadow ${tok.motion.duration.fast}ms ${tok.motion.easing}`
                    : `grid-template-rows ${tok.motion.duration.swap}ms ${tok.motion.easing}, opacity ${tok.motion.duration.exit}ms ${tok.motion.easing}, margin-bottom ${tok.motion.duration.swap}ms ${tok.motion.easing}, box-shadow ${tok.motion.duration.exit}ms ${tok.motion.easing}`,
                }}
              >
                <div style={{ overflow: 'hidden', minHeight: 0 }}>
                  <Box sx={{ p: 1.5 }}>
                    <TrackerCommandPanel
                      deviceId={activeDeviceId}
                      compact
                      initialSection="commands"
                      onCommandSent={() => setLocalCommandsVersion((v) => v + 1)}
                      onClose={() => setCommandOpen(false)}
                    />
                  </Box>
                </div>
              </div>

              {/* Events & Command Audit Cards */}
              {filteredEvents.length === 0 ? (
                <Box
                  sx={{
                    p: 2,
                    borderRadius: '16px',
                    ...cardBase,
                    textAlign: 'center',
                  }}
                >
                  <Typography sx={{ fontWeight: 700, fontSize: '0.9rem' }}>
                    No activity in this period
                  </Typography>
                </Box>
              ) : (
                filteredEvents.map((ev) => {
                  const accent = toneColor(ev.tone);
                  const hasCoords = ev.latitude != null && ev.longitude != null;
                  const spdVal =
                    ev.speed != null
                      ? `${Math.round(speedFromKnots(ev.speed, speedUnit))} ${spdUnitStr}`
                      : null;

                  const cardKey = `ev-${ev.id}`;
                  const isSel = openMapKey === cardKey;
                  return (
                    <Box
                      key={ev.id}
                      onClick={() => {
                        if (hasCoords) {
                          toggleCardMap(cardKey, {
                            pin: {
                              latitude: ev.latitude,
                              longitude: ev.longitude,
                              startTime: ev.eventTime,
                            },
                          });
                        }
                      }}
                      sx={{
                        p: '12px 14px',
                        borderRadius: '16px',
                        ...selectableCard(isSel, hasCoords),
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 1,
                      }}
                    >
                      {/* Top Row: Event/Command Title + Timestamp */}
                      <Box
                        sx={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          gap: 1,
                        }}
                      >
                        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, minWidth: 0 }}>
                          <Box
                            sx={{
                              width: 8,
                              height: 8,
                              borderRadius: '50%',
                              backgroundColor: accent,
                              flexShrink: 0,
                            }}
                          />
                          <Typography
                            sx={{
                              fontWeight: 800,
                              fontSize: '0.84rem',
                              fontVariantNumeric: 'tabular-nums',
                              overflow: 'hidden',
                              textOverflow: 'ellipsis',
                              whiteSpace: 'nowrap',
                            }}
                            title={ev.title}
                          >
                            {ev.title}
                          </Typography>
                        </Box>

                        <Typography
                          sx={{
                            fontSize: '0.7rem',
                            fontWeight: 600,
                            color: 'text.secondary',
                            fontVariantNumeric: 'tabular-nums',
                            flexShrink: 0,
                          }}
                        >
                          {formatDateTimeShort(ev.eventTime)}
                        </Typography>
                      </Box>

                      {/* Command + Tracker Reply Audit Box */}
                      {ev.isCommand && (
                        <Box
                          sx={{
                            p: '8px 12px',
                            borderRadius: '8px',
                            backgroundColor: wellBg,
                            border: 'none',
                            boxShadow: 'none',
                            display: 'flex',
                            flexDirection: 'column',
                            gap: 0.5,
                          }}
                        >
                          <Box
                            sx={{
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'space-between',
                              gap: 1,
                            }}
                          >
                            <Typography sx={{ fontSize: '0.71rem', color: 'text.secondary' }}>
                              Sent:{' '}
                              <Box component="span" sx={{ fontWeight: 700, color: 'text.primary' }}>
                                {ev.sentCommandCode}
                              </Box>{' '}
                              · by {ev.sentBy}
                            </Typography>
                            <Box
                              sx={{
                                px: 1,
                                py: 0.5,
                                borderRadius: '999px',
                                backgroundColor:
                                  ev.deliveryStatus === 'ACK' ? tok.emerald.soft : tok.accent.soft,
                                color:
                                  ev.deliveryStatus === 'ACK' ? tok.emerald.text : tok.accent.text,
                                boxShadow: tok.shadow.badge,
                                fontSize: '0.66rem',
                                fontWeight: 800,
                              }}
                            >
                              {ev.deliveryStatus}
                            </Box>
                          </Box>

                          <Typography
                            sx={{
                              fontSize: '0.71rem',
                              color: ev.replyText ? tok.emerald.text : 'text.secondary',
                              fontWeight: ev.replyText ? 700 : 500,
                            }}
                          >
                            {ev.replyText
                              ? `Tracker Reply: ${ev.replyText}${
                                  ev.replyLatencySec ? ` (${ev.replyLatencySec}s)` : ''
                                }`
                              : 'Pending'}
                          </Typography>
                        </Box>
                      )}

                      {/* Location & Telemetry Snapshot Row */}
                      {(hasCoords || ev.address || spdVal || ev.voltage != null) && (
                        <Box
                          sx={{
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            gap: 1,
                          }}
                        >
                          <Box
                            sx={{ display: 'flex', alignItems: 'center', gap: 0.5, minWidth: 0 }}
                          >
                            <PlaceRoundedIcon
                              sx={{ fontSize: 16, color: 'text.secondary', flexShrink: 0 }}
                            />
                            <Typography
                              sx={{
                                fontSize: '0.73rem',
                                fontWeight: 600,
                                color: 'text.secondary',
                                overflow: 'hidden',
                                textOverflow: 'ellipsis',
                                whiteSpace: 'nowrap',
                              }}
                              title={ev.address || ''}
                            >
                              {hasCoords ? (
                                <AddressValue
                                  latitude={ev.latitude}
                                  longitude={ev.longitude}
                                  originalAddress={ev.address}
                                />
                              ) : (
                                ev.address || '—'
                              )}
                            </Typography>
                          </Box>

                          {(spdVal || ev.voltage != null) && (
                            <Typography
                              sx={{
                                fontSize: '0.7rem',
                                fontWeight: 600,
                                color: 'text.secondary',
                                fontVariantNumeric: 'tabular-nums',
                                flexShrink: 0,
                              }}
                            >
                              {[spdVal, ev.voltage != null ? `${ev.voltage.toFixed(1)} V` : null]
                                .filter(Boolean)
                                .join(' · ')}
                            </Typography>
                          )}
                        </Box>
                      )}

                      {hasCoords && renderInlineMapSubcontainer(cardKey)}
                    </Box>
                  );
                })
              )}
            </Box>
          )}
        </Box>
      </Box>
    </PageLayout>
  );
};

export default CombinedReportPage;
