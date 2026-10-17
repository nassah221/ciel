import { useState, useEffect, useRef } from 'react';
import { useSelector } from 'react-redux';
import { useNavigate } from 'react-router-dom';
import { Rnd } from 'react-rnd';
import dayjs from 'dayjs';
import relativeTime from 'dayjs/plugin/relativeTime';
import {
  Card,
  CardContent,
  Typography,
  IconButton,
  Menu,
  MenuItem,
  CardMedia,
  Button,
  Box,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogContentText,
  DialogActions,
  Tooltip,
  useMediaQuery,
  useTheme,
} from '@mui/material';
import { makeStyles } from 'tss-react/mui';
import CloseRoundedIcon from '@mui/icons-material/CloseRounded';
import RouteRoundedIcon from '@mui/icons-material/RouteRounded';
import TodayRoundedIcon from '@mui/icons-material/TodayRounded';
import SendRoundedIcon from '@mui/icons-material/SendRounded';
import EditRoundedIcon from '@mui/icons-material/EditRounded';
import MoreVertRoundedIcon from '@mui/icons-material/MoreVertRounded';
import MyLocationRoundedIcon from '@mui/icons-material/MyLocationRounded';
import NearMeRoundedIcon from '@mui/icons-material/NearMeRounded';
import PowerSettingsNewRoundedIcon from '@mui/icons-material/PowerSettingsNewRounded';
import InfoOutlinedIcon from '@mui/icons-material/InfoOutlined';
import SpeedRoundedIcon from '@mui/icons-material/SpeedRounded';
import BoltRoundedIcon from '@mui/icons-material/BoltRounded';
import SatelliteAltRoundedIcon from '@mui/icons-material/SatelliteAltRounded';
import SignalCellularAltRoundedIcon from '@mui/icons-material/SignalCellularAltRounded';
import BatteryChargingFullRoundedIcon from '@mui/icons-material/BatteryChargingFullRounded';
import PlaceRoundedIcon from '@mui/icons-material/PlaceRounded';
import AccessTimeRoundedIcon from '@mui/icons-material/AccessTimeRounded';
import LockRoundedIcon from '@mui/icons-material/LockRounded';
import KeyboardArrowDownRoundedIcon from '@mui/icons-material/KeyboardArrowDownRounded';
import ShareRoundedIcon from '@mui/icons-material/ShareRounded';
import MapRoundedIcon from '@mui/icons-material/MapRounded';
import StreetviewRoundedIcon from '@mui/icons-material/StreetviewRounded';

import { useTranslation } from './LocalizationProvider';
import AddressValue from './AddressValue';
import PositionValue from './PositionValue';
import usePositionAttributes from '../attributes/usePositionAttributes';
import { useDeviceReadonly, useRestriction } from '../util/permissions';
import { useCatch, useCatchCallback } from '../../reactHelper';
import { useAttributePreference } from '../util/preferences';
import { formatCourse, formatTime } from '../util/formatter';
import {
  distanceFromMeters,
  distanceUnitString,
  speedFromKnots,
  speedUnitString,
} from '../util/converter';
import { map } from '../../map/core/MapView';
import { toMapCoordinates } from '../../map/core/mapUtil';
import fetchOrThrow from '../util/fetchOrThrow';

dayjs.extend(relativeTime);

const formatAgeShort = (time) => {
  if (!time) return '';
  const sec = Math.max(0, Math.round((Date.now() - new Date(time).getTime()) / 1000));
  if (sec < 15) return 'just now';
  if (sec < 60) return `${sec}s ago`;
  const min = Math.round(sec / 60);
  if (min < 60) return `${min}m ago`;
  const hr = Math.round(min / 60);
  if (hr < 24) return `${hr}h ago`;
  return dayjs(time).fromNow();
};

const formatDurationShort = (sinceTime) => {
  if (!sinceTime) return '';
  const totalSec = Math.max(0, Math.floor((Date.now() - new Date(sinceTime).getTime()) / 1000));
  if (totalSec < 60) return '<1m';
  const totalMin = Math.floor(totalSec / 60);
  if (totalMin < 60) return `${totalMin}m`;
  const totalHr = Math.floor(totalMin / 60);
  const remMin = totalMin % 60;
  if (totalHr < 24) {
    return remMin > 0 ? `${totalHr}h ${remMin}m` : `${totalHr}h`;
  }
  const days = Math.floor(totalHr / 24);
  const remHr = totalHr % 24;
  return remHr > 0 ? `${days}d ${remHr}h` : `${days}d`;
};

const getStartOfDayISO = (timeZone = 'Asia/Karachi') => {
  try {
    const now = new Date();
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
    }).formatToParts(now);
    const mapParts = Object.fromEntries(parts.map((p) => [p.type, p.value]));
    const h = Number(mapParts.hour || 0) % 24;
    const m = Number(mapParts.minute || 0);
    const s = Number(mapParts.second || 0);
    const elapsedMs = ((h * 60 + m) * 60 + s) * 1000 + now.getMilliseconds();
    return new Date(now.getTime() - elapsedMs).toISOString();
  } catch {
    return dayjs().startOf('day').toISOString();
  }
};

const formatTimestampNice = (time, timeZone = 'Asia/Karachi') => {
  if (!time) return '—';
  try {
    const dt = new Date(time);
    const now = new Date();
    const dayFmt = new Intl.DateTimeFormat('en-CA', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    });
    const timeFmt = new Intl.DateTimeFormat('en-US', {
      timeZone,
      hour: 'numeric',
      minute: '2-digit',
      hour12: true,
    });
    const dStr = dayFmt.format(dt);
    const todayStr = dayFmt.format(now);
    const yestStr = dayFmt.format(new Date(now.getTime() - 86400000));
    if (dStr === todayStr) return `Today, ${timeFmt.format(dt)}`;
    if (dStr === yestStr) return `Yesterday, ${timeFmt.format(dt)}`;
    const fullFmt = new Intl.DateTimeFormat('en-US', {
      timeZone,
      month: 'short',
      day: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
      hour12: true,
    });
    return fullFmt.format(dt);
  } catch {
    return dayjs(time).format('MMM D, h:mm A');
  }
};

