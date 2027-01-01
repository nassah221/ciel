import { useCallback, useEffect, useRef, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import dayjs from 'dayjs';
import { useTheme } from '@mui/material';
import usePositionAttributes from '../../attributes/usePositionAttributes';
import { useDeviceReadonly, useRestriction } from '../../util/permissions';
import { useCatch } from '../../../reactHelper';
import { useAttributePreference } from '../../util/preferences';
import { formatAgeShort, isFuelCutPosition } from '../../util/formatter';
import { resolvePowerState } from '../../util/powerState';
import { formatDurationMs } from '../../util/duration';
import {
  distanceFromMeters,
  distanceUnitString,
  speedFromKnots,
  speedUnitString,
} from '../../util/converter';
import { distanceMeters } from '../../../map/core/mapUtil';
import useUserLocation from '../../util/useUserLocation';
import fetchOrThrow from '../../util/fetchOrThrow';
import { recordDispatchedCommand } from '../../util/commandAuditLog';
import { coalesceTripsAndStops, computeContinuousIgnitionTiming } from '../../util/reportCache';
import {
  DEFAULT_PARK_WATCH_RADIUS_M,
  armParkWatch,
  disarmParkWatch,
  findContainingSavedZones,
  findParkWatchForDevice,
  formatRadiusLabel,
  isPositionInsideGeofence,
  parseCircleArea,
} from '../../util/geofenceTypes';
import {
  getVehicleImageSrc,
  preloadVehicleImage,
  resolveVehiclePreset,
} from '../../util/vehicleModels';
import {
  dismissPendingRefuel,
  getPendingRefuels,
  restorePendingRefuel,
} from '../../util/fuelLedger';
import { registerToastAction } from '../../util/toastActions';
import { buildFuelCommand } from '../../util/trackerProfiles';
import { triggerHaptic } from '../../util/haptics';
import { devicesActions, messagesActions } from '../../../store';
import {
  formatDurationShort,
  getStartOfDayISO,
  getTodayTripsCacheKey,
  msSince,
  todayTripsCache,
} from './statusCardStyles';

export const useStatusCardData = ({ deviceId, position, t, isInteractingRef }) => {
  const theme = useTheme();
  const tok = theme.tokens;
  const darkMode = theme.palette.mode === 'dark';
  const dispatch = useDispatch();

  const deviceReadonly = useDeviceReadonly();
  const readonly = useRestriction('readonly');
  const limitCommands = useRestriction('limitCommands');
  const shareDisabled = useRestriction('disableShare');
  const user = useSelector((state) => state.session.user);
  const device = useSelector((state) => state.devices.items[deviceId]);
  const geofences = useSelector((state) => state.geofences.items);

  const vehiclePreset = resolveVehiclePreset(device, user);
  const vehicleThumbSrc = getVehicleImageSrc(vehiclePreset, darkMode);
  const vehicleLitSrc = vehiclePreset?.litSrc || null;
  const vehicleBrakeSrc = vehiclePreset?.brakeSrc || null;
  const sideOptics = vehiclePreset?.optics?.side || null;

  useEffect(() => {
    if (vehicleThumbSrc) preloadVehicleImage(vehicleThumbSrc);
    if (vehicleLitSrc) preloadVehicleImage(vehicleLitSrc);
    if (vehicleBrakeSrc) preloadVehicleImage(vehicleBrakeSrc);
  }, [vehicleThumbSrc, vehicleLitSrc, vehicleBrakeSrc]);

  const positionAttributes = usePositionAttributes(t);
  const positionItems = useAttributePreference(
    'positionItems',
    'speed,power,ignition,dailyDistance,address',
  );
  const speedUnit = useAttributePreference('speedUnit', 'kmh');
  const distanceUnit = useAttributePreference('distanceUnit', 'km');
  const userTimezone = useAttributePreference('timezone', 'Asia/Karachi');
  const { coords: userCoords } = useUserLocation();

  const [addressCopied, setAddressCopied] = useState(false);
  const addressCopyTimerRef = useRef(null);
  const [addressExpanded, setAddressExpanded] = useState(false);
  const [statusExpanded, setStatusExpanded] = useState(false);
  const [confirmFuelModal, setConfirmFuelModal] = useState(false);
  const [fuelLogPending, setFuelLogPending] = useState(null);
  const [dismissedPendingIds, setDismissedPendingIds] = useState([]);
  const [sendingFuel, setSendingFuel] = useState(false);
  const [busyParkWatch, setBusyParkWatch] = useState(false);
  const [dailySummary, setDailySummary] = useState(null);
  const [todayTrips, setTodayTrips] = useState(
    () => todayTripsCache.get(getTodayTripsCacheKey(deviceId, userTimezone)) || [],
  );
  const [todayTripsLoading, setTodayTripsLoading] = useState(
    () => !todayTripsCache.has(getTodayTripsCacheKey(deviceId, userTimezone)),
  );
  const [activityInfo, setActivityInfo] = useState(null);

  const deviceRef = useRef(device);
  deviceRef.current = device;
  const dismissPromisesRef = useRef(new Map());
  const pendingTodayTripsRef = useRef(null);

  useEffect(() => {
    setDismissedPendingIds([]);
    setStatusExpanded(false);
    setAddressExpanded(false);
    pendingTodayTripsRef.current = null;
    const cacheKey = getTodayTripsCacheKey(deviceId, userTimezone);
    setTodayTrips(todayTripsCache.get(cacheKey) || []);
    setTodayTripsLoading(!todayTripsCache.has(cacheKey));
  }, [deviceId, userTimezone]);

  useEffect(
    () => () => {
      window.clearTimeout(addressCopyTimerRef.current);
    },
    [],
  );

  const flushPendingTodayTrips = useCallback(() => {
    if (pendingTodayTripsRef.current) {
      const queuedTrips = pendingTodayTripsRef.current;
      pendingTodayTripsRef.current = null;
      setTodayTrips(queuedTrips);
      setTodayTripsLoading(false);
    }
  }, []);

  const ignitionVal = Boolean(position?.attributes?.ignition);
  const movingVal = ignitionVal || (position?.speed || 0) > 1;

  useEffect(() => {
    if (!deviceId) return undefined;
    let cancelled = false;

    const loadTelemetryHistory = async () => {
      try {
        const now = dayjs();
        const startOfDay = getStartOfDayISO(userTimezone);
        const start7d = now.subtract(7, 'day').toISOString();
        const endNow = now.toISOString();
        const headers = { Accept: 'application/json' };

        const [summaryRes, eventsRes, tripsRes] = await Promise.all([
          fetch(
            `api/reports/summary?deviceId=${deviceId}&from=${encodeURIComponent(
              startOfDay,
            )}&to=${encodeURIComponent(endNow)}`,
            { headers },
          ),
          fetch(
            `api/reports/events?deviceId=${deviceId}&from=${encodeURIComponent(
              start7d,
            )}&to=${encodeURIComponent(endNow)}`,
            { headers },
          ),
          fetch(
            `api/reports/trips?deviceId=${deviceId}&from=${encodeURIComponent(
              start7d,
            )}&to=${encodeURIComponent(endNow)}`,
            { headers },
          ).catch(() => null),
        ]);

        if (cancelled) return;

        const events = eventsRes.ok ? await eventsRes.json() : [];
        const rawTrips = tripsRes?.ok ? await tripsRes.json() : [];
        const { trips: coalescedDesc } = coalesceTripsAndStops(rawTrips, [], events);
        const lastTrip = coalescedDesc.length > 0 ? coalescedDesc[0] : null;
        const { lastIgnitionOn, lastIgnitionOff, continuousDriveStart } =
          computeContinuousIgnitionTiming(events);

        const findLastEvt = (type) => {
          for (let i = events.length - 1; i >= 0; i -= 1) {
            if (events[i].type === type) return events[i].eventTime;
          }
          return null;
        };
        const lastMovingEvt = findLastEvt('deviceMoving');
        const lastStoppedEvt = findLastEvt('deviceStopped');
        const droveToday = Boolean(
          movingVal ||
          (lastIgnitionOn && new Date(lastIgnitionOn) >= new Date(startOfDay)) ||
          (lastMovingEvt && new Date(lastMovingEvt) >= new Date(startOfDay)),
        );

        if (summaryRes.ok) {
          const sumJson = await summaryRes.json();
          const row = Array.isArray(sumJson) ? sumJson[0] : null;
          const rawDist = row?.distance || 0;
          setDailySummary(
            row
              ? {
                  distance: !droveToday ? 0 : rawDist,
                  endOdometer: row.endOdometer || 0,
                  maxSpeed: !droveToday ? 0 : row.maxSpeed || 0,
                  engineHours: !droveToday ? 0 : row.engineHours || 0,
                  droveToday,
                }
              : { distance: 0, endOdometer: 0, maxSpeed: 0, engineHours: 0, droveToday },
          );
        }

        let parkedSince = lastIgnitionOff || lastStoppedEvt;
        if (
          lastIgnitionOff &&
          (!lastIgnitionOn || new Date(lastIgnitionOff) >= new Date(lastIgnitionOn))
        ) {
          parkedSince = lastIgnitionOff;
        }
        if (!parkedSince && !lastIgnitionOn && !lastMovingEvt) {
          const stopsRes = await fetch(
            `api/reports/stops?deviceId=${deviceId}&from=${encodeURIComponent(
              now.subtract(48, 'hour').toISOString(),
            )}&to=${encodeURIComponent(endNow)}`,
            { headers },
          );
          if (stopsRes.ok) {
            const stops = await stopsRes.json();
            if (stops.length > 0) {
              parkedSince = stops[stops.length - 1].startTime;
            }
          }
        }

        if (cancelled) return;

        const engineOnSince = continuousDriveStart || lastIgnitionOn || lastMovingEvt;
        const movingSince = engineOnSince;
        const startOfDayMs = new Date(startOfDay).getTime();
        const filteredTodayTrips = coalescedDesc
          .filter((tr) => new Date(tr.endTime || tr.startTime).getTime() >= startOfDayMs)
          .reverse();
        todayTripsCache.set(getTodayTripsCacheKey(deviceId, userTimezone), filteredTodayTrips);
        if (isInteractingRef?.current) {
          pendingTodayTripsRef.current = filteredTodayTrips;
        } else {
          setTodayTrips(filteredTodayTrips);
          setTodayTripsLoading(false);
        }
        setActivityInfo({
          parkedSince,
          engineOnSince,
          movingSince,
          lastIgnitionOn,
          lastIgnitionOff,
          lastTripStart: lastTrip?.startTime || lastIgnitionOn || lastMovingEvt,
          lastTripEnd: lastTrip?.endTime || lastIgnitionOff || lastStoppedEvt,
          lastTripDistance: lastTrip?.distance || null,
          lastTripDuration: lastTrip?.duration || null,
        });
      } catch {
        // Non-fatal fallback if reports endpoint fails
        if (!cancelled) setTodayTripsLoading(false);
      }
    };

    loadTelemetryHistory();
    return () => {
      cancelled = true;
    };
  }, [deviceId, movingVal, userTimezone, isInteractingRef]);

  const pendingRefuels = getPendingRefuels(device).filter(
    (item) => !dismissedPendingIds.includes(item.id),
  );

  const containingZones = position
    ? findContainingSavedZones(geofences, position.latitude, position.longitude)
    : [];
  const currentZone = containingZones[0] || null;
  const activeParkWatch = findParkWatchForDevice(geofences, deviceId);
  const hasParkWatch = Boolean(activeParkWatch);
  const hasCurrentZone = Boolean(currentZone);
  const parkWatchCircle = activeParkWatch ? parseCircleArea(activeParkWatch.area) : null;
  const parkWatchRadiusLabel = formatRadiusLabel(
    parkWatchCircle?.radius || DEFAULT_PARK_WATCH_RADIUS_M,
  );
  const parkWatchBreached = Boolean(
    activeParkWatch &&
    position &&
    !isPositionInsideGeofence(activeParkWatch, position.latitude, position.longitude),
  );

  const handleArmParkWatch = async () => {
    if (!position || busyParkWatch) return;
    setBusyParkWatch(true);
    try {
      await armParkWatch({
        deviceId,
        latitude: position.latitude,
        longitude: position.longitude,
        existingGeofences: geofences,
        dispatch,
      });
      dispatch(
        messagesActions.push({
          message: `Park Watch active · ${formatRadiusLabel(DEFAULT_PARK_WATCH_RADIUS_M)}`,
          severity: 'success',
        }),
      );
    } catch (error) {
      dispatch(messagesActions.push({ message: error.message, severity: 'error' }));
    } finally {
      setBusyParkWatch(false);
    }
  };

  const handleDisarmParkWatch = async () => {
    if (!activeParkWatch || busyParkWatch) return;
    setBusyParkWatch(true);
    try {
      await disarmParkWatch({ geofenceId: activeParkWatch.id, dispatch });
      dispatch(messagesActions.push({ message: 'Park Watch disarmed', severity: 'info' }));
    } catch (error) {
      dispatch(messagesActions.push({ message: error.message, severity: 'error' }));
    } finally {
      setBusyParkWatch(false);
    }
  };

  const handleUndoDismissPendingRefuel = async (item) => {
    setDismissedPendingIds((prev) => prev.filter((id) => id !== item.id));
    const inflight = dismissPromisesRef.current.get(item.id);
    if (inflight) {
      await inflight.catch(() => {});
    }
    const latestDevice = deviceRef.current;
    if (!latestDevice) return;
    try {
      const restored = await restorePendingRefuel(latestDevice, item);
      dispatch(devicesActions.update([restored]));
    } catch (error) {
      dispatch(
        messagesActions.push({
          message: error?.message || 'Could not restore refuel prompt',
          severity: 'error',
        }),
      );
    }
  };

  const handleDismissPendingRefuel = (item) => {
    if (!item || !deviceRef.current) return;
    triggerHaptic('selection');
    setDismissedPendingIds((prev) => (prev.includes(item.id) ? prev : [...prev, item.id]));
    const actionId = registerToastAction(() => handleUndoDismissPendingRefuel(item));
    dispatch(
      messagesActions.push({
        message: 'Refuel prompt dismissed',
        severity: 'info',
        duration: 5000,
        actionLabel: 'Undo',
        actionId,
      }),
    );
    const promise = dismissPendingRefuel(deviceRef.current, item)
      .then((updated) => {
        dispatch(devicesActions.update([updated]));
      })
      .catch((error) => {
        setDismissedPendingIds((prev) => prev.filter((id) => id !== item.id));
        dispatch(
          messagesActions.push({
            message: error?.message || 'Could not dismiss refuel prompt',
            severity: 'error',
          }),
        );
      })
      .finally(() => {
        dismissPromisesRef.current.delete(item.id);
      });
    dismissPromisesRef.current.set(item.id, promise);
  };

  const handleAddressTap = () => {
    if (typeof window !== 'undefined' && window.getSelection?.()?.toString()) {
      return;
    }
    triggerHaptic('selection');
    setAddressExpanded((prev) => !prev);
    const hasCoords =
      position && Number.isFinite(position.latitude) && Number.isFinite(position.longitude);
    const textToCopy =
      position?.address ||
      (hasCoords ? `${position.latitude.toFixed(6)}, ${position.longitude.toFixed(6)}` : '');
    if (textToCopy && navigator.clipboard?.writeText) {
      navigator.clipboard
        .writeText(textToCopy)
        .then(() => {
          setAddressCopied(true);
          window.clearTimeout(addressCopyTimerRef.current);
          addressCopyTimerRef.current = window.setTimeout(() => setAddressCopied(false), 1200);
        })
        .catch(() =>
          dispatch(messagesActions.push({ message: 'Could not copy address', severity: 'error' })),
        );
    }
  };

  const attrs = position?.attributes || {};
  const isFuelCut = isFuelCutPosition(position);
  const ignition = Boolean(attrs.ignition);
  const recentIgnitionOffMs = msSince(activityInfo?.lastIgnitionOff);
  const recentIgnitionOnMs = msSince(activityInfo?.lastIgnitionOn);
  const withinShortAccOffGrace =
    !ignition &&
    recentIgnitionOffMs >= 0 &&
    recentIgnitionOffMs < 5 * 60 * 1000 &&
    recentIgnitionOffMs < recentIgnitionOnMs;
  const isMoving = ignition || (position?.speed || 0) > 1 || withinShortAccOffGrace;

  const powerState = resolvePowerState(position);
  const { voltage, backupPct: batt, isPowerCut, isBackupLow, estSoc } = powerState;
  const energyMode =
    isFuelCut || isPowerCut ? 'alert' : activeParkWatch ? 'watch' : isMoving ? 'moving' : 'idle';
  const statusMetaColor = energyMode === 'alert' ? tok.crimson.text : tok.text.onGlassSecondary;

  const handleFuelToggle = useCatch(async () => {
    setSendingFuel(true);
    const semanticType = isFuelCut ? 'engineResume' : 'engineStop';
    const cmdPayload = buildFuelCommand(device, position, !isFuelCut);
    try {
      const response = await fetchOrThrow('api/commands/send', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          deviceId,
          ...cmdPayload,
        }),
      });
      const queued = response.status === 202;
      recordDispatchedCommand({
        deviceId,
        type: semanticType,
        userName: user?.name || user?.email || 'Admin',
        queued,
        position,
      });
      const label = isFuelCut ? 'Fuel restore' : 'Fuel cut';
      dispatch(
        messagesActions.push({
          message: queued
            ? `${label} queued — runs when tracker reconnects`
            : `${label} command sent to ${device?.name || 'vehicle'}`,
          severity: queued ? 'info' : 'success',
        }),
      );
    } finally {
      setSendingFuel(false);
      setConfirmFuelModal(false);
    }
  });

  const sat = attrs.sat != null ? Number(attrs.sat) : attrs.io5 != null ? Number(attrs.io5) : null;
  const rssi =
    attrs.rssi != null ? Number(attrs.rssi) : attrs.io6 != null ? Number(attrs.io6) : null;
  const totalDist = attrs.totalDistance ?? position?.totalDistance ?? 0;

  const liveDailyMeters = dailySummary
    ? dailySummary.distance +
      ((dailySummary.droveToday || isMoving) && dailySummary.endOdometer > 0
        ? Math.max(0, totalDist - dailySummary.endOdometer)
        : 0)
    : 0;

  const speedNum = position ? speedFromKnots(position.speed || 0, speedUnit) : 0;
  const speedVal = String(Math.round(speedNum));
  const speedUnitStr = speedUnitString(speedUnit, t);
  const rawDailyDist = distanceFromMeters(liveDailyMeters, distanceUnit);
  const distUnitStr = distanceUnitString(distanceUnit, t);
  const signalPct = rssi != null ? Math.min(100, Math.round((rssi / 31) * 100)) : null;

  const topSpeedKnots = Math.max(dailySummary?.maxSpeed || 0, position?.speed || 0);
  const topSpeedVal =
    topSpeedKnots > 0.5 ? Math.round(speedFromKnots(topSpeedKnots, speedUnit)) : null;
  const todayDriveTimeStr =
    dailySummary?.engineHours > 0 ? formatDurationMs(dailySummary.engineHours) : null;
  const lastTripDistVal =
    activityInfo?.lastTripDistance > 50
      ? distanceFromMeters(activityInfo.lastTripDistance, distanceUnit).toFixed(1)
      : null;

  const activeSinceTime = isMoving
    ? (position?.speed || 0) > 1
      ? activityInfo?.movingSince || activityInfo?.engineOnSince || position?.fixTime
      : activityInfo?.engineOnSince || activityInfo?.movingSince || position?.fixTime
    : activityInfo?.parkedSince || device?.lastUpdate || position?.fixTime;

  const durationText = formatDurationShort(activeSinceTime);

  const stateBadge =
    device?.status === 'offline'
      ? {
          label: 'Offline',
          duration: '',
          fg: tok.neutral.text,
          bg: tok.neutral.soft,
        }
      : isFuelCut
        ? {
            label: 'Immobilized',
            duration: durationText,
            fg: tok.crimson.text,
            bg: tok.crimson.soft,
          }
        : isMoving
          ? {
              label: (position?.speed || 0) > 1 ? 'Driving' : 'Engine On',
              duration: durationText,
              fg: tok.emerald.text,
              bg: tok.emerald.soft,
            }
          : {
              label: 'Parked',
              duration: durationText,
              fg: tok.accent.onGlassText,
              bg: tok.accent.soft,
            };

  const voltageTone = (() => {
    if (isPowerCut) {
      return {
        fg: tok.crimson.text,
        tag: 'Unplugged',
        sub: batt != null ? `Tracker ${batt}% backup` : 'External power disconnected',
      };
    }
    if (voltage == null) {
      return { fg: tok.neutral.text, tag: '—', sub: null };
    }
    if (ignition) {
      if (voltage >= 13.4)
        return { fg: tok.emerald.text, tag: 'Charging', sub: 'Alternator normal' };
      if (voltage < 13.2) return { fg: tok.amber.text, tag: 'Alt Low', sub: 'Alternator low' };
      return { fg: tok.emerald.text, tag: 'Active', sub: 'Engine running' };
    }
    if (voltage < 12.0) return { fg: tok.amber.text, tag: 'Weak', sub: `~${estSoc}% charge` };
    if (voltage >= 12.4) {
      return { fg: tok.accent.onGlassText, tag: 'Healthy', sub: `~${estSoc}% charge` };
    }
    return { fg: tok.accent.onGlassText, tag: 'Fair', sub: `~${estSoc}% charge` };
  })();

  const fixAgeSec = position?.fixTime
    ? Math.max(0, Math.round(msSince(position.fixTime) / 1000))
    : 0;
  const isFreshFix = device?.status !== 'offline' && fixAgeSec < 300;
  const userDistanceAway = (() => {
    if (!userCoords || !position) return null;
    const meters = distanceMeters(
      userCoords.latitude,
      userCoords.longitude,
      position.latitude,
      position.longitude,
    );
    if (!Number.isFinite(meters)) return null;
    if (meters < 1000 && distanceUnit === 'km') {
      return `${Math.round(meters)} m away`;
    }
    return `${distanceFromMeters(meters, distanceUnit).toFixed(1)} ${distanceUnitString(distanceUnit, t)} away`;
  })();

  const configuredItems = (positionItems || 'speed,power,ignition,dailyDistance,address')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  const showAddress = configuredItems.includes('address');
  const metricKeys = configuredItems.filter((k) => k !== 'address');
  const extraMetricKeys = metricKeys.slice(4);
  const hasExtraMetrics = extraMetricKeys.length > 0;

  const linkParts = [];
  if (sat != null) linkParts.push(`${sat} sat`);
  if (signalPct != null) linkParts.push(`${signalPct}% GSM`);
  if (batt != null && (batt < 95 || isPowerCut)) {
    linkParts.push(`${batt}% backup`);
  }

  const captionText = position
    ? device?.status === 'offline'
      ? `Offline · ${formatAgeShort(position.fixTime)}`
      : isFuelCut
        ? formatAgeShort(position.fixTime)
        : isPowerCut
          ? `Power cut · ${formatAgeShort(position.fixTime)}`
          : activeParkWatch
            ? `Watch · ${formatAgeShort(position.fixTime)}`
            : isFreshFix
              ? `${
                  fixAgeSec < 15
                    ? 'Live'
                    : fixAgeSec < 60
                      ? `Live · ${fixAgeSec}s`
                      : `Live · ${Math.round(fixAgeSec / 60)}m`
                }${userDistanceAway ? ` · ${userDistanceAway}` : ''}`
              : `${formatAgeShort(position.fixTime)}${
                  userDistanceAway ? ` · ${userDistanceAway}` : ''
                }`
    : '';

  return {
    darkMode,
    user,
    device,
    deviceReadonly,
    readonly,
    limitCommands,
    shareDisabled,
    positionAttributes,
    speedUnit,
    distanceUnit,
    userTimezone,
    vehiclePreset,
    vehicleThumbSrc,
    vehicleLitSrc,
    vehicleBrakeSrc,
    sideOptics,
    addressCopied,
    addressExpanded,
    handleAddressTap,
    statusExpanded,
    setStatusExpanded,
    confirmFuelModal,
    setConfirmFuelModal,
    sendingFuel,
    handleFuelToggle,
    fuelLogPending,
    setFuelLogPending,
    pendingRefuels,
    handleDismissPendingRefuel,
    currentZone,
    hasCurrentZone,
    activeParkWatch,
    hasParkWatch,
    parkWatchRadiusLabel,
    parkWatchBreached,
    busyParkWatch,
    handleArmParkWatch,
    handleDisarmParkWatch,
    dailySummary,
    todayTrips,
    todayTripsLoading,
    flushPendingTodayTrips,
    activityInfo,
    powerState,
    voltage,
    batt,
    isPowerCut,
    isBackupLow,
    isFuelCut,
    ignition,
    ignitionVal,
    isMoving,
    statusMetaColor,
    sat,
    rssi,
    signalPct,
    totalDist,
    liveDailyMeters,
    speedNum,
    speedVal,
    speedUnitStr,
    rawDailyDist,
    distUnitStr,
    topSpeedVal,
    todayDriveTimeStr,
    lastTripDistVal,
    activeSinceTime,
    durationText,
    stateBadge,
    voltageTone,
    isFreshFix,
    userDistanceAway,
    showAddress,
    extraMetricKeys,
    hasExtraMetrics,
    linkParts,
    captionText,
  };
};
