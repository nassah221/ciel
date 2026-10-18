import { useEffect, useMemo, useRef, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import dayjs from 'dayjs';
import {
  Box,
  Typography,
  IconButton,
  TextField,
  CircularProgress,
  Tooltip,
  useTheme,
} from '@mui/material';
import ChevronLeftRoundedIcon from '@mui/icons-material/ChevronLeftRounded';
import ChevronRightRoundedIcon from '@mui/icons-material/ChevronRightRounded';
import PlayArrowRoundedIcon from '@mui/icons-material/PlayArrowRounded';
import PlaceRoundedIcon from '@mui/icons-material/PlaceRounded';
import SendRoundedIcon from '@mui/icons-material/SendRounded';
import AddRoundedIcon from '@mui/icons-material/AddRounded';
import CloseRoundedIcon from '@mui/icons-material/CloseRounded';
import FileDownloadOutlinedIcon from '@mui/icons-material/FileDownloadOutlined';
import KeyboardArrowDownRoundedIcon from '@mui/icons-material/KeyboardArrowDownRounded';

import PageLayout from '../common/components/PageLayout';
import ReportsMenu from './components/ReportsMenu';
import AddressValue from '../common/components/AddressValue';
import { useTranslation } from '../common/components/LocalizationProvider';
import { useAttributePreference } from '../common/util/preferences';
import {
  distanceFromMeters,
  distanceUnitString,
  speedFromKnots,
  speedUnitString,
} from '../common/util/converter';
import { mapIconKey, mapIcons } from '../map/core/preloadImages';
import MapView, { map } from '../map/core/MapView';
import MapGeofence from '../map/MapGeofence';
import MapMarkers from '../map/MapMarkers';
import MapRoutePath from '../map/MapRoutePath';
import MapRoutePoints from '../map/MapRoutePoints';
import MapCamera from '../map/MapCamera';
import MapScale from '../map/MapScale';
import fetchOrThrow from '../common/util/fetchOrThrow';
import { deviceEquality } from '../common/util/deviceEquality';
import { messagesActions } from '../store';
import {
  COMMAND_AUDIT_EVENT,
  formatCommandLabel,
  getRecordedCommands,
  recordDispatchedCommand,
} from '../common/util/commandAuditLog';
import {
  buildReportCacheKey,
  getCachedReport,
  getCachedTripRoute,
  setCachedReport,
  setCachedTripRoute,
} from '../common/util/reportCache';

const formatDurationMs = (ms) => {
  if (!ms || ms <= 0) return '0m';
  const totalMin = Math.max(1, Math.round(ms / 60000));
  if (totalMin < 60) return `${totalMin}m`;
  const hr = Math.floor(totalMin / 60);
  const remMin = totalMin % 60;
  if (hr < 24) return remMin > 0 ? `${hr}h ${remMin}m` : `${hr}h`;
  const days = Math.floor(hr / 24);
  const remHr = hr % 24;
  return remHr > 0 ? `${days}d ${remHr}h` : `${days}d`;
};

const formatDateTimeShort = (iso) => {
  if (!iso) return '—';
  const d = dayjs(iso);
  if (d.isSame(dayjs(), 'day')) return `Today · ${d.format('h:mm A')}`;
  if (d.isSame(dayjs().subtract(1, 'day'), 'day')) return `Yesterday · ${d.format('h:mm A')}`;
  return d.format('MMM D · h:mm A');
};

const formatTimeOnly = (iso) => (iso ? dayjs(iso).format('h:mm A') : '—');

const computePeriodBounds = (periodKey, offsetSteps = 0, customFrom = '', customTo = '') => {
  const now = dayjs();
  switch (periodKey) {
    case 'today': {
      const base = now.add(offsetSteps, 'day');
      return {
        from: base.startOf('day').toISOString(),
        to: offsetSteps === 0 ? now.toISOString() : base.endOf('day').toISOString(),
        label:
          offsetSteps === 0
            ? `Today, ${base.format('MMM D')}`
            : offsetSteps === -1
              ? `Yesterday, ${base.format('MMM D')}`
              : base.format('ddd, MMM D, YYYY'),
      };
    }
    case 'yesterday': {
      const base = now.subtract(1, 'day').add(offsetSteps, 'day');
      return {
        from: base.startOf('day').toISOString(),
        to: base.endOf('day').toISOString(),
        label:
          offsetSteps === 0
            ? `Yesterday, ${base.format('MMM D')}`
            : base.format('ddd, MMM D, YYYY'),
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
        label: base.format('MMMM YYYY'),
      };
    }
    case 'custom':
    default: {
      const f = customFrom ? dayjs(customFrom) : now.subtract(7, 'day').startOf('day');
      const t = customTo ? dayjs(customTo) : now;
      return {
        from: f.isValid() ? f.toISOString() : now.subtract(7, 'day').toISOString(),
        to: t.isValid() ? t.toISOString() : now.toISOString(),
        label: `${f.format('MMM D')} – ${t.format('MMM D')}`,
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

const CombinedReportPage = () => {
  const theme = useTheme();
  const isDark = theme.palette.mode === 'dark';
  const navigate = useNavigate();
  const location = useLocation();
  const dispatch = useDispatch();
  const t = useTranslation();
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

  // Resolve active deviceId (URL param -> Redux selectedId -> first available vehicle)
  const activeDeviceId = useMemo(() => {
    const paramId = Number(searchParams.get('deviceId'));
    if (paramId && devices[paramId]) return paramId;
    if (selectedReduxDeviceId && devices[selectedReduxDeviceId]) return selectedReduxDeviceId;
    return deviceList[0]?.id || null;
  }, [searchParams, devices, selectedReduxDeviceId, deviceList]);

  const [period, setPeriod] = useState(() => searchParams.get('period') || '7d');
  const [stepOffset, setStepOffset] = useState(0);
  const [customFrom, setCustomFrom] = useState(() =>
    dayjs().subtract(7, 'day').format('YYYY-MM-DD'),
  );
  const [customTo, setCustomTo] = useState(() => dayjs().format('YYYY-MM-DD'));
  const [activeTab, setActiveTab] = useState(() =>
    inferInitialTab(location.pathname, searchParams),
  );
  const [eventFilter, setEventFilter] = useState('all');

  // Sync tab if user clicks an item in the secondary ReportsMenu
  useEffect(() => {
    setActiveTab(inferInitialTab(location.pathname, searchParams));
  }, [location.pathname, searchParams]);

  // Report datasets
  const [loading, setLoading] = useState(false);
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
  const [selectedTrip, setSelectedTrip] = useState(null);
  const [selectedTripRoute, setSelectedTripRoute] = useState(null);
  const [selectedPin, setSelectedPin] = useState(null);
  const closeMapTimerRef = useRef(null);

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
      setSelectedTrip(trip);
      setSelectedPin(pin);
      setRenderedMapKey(cardKey);
      setOpenMapKey(cardKey);
    }
  };

  useEffect(
    () => () => {
      clearTimeout(closeMapTimerRef.current);
    },
    [],
  );

  // Continuously resize MapLibre canvas during the 280ms expand/collapse transition
  useEffect(() => {
    if (!renderedMapKey) return undefined;
    let rafId;
    const start = performance.now();
    const tick = (now) => {
      map.resize();
      if (now - start < 310) {
        rafId = requestAnimationFrame(tick);
      }
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [openMapKey, renderedMapKey]);
  // Inline Quick Command Drawer state
  const [commandOpen, setCommandOpen] = useState(false);
  const [commandPreset, setCommandPreset] = useState('engineStop');
  const [customCmdText, setCustomCmdText] = useState('');
  const [sendingCmd, setSendingCmd] = useState(false);

  const bounds = useMemo(
    () =>
      computePeriodBounds(
        period,
        stepOffset,
        customFrom ? `${customFrom}T00:00:00` : '',
        customTo ? `${customTo}T23:59:59` : '',
      ),
    [period, stepOffset, customFrom, customTo],
  );

  const cacheKey = useMemo(
    () => buildReportCacheKey(activeDeviceId, period, bounds.from, bounds.to),
    [activeDeviceId, period, bounds.from, bounds.to],
  );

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
          fetch(`/api/reports/trips?${qBase.toString()}`, { headers }).catch(() => null),
          fetch(`/api/reports/summary?${qDaily.toString()}`, { headers }).catch(() => null),
          fetch(`/api/reports/stops?${qBase.toString()}`, { headers }).catch(() => null),
          fetch(`/api/reports/events?${qBase.toString()}`, { headers }).catch(() => null),
        ]);

        if (cancelled) return;

        const [tripsData, dailyData, stopsData, eventsData] = await Promise.all([
          tripsRes?.ok ? tripsRes.json().catch(() => []) : [],
          dailyRes?.ok ? dailyRes.json().catch(() => []) : [],
          stopsRes?.ok ? stopsRes.json().catch(() => []) : [],
          eventsRes?.ok ? eventsRes.json().catch(() => []) : [],
        ]);

        if (cancelled) return;

        const safeTrips = Array.isArray(tripsData) ? [...tripsData].reverse() : [];
        const safeDaily = Array.isArray(dailyData) ? [...dailyData].reverse() : [];
        const safeStops = Array.isArray(stopsData) ? [...stopsData].reverse() : [];
        const safeEvents = Array.isArray(eventsData) ? [...eventsData].reverse() : [];

        setTrips(safeTrips);
        setDailyRows(safeDaily);
        setStops(safeStops);
        setEvents(safeEvents);
        setLoading(false);

        setCachedReport(cacheKey, {
          trips: safeTrips,
          dailyRows: safeDaily,
          stops: safeStops,
          events: safeEvents,
        });

        // Stage 2: Non-blocking background enrichment (event positions + audit log)
        const existingPosMap = { ...(cached?.eventPositions || {}) };
        const missingIds = Array.from(
          new Set(
            safeEvents
              .map((ev) => ev.positionId)
              .filter((pid) => pid && !existingPosMap[pid]),
          ),
        ).slice(0, 64);

        const pPromise =
          missingIds.length > 0
            ? (() => {
                const pQuery = new URLSearchParams();
                missingIds.forEach((id) => pQuery.append('id', id));
                return fetch(`/api/positions?${pQuery.toString()}`, { headers })
                  .then((r) => (r.ok ? r.json() : []))
                  .catch(() => []);
              })()
            : Promise.resolve([]);

        const auditPromise = fetch(
          `/api/audit?from=${encodeURIComponent(bounds.from)}&to=${encodeURIComponent(bounds.to)}`,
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
  }, [activeDeviceId, bounds.from, bounds.to, cacheKey]);

  // Lazy-load full period route ONLY when user opens the "Daily & Chart" tab (for voltage curve)
  useEffect(() => {
    if (activeTab !== 'daily' || !activeDeviceId) return undefined;
    const cached = getCachedReport(cacheKey);
    if (cached?.routePositions?.length > 0) {
      setRoutePositions(cached.routePositions);
      return undefined;
    }
    let cancelled = false;
    const qBase = new URLSearchParams({
      deviceId: String(activeDeviceId),
      from: bounds.from,
      to: bounds.to,
    });
    fetch(`/api/reports/route?${qBase.toString()}`, {
      headers: { Accept: 'application/json' },
    })
      .then((r) => (r.ok ? r.json() : []))
      .then((data) => {
        if (!cancelled && Array.isArray(data)) {
          setRoutePositions(data);
          setCachedReport(cacheKey, { routePositions: data });
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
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
      const res = await fetch(`/api/reports/route?${q.toString()}`, {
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
      totalDistStr: totalKm >= 100 ? Math.round(totalKm).toLocaleString() : totalKm.toFixed(1),
      perDayStr: `${perDayKm.toFixed(1)} ${distUnitStr}/day`,
      driveTimeStr: formatDurationMs(totalDriveMs),
      tripCount: trips.length,
      maxSpeedStr: `${Math.round(speedFromKnots(maxSpeedKnots, speedUnit))}`,
      avgSpeedStr: `Avg ${Math.round(speedFromKnots(avgSpeedKnots, speedUnit))} ${spdUnitStr}`,
      stopCount: stops.length,
      longestStopStr: longestStopMs > 0 ? `Longest: ${formatDurationMs(longestStopMs)}` : 'No stops',
    };
  }, [dailyRows, trips, stops, routePositions, bounds.from, bounds.to, distanceUnit, speedUnit, distUnitStr, spdUnitStr]);

  // Build Unified Events & Commands Feed (merging local command audit log + server /api/audit + /api/reports/events)
  const unifiedEvents = useMemo(() => {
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

      const finalReplyText = cmd.replyText || matchingReply?.attributes?.result || null;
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
            replyText: ev.attributes?.result || 'OK',
            latitude: pos?.latitude ?? null,
            longitude: pos?.longitude ?? null,
            address: pos?.address || null,
            speed: pos?.speed ?? null,
            voltage,
          };
        }

        let category = 'other';
        let tone = 'info';
        let title = ev.type;
        let detail = '';

        switch (ev.type) {
          case 'alarm': {
            category = 'alarms';
            tone = 'error';
            const alarmKey = ev.attributes?.alarm || 'general';
            const alarmLabels = {
              powerCut: 'Power Cut / Battery Disconnected',
              shock: 'Shock / Vibration Sensor Triggered',
              overspeed: 'Overspeed Alarm',
              sos: 'SOS Panic Alarm',
              lowBattery: 'Low Battery Warning',
              removing: 'Tamper / Removal Alarm',
            };
            title = `Alarm: ${alarmLabels[alarmKey] || alarmKey}`;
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
            title = 'Ignition On (ACC Active)';
            break;
          case 'ignitionOff':
            category = 'ignition';
            tone = 'info';
            title = 'Ignition Off (Parked)';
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
            const gfName = geofences[ev.geofenceId]?.name || `Zone #${ev.geofenceId}`;
            title = `Entered Geofence: ${gfName}`;
            break;
          }
          case 'geofenceExit': {
            category = 'geofences';
            tone = 'warning';
            const gfName = geofences[ev.geofenceId]?.name || `Zone #${ev.geofenceId}`;
            title = `Exited Geofence: ${gfName}`;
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

  // Send inline command from Events tab
  const handleSendQuickCommand = async () => {
    if (!activeDeviceId) return;
    setSendingCmd(true);
    try {
      const payload =
        commandPreset === 'custom'
          ? {
              deviceId: Number(activeDeviceId),
              type: 'custom',
              attributes: { data: customCmdText.trim() },
            }
          : {
              deviceId: Number(activeDeviceId),
              type: commandPreset,
            };

      const res = await fetchOrThrow('/api/commands/send', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      const livePos = positionsByDevice?.[activeDeviceId] || routePositions[routePositions.length - 1] || null;
      recordDispatchedCommand({
        deviceId: activeDeviceId,
        type: payload.type,
        attributes: payload.attributes,
        userName: user?.name || user?.email || 'Admin',
        queued: res.status === 202,
        position: livePos,
      });

      setLocalCommandsVersion((v) => v + 1);
      setCustomCmdText('');
      setCommandOpen(false);
      dispatch(
        messagesActions.push({
          message:
            res.status === 202
              ? 'Command queued for delivery'
              : `${formatCommandLabel(payload.type, payload.attributes).title} sent`,
          severity: 'success',
        }),
      );
    } catch (err) {
      dispatch(
        messagesActions.push({
          message: err?.message || 'Failed to send command',
          severity: 'error',
        }),
      );
    } finally {
      setSendingCmd(false);
    }
  };

  // CSV Export of current active tab
  const handleExportCsv = () => {
    let headers = [];
    let rows = [];
    const devName = devices[activeDeviceId]?.name || 'Vehicle';

    if (activeTab === 'trips') {
      headers = ['Start Time', 'End Time', 'Duration', `Distance (${distUnitStr})`, `Avg Speed (${spdUnitStr})`, `Top Speed (${spdUnitStr})`, 'Start Address', 'End Address'];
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
      headers = ['Date', `Distance (${distUnitStr})`, 'Drive Time', `Avg Speed (${spdUnitStr})`, `Top Speed (${spdUnitStr})`];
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

    const csv = [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${devName.toLowerCase().replace(/\s+/g, '-')}-${activeTab}-${dayjs().format('YYYY-MM-DD')}.csv`;
    a.click();
    URL.revokeObjectURL(url);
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
    const maxSpd = Math.max(40, ...sampled.map((s) => s.speed));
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
      maxSpd: Math.round(maxSpd),
      minVolt: volts.length ? Math.min(...volts).toFixed(1) : null,
      maxVolt: volts.length ? Math.max(...volts).toFixed(1) : null,
      startTime: sampled[0]?.time,
      endTime: sampled[sampled.length - 1]?.time,
    };
  }, [routePositions, speedUnit]);

  const hairline = isDark ? 'rgba(148, 163, 184, 0.14)' : 'rgba(15, 23, 42, 0.09)';
  const surfaceBg = isDark ? '#111722' : '#FFFFFF';
  const wellBg = isDark ? '#161F2E' : '#F3F6FA';

  const toneColor = (tone) => {
    switch (tone) {
      case 'error':
        return '#FB7185';
      case 'success':
        return '#34D399';
      case 'warning':
        return '#FBBF24';
      default:
        return '#38BDF8';
    }
  };
  const tabIndex = Math.max(0, ['trips', 'daily', 'stops', 'events'].indexOf(activeTab));

  const renderInlineMapSubcontainer = (cardKey) => {
    const isOpen = openMapKey === cardKey;
    const isRendered = renderedMapKey === cardKey;
    return (
      <div
        onClick={(e) => e.stopPropagation()}
        role="presentation"
        style={{
          display: 'grid',
          gridTemplateRows: isOpen ? '1fr' : '0fr',
          opacity: isOpen ? 1 : 0,
          marginTop: isOpen ? 6 : 0,
          transition:
            'grid-template-rows 280ms cubic-bezier(0.22, 1, 0.36, 1), opacity 210ms ease, margin-top 280ms cubic-bezier(0.22, 1, 0.36, 1)',
        }}
      >
        <div style={{ overflow: 'hidden', minHeight: 0 }}>
          <Box
            sx={{
              position: 'relative',
              height: 'clamp(230px, 34vh, 285px)',
              borderRadius: '12px',
              overflow: 'hidden',
              border: `1px solid ${isOpen ? 'rgba(56, 189, 248, 0.45)' : hairline}`,
              transform: isOpen ? 'scale(1)' : 'scale(0.985)',
              transition: 'transform 280ms cubic-bezier(0.22, 1, 0.36, 1)',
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
                          latitude:
                            selectedTripRoute?.[0]?.latitude ?? selectedTrip.startLat,
                          longitude:
                            selectedTripRoute?.[0]?.longitude ?? selectedTrip.startLon,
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
                  onClick={(e) => {
                    e.stopPropagation();
                    toggleCardMap(cardKey, {});
                  }}
                  sx={{
                    position: 'absolute',
                    top: 8,
                    right: 8,
                    backgroundColor: 'rgba(17, 23, 34, 0.85)',
                    color: '#fff',
                    border: `1px solid ${hairline}`,
                    '&:hover': { backgroundColor: '#111722' },
                  }}
                >
                  <CloseRoundedIcon sx={{ fontSize: 16 }} />
                </IconButton>
              </>
            )}
          </Box>
        </div>
      </div>
    );
  };

  return (
    <PageLayout menu={<ReportsMenu />} breadcrumbs={['reportTitle']}>
      <Box
        sx={{
          height: '100%',
          width: '100%',
          maxWidth: '100vw',
          overflowY: 'auto',
          overflowX: 'hidden',
          overscrollBehaviorX: 'none',
          boxSizing: 'border-box',
          backgroundColor: isDark ? '#0B0F17' : '#F8FAFC',
          px: { xs: 1.5, sm: 2.5 },
          py: 1.75,
          pb: 10,
        }}
      >
        <Box
          sx={{
            width: '100%',
            maxWidth: 680,
            minWidth: 0,
            mx: 'auto',
            display: 'flex',
            flexDirection: 'column',
            gap: 1.5,
            overflowX: 'hidden',
            boxSizing: 'border-box',
            containerType: 'inline-size',
          }}
        >
          {/* ROW 1: Vehicle Selector Pills + CSV Export */}
          <Box
            sx={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 1,
              width: '100%',
              minWidth: 0,
            }}
          >
            <Box
              sx={{
                display: 'flex',
                alignItems: 'center',
                gap: 0.85,
                overflowX: 'auto',
                overflowY: 'hidden',
                touchAction: 'pan-x',
                overscrollBehaviorX: 'contain',
                py: 0.25,
                flex: '1 1 0px',
                width: 0,
                minWidth: 0,
                '&::-webkit-scrollbar': { display: 'none' },
              }}
            >
              {deviceList.map((dev) => {
                const selected = dev.id === activeDeviceId;
                const iconSrc = mapIcons[mapIconKey(dev.category)];
                return (
                  <Box
                    key={dev.id}
                    component="button"
                    type="button"
                    onClick={() => {
                      const next = new URLSearchParams(searchParams);
                      next.set('deviceId', String(dev.id));
                      setSearchParams(next, { replace: true });
                    }}
                    sx={{
                      appearance: 'none',
                      cursor: 'pointer',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 0.8,
                      height: 32,
                      px: 1.4,
                      borderRadius: 999,
                      border: selected ? '1.5px solid #38BDF8' : `1px solid ${hairline}`,
                      backgroundColor: selected ? 'rgba(56, 189, 248, 0.15)' : surfaceBg,
                      color: selected ? '#38BDF8' : 'text.primary',
                      fontFamily: 'inherit',
                      fontSize: '0.78rem',
                      fontWeight: selected ? 800 : 600,
                      whiteSpace: 'nowrap',
                      flexShrink: 0,
                      transition:
                        'transform 160ms cubic-bezier(0.22, 1, 0.36, 1), background-color 150ms ease, border-color 150ms ease, color 150ms ease',
                      '&:active': {
                        transform: 'scale(0.95)',
                      },
                    }}
                  >
                    <img
                      src={iconSrc}
                      alt=""
                      style={{
                        width: 15,
                        height: 15,
                        filter: isDark ? 'brightness(0) invert(1)' : 'none',
                        opacity: selected ? 1 : 0.7,
                      }}
                    />
                    <span>{dev.name}</span>
                  </Box>
                );
              })}
            </Box>

            <Tooltip title="Export current view to CSV">
              <IconButton
                size="small"
                onClick={handleExportCsv}
                sx={{
                  width: 32,
                  height: 32,
                  border: `1px solid ${hairline}`,
                  backgroundColor: surfaceBg,
                  flexShrink: 0,
                }}
              >
                <FileDownloadOutlinedIcon sx={{ fontSize: 17 }} />
              </IconButton>
            </Tooltip>
          </Box>

          {/* ROW 2: 1-Tap Period Pills + Date Stepper (Auto-Loads!) */}
          <Box
            sx={{
              display: 'flex',
              flexDirection: 'column',
              gap: 1,
              width: '100%',
              minWidth: 0,
            }}
          >
            <Box
              sx={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 0.75,
                flexWrap: 'wrap',
                width: '100%',
                minWidth: 0,
              }}
            >
              <Box
                sx={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 0.65,
                  overflowX: 'auto',
                  overflowY: 'hidden',
                  touchAction: 'pan-x',
                  overscrollBehaviorX: 'contain',
                  maxWidth: '100%',
                  minWidth: 0,
                  '&::-webkit-scrollbar': { display: 'none' },
                }}
              >
                {[
                  { id: 'today', label: 'Today' },
                  { id: 'yesterday', label: 'Yesterday' },
                  { id: '7d', label: '7 Days' },
                  { id: 'month', label: 'Month' },
                  { id: 'custom', label: 'Custom' },
                ].map((p) => {
                  const active = period === p.id;
                  return (
                    <Box
                      key={p.id}
                      component="button"
                      type="button"
                      onClick={() => {
                        setPeriod(p.id);
                        setStepOffset(0);
                      }}
                      sx={{
                        appearance: 'none',
                        cursor: 'pointer',
                        height: 29,
                        px: 1.35,
                        borderRadius: 999,
                        border: active ? 'none' : `1px solid ${hairline}`,
                        backgroundColor: active ? '#38BDF8' : surfaceBg,
                        color: active ? '#0B111E' : 'text.secondary',
                        fontFamily: 'inherit',
                        fontSize: '0.73rem',
                        fontWeight: active ? 800 : 600,
                        whiteSpace: 'nowrap',
                        transition:
                          'transform 160ms cubic-bezier(0.22, 1, 0.36, 1), background-color 150ms ease, border-color 150ms ease, color 150ms ease',
                        '&:active': {
                          transform: 'scale(0.95)',
                        },
                      }}
                    >
                      {p.label}
                    </Box>
                  );
                })}
              </Box>

              {/* Stepper Arrows + Active Date Label */}
              {period !== 'custom' && (
                <Box
                  sx={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 0.25,
                    height: 29,
                    px: 0.5,
                    borderRadius: 999,
                    border: `1px solid ${hairline}`,
                    backgroundColor: surfaceBg,
                  }}
                >
                  <IconButton
                    size="small"
                    aria-label="Previous period"
                    onClick={() => setStepOffset((s) => s - 1)}
                    sx={{ p: 0.25 }}
                  >
                    <ChevronLeftRoundedIcon sx={{ fontSize: 17 }} />
                  </IconButton>
                  <Typography
                    variant="caption"
                    sx={{
                      fontWeight: 700,
                      fontSize: '0.7rem',
                      px: 0.5,
                      fontVariantNumeric: 'tabular-nums',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {bounds.label}
                  </Typography>
                  <IconButton
                    size="small"
                    aria-label="Next period"
                    disabled={stepOffset >= 0}
                    onClick={() => setStepOffset((s) => Math.min(0, s + 1))}
                    sx={{ p: 0.25 }}
                  >
                    <ChevronRightRoundedIcon sx={{ fontSize: 17 }} />
                  </IconButton>
                </Box>
              )}
            </Box>

            {/* Smoothly Animated Custom Date Picker Sub-container */}
            <div
              style={{
                display: 'grid',
                gridTemplateRows: period === 'custom' ? '1fr' : '0fr',
                opacity: period === 'custom' ? 1 : 0,
                transition:
                  'grid-template-rows 250ms cubic-bezier(0.22, 1, 0.36, 1), opacity 190ms ease',
              }}
            >
              <div style={{ overflow: 'hidden', minHeight: 0 }}>
                <Box
                  sx={{
                    display: 'grid',
                    gridTemplateColumns: '1fr 1fr',
                    gap: 1,
                    p: 1.25,
                    mt: 0.25,
                    borderRadius: 3,
                    backgroundColor: surfaceBg,
                    border: `1px solid ${hairline}`,
                  }}
                >
                  <TextField
                    label="From Date"
                    type="date"
                    size="small"
                    value={customFrom}
                    onChange={(e) => setCustomFrom(e.target.value)}
                    InputLabelProps={{ shrink: true }}
                  />
                  <TextField
                    label="To Date"
                    type="date"
                    size="small"
                    value={customTo}
                    onChange={(e) => setCustomTo(e.target.value)}
                    InputLabelProps={{ shrink: true }}
                  />
                </Box>
              </div>
            </div>
          </Box>

          {/* ROW 3: Period Summary Instrument Well (4 Core Metrics at a Glance) */}
          <Box
            data-testid="reports-summary-well"
            sx={{
              display: 'grid',
              gridTemplateColumns: { xs: 'repeat(2, 1fr)', sm: 'repeat(4, 1fr)' },
              borderRadius: '16px',
              backgroundColor: wellBg,
              border: `1px solid ${hairline}`,
              overflow: 'hidden',
            }}
          >
            <Box
              sx={{
                p: '10px 13px',
                borderRight: `1px solid ${hairline}`,
                borderBottom: { xs: `1px solid ${hairline}`, sm: 'none' },
              }}
            >
              <Typography sx={{ fontSize: '0.66rem', fontWeight: 600, color: 'text.secondary' }}>
                Distance
              </Typography>
              <Typography
                sx={{
                  fontFamily: '"Plus Jakarta Sans", "Inter", sans-serif',
                  fontSize: '1.15rem',
                  fontWeight: 800,
                  fontVariantNumeric: 'tabular-nums',
                  lineHeight: 1.15,
                  mt: 0.2,
                }}
              >
                {summaryStats.totalDistStr}
                <Box
                  component="span"
                  sx={{ fontSize: '0.72rem', fontWeight: 600, color: 'text.secondary', ml: 0.4 }}
                >
                  {distUnitStr}
                </Box>
              </Typography>
              <Typography
                sx={{
                  fontSize: '0.64rem',
                  color: 'text.secondary',
                  opacity: 0.85,
                  mt: 0.5,
                  fontVariantNumeric: 'tabular-nums',
                }}
              >
                {summaryStats.perDayStr}
              </Typography>
            </Box>

            <Box
              sx={{
                p: '10px 13px',
                borderRight: { xs: 'none', sm: `1px solid ${hairline}` },
                borderBottom: { xs: `1px solid ${hairline}`, sm: 'none' },
              }}
            >
              <Typography sx={{ fontSize: '0.66rem', fontWeight: 600, color: 'text.secondary' }}>
                Drive Time
              </Typography>
              <Typography
                sx={{
                  fontFamily: '"Plus Jakarta Sans", "Inter", sans-serif',
                  fontSize: '1.15rem',
                  fontWeight: 800,
                  fontVariantNumeric: 'tabular-nums',
                  lineHeight: 1.15,
                  mt: 0.2,
                }}
              >
                {summaryStats.driveTimeStr}
              </Typography>
              <Typography
                sx={{
                  fontSize: '0.64rem',
                  color: 'text.secondary',
                  opacity: 0.85,
                  mt: 0.5,
                  fontVariantNumeric: 'tabular-nums',
                }}
              >
                {summaryStats.tripCount} {summaryStats.tripCount === 1 ? 'trip' : 'trips'}
              </Typography>
            </Box>

            <Box
              sx={{
                p: '10px 13px',
                borderRight: `1px solid ${hairline}`,
              }}
            >
              <Typography sx={{ fontSize: '0.66rem', fontWeight: 600, color: 'text.secondary' }}>
                Top Speed
              </Typography>
              <Typography
                sx={{
                  fontFamily: '"Plus Jakarta Sans", "Inter", sans-serif',
                  fontSize: '1.15rem',
                  fontWeight: 800,
                  fontVariantNumeric: 'tabular-nums',
                  lineHeight: 1.15,
                  color: '#38BDF8',
                  mt: 0.2,
                }}
              >
                {summaryStats.maxSpeedStr}
                <Box
                  component="span"
                  sx={{ fontSize: '0.72rem', fontWeight: 600, color: 'text.secondary', ml: 0.4 }}
                >
                  {spdUnitStr}
                </Box>
              </Typography>
              <Typography
                sx={{
                  fontSize: '0.64rem',
                  color: 'text.secondary',
                  opacity: 0.85,
                  mt: 0.5,
                  fontVariantNumeric: 'tabular-nums',
                }}
              >
                {summaryStats.avgSpeedStr}
              </Typography>
            </Box>

            <Box sx={{ p: '10px 13px' }}>
              <Typography sx={{ fontSize: '0.66rem', fontWeight: 600, color: 'text.secondary' }}>
                Parked Stops
              </Typography>
              <Typography
                sx={{
                  fontFamily: '"Plus Jakarta Sans", "Inter", sans-serif',
                  fontSize: '1.15rem',
                  fontWeight: 800,
                  fontVariantNumeric: 'tabular-nums',
                  lineHeight: 1.15,
                  mt: 0.2,
                }}
              >
                {summaryStats.stopCount}
                <Box
                  component="span"
                  sx={{ fontSize: '0.72rem', fontWeight: 600, color: 'text.secondary', ml: 0.4 }}
                >
                  {summaryStats.stopCount === 1 ? 'stop' : 'stops'}
                </Box>
              </Typography>
              <Typography
                sx={{
                  fontSize: '0.64rem',
                  color: 'text.secondary',
                  opacity: 0.85,
                  mt: 0.5,
                  fontVariantNumeric: 'tabular-nums',
                }}
              >
                {summaryStats.longestStopStr}
              </Typography>
            </Box>
          </Box>

          {/* ROW 4: 4 On-Screen Segmented Tabs with Sliding Active Indicator Pill */}
          <Box
            role="tablist"
            sx={{
              position: 'relative',
              display: 'grid',
              gridTemplateColumns: 'repeat(4, minmax(0, 1fr))',
              p: '4px',
              borderRadius: '12px',
              backgroundColor: surfaceBg,
              border: `1px solid ${hairline}`,
              overflow: 'hidden',
            }}
          >
            {/* Sliding Active Pill Indicator */}
            <Box
              aria-hidden="true"
              sx={{
                position: 'absolute',
                top: 4,
                bottom: 4,
                left: 4,
                width: 'calc((100% - 8px) / 4)',
                borderRadius: '9px',
                backgroundColor: 'rgba(56, 189, 248, 0.16)',
                border: '1px solid rgba(56, 189, 248, 0.45)',
                transform: `translateX(${tabIndex * 100}%)`,
                transition: 'transform 260ms cubic-bezier(0.22, 1, 0.36, 1)',
                pointerEvents: 'none',
              }}
            />
            {[
              { id: 'trips', label: `Trips (${trips.length})` },
              { id: 'daily', label: 'Daily & Chart' },
              { id: 'stops', label: `Stops (${stops.length})` },
              { id: 'events', label: `Events (${unifiedEvents.length})` },
            ].map((tab) => {
              const active = activeTab === tab.id;
              return (
                <Box
                  key={tab.id}
                  component="button"
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => {
                    setOpenMapKey(null);
                    setActiveTab(tab.id);
                    const next = new URLSearchParams(searchParams);
                    next.set('tab', tab.id);
                    setSearchParams(next, { replace: true });
                  }}
                  sx={{
                    position: 'relative',
                    zIndex: 1,
                    appearance: 'none',
                    cursor: 'pointer',
                    height: 32,
                    px: 0.75,
                    borderRadius: '9px',
                    border: 'none',
                    backgroundColor: 'transparent',
                    color: active ? '#38BDF8' : 'text.secondary',
                    fontFamily: 'inherit',
                    fontSize: 'clamp(0.66rem, 2.7cqi, 0.76rem)',
                    fontWeight: active ? 800 : 600,
                    whiteSpace: 'nowrap',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    transition:
                      'color 160ms ease, transform 150ms cubic-bezier(0.22, 1, 0.36, 1)',
                    '&:active': {
                      transform: 'scale(0.95)',
                    },
                  }}
                >
                  {tab.label}
                </Box>
              );
            })}
          </Box>
          {loading && (
            <Box sx={{ display: 'flex', justifyContent: 'center', py: 4 }}>
              <CircularProgress size={26} />
            </Box>
          )}

          {/* ================= TAB 1: TRIPS ================= */}
          {!loading && activeTab === 'trips' && (
            <Box
              sx={{
                display: 'flex',
                flexDirection: 'column',
                gap: 1.1,
                width: '100%',
                minWidth: 0,
                animation: 'sectionReveal 220ms cubic-bezier(0.22, 1, 0.36, 1) both',
              }}
            >
              {trips.length === 0 ? (
                <Box
                  sx={{
                    p: 3.5,
                    borderRadius: '16px',
                    backgroundColor: surfaceBg,
                    border: `1px solid ${hairline}`,
                    textAlign: 'center',
                  }}
                >
                  <Typography sx={{ fontWeight: 700, fontSize: '0.9rem' }}>
                    No trips recorded in this period
                  </Typography>
                  <Typography sx={{ fontSize: '0.76rem', color: 'text.secondary', mt: 0.5 }}>
                    Try selecting 7 Days or Month above to view recent journeys.
                  </Typography>
                </Box>
              ) : (
                trips.map((trip, idx) => {
                  const cardKey = `trip-${trip.startTime}-${idx}`;
                  const isSel = openMapKey === cardKey;
                  const distKm = distanceFromMeters(trip.distance || 0, distanceUnit).toFixed(1);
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
                        borderRadius: '15px',
                        backgroundColor: surfaceBg,
                        border: isSel
                          ? '1.5px solid #38BDF8'
                          : `1px solid ${hairline}`,
                        cursor: 'pointer',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 0.9,
                        transition:
                          'transform 170ms cubic-bezier(0.22, 1, 0.36, 1), border-color 180ms ease, box-shadow 180ms ease',
                        '&:active': {
                          transform: 'scale(0.988)',
                        },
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
                            fontSize: '0.84rem',
                            fontVariantNumeric: 'tabular-nums',
                          }}
                        >
                          {formatDateTimeShort(trip.startTime)} → {formatTimeOnly(trip.endTime)}
                        </Typography>
                        <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.6 }}>
                          <Box
                            sx={{
                              px: 1.1,
                              py: 0.25,
                              borderRadius: 999,
                              backgroundColor: 'rgba(56, 189, 248, 0.15)',
                              border: '1px solid rgba(56, 189, 248, 0.4)',
                              color: '#38BDF8',
                              fontWeight: 800,
                              fontSize: '0.72rem',
                              fontVariantNumeric: 'tabular-nums',
                              flexShrink: 0,
                            }}
                          >
                            {distKm} {distUnitStr}
                          </Box>
                          <KeyboardArrowDownRoundedIcon
                            sx={{
                              fontSize: 18,
                              color: isSel ? '#38BDF8' : 'text.secondary',
                              transform: isSel ? 'rotate(180deg)' : 'rotate(0deg)',
                              transition: 'transform 260ms cubic-bezier(0.22, 1, 0.36, 1)',
                            }}
                          />
                        </Box>
                      </Box>

                      {/* Start -> End Route Timeline */}
                      <Box sx={{ display: 'flex', flexDirection: 'column', gap: 0.65, pl: 0.25 }}>
                        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, minWidth: 0 }}>
                          <Box
                            sx={{
                              width: 7,
                              height: 7,
                              borderRadius: '50%',
                              backgroundColor: '#34D399',
                              flexShrink: 0,
                            }}
                          />
                          <Typography
                            sx={{
                              fontSize: '0.77rem',
                              fontWeight: 600,
                              overflow: 'hidden',
                              textOverflow: 'ellipsis',
                              whiteSpace: 'nowrap',
                            }}
                          >
                            <AddressValue
                              latitude={startLat}
                              longitude={startLon}
                              originalAddress={startAddr}
                            />
                          </Typography>
                        </Box>
                        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, minWidth: 0 }}>
                          <Box
                            sx={{
                              width: 7,
                              height: 7,
                              borderRadius: '50%',
                              backgroundColor: '#FB7185',
                              flexShrink: 0,
                            }}
                          />
                          <Typography
                            sx={{
                              fontSize: '0.77rem',
                              fontWeight: 600,
                              overflow: 'hidden',
                              textOverflow: 'ellipsis',
                              whiteSpace: 'nowrap',
                            }}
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
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          pt: 0.75,
                          borderTop: `1px solid ${hairline}`,
                          gap: 1,
                        }}
                      >
                        <Typography
                          sx={{
                            fontSize: '0.7rem',
                            fontWeight: 600,
                            color: 'text.secondary',
                            fontVariantNumeric: 'tabular-nums',
                          }}
                        >
                          {formatDurationMs(trip.duration)} drive · Avg {avgSpd} {spdUnitStr} · Top{' '}
                          {maxSpd} {spdUnitStr}
                        </Typography>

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
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: 0.4,
                            height: 25,
                            px: 1.1,
                            borderRadius: 999,
                            border: 'none',
                            backgroundColor: '#38BDF8',
                            color: '#0B111E',
                            fontFamily: 'inherit',
                            fontSize: '0.69rem',
                            fontWeight: 800,
                            flexShrink: 0,
                            transition:
                              'transform 160ms cubic-bezier(0.22, 1, 0.36, 1), filter 150ms ease',
                            '&:hover': { filter: 'brightness(1.08)' },
                            '&:active': { transform: 'scale(0.94)' },
                          }}
                        >
                          <PlayArrowRoundedIcon sx={{ fontSize: 14 }} />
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
          {!loading && activeTab === 'daily' && (
            <Box
              sx={{
                display: 'flex',
                flexDirection: 'column',
                gap: 1.25,
                width: '100%',
                minWidth: 0,
                animation: 'sectionReveal 220ms cubic-bezier(0.22, 1, 0.36, 1) both',
              }}
            >
              {dailyRows.length > 0 && (
                <Box
                  sx={{
                    p: 1.75,
                    borderRadius: '15px',
                    backgroundColor: surfaceBg,
                    border: `1px solid ${hairline}`,
                  }}
                >
                  <Typography
                    sx={{ fontSize: '0.74rem', fontWeight: 700, color: 'text.secondary', mb: 1.5 }}
                  >
                    Daily Distance ({distUnitStr})
                  </Typography>
                  <Box
                    sx={{
                      display: 'grid',
                      gridTemplateColumns: `repeat(${Math.min(14, dailyRows.length)}, minmax(0, 1fr))`,
                      alignItems: 'end',
                      gap: 0.75,
                      height: 108,
                      pt: 2,
                    }}
                  >
                    {[...dailyRows]
                      .slice(0, 14)
                      .reverse()
                      .map((row, i, arr) => {
                        const val = distanceFromMeters(row.distance || 0, distanceUnit);
                        const maxVal = Math.max(
                          1,
                          ...arr.map((r) => distanceFromMeters(r.distance || 0, distanceUnit)),
                        );
                        const pct = Math.max(8, Math.round((val / maxVal) * 100));
                        const isToday = dayjs(row.startTime).isSame(dayjs(), 'day');
                        return (
                          <Box
                            key={row.startTime || i}
                            sx={{
                              display: 'flex',
                              flexDirection: 'column',
                              alignItems: 'center',
                              justifyContent: 'flex-end',
                              height: '100%',
                              gap: 0.4,
                            }}
                          >
                            <Typography
                              sx={{
                                fontSize: '0.62rem',
                                fontWeight: 700,
                                color: isToday ? '#34D399' : 'text.secondary',
                                fontVariantNumeric: 'tabular-nums',
                              }}
                            >
                              {val >= 10 ? Math.round(val) : val.toFixed(1)}
                            </Typography>
                            <Box
                              sx={{
                                width: '100%',
                                maxWidth: 28,
                                height: `${pct}%`,
                                borderRadius: '6px',
                                backgroundColor: isToday ? '#34D399' : '#38BDF8',
                                opacity: isToday ? 0.95 : 0.72,
                                transformOrigin: 'bottom',
                                animation: 'barGrowUp 380ms cubic-bezier(0.22, 1, 0.36, 1) both',
                              }}
                            />
                            <Typography
                              sx={{
                                fontSize: '0.62rem',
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
                    borderRadius: '15px',
                    backgroundColor: surfaceBg,
                    border: `1px solid ${hairline}`,
                  }}
                >
                  <Box
                    sx={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      mb: 1,
                    }}
                  >
                    <Typography sx={{ fontSize: '0.76rem', fontWeight: 700 }}>
                      Speed &amp; Car Battery Voltage Curve
                    </Typography>
                    <Typography sx={{ fontSize: '0.68rem', color: 'text.secondary' }}>
                      {routePositions.length} fixes
                    </Typography>
                  </Box>

                  <svg
                    viewBox="0 0 340 82"
                    style={{ width: '100%', height: 92, overflow: 'visible' }}
                  >
                    <line
                      x1="0"
                      y1="74"
                      x2="340"
                      y2="74"
                      stroke={hairline}
                      strokeWidth="1"
                    />
                    <polyline
                      fill="none"
                      stroke="#38BDF8"
                      strokeWidth="2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      points={telemetryChartData.speedPoints}
                    />
                    {telemetryChartData.voltPoints && (
                      <polyline
                        fill="none"
                        stroke="#34D399"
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
                    <Typography sx={{ fontSize: '0.68rem', fontWeight: 700, color: '#38BDF8' }}>
                      ── Speed (peak {telemetryChartData.maxSpd} {spdUnitStr})
                    </Typography>
                    {telemetryChartData.minVolt && (
                      <Typography sx={{ fontSize: '0.68rem', fontWeight: 700, color: '#34D399' }}>
                        - - Battery ({telemetryChartData.minVolt}V – {telemetryChartData.maxVolt}V)
                      </Typography>
                    )}
                  </Box>
                </Box>
              )}

              {/* Day-by-Day Breakdown Cards */}
              {dailyRows.length === 0 ? (
                <Box
                  sx={{
                    p: 3.5,
                    borderRadius: '16px',
                    backgroundColor: surfaceBg,
                    border: `1px solid ${hairline}`,
                    textAlign: 'center',
                  }}
                >
                  <Typography sx={{ fontWeight: 700, fontSize: '0.9rem' }}>
                    No daily summary rows for this period
                  </Typography>
                </Box>
              ) : (
                dailyRows.map((row, idx) => {
                  const distVal = distanceFromMeters(row.distance || 0, distanceUnit).toFixed(1);
                  const maxSpd = Math.round(speedFromKnots(row.maxSpeed || 0, speedUnit));
                  const avgSpd = Math.round(speedFromKnots(row.averageSpeed || 0, speedUnit));
                  const isToday = dayjs(row.startTime).isSame(dayjs(), 'day');
                  return (
                    <Box
                      key={`${row.startTime}-${idx}`}
                      sx={{
                        p: '11px 14px',
                        borderRadius: '14px',
                        backgroundColor: surfaceBg,
                        border: `1px solid ${hairline}`,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 1,
                      }}
                    >
                      <Box>
                        <Typography sx={{ fontWeight: 800, fontSize: '0.84rem' }}>
                          {isToday
                            ? `Today · ${dayjs(row.startTime).format('MMM D')}`
                            : dayjs(row.startTime).format('ddd · MMM D, YYYY')}
                        </Typography>
                        <Typography
                          sx={{
                            fontSize: '0.7rem',
                            color: 'text.secondary',
                            mt: 0.35,
                            fontVariantNumeric: 'tabular-nums',
                          }}
                        >
                          {formatDurationMs(row.engineHours)} drive time · Top {maxSpd}{' '}
                          {spdUnitStr} · Avg {avgSpd} {spdUnitStr}
                        </Typography>
                      </Box>
                      <Typography
                        sx={{
                          fontFamily: '"Plus Jakarta Sans", "Inter", sans-serif',
                          fontWeight: 800,
                          fontSize: '1.08rem',
                          color: isToday ? '#34D399' : 'text.primary',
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
          {!loading && activeTab === 'stops' && (
            <Box
              sx={{
                display: 'flex',
                flexDirection: 'column',
                gap: 1,
                width: '100%',
                minWidth: 0,
                animation: 'sectionReveal 220ms cubic-bezier(0.22, 1, 0.36, 1) both',
              }}
            >
              {stops.length === 0 ? (
                <Box
                  sx={{
                    p: 3.5,
                    borderRadius: '16px',
                    backgroundColor: surfaceBg,
                    border: `1px solid ${hairline}`,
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
                        borderRadius: '14px',
                        backgroundColor: surfaceBg,
                        border: isSel ? '1.5px solid #38BDF8' : `1px solid ${hairline}`,
                        cursor: 'pointer',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 0.75,
                        transition:
                          'transform 170ms cubic-bezier(0.22, 1, 0.36, 1), border-color 180ms ease',
                        '&:active': {
                          transform: 'scale(0.988)',
                        },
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
                          }}
                        >
                          {formatDateTimeShort(stop.startTime)} → {formatTimeOnly(stop.endTime)}
                        </Typography>
                        <Box
                          sx={{
                            px: 1.05,
                            py: 0.22,
                            borderRadius: 999,
                            backgroundColor: 'rgba(56, 189, 248, 0.14)',
                            border: '1px solid rgba(56, 189, 248, 0.38)',
                            color: '#38BDF8',
                            fontWeight: 700,
                            fontSize: '0.69rem',
                            fontVariantNumeric: 'tabular-nums',
                          }}
                        >
                          Parked {formatDurationMs(stop.duration)}
                        </Box>
                      </Box>

                      <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75, minWidth: 0 }}>
                        <PlaceRoundedIcon sx={{ fontSize: 16, color: '#38BDF8', flexShrink: 0 }} />
                        <Typography
                          sx={{
                            fontSize: '0.78rem',
                            fontWeight: 600,
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            whiteSpace: 'nowrap',
                          }}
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
          {!loading && activeTab === 'events' && (
            <Box
              sx={{
                display: 'flex',
                flexDirection: 'column',
                gap: 1.1,
                width: '100%',
                minWidth: 0,
                animation: 'sectionReveal 220ms cubic-bezier(0.22, 1, 0.36, 1) both',
              }}
            >
              <Box
                sx={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 0.75,
                  flexWrap: 'nowrap',
                  width: '100%',
                  maxWidth: '100%',
                  minWidth: 0,
                  overflow: 'hidden',
                }}
              >
                <Box
                  sx={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 0.6,
                    overflowX: 'auto',
                    overflowY: 'hidden',
                    touchAction: 'pan-x',
                    overscrollBehaviorX: 'contain',
                    flex: '1 1 0px',
                    width: 0,
                    minWidth: 0,
                    '&::-webkit-scrollbar': { display: 'none' },
                  }}
                >
                  {[
                    { id: 'all', label: `All (${eventCounts.all})` },
                    { id: 'commands', label: `Commands (${eventCounts.commands})` },
                    { id: 'alarms', label: `Alarms (${eventCounts.alarms})` },
                    { id: 'ignition', label: `Ignition (${eventCounts.ignition})` },
                    { id: 'geofences', label: `Geofences (${eventCounts.geofences})` },
                  ].map((f) => {
                    const active = eventFilter === f.id;
                    return (
                      <Box
                        key={f.id}
                        component="button"
                        type="button"
                        onClick={() => setEventFilter(f.id)}
                        sx={{
                          appearance: 'none',
                          cursor: 'pointer',
                          height: 26,
                          px: 1.15,
                          borderRadius: 999,
                          border: active ? '1px solid #38BDF8' : `1px solid ${hairline}`,
                          backgroundColor: active ? 'rgba(56, 189, 248, 0.15)' : surfaceBg,
                          color: active ? '#38BDF8' : 'text.secondary',
                          fontFamily: 'inherit',
                          fontSize: '0.69rem',
                          fontWeight: active ? 800 : 600,
                          whiteSpace: 'nowrap',
                          transition:
                            'transform 160ms cubic-bezier(0.22, 1, 0.36, 1), background-color 150ms ease, border-color 150ms ease',
                          '&:active': { transform: 'scale(0.94)' },
                        }}
                      >
                        {f.label}
                      </Box>
                    );
                  })}
                </Box>

                <Box
                  component="button"
                  type="button"
                  onClick={() => setCommandOpen((v) => !v)}
                  sx={{
                    appearance: 'none',
                    cursor: 'pointer',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 0.4,
                    height: 27,
                    px: 1.2,
                    borderRadius: 999,
                    border: 'none',
                    backgroundColor: '#38BDF8',
                    color: '#0B111E',
                    fontFamily: 'inherit',
                    fontSize: '0.7rem',
                    fontWeight: 800,
                    flexShrink: 0,
                    transition:
                      'transform 160ms cubic-bezier(0.22, 1, 0.36, 1), filter 150ms ease',
                    '&:active': { transform: 'scale(0.94)' },
                  }}
                >
                  <AddRoundedIcon
                    sx={{
                      fontSize: 15,
                      transform: commandOpen ? 'rotate(45deg)' : 'rotate(0deg)',
                      transition: 'transform 220ms cubic-bezier(0.22, 1, 0.36, 1)',
                    }}
                  />
                  <span>Command</span>
                </Box>
              </Box>

              {/* Smoothly Animated Inline Send Command Console Sub-container */}
              <div
                style={{
                  display: 'grid',
                  gridTemplateRows: commandOpen ? '1fr' : '0fr',
                  opacity: commandOpen ? 1 : 0,
                  transform: commandOpen ? 'translateY(0)' : 'translateY(-4px)',
                  transition:
                    'grid-template-rows 250ms cubic-bezier(0.22, 1, 0.36, 1), opacity 190ms ease, transform 250ms cubic-bezier(0.22, 1, 0.36, 1)',
                }}
              >
                <div style={{ overflow: 'hidden', minHeight: 0 }}>
                  <Box
                    sx={{
                      p: 1.5,
                      borderRadius: '15px',
                      backgroundColor: surfaceBg,
                      border: '1.5px solid rgba(56, 189, 248, 0.5)',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 1.1,
                    }}
                  >
                    <Box
                      sx={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                      }}
                    >
                      <Typography sx={{ fontWeight: 800, fontSize: '0.82rem' }}>
                        Send Command to {devices[activeDeviceId]?.name || 'Vehicle'}
                      </Typography>
                      <IconButton size="small" onClick={() => setCommandOpen(false)}>
                        <CloseRoundedIcon sx={{ fontSize: 16 }} />
                      </IconButton>
                    </Box>

                    <Box sx={{ display: 'flex', gap: 0.75, flexWrap: 'wrap' }}>
                      {[
                        { id: 'engineStop', label: 'Cut Fuel (S20,0)', color: '#FB7185' },
                        { id: 'engineResume', label: 'Restore Fuel (S20,1)', color: '#34D399' },
                        { id: 'positionSingle', label: 'Request Position', color: '#38BDF8' },
                        { id: 'custom', label: 'Custom GPRS/SMS', color: '#38BDF8' },
                      ].map((preset) => {
                        const sel = commandPreset === preset.id;
                        return (
                          <Box
                            key={preset.id}
                            component="button"
                            type="button"
                            onClick={() => setCommandPreset(preset.id)}
                            sx={{
                              appearance: 'none',
                              cursor: 'pointer',
                              height: 28,
                              px: 1.2,
                              borderRadius: 999,
                              border: sel
                                ? `1.5px solid ${preset.color}`
                                : `1px solid ${hairline}`,
                              backgroundColor: sel ? `${preset.color}22` : 'transparent',
                              color: sel ? preset.color : 'text.primary',
                              fontFamily: 'inherit',
                              fontSize: '0.72rem',
                              fontWeight: sel ? 800 : 600,
                              transition:
                                'transform 150ms cubic-bezier(0.22, 1, 0.36, 1), background-color 150ms ease, border-color 150ms ease',
                              '&:active': { transform: 'scale(0.95)' },
                            }}
                          >
                            {preset.label}
                          </Box>
                        );
                      })}
                    </Box>

                    <div
                      style={{
                        display: 'grid',
                        gridTemplateRows: commandPreset === 'custom' ? '1fr' : '0fr',
                        opacity: commandPreset === 'custom' ? 1 : 0,
                        transition:
                          'grid-template-rows 220ms cubic-bezier(0.22, 1, 0.36, 1), opacity 170ms ease',
                      }}
                    >
                      <div style={{ overflow: 'hidden', minHeight: 0 }}>
                        <TextField
                          size="small"
                          placeholder="Enter raw command (e.g. RCONF# or CXZT#)"
                          value={customCmdText}
                          onChange={(e) => setCustomCmdText(e.target.value)}
                          fullWidth
                          sx={{ mt: 0.25 }}
                        />
                      </div>
                    </div>

                    <Box sx={{ display: 'flex', justifyContent: 'flex-end' }}>
                      <Box
                        component="button"
                        type="button"
                        disabled={
                          sendingCmd || (commandPreset === 'custom' && !customCmdText.trim())
                        }
                        onClick={handleSendQuickCommand}
                        sx={{
                          appearance: 'none',
                          cursor: 'pointer',
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 0.6,
                          height: 32,
                          px: 1.75,
                          borderRadius: 999,
                          border: 'none',
                          backgroundColor: '#38BDF8',
                          color: '#0B111E',
                          fontFamily: 'inherit',
                          fontSize: '0.75rem',
                          fontWeight: 800,
                          transition:
                            'transform 160ms cubic-bezier(0.22, 1, 0.36, 1), opacity 150ms ease',
                          '&:active': { transform: 'scale(0.95)' },
                          '&:disabled': { opacity: 0.45, cursor: 'default' },
                        }}
                      >
                        <SendRoundedIcon sx={{ fontSize: 14 }} />
                        <span>{sendingCmd ? 'Sending...' : 'Dispatch Command'}</span>
                      </Box>
                    </Box>
                  </Box>
                </div>
              </div>

              {/* Events & Command Audit Cards */}
              {filteredEvents.length === 0 ? (
                <Box
                  sx={{
                    p: 3.5,
                    borderRadius: '16px',
                    backgroundColor: surfaceBg,
                    border: `1px solid ${hairline}`,
                    textAlign: 'center',
                  }}
                >
                  <Typography sx={{ fontWeight: 700, fontSize: '0.9rem' }}>
                    No events or commands in this window
                  </Typography>
                  <Typography sx={{ fontSize: '0.76rem', color: 'text.secondary', mt: 0.5 }}>
                    Commands sent to the tracker, tracker replies, alarms, and ignition events will
                    appear here with full location &amp; telemetry context.
                  </Typography>
                </Box>
              ) : (
                filteredEvents.map((ev) => {
                  const accent = toneColor(ev.tone);
                  const hasCoords = ev.latitude != null && ev.longitude != null;
                  const spdVal =
                    ev.speed != null
                      ? `${speedFromKnots(ev.speed, speedUnit).toFixed(1)} ${spdUnitStr}`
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
                        borderRadius: '15px',
                        backgroundColor: surfaceBg,
                        border: isSel ? '1.5px solid #38BDF8' : `1px solid ${hairline}`,
                        cursor: hasCoords ? 'pointer' : 'default',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 0.85,
                        transition:
                          'transform 170ms cubic-bezier(0.22, 1, 0.36, 1), border-color 180ms ease',
                        '&:active': hasCoords ? { transform: 'scale(0.988)' } : undefined,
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
                        <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.9, minWidth: 0 }}>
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
                              overflow: 'hidden',
                              textOverflow: 'ellipsis',
                              whiteSpace: 'nowrap',
                            }}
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
                            p: '8px 11px',
                            borderRadius: '10px',
                            backgroundColor: wellBg,
                            border: `1px solid ${hairline}`,
                            display: 'flex',
                            flexDirection: 'column',
                            gap: 0.45,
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
                              <Box
                                component="span"
                                sx={{ fontWeight: 700, color: 'text.primary' }}
                              >
                                {ev.sentCommandCode}
                              </Box>{' '}
                              · by {ev.sentBy}
                            </Typography>
                            <Box
                              sx={{
                                px: 0.85,
                                py: 0.15,
                                borderRadius: 999,
                                backgroundColor:
                                  ev.deliveryStatus === 'ACK'
                                    ? 'rgba(52, 211, 153, 0.16)'
                                    : 'rgba(56, 189, 248, 0.15)',
                                color: ev.deliveryStatus === 'ACK' ? '#34D399' : '#38BDF8',
                                fontSize: '0.62rem',
                                fontWeight: 800,
                              }}
                            >
                              {ev.deliveryStatus}
                            </Box>
                          </Box>

                          <Typography
                            sx={{
                              fontSize: '0.71rem',
                              color: ev.replyText ? '#34D399' : 'text.secondary',
                              fontWeight: ev.replyText ? 700 : 500,
                            }}
                          >
                            {ev.replyText
                              ? `Tracker Reply: ${ev.replyText}${
                                  ev.replyLatencySec ? ` (${ev.replyLatencySec}s)` : ''
                                }`
                              : 'Tracker Reply: Awaiting commandResult / status confirmation'}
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
                            sx={{ display: 'flex', alignItems: 'center', gap: 0.6, minWidth: 0 }}
                          >
                            <PlaceRoundedIcon
                              sx={{ fontSize: 15, color: '#38BDF8', flexShrink: 0 }}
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
                            >
                              {hasCoords ? (
                                <AddressValue
                                  latitude={ev.latitude}
                                  longitude={ev.longitude}
                                  originalAddress={ev.address}
                                />
                              ) : (
                                ev.address || 'Location logged'
                              )}
                            </Typography>
                          </Box>

                          {(spdVal || ev.voltage != null) && (
                            <Typography
                              sx={{
                                fontSize: '0.69rem',
                                fontWeight: 600,
                                color: 'text.secondary',
                                fontVariantNumeric: 'tabular-nums',
                                flexShrink: 0,
                              }}
                            >
                              {[
                                spdVal,
                                ev.voltage != null ? `${ev.voltage.toFixed(1)}V` : null,
                              ]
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