const useStyles = makeStyles()((theme, { desktopPadding }) => {
  const isDark = theme.palette.mode === 'dark';
  return {
    root: {
      pointerEvents: 'none',
      position: 'fixed',
      zIndex: 5,
      [theme.breakpoints.up('md')]: {
        left: `calc(50% + ${desktopPadding} / 2)`,
        bottom: theme.spacing(2),
        transform: 'translateX(-50%)',
        maxWidth: '96vw',
      },
      [theme.breakpoints.down('md')]: {
        left: 0,
        right: 0,
        bottom: `${theme.dimensions.bottomBarHeight}px`,
        width: '100%',
      },
    },
    card: {
      pointerEvents: 'auto',
      overflow: 'hidden',
      backgroundColor: isDark ? '#131924' : '#FFFFFF',
      [theme.breakpoints.up('md')]: {
        width: 356,
        maxWidth: '94vw',
        borderRadius: 20,
        border: `1px solid ${
          isDark ? 'rgba(148, 163, 184, 0.16)' : 'rgba(15, 23, 42, 0.08)'
        }`,
        boxShadow: isDark
          ? '0 20px 44px -12px rgba(0, 0, 0, 0.72), 0 4px 12px -2px rgba(0, 0, 0, 0.4)'
          : '0 18px 38px -12px rgba(15, 23, 42, 0.18), 0 4px 10px -2px rgba(15, 23, 42, 0.08)',
      },
      [theme.breakpoints.down('md')]: {
        width: '100%',
        borderTopLeftRadius: 22,
        borderTopRightRadius: 22,
        borderBottomLeftRadius: 0,
        borderBottomRightRadius: 0,
        borderTop: `1px solid ${
          isDark ? 'rgba(148, 163, 184, 0.18)' : 'rgba(15, 23, 42, 0.08)'
        }`,
        boxShadow: isDark
          ? '0 -8px 24px -6px rgba(0, 0, 0, 0.52)'
          : '0 -6px 20px -6px rgba(15, 23, 42, 0.12)',
      },
    },
    dragZone: {
      touchAction: 'none',
      userSelect: 'none',
      cursor: 'grab',
      '&:active': {
        cursor: 'grabbing',
      },
    },
    sheetHandleWrap: {
      display: 'flex',
      justifyContent: 'center',
      paddingTop: theme.spacing(0.9),
      paddingBottom: theme.spacing(0.25),
    },
    sheetHandle: {
      width: 34,
      height: 4,
      borderRadius: 999,
      backgroundColor: isDark ? 'rgba(148, 163, 184, 0.34)' : 'rgba(15, 23, 42, 0.2)',
    },
    floatingCenterFab: {
      pointerEvents: 'auto',
      position: 'absolute',
      right: theme.spacing(1.5),
      top: -48,
      width: 38,
      height: 38,
      borderRadius: 13,
      backgroundColor: isDark ? 'rgba(19, 25, 36, 0.95)' : 'rgba(255, 255, 255, 0.96)',
      border: `1px solid ${
        isDark ? 'rgba(148, 163, 184, 0.18)' : 'rgba(15, 23, 42, 0.1)'
      }`,
      boxShadow: isDark
        ? '0 4px 14px -2px rgba(0, 0, 0, 0.45), 0 2px 5px -1px rgba(0, 0, 0, 0.3)'
        : '0 4px 14px -2px rgba(15, 23, 42, 0.14), 0 2px 5px -1px rgba(15, 23, 42, 0.08)',
      backdropFilter: 'blur(10px)',
      '&:hover': {
        backgroundColor: isDark ? '#1C2433' : '#F1F5F9',
      },
    },
    media: {
      height: theme.dimensions.popupImageHeight,
      display: 'flex',
      flexDirection: 'column',
      justifyContent: 'flex-end',
    },
    header: {
      display: 'flex',
      flexDirection: 'column',
      gap: theme.spacing(0.4),
      padding: theme.spacing(0.35, 1.5, 0.75, 1.5),
      borderBottom: `1px solid ${theme.palette.divider}`,
      background: isDark
        ? 'linear-gradient(180deg, rgba(28, 36, 51, 0.5) 0%, rgba(19, 25, 36, 0) 100%)'
        : 'linear-gradient(180deg, rgba(241, 245, 249, 0.8) 0%, rgba(255, 255, 255, 0) 100%)',
    },
    headerIconBtn: {
      width: 28,
      height: 28,
      borderRadius: 999,
      backgroundColor: theme.palette.action.hover,
      '&:hover': {
        backgroundColor: theme.palette.action.selected,
      },
    },
    content: {
      padding: theme.spacing(1, 1.5, 0.75, 1.5),
      '&:last-child': {
        paddingBottom: theme.spacing(0.75),
      },
    },
    stateDetailBox: {
      marginBottom: theme.spacing(0.85),
      padding: theme.spacing(0.85, 1.15),
      borderRadius: 12,
      backgroundColor: isDark ? '#1A2230' : '#F1F5F9',
      border: `1px solid ${
        isDark ? 'rgba(148, 163, 184, 0.14)' : 'rgba(15, 23, 42, 0.07)'
      }`,
      display: 'flex',
      flexDirection: 'column',
      gap: theme.spacing(0.45),
    },
    stateDetailRow: {
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: theme.spacing(1),
      fontSize: '0.72rem',
      lineHeight: 1.3,
    },
    stateDetailLabel: {
      color: theme.palette.text.secondary,
      fontWeight: 600,
      display: 'inline-flex',
      alignItems: 'center',
      gap: 5,
      flexShrink: 0,
    },
    stateDetailValue: {
      color: theme.palette.text.primary,
      fontWeight: 700,
      fontVariantNumeric: 'tabular-nums',
      textAlign: 'right',
      overflow: 'hidden',
      textOverflow: 'ellipsis',
      whiteSpace: 'nowrap',
    },
    grid: {
      display: 'grid',
      gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
      gap: theme.spacing(0.75),
      maxHeight: '42vh',
      overflowY: 'auto',
    },
    tonalTile: {
      display: 'flex',
      alignItems: 'center',
      gap: theme.spacing(0.9),
      padding: theme.spacing(0.7, 1),
      borderRadius: 12,
      backgroundColor: isDark ? '#1C2433' : '#F1F5F9',
      minWidth: 0,
    },
    tileIconWrap: {
      width: 28,
      height: 28,
      borderRadius: 9,
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      flexShrink: 0,
    },
    metricLabel: {
      fontSize: '0.59rem',
      fontWeight: 600,
      color: theme.palette.text.secondary,
      letterSpacing: '0.01em',
      lineHeight: 1.15,
      marginBottom: 1,
      whiteSpace: 'nowrap',
      overflow: 'hidden',
      textOverflow: 'ellipsis',
    },
    metricPrimary: {
      fontSize: '0.9rem',
      fontWeight: 700,
      fontVariantNumeric: 'tabular-nums',
      letterSpacing: '-0.02em',
      lineHeight: 1.15,
      color: theme.palette.text.primary,
      whiteSpace: 'nowrap',
      overflow: 'hidden',
      textOverflow: 'ellipsis',
    },
    metricUnit: {
      fontSize: '0.66rem',
      fontWeight: 600,
      color: theme.palette.text.secondary,
      marginLeft: 3,
    },
    addressTile: {
      marginTop: theme.spacing(0.75),
      padding: theme.spacing(0.6, 1),
      borderRadius: 11,
      backgroundColor: isDark ? '#171E2B' : '#F8FAFC',
      display: 'flex',
      alignItems: 'center',
      gap: theme.spacing(0.75),
    },
    addressText: {
      fontSize: '0.75rem',
      lineHeight: 1.25,
      fontWeight: 500,
      color: theme.palette.text.primary,
      overflow: 'hidden',
      textOverflow: 'ellipsis',
      whiteSpace: 'nowrap',
      minWidth: 0,
      flex: 1,
    },
    actions: {
      display: 'grid',
      gridTemplateColumns: 'repeat(4, minmax(0, 1fr))',
      gap: 6,
      padding: theme.spacing(0.25, 1.5, 1.1, 1.5),
    },
    tonalActionBtn: {
      appearance: 'none',
      border: 'none',
      outline: 'none',
      margin: 0,
      display: 'inline-flex',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 4,
      height: 33,
      width: '100%',
      padding: '0 6px',
      borderRadius: 999,
      backgroundColor: isDark ? '#1C2433' : '#F1F5F9',
      color: theme.palette.text.primary,
      fontFamily: theme.typography.fontFamily,
      fontWeight: 600,
      fontSize: '0.71rem',
      lineHeight: 1,
      whiteSpace: 'nowrap',
      cursor: 'pointer',
      textDecoration: 'none',
      boxSizing: 'border-box',
      transition: 'background-color 150ms ease, opacity 150ms ease',
      '&:hover': {
        backgroundColor: isDark ? '#263044' : '#E2E8F0',
      },
      '&:disabled': {
        opacity: 0.45,
        cursor: 'default',
      },
    },
    dangerActionBtn: {
      appearance: 'none',
      border: 'none',
      outline: 'none',
      margin: 0,
      display: 'inline-flex',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 4,
      height: 33,
      width: '100%',
      padding: '0 6px',
      borderRadius: 999,
      backgroundColor: 'rgba(251, 113, 133, 0.16)',
      color: theme.palette.error.main,
      fontFamily: theme.typography.fontFamily,
      fontWeight: 700,
      fontSize: '0.71rem',
      lineHeight: 1,
      whiteSpace: 'nowrap',
      cursor: 'pointer',
      boxSizing: 'border-box',
      transition: 'background-color 150ms ease, opacity 150ms ease',
      '&:hover': {
        backgroundColor: 'rgba(251, 113, 133, 0.25)',
      },
      '&:disabled': {
        opacity: 0.45,
        cursor: 'default',
      },
    },
    primaryActionBtn: {
      appearance: 'none',
      border: 'none',
      outline: 'none',
      margin: 0,
      display: 'inline-flex',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 4,
      height: 33,
      width: '100%',
      padding: '0 6px',
      borderRadius: 999,
      backgroundColor: 'rgba(129, 140, 248, 0.16)',
      color: theme.palette.primary.main,
      fontFamily: theme.typography.fontFamily,
      fontWeight: 700,
      fontSize: '0.71rem',
      lineHeight: 1,
      whiteSpace: 'nowrap',
      cursor: 'pointer',
      textDecoration: 'none',
      boxSizing: 'border-box',
      transition: 'background-color 150ms ease, opacity 150ms ease',
      '&:hover': {
        backgroundColor: 'rgba(129, 140, 248, 0.26)',
      },
      '&:disabled': {
        opacity: 0.45,
        cursor: 'default',
      },
    },
  };
});

const SinotrackStatusCard = ({
  deviceId,
  position,
  onClose,
  disableActions,
  desktopPadding = 0,
}) => {
  const { classes, cx } = useStyles({ desktopPadding });
  const theme = useTheme();
  const desktop = useMediaQuery(theme.breakpoints.up('md'));
  const navigate = useNavigate();
  const t = useTranslation();

  const deviceReadonly = useDeviceReadonly();
  const disableShare = useSelector((state) => state.session.server.attributes.disableShare);
  const user = useSelector((state) => state.session.user);
  const shareDisabled = useRestriction('disableShare');

  const device = useSelector((state) => state.devices.items[deviceId]);
  const deviceImage = device?.attributes?.deviceImage;

  const positionAttributes = usePositionAttributes(t);
  const positionItems = useAttributePreference(
    'positionItems',
    'speed,power,ignition,dailyDistance,address',
  );

  const navigationAppLink = useAttributePreference('navigationAppLink');
  const navigationAppTitle = useAttributePreference('navigationAppTitle');
  const speedUnit = useAttributePreference('speedUnit');
  const distanceUnit = useAttributePreference('distanceUnit');
  const userTimezone = useAttributePreference('timezone', 'Asia/Karachi');
  const [anchorEl, setAnchorEl] = useState(null);
  const menuOpenedAt = useRef(0);
  const [collapsed, setCollapsed] = useState(false);
  const [entered, setEntered] = useState(false);
  const [closing, setClosing] = useState(false);
  const [followMode, setFollowMode] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [dragOffset, setDragOffset] = useState(0);
  const [bodyHeight, setBodyHeight] = useState(176);
  const bodyRef = useRef(null);
  const dragRef = useRef({ active: false, startY: 0, lastY: 0, startTime: 0 });
  const [confirmFuelModal, setConfirmFuelModal] = useState(false);
  const [sendingFuel, setSendingFuel] = useState(false);

  // Configurable Daily Distance & Parked/Moving Duration state
  const [dailySummary, setDailySummary] = useState(null);
  const [activityInfo, setActivityInfo] = useState(null);
  const [statusExpanded, setStatusExpanded] = useState(false);

  // Measure body height dynamically via ResizeObserver so Peek offset is always exact
  useEffect(() => {
    const el = bodyRef.current;
    if (!el) return undefined;
    const updateHeight = () => {
      const h = el.offsetHeight;
      if (h > 40) setBodyHeight(h);
    };
    updateHeight();
    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(updateHeight);
      ro.observe(el);
      return () => ro.disconnect();
    }
    return undefined;
  }, [position, deviceId, positionItems, statusExpanded]);

  // Slide-up entrance animation whenever a vehicle is selected
  useEffect(() => {
    setClosing(false);
    setCollapsed(false);
    setStatusExpanded(false);
    setEntered(false);
    const raf1 = requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        setEntered(true);
      });
    });
    return () => cancelAnimationFrame(raf1);
  }, [deviceId]);

  // Fetch today's summary (Daily Distance) + 7-day events/stops/trips (Parked/Moving duration)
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

        const [summaryRes, eventsRes] = await Promise.all([
          fetch(
            `/api/reports/summary?deviceId=${deviceId}&from=${encodeURIComponent(
              startOfDay,
            )}&to=${encodeURIComponent(endNow)}`,
            { headers },
          ),
          fetch(
            `/api/reports/events?deviceId=${deviceId}&from=${encodeURIComponent(
              start7d,
            )}&to=${encodeURIComponent(endNow)}`,
            { headers },
          ),
        ]);

        if (cancelled) return;

        const events = eventsRes.ok ? await eventsRes.json() : [];
        const findLastEvt = (type) => {
          for (let i = events.length - 1; i >= 0; i -= 1) {
            if (events[i].type === type) return events[i].eventTime;
          }
          return null;
        };

        const lastIgnitionOn = findLastEvt('ignitionOn');
        const lastIgnitionOff = findLastEvt('ignitionOff');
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
                  droveToday,
                }
              : { distance: 0, endOdometer: 0, droveToday },
          );
        }

        let parkedSince = lastStoppedEvt || lastIgnitionOff;
        if (
          lastIgnitionOff &&
          (!lastIgnitionOn || new Date(lastIgnitionOff) >= new Date(lastIgnitionOn))
        ) {
          parkedSince = lastIgnitionOff;
        }

        // Fallback for a stationary tracker with 0 events in last 7d
        if (!parkedSince && !lastIgnitionOn && !lastMovingEvt) {
          const stopsRes = await fetch(
            `/api/reports/stops?deviceId=${deviceId}&from=${encodeURIComponent(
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

        const engineOnSince =
          lastIgnitionOn &&
          (!lastIgnitionOff || new Date(lastIgnitionOn) >= new Date(lastIgnitionOff))
            ? lastIgnitionOn
            : lastMovingEvt || lastIgnitionOn;

        const movingSince =
          lastMovingEvt &&
          (!lastStoppedEvt || new Date(lastMovingEvt) >= new Date(lastStoppedEvt))
            ? lastMovingEvt
            : engineOnSince;

        setActivityInfo({
          parkedSince,
          engineOnSince,
          movingSince,
          lastIgnitionOn,
          lastIgnitionOff,
          lastTripStart: lastIgnitionOn || lastMovingEvt,
          lastTripEnd: lastIgnitionOff || lastStoppedEvt,
        });
      } catch {
        // Non-fatal fallback if reports endpoint fails
      }
    };

    loadTelemetryHistory();
    return () => {
      cancelled = true;
    };
  }, [deviceId, movingVal, userTimezone]);

  // Listen for car marker or search-avatar click to slide sheet back up into full view
  useEffect(() => {
    const onExpandSheet = () => {
      setClosing(false);
      setCollapsed(false);
      setEntered(true);
    };
    window.addEventListener('traccar-expand-sheet', onExpandSheet);
    return () => window.removeEventListener('traccar-expand-sheet', onExpandSheet);
  }, []);

  // Auto-collapse to Peek bar when user pans the map
  useEffect(() => {
    if (!map) return undefined;
    const onDragStart = () => {
      setFollowMode(false);
      setCollapsed(true);
    };
    map.on('dragstart', onDragStart);
    return () => {
      map.off('dragstart', onDragStart);
    };
  }, []);

  // Camera lock when Follow Mode is active
  useEffect(() => {
    if (followMode && position && map) {
      map.easeTo({
        center: toMapCoordinates(position.longitude, position.latitude),
        zoom: Math.max(map.getZoom(), 15),
        duration: 600,
      });
    }
  }, [followMode, position]);

  const triggerAnimatedDismiss = () => {
    setAnchorEl(null);
    setClosing(true);
    setTimeout(() => {
      onClose();
    }, 240);
  };

  // Pure translateY drag physics (works on both mobile touch and mouse without jumping)
  const startDrag = (clientY, target) => {
    if (desktop) return false;
    if (target?.closest?.('.no-drag, button, a')) return false;
    dragRef.current = {
      active: true,
      startY: clientY,
      lastY: clientY,
      startTime: performance.now(),
    };
    setIsDragging(true);
    setDragOffset(0);
    return true;
  };

  const moveDrag = (clientY) => {
    if (!dragRef.current.active) return;
    dragRef.current.lastY = clientY;
    setDragOffset(clientY - dragRef.current.startY);
  };

  const endDrag = (clientY) => {
    if (!dragRef.current.active) return;
    dragRef.current.active = false;
    const endY = clientY ?? dragRef.current.lastY;
    const dy = endY - dragRef.current.startY;
    const dt = Math.max(1, performance.now() - dragRef.current.startTime);
    const vy = dy / dt;

    setIsDragging(false);
    setDragOffset(0);

    if (!collapsed) {
      if (dy > 28 || vy > 0.25) {
        setCollapsed(true);
      }
    } else if (dy < -20 || vy < -0.2 || Math.abs(dy) < 6) {
      setCollapsed(false);
    } else if (dy > 45 || vy > 0.4) {
      triggerAnimatedDismiss();
    }
  };

  const handleTouchStart = (e) => {
    if (e.touches?.length === 1) {
      startDrag(e.touches[0].clientY, e.target);
    }
  };

  const handleTouchMove = (e) => {
    if (dragRef.current.active && e.touches?.length === 1) {
      moveDrag(e.touches[0].clientY);
    }
  };

  const handleTouchEnd = (e) => {
    if (dragRef.current.active) {
      endDrag(e.changedTouches?.[0]?.clientY);
    }
  };

  const handleMouseDown = (e) => {
    if (!startDrag(e.clientY, e.target)) return;
    const onMove = (ev) => moveDrag(ev.clientY);
    const onUp = (ev) => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
      endDrag(ev.clientY);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  const handleCenterOnCar = () => {
    setCollapsed(false);
    if (position && map) {
      map.easeTo({
        center: toMapCoordinates(position.longitude, position.latitude),
        zoom: Math.max(map.getZoom(), 16),
        duration: 650,
      });
      setFollowMode(true);
    }
  };

  const handleGeofence = useCatchCallback(async () => {
    const newItem = {
      name: t('sharedGeofence'),
      area: `CIRCLE (${position.latitude} ${position.longitude}, 50)`,
    };
    const response = await fetchOrThrow('/api/geofences', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(newItem),
    });
    const item = await response.json();
    await fetchOrThrow('/api/permissions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ deviceId: position.deviceId, geofenceId: item.id }),
    });
    navigate(`/settings/geofence/${item.id}`);
  }, [navigate, position, t]);

  const attrs = position?.attributes || {};
  const rawStatus = attrs.status;
  const isFuelCut =
    (typeof rawStatus === 'number' && (rawStatus & 134217728) === 0) ||
    (typeof attrs.Status === 'string' && attrs.Status.includes('FUEL CUT'));
  const ignition = Boolean(attrs.ignition);
  const isMoving = ignition || (position?.speed || 0) > 1;
  const voltage =
    attrs.power != null
      ? Number(attrs.power)
      : attrs.io7 != null
        ? Number(attrs.io7) / 10.0
        : null;
  const sat = attrs.sat != null ? Number(attrs.sat) : attrs.io5 != null ? Number(attrs.io5) : null;
  const rssi =
    attrs.rssi != null ? Number(attrs.rssi) : attrs.io6 != null ? Number(attrs.io6) : null;
  const batt =
    attrs.batteryLevel != null
      ? Number(attrs.batteryLevel)
      : attrs.io8 != null
        ? Number(attrs.io8)
        : null;
  const totalDist = attrs.totalDistance ?? position?.totalDistance ?? 0;

  // Live Daily Distance: today's summary distance + any new odometer delta since summary was fetched
  const liveDailyMeters = dailySummary
    ? dailySummary.distance +
      ((dailySummary.droveToday || isMoving) && dailySummary.endOdometer > 0
        ? Math.max(0, totalDist - dailySummary.endOdometer)
        : 0)
    : 0;

  const speedVal = position ? speedFromKnots(position.speed || 0, speedUnit).toFixed(1) : '0.0';
  const speedUnitStr = speedUnitString(speedUnit, t);
  const distVal = distanceFromMeters(totalDist, distanceUnit).toFixed(2);
  const dailyDistVal = distanceFromMeters(liveDailyMeters, distanceUnit).toFixed(2);
  const distUnitStr = distanceUnitString(distanceUnit, t);
  const signalPct = rssi != null ? Math.min(100, Math.round((rssi / 31) * 100)) : null;

  const handleFuelToggle = useCatch(async () => {
    setSendingFuel(true);
    try {
      await fetchOrThrow('/api/commands/send', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          deviceId,
          type: isFuelCut ? 'engineResume' : 'engineStop',
        }),
      });
    } finally {
      setSendingFuel(false);
      setConfirmFuelModal(false);
    }
  });

  // Compute live duration for Parked / Driving / ACC On
  const activeSinceTime = isMoving
    ? (position?.speed || 0) > 1
      ? activityInfo?.movingSince || activityInfo?.engineOnSince || position?.fixTime
      : activityInfo?.engineOnSince || activityInfo?.movingSince || position?.fixTime
    : activityInfo?.parkedSince || device?.lastUpdate || position?.fixTime;

  const durationText = formatDurationShort(activeSinceTime);

  const stateBadge =
    device?.status === 'offline'
      ? { label: 'Offline', duration: '', fg: '#94A3B8', bg: 'rgba(148, 163, 184, 0.14)' }
      : isFuelCut
        ? {
            label: 'Immobilized',
            duration: durationText,
            fg: '#FB7185',
            bg: 'rgba(251, 113, 133, 0.16)',
          }
        : isMoving
          ? {
              label: (position?.speed || 0) > 1 ? 'Driving' : 'ACC On',
              duration: durationText,
              fg: '#34D399',
              bg: 'rgba(52, 211, 153, 0.15)',
            }
          : {
              label: 'Parked',
              duration: durationText,
              fg: '#38BDF8',
              bg: 'rgba(56, 189, 248, 0.14)',
            };

  const isLowVoltage = voltage != null && voltage < 12.0;
  const isChargingVoltage = voltage != null && voltage >= 13.4;
  const voltageTone = isLowVoltage
    ? { fg: '#FBBF24', bg: 'rgba(251, 191, 36, 0.15)', tag: 'Low' }
    : isChargingVoltage
      ? { fg: '#34D399', bg: 'rgba(52, 211, 153, 0.15)', tag: 'Chg' }
      : { fg: '#38BDF8', bg: 'rgba(56, 189, 248, 0.14)', tag: 'OK' };

  // Parse user-configured positionItems from Map Preferences
  const configuredItems = (positionItems || 'speed,power,ignition,dailyDistance,address')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  const showAddress = configuredItems.includes('address');
  const metricKeys = configuredItems.filter((k) => k !== 'address');

  const renderMetricTile = (key, idx, total) => {
    const spanFull = total % 2 === 1 && idx === total - 1 && total > 1;
    const tileStyle = spanFull ? { gridColumn: '1 / -1' } : undefined;

    switch (key) {
      case 'speed':
        return (
          <div key={key} className={classes.tonalTile} style={tileStyle}>
            <div
              className={classes.tileIconWrap}
              style={{
                backgroundColor: isMoving
                  ? 'rgba(52, 211, 153, 0.15)'
                  : 'rgba(56, 189, 248, 0.14)',
                color: isMoving ? '#34D399' : '#38BDF8',
              }}
            >
              <SpeedRoundedIcon sx={{ fontSize: 15 }} />
            </div>
            <Box sx={{ minWidth: 0 }}>
              <div className={classes.metricLabel}>Speed · Course</div>
              <div className={classes.metricPrimary}>
                {speedVal}
                <span className={classes.metricUnit}>
                  {speedUnitStr} {formatCourse(position.course)}
                </span>
              </div>
            </Box>
          </div>
        );

      case 'power':
      case 'battery':
        return (
          <div key={key} className={classes.tonalTile} style={tileStyle}>
            <div
              className={classes.tileIconWrap}
              style={{
                backgroundColor: voltageTone.bg,
                color: voltageTone.fg,
              }}
            >
              <BoltRoundedIcon sx={{ fontSize: 16 }} />
            </div>
            <Box sx={{ minWidth: 0 }}>
              <div className={classes.metricLabel}>Battery · {voltageTone.tag}</div>
              <div className={classes.metricPrimary} style={{ color: voltageTone.fg }}>
                {voltage != null ? voltage.toFixed(1) : '—'}
                <span className={classes.metricUnit}>V</span>
              </div>
            </Box>
          </div>
        );

      case 'ignition':
      case 'status':
      case 'Status':
        return (
          <div key={key} className={classes.tonalTile} style={tileStyle}>
            <div
              className={classes.tileIconWrap}
              style={{
                backgroundColor: isFuelCut
                  ? 'rgba(251, 113, 133, 0.16)'
                  : ignition
                    ? 'rgba(52, 211, 153, 0.15)'
                    : 'rgba(148, 163, 184, 0.14)',
                color: isFuelCut ? '#FB7185' : ignition ? '#34D399' : '#94A3B8',
              }}
            >
              <PowerSettingsNewRoundedIcon sx={{ fontSize: 15 }} />
            </div>
            <Box sx={{ minWidth: 0 }}>
              <div className={classes.metricLabel}>Ignition · Relay</div>
              <div className={classes.metricPrimary} style={{ fontSize: '0.86rem' }}>
                {ignition ? 'ACC On' : 'ACC Off'}
                <span className={classes.metricUnit}>· {isFuelCut ? 'Cut' : 'OK'}</span>
              </div>
            </Box>
          </div>
        );

      case 'dailyDistance':
      case 'distance':
        return (
          <div key={key} className={classes.tonalTile} style={tileStyle}>
            <div
              className={classes.tileIconWrap}
              style={{
                backgroundColor: 'rgba(45, 212, 191, 0.15)',
                color: '#2DD4BF',
              }}
            >
              <TodayRoundedIcon sx={{ fontSize: 15 }} />
            </div>
            <Box sx={{ minWidth: 0 }}>
              <div className={classes.metricLabel}>Daily Distance</div>
              <div className={classes.metricPrimary}>
                {dailyDistVal}
                <span className={classes.metricUnit}>{distUnitStr}</span>
              </div>
            </Box>
          </div>
        );

      case 'totalDistance':
      case 'odometer':
        return (
          <div key={key} className={classes.tonalTile} style={tileStyle}>
            <div
              className={classes.tileIconWrap}
              style={{
                backgroundColor: 'rgba(129, 140, 248, 0.15)',
                color: '#818CF8',
              }}
            >
              <RouteRoundedIcon sx={{ fontSize: 15 }} />
            </div>
            <Box sx={{ minWidth: 0 }}>
              <div className={classes.metricLabel}>Odometer</div>
              <div className={classes.metricPrimary}>
                {distVal}
                <span className={classes.metricUnit}>{distUnitStr}</span>
              </div>
            </Box>
          </div>
        );

      case 'sat':
      case 'Telemetry':
        return (
          <div key={key} className={classes.tonalTile} style={tileStyle}>
            <div
              className={classes.tileIconWrap}
              style={{
                backgroundColor: 'rgba(56, 189, 248, 0.14)',
                color: '#38BDF8',
              }}
            >
              <SatelliteAltRoundedIcon sx={{ fontSize: 15 }} />
            </div>
            <Box sx={{ minWidth: 0 }}>
              <div className={classes.metricLabel}>Satellites</div>
              <div className={classes.metricPrimary}>
                {sat ?? '—'}
                <span className={classes.metricUnit}>sat</span>
              </div>
            </Box>
          </div>
        );

      case 'rssi':
        return (
          <div key={key} className={classes.tonalTile} style={tileStyle}>
            <div
              className={classes.tileIconWrap}
              style={{
                backgroundColor: 'rgba(52, 211, 153, 0.15)',
                color: '#34D399',
              }}
            >
              <SignalCellularAltRoundedIcon sx={{ fontSize: 15 }} />
            </div>
            <Box sx={{ minWidth: 0 }}>
              <div className={classes.metricLabel}>GSM Signal</div>
              <div className={classes.metricPrimary}>
                {signalPct != null ? `${signalPct}%` : '—'}
                {rssi != null && <span className={classes.metricUnit}>({rssi}/31)</span>}
              </div>
            </Box>
          </div>
        );

      case 'batteryLevel':
        return (
          <div key={key} className={classes.tonalTile} style={tileStyle}>
            <div
              className={classes.tileIconWrap}
              style={{
                backgroundColor: 'rgba(52, 211, 153, 0.15)',
                color: '#34D399',
              }}
            >
              <BatteryChargingFullRoundedIcon sx={{ fontSize: 15 }} />
            </div>
            <Box sx={{ minWidth: 0 }}>
              <div className={classes.metricLabel}>Backup Battery</div>
              <div className={classes.metricPrimary}>
                {batt != null ? `${batt}` : '—'}
                <span className={classes.metricUnit}>%</span>
              </div>
            </Box>
          </div>
        );

      case 'hours': {
        const hrs = attrs.hours != null ? (Number(attrs.hours) / 3600000).toFixed(1) : '0.0';
        return (
          <div key={key} className={classes.tonalTile} style={tileStyle}>
            <div
              className={classes.tileIconWrap}
              style={{
                backgroundColor: 'rgba(167, 139, 250, 0.15)',
                color: '#A78BFA',
              }}
            >
              <AccessTimeRoundedIcon sx={{ fontSize: 15 }} />
            </div>
            <Box sx={{ minWidth: 0 }}>
              <div className={classes.metricLabel}>Engine Hours</div>
              <div className={classes.metricPrimary}>
                {hrs}
                <span className={classes.metricUnit}>h</span>
              </div>
            </Box>
          </div>
        );
      }

      case 'course':
        return (
          <div key={key} className={classes.tonalTile} style={tileStyle}>
            <div
              className={classes.tileIconWrap}
              style={{
                backgroundColor: 'rgba(56, 189, 248, 0.14)',
                color: '#38BDF8',
              }}
            >
              <NearMeRoundedIcon sx={{ fontSize: 15 }} />
            </div>
            <Box sx={{ minWidth: 0 }}>
              <div className={classes.metricLabel}>Course</div>
              <div className={classes.metricPrimary}>
                {formatCourse(position.course)}
                <span className={classes.metricUnit}>{Math.round(position.course || 0)}°</span>
              </div>
            </Box>
          </div>
        );

      default: {
        const isProp = Object.prototype.hasOwnProperty.call(position, key);
        const label = positionAttributes[key]?.name || key;
        return (
          <div key={key} className={classes.tonalTile} style={tileStyle}>
            <div
              className={classes.tileIconWrap}
              style={{
                backgroundColor: 'rgba(148, 163, 184, 0.14)',
                color: '#94A3B8',
              }}
            >
              <InfoOutlinedIcon sx={{ fontSize: 15 }} />
            </div>
            <Box sx={{ minWidth: 0 }}>
              <div className={classes.metricLabel}>{label}</div>
              <div className={classes.metricPrimary} style={{ fontSize: '0.82rem' }}>
                <PositionValue
                  position={position}
                  property={isProp ? key : null}
                  attribute={isProp ? null : key}
                />
              </div>
            </Box>
          </div>
        );
      }
    }
  };

  // Compute single unified translateY (in px) for entrance, expanded, peek, drag, and dismissal
  const baseTranslateY = !entered || closing ? bodyHeight + 110 : collapsed ? bodyHeight : 0;
  const currentTranslateY = isDragging
    ? Math.max(0, Math.min(bodyHeight + 110, baseTranslateY + dragOffset))
    : baseTranslateY;

  const sheetCard = (
    <Box
      sx={{
        position: 'relative',
        transform: `translateY(${currentTranslateY}px)`,
        transition: isDragging
          ? 'none'
          : closing
            ? 'transform 230ms cubic-bezier(0.4, 0, 1, 1)'
            : 'transform 280ms cubic-bezier(0.22, 1, 0.36, 1)',
        willChange: 'transform',
      }}
    >
      {/* Floating "Center on Selected Car" FAB riding right above the sheet */}
      {position && (
        <Tooltip title={`Center map on ${device?.name || 'vehicle'}`}>
          <IconButton
            className={classes.floatingCenterFab}
            aria-label="Center map on selected vehicle"
            color={followMode ? 'primary' : 'default'}
            onClick={handleCenterOnCar}
          >
            <MyLocationRoundedIcon sx={{ fontSize: 19 }} />
          </IconButton>
        </Tooltip>
      )}

      <Card elevation={0} className={classes.card}>
        {/* Draggable handle + header zone */}
        <div
          className={classes.dragZone}
          onTouchStart={handleTouchStart}
          onTouchMove={handleTouchMove}
          onTouchEnd={handleTouchEnd}
          onTouchCancel={handleTouchEnd}
          onMouseDown={handleMouseDown}
        >
          <div className={classes.sheetHandleWrap} aria-label="Drag vehicle sheet">
            <div className={classes.sheetHandle} />
          </div>

          <CardMedia
            className={cx(deviceImage && classes.media)}
            image={deviceImage && `/api/media/${device.uniqueId}/${deviceImage}`}
          >
            <div className={classes.header}>
              <Box
                sx={{
                  display: 'grid',
                  gridTemplateColumns: 'minmax(0, 1fr) auto',
                  alignItems: 'center',
                  gap: 1,
                  width: '100%',
                }}
              >
                <Box
                  className="draggable-header"
                  sx={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 0.75,
                    minWidth: 0,
                  }}
                >
                  <Typography
                    variant="subtitle1"
                    sx={{
                      fontWeight: 700,
                      lineHeight: 1.2,
                      fontSize: '0.94rem',
                      letterSpacing: '-0.015em',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {device.name}
                  </Typography>

                  <Box
                    component="button"
                    type="button"
                    className="no-drag"
                    aria-label={`${stateBadge.label}${
                      stateBadge.duration ? ` ${stateBadge.duration}` : ''
                    } — tap for timeline details`}
                    aria-expanded={statusExpanded}
                    onTouchStart={(e) => e.stopPropagation()}
                    onMouseDown={(e) => e.stopPropagation()}
                    onClick={(e) => {
                      e.stopPropagation();
                      if (collapsed) setCollapsed(false);
                      setStatusExpanded((prev) => !prev);
                    }}
                    sx={{
                      appearance: 'none',
                      border: `1px solid ${stateBadge.fg}33`,
                      outline: 'none',
                      cursor: 'pointer',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 0.45,
                      px: 0.9,
                      py: 0.22,
                      borderRadius: 999,
                      backgroundColor: stateBadge.bg,
                      color: stateBadge.fg,
                      fontFamily: 'inherit',
                      fontSize: '0.65rem',
                      fontWeight: 700,
                      letterSpacing: '0.01em',
                      flexShrink: 0,
                      transition: 'background-color 150ms ease, transform 120ms ease',
                      '&:active': {
                        transform: 'scale(0.97)',
                      },
                    }}
                  >
                    <Box
                      sx={{
                        width: 5,
                        height: 5,
                        borderRadius: '50%',
                        backgroundColor: stateBadge.fg,
                      }}
                    />
                    <span>
                      {stateBadge.label}
                      {stateBadge.duration ? ` · ${stateBadge.duration}` : ''}
                    </span>
                    <KeyboardArrowDownRoundedIcon
                      sx={{
                        fontSize: 13,
                        ml: -0.2,
                        mr: -0.3,
                        transition: 'transform 200ms ease',
                        transform: statusExpanded ? 'rotate(180deg)' : 'rotate(0deg)',
                      }}
                    />
                  </Box>
                </Box>

                <Box
                  className="no-drag"
                  onTouchStart={(e) => e.stopPropagation()}
                  onMouseDown={(e) => e.stopPropagation()}
                  sx={{ display: 'flex', alignItems: 'center', gap: 0.5, flexShrink: 0 }}
                >
                  <IconButton
                    size="small"
                    className={classes.headerIconBtn}
                    aria-label={t('sharedExtra')}
                    onClick={(e) => {
                      e.stopPropagation();
                      menuOpenedAt.current = Date.now();
                      setAnchorEl(e.currentTarget);
                    }}
                  >
                    <MoreVertRoundedIcon sx={{ fontSize: 16 }} />
                  </IconButton>

                  <IconButton
                    size="small"
                    className={classes.headerIconBtn}
                    aria-label="Close"
                    color="inherit"
                    onClick={triggerAnimatedDismiss}
                  >
                    <CloseRoundedIcon sx={{ fontSize: 16 }} />
                  </IconButton>
                </Box>
              </Box>

              {position && (
                <Box
                  sx={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    width: '100%',
                    gap: 1,
                  }}
                >
                  <Box
                    sx={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 0.45,
                      color: 'text.secondary',
                      minWidth: 0,
                    }}
                  >
                    <AccessTimeRoundedIcon sx={{ fontSize: 12, opacity: 0.75, flexShrink: 0 }} />
                    <Typography
                      variant="caption"
                      color="text.secondary"
                      sx={{
                        fontSize: '0.69rem',
                        fontVariantNumeric: 'tabular-nums',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      {collapsed
                        ? `${speedVal} ${speedUnitStr}${
                            voltage != null ? ` · ${voltage.toFixed(1)}V` : ''
                          } · ${
                            position.address ||
                            `${position.latitude.toFixed(4)}, ${position.longitude.toFixed(4)}`
                          }`
                        : `${formatTime(position.fixTime, 'time')} · ${formatAgeShort(
                            position.fixTime,
                          )}`}
                    </Typography>
                  </Box>

                  {!collapsed && (sat != null || signalPct != null || batt != null) && (
                    <Box
                      sx={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 0.9,
                        px: 0.9,
                        py: 0.15,
                        borderRadius: 999,
                        backgroundColor: 'action.hover',
                        color: 'text.secondary',
                        fontSize: '0.66rem',
                        fontWeight: 600,
                        fontVariantNumeric: 'tabular-nums',
                        flexShrink: 0,
                      }}
                    >
                      {sat != null && (
                        <Box sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.3 }}>
                          <SatelliteAltRoundedIcon sx={{ fontSize: 12, color: 'info.main' }} />
                          <span>{sat}</span>
                        </Box>
                      )}
                      {signalPct != null && (
                        <Box sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.25 }}>
                          <SignalCellularAltRoundedIcon
                            sx={{ fontSize: 12, color: 'success.main' }}
                          />
                          <span>{signalPct}%</span>
                        </Box>
                      )}
                      {batt != null && (
                        <Box sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.2 }}>
                          <BatteryChargingFullRoundedIcon
                            sx={{ fontSize: 12, color: 'success.main' }}
                          />
                          <span>{batt}%</span>
                        </Box>
                      )}
                    </Box>
                  )}
                </Box>
              )}
            </div>
          </CardMedia>
        </div>

        {/* Dynamic body (measured via ResizeObserver and tucked behind BottomMenu when collapsed via pure translateY) */}
        <div ref={bodyRef}>
          {position && (
            <CardContent className={classes.content}>
              {/* Click-to-Expand Parked / Engine On / Moving Timeline Strip */}
              {statusExpanded && (
                <div className={classes.stateDetailBox} data-testid="state-timeline-details">
                  <div className={classes.stateDetailRow}>
                    <span className={classes.stateDetailLabel}>
                      <Box
                        sx={{
                          width: 6,
                          height: 6,
                          borderRadius: '50%',
                          backgroundColor: '#38BDF8',
                        }}
                      />
                      Parked since
                    </span>
                    <span className={classes.stateDetailValue}>
                      {isMoving
                        ? 'Currently active'
                        : `${formatTimestampNice(activeSinceTime, userTimezone)}${
                            durationText ? ` (${durationText})` : ''
                          }`}
                    </span>
                  </div>
                  <div className={classes.stateDetailRow}>
                    <span className={classes.stateDetailLabel}>
                      <Box
                        sx={{
                          width: 6,
                          height: 6,
                          borderRadius: '50%',
                          backgroundColor: '#34D399',
                        }}
                      />
                      {isMoving ? 'Engine on / Moving since' : 'Last engine on / moving'}
                    </span>
                    <span className={classes.stateDetailValue}>
                      {isMoving
                        ? `${formatTimestampNice(
                            activityInfo?.engineOnSince ||
                              activityInfo?.movingSince ||
                              position?.fixTime,
                            userTimezone,
                          )}${durationText ? ` (${durationText})` : ''}`
                        : activityInfo?.lastTripStart
                          ? `${formatTimestampNice(activityInfo.lastTripStart, userTimezone)}${
                              activityInfo.lastTripEnd
                                ? ` – ${new Intl.DateTimeFormat('en-US', {
                                    timeZone: userTimezone,
                                    hour: 'numeric',
                                    minute: '2-digit',
                                    hour12: true,
                                  }).format(new Date(activityInfo.lastTripEnd))}`
                                : ''
                            }`
                          : 'No recent engine/move events (7d)'}
                    </span>
                  </div>
                </div>
              )}

              {isFuelCut && (
                <Box
                  sx={{
                    mb: 0.75,
                    px: 1.25,
                    py: 0.5,
                    borderRadius: 2.5,
                    backgroundColor: 'rgba(251, 113, 133, 0.16)',
                    color: 'error.main',
                    display: 'flex',
                    alignItems: 'center',
                    gap: 0.75,
                    fontWeight: 700,
                    fontSize: '0.72rem',
                  }}
                >
                  <LockRoundedIcon sx={{ fontSize: 14 }} />
                  <span>Immobilizer engaged — fuel supply cut</span>
                </Box>
              )}

              {metricKeys.length > 0 && (
                <div className={classes.grid}>
                  {metricKeys.map((key, idx) => renderMetricTile(key, idx, metricKeys.length))}
                </div>
              )}

              {showAddress && (
                <div className={classes.addressTile}>
                  <PlaceRoundedIcon
                    sx={{ fontSize: 14, color: 'primary.main', flexShrink: 0 }}
                  />
                  <div className={classes.addressText}>
                    <AddressValue
                      latitude={position.latitude}
                      longitude={position.longitude}
                      originalAddress={position.address}
                    />
                  </div>
                </div>
              )}
            </CardContent>
          )}

          <div className={classes.actions}>
            <button
              type="button"
              className={classes.tonalActionBtn}
              onClick={() => navigate(`/replay?deviceId=${deviceId}`)}
              disabled={disableActions || !position}
            >
              <RouteRoundedIcon sx={{ fontSize: 14, flexShrink: 0 }} />
              <span>Replay</span>
            </button>
            <button
              type="button"
              className={isFuelCut ? classes.primaryActionBtn : classes.dangerActionBtn}
              onClick={() => setConfirmFuelModal(true)}
              disabled={disableActions || deviceReadonly}
            >
              <PowerSettingsNewRoundedIcon sx={{ fontSize: 14, flexShrink: 0 }} />
              <span>{isFuelCut ? 'Restore' : 'Cut Fuel'}</span>
            </button>
            <button
              type="button"
              className={classes.tonalActionBtn}
              onClick={() => navigate(`/position/${position?.id}`)}
              disabled={!position}
            >
              <InfoOutlinedIcon sx={{ fontSize: 14, flexShrink: 0 }} />
              <span>Details</span>
            </button>
            <a
              className={classes.primaryActionBtn}
              target="_blank"
              rel="noreferrer"
              href={
                position
                  ? `https://www.google.com/maps/dir/?api=1&destination=${position.latitude}%2C${position.longitude}`
                  : '#'
              }
            >
              <NearMeRoundedIcon sx={{ fontSize: 14, flexShrink: 0 }} />
              <span>Navigate</span>
            </a>
          </div>
        </div>
      </Card>
    </Box>
  );

  return (
    <>
      <div className={classes.root}>
        {device &&
          (desktop ? (
            <Rnd
              default={{ x: 0, y: 0, width: 'auto', height: 'auto' }}
              enableResizing={false}
              dragHandleClassName="draggable-header"
              cancel=".no-drag, button, a, .MuiIconButton-root"
              style={{ position: 'relative' }}
            >
              {sheetCard}
            </Rnd>
          ) : (
            sheetCard
          ))}
      </div>

      {position && (
        <Menu
          anchorEl={anchorEl}
          open={Boolean(anchorEl)}
          onClose={() => setAnchorEl(null)}
          anchorOrigin={{ vertical: 'top', horizontal: 'right' }}
          transformOrigin={{ vertical: 'bottom', horizontal: 'right' }}
          PaperProps={{
            sx: {
              borderRadius: 3,
              minWidth: 185,
              mt: -0.5,
            },
          }}
        >
          {!deviceReadonly && (
            <MenuItem
              onClick={() => {
                if (Date.now() - menuOpenedAt.current < 320) return;
                setAnchorEl(null);
                navigate(`/settings/device/${deviceId}/command`);
              }}
            >
              <SendRoundedIcon fontSize="small" sx={{ mr: 1.5, color: 'text.secondary' }} />
              {t('deviceCommand')}
            </MenuItem>
          )}
          {!deviceReadonly && (
            <MenuItem
              onClick={() => {
                if (Date.now() - menuOpenedAt.current < 320) return;
                setAnchorEl(null);
                navigate(`/settings/device/${deviceId}`);
              }}
            >
              <EditRoundedIcon fontSize="small" sx={{ mr: 1.5, color: 'text.secondary' }} />
              {t('sharedEdit')}
            </MenuItem>
          )}
          {!deviceReadonly && (
            <MenuItem
              onClick={() => {
                if (Date.now() - menuOpenedAt.current < 320) return;
                setAnchorEl(null);
                handleGeofence();
              }}
            >
              <PlaceRoundedIcon fontSize="small" sx={{ mr: 1.5, color: 'text.secondary' }} />
              {t('sharedCreateGeofence')}
            </MenuItem>
          )}
          <MenuItem
            component="a"
            target="_blank"
            href={`https://www.google.com/maps/search/?api=1&query=${position.latitude}%2C${position.longitude}`}
          >
            <MapRoundedIcon fontSize="small" sx={{ mr: 1.5, color: 'text.secondary' }} />
            {t('linkGoogleMaps')}
          </MenuItem>
          <MenuItem
            component="a"
            target="_blank"
            href={`http://maps.apple.com/?ll=${position.latitude},${position.longitude}`}
          >
            <NearMeRoundedIcon fontSize="small" sx={{ mr: 1.5, color: 'text.secondary' }} />
            {t('linkAppleMaps')}
          </MenuItem>
          <MenuItem
            component="a"
            target="_blank"
            href={`https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=${position.latitude}%2C${position.longitude}&heading=${position.course}`}
          >
            <StreetviewRoundedIcon fontSize="small" sx={{ mr: 1.5, color: 'text.secondary' }} />
            {t('linkStreetView')}
          </MenuItem>
          {navigationAppTitle && navigationAppLink && (
            <MenuItem
              component="a"
              target="_blank"
              href={navigationAppLink
                .replace('{latitude}', position.latitude)
                .replace('{longitude}', position.longitude)}
            >
              <NearMeRoundedIcon fontSize="small" sx={{ mr: 1.5, color: 'text.secondary' }} />
              {navigationAppTitle}
            </MenuItem>
          )}
          {!shareDisabled && !user.temporary && (
            <MenuItem
              onClick={() => {
                if (Date.now() - menuOpenedAt.current < 320) return;
                setAnchorEl(null);
                navigate(`/settings/device/${deviceId}/share`);
              }}
            >
              <ShareRoundedIcon fontSize="small" sx={{ mr: 1.5, color: 'text.secondary' }} />
              {t('sharedShare')}
            </MenuItem>
          )}
        </Menu>
      )}

      {/* 1-Tap Safety Confirmation Modal for Fuel Cut / Restore */}
      <Dialog
        open={confirmFuelModal}
        onClose={() => !sendingFuel && setConfirmFuelModal(false)}
        maxWidth="xs"
        fullWidth
      >
        <DialogTitle sx={{ fontWeight: 700 }}>
          {isFuelCut ? 'Restore Fuel Supply?' : 'Immobilize Vehicle (Cut Fuel)?'}
        </DialogTitle>
        <DialogContent>
          <DialogContentText>
            {isFuelCut
              ? `This will immediately send the Engine Resume (S20,1) command to ${device?.name} and restore fuel supply.`
              : `This will send the Engine Stop (S20,0) relay command to ${device?.name}. The vehicle will cut fuel safely when speed drops below 20 km/h.`}
          </DialogContentText>
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2.5 }}>
          <Button
            color="inherit"
            disabled={sendingFuel}
            onClick={() => setConfirmFuelModal(false)}
          >
            {t('sharedCancel')}
          </Button>
          <Button
            variant="contained"
            color={isFuelCut ? 'primary' : 'error'}
            disabled={sendingFuel}
            onClick={handleFuelToggle}
          >
            {sendingFuel
              ? 'Sending...'
              : isFuelCut
                ? 'Confirm Restore Fuel'
                : 'Confirm Cut Fuel'}
          </Button>
        </DialogActions>
      </Dialog>
    </>
  );
};

export default SinotrackStatusCard;
