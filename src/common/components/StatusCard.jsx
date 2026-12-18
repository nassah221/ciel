import { useState, useEffect, useLayoutEffect, useMemo, useRef, useCallback } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { useNavigate } from 'react-router-dom';
import dayjs from 'dayjs';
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
  Collapse,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogContentText,
  DialogActions,
  Divider,
  Tooltip,
  useTheme,
} from '@mui/material';
import { makeStyles } from 'tss-react/mui';
import CheckRoundedIcon from '@mui/icons-material/CheckRounded';
import SettingsRemoteRoundedIcon from '@mui/icons-material/SettingsRemoteRounded';
import MoreVertRoundedIcon from '@mui/icons-material/MoreVertRounded';
import DirectionsRoundedIcon from '@mui/icons-material/DirectionsRounded';
import InfoRoundedIcon from '@mui/icons-material/InfoRounded';
import PlaceRoundedIcon from '@mui/icons-material/PlaceRounded';
import StraightenRoundedIcon from '@mui/icons-material/StraightenRounded';
import LockRoundedIcon from '@mui/icons-material/LockRounded';
import PowerOffRoundedIcon from '@mui/icons-material/PowerOffRounded';
import KeyboardArrowDownRoundedIcon from '@mui/icons-material/KeyboardArrowDownRounded';
import ShareRoundedIcon from '@mui/icons-material/ShareRounded';
import StreetviewRoundedIcon from '@mui/icons-material/StreetviewRounded';
import ShieldRoundedIcon from '@mui/icons-material/ShieldRounded';
import AddLocationAltRoundedIcon from '@mui/icons-material/AddLocationAltRounded';

import ActivityRibbon from './ActivityRibbon';
import FuelLogSheet from './FuelLogSheet';
import { CardLampBack, CardLampFront } from './LampFog';
import PendingRefuelBanner from './PendingRefuelBanner';
import TelemetryNumber from './TelemetryNumber';
import { computeCardLampMetrics } from '../util/lampFog';
import {
  getVehicleImageSrc,
  preloadVehicleImage,
  resolveVehiclePreset,
} from '../util/vehicleModels';
import { dismissPendingRefuel, getPendingRefuels, restorePendingRefuel } from '../util/fuelLedger';
import { registerToastAction } from '../util/toastActions';
import { buildFuelCommand } from '../util/trackerProfiles';

import { useTranslation } from './LocalizationProvider';
import AddressValue from './AddressValue';
import PositionValue from './PositionValue';
import usePositionAttributes from '../attributes/usePositionAttributes';
import { useDeviceReadonly, useRestriction } from '../util/permissions';
import { useCatch } from '../../reactHelper';
import { useAttributePreference } from '../util/preferences';
import { formatAgeShort, formatCourse, isFuelCutPosition } from '../util/formatter';
import { resolvePowerState } from '../util/powerState';
import { formatDurationMs } from '../util/duration';
import {
  distanceFromMeters,
  distanceUnitString,
  speedFromKnots,
  speedUnitString,
} from '../util/converter';
import { map } from '../../map/core/MapView';
import { distanceMeters } from '../../map/core/mapUtil';
import useUserLocation from '../util/useUserLocation';
import fetchOrThrow from '../util/fetchOrThrow';
import { recordDispatchedCommand } from '../util/commandAuditLog';
import { coalesceTripsAndStops, computeContinuousIgnitionTiming } from '../util/reportCache';
import {
  DEFAULT_PARK_WATCH_RADIUS_M,
  armParkWatch,
  disarmParkWatch,
  findContainingSavedZones,
  findParkWatchForDevice,
  formatRadiusLabel,
  isPositionInsideGeofence,
  parseCircleArea,
} from '../util/geofenceTypes';
import { devicesActions, messagesActions } from '../../store';
import { animateSpring, animateSpringWAAPI, project, rubberband } from '../util/fluidPhysics';
import { triggerHaptic } from '../util/haptics';

/** Milliseconds elapsed since an ISO timestamp (Infinity when missing). */
const msSince = (time) => (time ? Date.now() - new Date(time).getTime() : Infinity);

/** Hermite smoothstep for seamless non-overlapping scrub bands. */
const smoothstep = (edge0, edge1, x) => {
  if (edge1 === edge0) return x >= edge1 ? 1 : 0;
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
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

const getCompassCardinal = (course) => {
  const dirs = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
  let norm = ((Number(course) || 0) + 22.5) % 360;
  if (norm < 0) norm += 360;
  return dirs[Math.floor(norm / 45)];
};

// Spelled-out direction for `title` and `aria-label` only: the compact 2×2
// instrument pills show the arrow plus the 8-wind code ("↖ NW"), while screen
// readers and hover tooltips get "North-West".
const CARDINAL_WORDS = {
  N: 'North',
  NE: 'North-East',
  E: 'East',
  SE: 'South-East',
  S: 'South',
  SW: 'South-West',
  W: 'West',
  NW: 'North-West',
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

// SWR cache for today's trips so reopening StatusCard or switching back to a vehicle
// renders ActivityRibbon on frame 0 with zero layout shift.
const todayTripsCache = new Map();
const getTodayTripsCacheKey = (devId, tz = 'Asia/Karachi') => {
  if (!devId) return '';
  try {
    const dayKey = new Intl.DateTimeFormat('en-CA', {
      timeZone: tz,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date());
    return `${devId}|${dayKey}`;
  } catch {
    return `${devId}|${dayjs().format('YYYY-MM-DD')}`;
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

const useStyles = makeStyles()((theme, { desktopPadding, desktopMinLeft }) => {
  const t = theme.tokens;
  const isDark = theme.palette.mode === 'dark';
  const cardInnerRim = isDark
    ? 'inset 0 0 0 1px rgba(255, 255, 255, 0.09), inset 0 1px 0 0 rgba(255, 255, 255, 0.13), inset 0 18px 34px -22px rgba(255, 255, 255, 0.065)'
    : 'inset 0 0 0 1px rgba(11, 17, 30, 0.08), inset 0 1px 0 0 rgba(255, 255, 255, 0.85)';
  const cardOuterDrop = isDark
    ? '0 18px 42px -10px rgba(0, 0, 0, 0.74), 0 2px 6px 0 rgba(0, 0, 0, 0.36)'
    : '0 14px 34px -8px rgba(11, 17, 30, 0.15), 0 2px 6px 0 rgba(11, 17, 30, 0.05)';
  const desktopCardWidth = 'clamp(368px, 32vw, 424px)';
  // One easing curve + one duration set for the whole card (docs §2).
  const motion = {
    easing: t.motion.easing,
    fast: t.motion.duration.fast,
    base: t.motion.duration.base,
    slow: t.motion.duration.slow,
  };
  return {
    root: {
      pointerEvents: 'none',
      position: 'fixed',
      zIndex: 5,
      [theme.breakpoints.up('md')]: {
        left: `max(calc(50% + ${desktopPadding} / 2), calc(${desktopMinLeft} + ${desktopCardWidth} / 2))`,
        bottom: theme.spacing(2),
        transform: 'translateX(-50%)',
        maxWidth: '96vw',
      },
      [theme.breakpoints.down('md')]: {
        left: 12,
        right: 12,
        marginLeft: 'auto',
        marginRight: 'auto',
        maxWidth: theme.dimensions.mobileFloatingMaxWidth,
        bottom: theme.dimensions.floatingSheetBottomCss,
        width: 'auto',
      },
    },
    cardOuterShadow: {
      position: 'absolute',
      inset: 0,
      borderRadius: 24,
      pointerEvents: 'none',
      zIndex: 0,
      contain: 'layout style',
      boxShadow: cardOuterDrop,
      '@media (prefers-reduced-transparency: reduce)': {
        boxShadow: t.shadow.modal,
      },
      '@media (prefers-contrast: more)': {
        boxShadow: 'none',
      },
    },
    card: {
      position: 'relative',
      zIndex: 1,
      pointerEvents: 'auto',
      containerType: 'inline-size',
      touchAction: 'none',
      userSelect: 'none',
      '& button, & a': {
        touchAction: 'none',
      },
      // Pause decorative infinite ambient drift during active sheet drag/spring so 100% GPU
      // compositor budget goes to locked 120fps tracking.
      '&[data-sheet-morphing="true"] [data-ambient-anim="true"]': {
        animationPlayState: 'paused !important',
      },
      backgroundColor: t.surface.sheetGlass,
      backgroundImage: t.surface.glassSheen,
      // Pin sheen to a fixed top-anchored 360px height so collapsing to Mini Peek never
      // compresses the bottom gradient stop onto the 76px pill (zero color shift on settle).
      backgroundSize: '100% 360px',
      backgroundPosition: 'top left',
      backgroundRepeat: 'no-repeat',
      [theme.breakpoints.up('md')]: {
        width: desktopCardWidth,
        maxWidth: '94vw',
        borderRadius: 24,
        backgroundColor: t.surface.sheetGlass,
        backgroundImage: t.surface.glassSheen,
        backdropFilter: t.glass.sheetFilter,
        WebkitBackdropFilter: t.glass.sheetFilter,
        border: 'none',
        boxShadow: cardInnerRim,
        '@media (prefers-reduced-transparency: reduce)': {
          backgroundColor: t.surface.deck,
          backgroundImage: 'none',
          backdropFilter: 'none',
          WebkitBackdropFilter: 'none',
          boxShadow: cardInnerRim,
        },
        '@media (prefers-contrast: more)': {
          backgroundColor: t.surface.deck,
          backgroundImage: 'none',
          backdropFilter: 'none',
          WebkitBackdropFilter: 'none',
          border: t.glass.contrastBorder,
        },
      },
      [theme.breakpoints.down('md')]: {
        width: '100%',
        maxHeight: 'calc(100dvh - 168px)',
        overflow: 'visible',
        borderRadius: 24,
        backgroundColor: t.surface.sheetGlass,
        backgroundImage: t.surface.glassSheen,
        backdropFilter: t.glass.sheetFilter,
        WebkitBackdropFilter: t.glass.sheetFilter,
        border: 'none',
        boxShadow: cardInnerRim,
        '@media (prefers-reduced-transparency: reduce)': {
          backgroundColor: t.surface.deck,
          backgroundImage: 'none',
          backdropFilter: 'none',
          WebkitBackdropFilter: 'none',
          boxShadow: cardInnerRim,
        },
        '@media (prefers-contrast: more)': {
          backgroundColor: t.surface.deck,
          backgroundImage: 'none',
          backdropFilter: 'none',
          WebkitBackdropFilter: 'none',
          border: t.glass.contrastBorder,
        },
      },
    },
    sheetHandleWrap: {
      position: 'relative',
      zIndex: 2,
      appearance: 'none',
      border: 'none',
      background: 'transparent',
      width: '100%',
      minHeight: 18,
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      paddingTop: 7,
      paddingBottom: 5,
      touchAction: 'none',
      cursor: 'grab',
      '&::after': {
        content: '""',
        position: 'absolute',
        left: 0,
        right: 0,
        top: -14,
        bottom: -6,
      },
      '&:active': {
        cursor: 'grabbing',
      },
      [theme.breakpoints.up('md')]: {
        display: 'none',
      },
    },
    sheetHandle: {
      width: 36,
      height: 5,
      borderRadius: 999,
      backgroundColor: t.surface.handle,
      boxShadow: t.shadow.control,
      cursor: 'grab',
      '&:active': {
        cursor: 'grabbing',
        transform: t.press.icon,
      },
    },
    media: {
      height: theme.dimensions.popupImageHeight,
      overflow: 'hidden',
      borderTopLeftRadius: 16,
      borderTopRightRadius: 16,
      display: 'flex',
      flexDirection: 'column',
      justifyContent: 'flex-end',
    },
    header: {
      position: 'relative',
      zIndex: 2,
      display: 'flex',
      flexDirection: 'column',
      gap: 'clamp(2px, 0.8cqi, 4px)',
      padding: '2px clamp(12px, 3.8cqi, 16px) 6px',
      [theme.breakpoints.up('md')]: {
        paddingTop: 12,
      },
      touchAction: 'none',
      cursor: 'grab',
      '&:active': {
        cursor: 'grabbing',
      },
    },
    headerIconBtn: {
      position: 'relative',
      width: 28,
      height: 28,
      borderRadius: 999,
      // 44px touch target without enlarging the visual chip
      '&::after': {
        content: '""',
        position: 'absolute',
        top: '50%',
        left: '50%',
        transform: 'translate(-50%, -50%)',
        width: 'max(100%, 44px)',
        height: 'max(100%, 44px)',
      },
      border: 'none',
      color: t.text.onGlassSecondary,
      backgroundColor: t.surface.glassControl,
      // keep resting fill on touch hover so the chip never goes see-through
      '--omp-btn-rest-bg': t.surface.glassControl,
      boxShadow: t.shadow.glassControl,
      transition: `transform ${motion.fast}ms ${motion.easing}, background-color ${motion.fast}ms ${motion.easing}, color ${motion.fast}ms ${motion.easing}`,
      '@media (hover: hover)': {
        '&:hover': {
          backgroundColor: t.surface.glassControlHover,
        },
      },
      '&:active:not(:disabled):not(.Mui-disabled)': {
        transform: t.press.icon,
      },
    },
    addressRow: {
      display: 'flex',
      alignItems: 'center',
      gap: 6,
      minWidth: 0,
      width: '100%',
      minHeight: 24,
      paddingTop: 4,
      paddingBottom: 4,
    },
    addressText: {
      minWidth: 0,
      flex: 1,
    },
    metaRow: {
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'space-between',
      width: '100%',
      gap: 8,
    },
    content: {
      padding: '0 clamp(12px, 3.8cqi, 16px) 6px',
      '&:last-child': {
        paddingBottom: '6px',
      },
    },
    stateDetailBox: {
      marginTop: 4,
      marginBottom: 8,
      padding: theme.spacing(1, 1.5),
      borderRadius: 12,
      backgroundColor: t.surface.glassWell,
      boxShadow: t.shadow.glassWell,
      border: 'none',
      display: 'flex',
      flexDirection: 'column',
      gap: 4,
    },
    stateDetailRow: {
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: theme.spacing(1),
      fontSize: '0.75rem',
      lineHeight: 1.3,
    },
    stateDetailLabel: {
      color: t.text.onGlassSecondary,
      fontWeight: 600,
      display: 'inline-flex',
      alignItems: 'center',
      gap: 8,
      flexShrink: 0,
    },
    stateDetailValue: {
      color: t.text.primary,
      fontWeight: 700,
      fontVariantNumeric: 'tabular-nums',
      textAlign: 'right',
      overflow: 'hidden',
      textOverflow: 'ellipsis',
      whiteSpace: 'nowrap',
    },
    instrumentGrid: {
      display: 'grid',
      gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
    },
    coreGridTouch: {
      touchAction: 'none',
    },
    extraWrapOuter: {
      overflow: 'hidden',
      height: 0,
      opacity: 0,
    },
    extraGridWrap: {
      borderTop: `${t.lineWidth} solid ${t.surface.glassDivider}`,
      maxHeight: '34vh',
      overflowY: 'auto',
      touchAction: 'pan-y',
      overscrollBehavior: 'contain',
    },
    instrumentCell: {
      padding: 'clamp(8px, 2.9cqi, 14px) clamp(8px, 3.3cqi, 16px)',
      minWidth: 0,
      overflow: 'hidden',
      display: 'flex',
      flexDirection: 'column',
      justifyContent: 'center',
      position: 'relative',
    },
    cellBorderRight: {
      borderRight: `${t.lineWidth} solid ${t.surface.glassDivider}`,
    },
    cellBorderTop: {
      borderTop: `${t.lineWidth} solid ${t.surface.glassDivider}`,
    },
    metricLabel: {
      fontSize: 'clamp(0.66rem, 2.8cqi, 0.74rem)',
      fontWeight: 600,
      color: t.text.onGlassSecondary,
      letterSpacing: '0.01em',
      lineHeight: 1.15,
      marginBottom: 'clamp(1px, 0.4cqi, 3px)',
      whiteSpace: 'nowrap',
      overflow: 'hidden',
      textOverflow: 'ellipsis',
    },
    cellValueRow: {
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 'clamp(4px, 1.5cqi, 8px)',
      minWidth: 0,
    },
    metricPrimary: {
      fontFamily: t.font?.sans || theme.typography.fontFamily,
      fontSize: 'clamp(0.76rem, 4.3cqi, 1.32rem)',
      fontWeight: 800,
      fontVariantNumeric: 'tabular-nums',
      letterSpacing: '-0.025em',
      lineHeight: 1.1,
      color: t.text.primary,
      whiteSpace: 'nowrap',
      overflow: 'hidden',
      textOverflow: 'ellipsis',
      minWidth: 0,
    },
    metricUnit: {
      fontFamily: theme.typography.fontFamily,
      fontSize: 'clamp(0.69rem, 2.9cqi, 0.8rem)',
      fontWeight: 600,
      color: t.text.onGlassSecondary,
      // The literal space before the unit span is the whole gap (Law 8).
      marginLeft: 0,
      letterSpacing: 0,
    },
    cellBadge: {
      display: 'inline-flex',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 4,
      height: 'clamp(17px, 5.1cqi, 23px)',
      padding: '0 clamp(4.5px, 1.8cqi, 9px)',
      borderRadius: 999,
      fontSize: 'clamp(0.66rem, 2.55cqi, 0.7rem)',
      fontWeight: 700,
      fontVariantNumeric: 'tabular-nums',
      lineHeight: 1,
      whiteSpace: 'nowrap',
      flexShrink: 0,
      border: 'none',
      boxShadow: t.shadow.badge,
      backgroundColor: t.surface.subtle,
      color: t.text.primary,
    },
    cellSubLabel: {
      marginTop: 'clamp(4px, 1.5cqi, 7px)',
      fontSize: 'clamp(0.69rem, 2.65cqi, 0.72rem)',
      fontWeight: 500,
      color: t.text.onGlassSecondary,
      opacity: 0.86,
      fontVariantNumeric: 'tabular-nums',
      lineHeight: 1.25,
      whiteSpace: 'normal',
      overflowWrap: 'break-word',
    },
  };
});

const StatusCard = ({
  deviceId,
  position,
  onClose,
  onSheetHeightChange,
  onCollapsedChange,
  disableActions,
  desktopPadding = '0px',
  desktopMinLeft = '0px',
  hidden = false,
}) => {
  const { classes, cx } = useStyles({ desktopPadding, desktopMinLeft });
  const theme = useTheme();
  const tok = theme.tokens;
  const darkMode = theme.palette.mode === 'dark';
  // One easing curve + one duration set for every transition in the card.
  const ease = tok.motion.easing;
  const fast = tok.motion.duration.fast;
  const base = tok.motion.duration.base;
  const navigate = useNavigate();
  const dispatch = useDispatch();
  const t = useTranslation();

  const deviceReadonly = useDeviceReadonly();
  const readonly = useRestriction('readonly');
  const limitCommands = useRestriction('limitCommands');
  const user = useSelector((state) => state.session.user);
  const shareDisabled = useRestriction('disableShare');

  const device = useSelector((state) => state.devices.items[deviceId]);
  const deviceImage = device?.attributes?.deviceImage;
  const vehiclePreset = resolveVehiclePreset(device, user);
  const vehicleThumbSrc = getVehicleImageSrc(vehiclePreset, theme.palette.mode === 'dark');
  const vehicleLitSrc = vehiclePreset?.litSrc || null;
  const vehicleBrakeSrc = vehiclePreset?.brakeSrc || null;
  const sideOptics = vehiclePreset?.optics?.side || null;

  useEffect(() => {
    if (vehicleThumbSrc) preloadVehicleImage(vehicleThumbSrc);
    if (vehicleLitSrc) preloadVehicleImage(vehicleLitSrc);
    if (vehicleBrakeSrc) preloadVehicleImage(vehicleBrakeSrc);
  }, [vehicleThumbSrc, vehicleLitSrc, vehicleBrakeSrc]);
  const geofences = useSelector((state) => state.geofences.items);

  const positionAttributes = usePositionAttributes(t);
  const positionItems = useAttributePreference(
    'positionItems',
    'speed,power,ignition,dailyDistance,address',
  );

  const speedUnit = useAttributePreference('speedUnit', 'kmh');
  const distanceUnit = useAttributePreference('distanceUnit', 'km');
  const [addressCopied, setAddressCopied] = useState(false);
  const addressCopyTimerRef = useRef(null);
  const [addressExpanded, setAddressExpanded] = useState(false);
  const userTimezone = useAttributePreference('timezone', 'Asia/Karachi');
  const [anchorEl, setAnchorEl] = useState(null);
  const menuOpenedAtRef = useRef(0);
  const [collapsed, setCollapsed] = useState(false);
  const [expandedFull, setExpandedFull] = useState(false);
  const [sheetMorphing, setSheetMorphing] = useState(false);
  const isExpandedLayout = !collapsed || sheetMorphing;
  const showVehicleThumb = Boolean(vehicleThumbSrc && isExpandedLayout);
  const lastCardWidthRef = useRef(0);
  const lastRigTopRef = useRef(null);
  const measureLampMetrics = useCallback(
    (force = false) => {
      if (
        !force &&
        (dragRef.current.active ||
          morphRef.current.active ||
          cancelSpringRef.current ||
          cancelAddrExpandSpringRef.current ||
          closingRef.current)
      ) {
        return;
      }
      const cardEl = cardRef.current;
      const rigEl = vehicleRigRef.current;
      if (!cardEl || !rigEl) return;
      const cardRect = cardEl.getBoundingClientRect();
      const rigRect = rigEl.getBoundingClientRect();
      const next = computeCardLampMetrics(
        cardRect,
        rigRect,
        vehicleImgRef.current,
        sideOptics,
        'right',
      );
      if (!next) return;
      lastCardWidthRef.current = next.cardW;
      lastRigTopRef.current = Math.round(rigRect.top - cardRect.top);
      setLampMetrics((prev) => {
        if (
          prev.cardW === next.cardW &&
          Math.abs(prev.hl1X - next.hl1X) <= 1.5 &&
          Math.abs(prev.hl1Y - next.hl1Y) <= 1.5 &&
          Math.abs(prev.hl2X - next.hl2X) <= 1.5 &&
          Math.abs(prev.hl2Y - next.hl2Y) <= 1.5 &&
          Math.abs(prev.brakeX - next.brakeX) <= 1.5 &&
          Math.abs(prev.brakeY - next.brakeY) <= 1.5 &&
          Math.abs(prev.carCx - next.carCx) <= 1.5 &&
          Math.abs(prev.carCy - next.carCy) <= 1.5 &&
          Math.abs(prev.carRx - next.carRx) <= 1.5 &&
          Math.abs(prev.carRy - next.carRy) <= 1.5
        ) {
          return prev;
        }
        return next;
      });
    },
    [sideOptics],
  );

  useLayoutEffect(() => {
    if (!showVehicleThumb) return undefined;
    measureLampMetrics();
    if (typeof ResizeObserver === 'undefined') return undefined;
    const observer = new ResizeObserver((entries) => {
      if (
        dragRef.current.active ||
        morphRef.current.active ||
        cancelSpringRef.current ||
        cancelAddrExpandSpringRef.current ||
        closingRef.current
      ) {
        return;
      }
      const cardEl = cardRef.current;
      const rigEl = vehicleRigRef.current;
      const rigChanged = entries.some((entry) => entry.target === rigEl);
      if (!rigChanged && cardEl && rigEl) {
        const cardRect = cardEl.getBoundingClientRect();
        const rigRect = rigEl.getBoundingClientRect();
        const nextWidth = Math.round(cardRect.width);
        const nextRigTop = Math.round(rigRect.top - cardRect.top);
        if (
          lastCardWidthRef.current !== 0 &&
          Math.abs(nextWidth - lastCardWidthRef.current) < 1 &&
          lastRigTopRef.current !== null &&
          Math.abs(nextRigTop - lastRigTopRef.current) < 1
        ) {
          return;
        }
      }
      measureLampMetrics();
    });
    if (cardRef.current) observer.observe(cardRef.current);
    if (vehicleRigRef.current) observer.observe(vehicleRigRef.current);
    return () => observer.disconnect();
  }, [showVehicleThumb, measureLampMetrics, deviceId, vehicleThumbSrc]);
  const [entered, setEntered] = useState(false);
  const [closing, setClosing] = useState(false);
  const { coords: userCoords } = useUserLocation();
  const onSheetHeightChangeRef = useRef(onSheetHeightChange);
  onSheetHeightChangeRef.current = onSheetHeightChange;
  const reportedInitialHeightRef = useRef(false);
  const sheetWrapRef = useRef(null);
  const cardShadowRef = useRef(null);
  const cardRef = useRef(null);
  const cardBottomRimRef = useRef(null);
  const lampBottomEdgeRef = useRef(null);
  const handleWrapRef = useRef(null);
  const pendingBannerWrapRef = useRef(null);
  const headerMediaRef = useRef(null);
  const titleRef = useRef(null);
  const peekOverlayRef = useRef(null);
  const peekTitleMeasureRef = useRef(null);
  const peekPillGhostRef = useRef(null);
  const peekMoreGhostRef = useRef(null);
  const peekStripGhostRef = useRef(null);
  const rayLightingRef = useRef(null);
  const vehicleRigRef = useRef(null);
  const vehicleImgRef = useRef(null);
  const [lampMetrics, setLampMetrics] = useState({
    cardW: 0,
    hl1X: 219,
    hl1Y: 59,
    hl2X: 263,
    hl2Y: 62,
    brakeX: 348,
    brakeY: 47,
    carCx: 290,
    carCy: 56,
    carRx: 66,
    carRy: 32,
  });
  const lampCar = useMemo(
    () => ({
      cx: lampMetrics.carCx,
      cy: lampMetrics.carCy,
      rx: lampMetrics.carRx,
      ry: lampMetrics.carRy,
    }),
    [lampMetrics.carCx, lampMetrics.carCy, lampMetrics.carRx, lampMetrics.carRy],
  );
  const addressWrapRef = useRef(null);
  const addressInnerRef = useRef(null);
  const bodyWrapRef = useRef(null);
  const bodyInnerRef = useRef(null);
  const extraWrapRef = useRef(null);
  const extraInnerRef = useRef(null);
  const vehicleThumbWrapRef = useRef(null);
  const lampAtmosphereRef = useRef(null);
  const stateBadgeWrapRef = useRef(null);
  const stateBadgeRef = useRef(null);
  const peekMoreBtnRef = useRef(null);
  const zoneBadgeRef = useRef(null);
  const metaCaptionRef = useRef(null);
  const instrumentWellRef = useRef(null);
  const actionRowRef = useRef(null);
  const peekStripRef = useRef(null);
  const settleTimerRef = useRef(null);
  const pendingMorphStartRef = useRef(null);
  const pendingMorphSettleRef = useRef(null);
  const cancelSpringRef = useRef(null);
  const cancelAddrExpandSpringRef = useRef(null);
  const pendingAddrFromHRef = useRef(null);
  const dismissTimerRef = useRef(null);
  const closingRef = useRef(false);
  const prevDeviceIdRef = useRef(null);
  const detentRef = useRef({ collapsed: false, expandedFull: false });
  detentRef.current = { collapsed, expandedFull };
  const morphRef = useRef({
    active: false,
    p: 1,
    expH: 360,
    peekH: 76,
    travel: 284,
    bannerH: 0,
    titleScalePeek: 0.84,
    titleDyPeek: 0,
  });
  const dragRef = useRef({
    active: false,
    locked: false,
    touchId: null,
    mode: null,
    inExtraScroll: false,
    interruptedSpring: false,
    startX: 0,
    startY: 0,
    lastY: 0,
    samples: [],
    coreFullH: 210,
    extraFullH: 0,
    addressFullH: 0,
    startBodyH: 210,
    startExtraH: 0,
    startTranslateY: 0,
    startP: 1,
    dragOriginY: 0,
  });
  const suppressClickUntilRef = useRef(0);
  const moveRafRef = useRef(0);
  const pendingPointRef = useRef({ x: 0, y: 0 });
  const [confirmFuelModal, setConfirmFuelModal] = useState(false);
  const [fuelLogPending, setFuelLogPending] = useState(null);
  const [dismissedPendingIds, setDismissedPendingIds] = useState([]);
  const deviceRef = useRef(device);
  deviceRef.current = device;
  const dismissPromisesRef = useRef(new Map());
  useEffect(() => {
    setDismissedPendingIds([]);
  }, [deviceId]);
  const pendingRefuels = getPendingRefuels(device).filter(
    (item) => !dismissedPendingIds.includes(item.id),
  );
  const [sendingFuel, setSendingFuel] = useState(false);
  const [busyParkWatch, setBusyParkWatch] = useState(false);

  // Configurable Daily Distance, Top Speed, Drive Time & Parked/Moving Duration state
  const [dailySummary, setDailySummary] = useState(null);
  const [todayTrips, setTodayTrips] = useState(
    () => todayTripsCache.get(getTodayTripsCacheKey(deviceId, userTimezone)) || [],
  );
  const pendingTodayTripsRef = useRef(null);
  const dismissAnimRef = useRef(null);
  const [activityInfo, setActivityInfo] = useState(null);
  const [statusExpanded, setStatusExpanded] = useState(false);

  useEffect(() => {
    pendingTodayTripsRef.current = null;
    setTodayTrips(todayTripsCache.get(getTodayTripsCacheKey(deviceId, userTimezone)) || []);
  }, [deviceId, userTimezone]);

  // Parse user-configured positionItems from Map Preferences
  const configuredItems = (positionItems || 'speed,power,ignition,dailyDistance,address')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  const showAddress = configuredItems.includes('address');
  const metricKeys = configuredItems.filter((k) => k !== 'address');
  const extraMetricKeys = metricKeys.slice(4);
  const hasExtraMetrics = extraMetricKeys.length > 0;

  const measureSheetHeights = useCallback(() => {
    const extraFullH =
      hasExtraMetrics && extraInnerRef.current ? extraInnerRef.current.offsetHeight : 0;
    const curExtraWrapH = extraWrapRef.current ? extraWrapRef.current.offsetHeight : 0;
    const coreFullH = bodyInnerRef.current
      ? Math.max(0, bodyInnerRef.current.offsetHeight - curExtraWrapH)
      : 210;
    const addressFullH = addressInnerRef.current ? addressInnerRef.current.offsetHeight : 0;
    return { coreFullH, extraFullH, addressFullH };
  }, [hasExtraMetrics]);

  const clearMorphStyles = useCallback(() => {
    if (sheetWrapRef.current) {
      // Keep transition disabled while resetting transform so resting CSS `sheetMotion`
      // never animates the newly-collapsed card back from +travel px.
      sheetWrapRef.current.style.transition = 'none';
      sheetWrapRef.current.style.transform = '';
      sheetWrapRef.current.style.opacity = '';
      sheetWrapRef.current.style.willChange = 'auto';
    }
    if (cardRef.current) {
      cardRef.current.removeAttribute('data-sheet-morphing');
      cardRef.current.style.clipPath = '';
      cardRef.current.style.transform = '';
      cardRef.current.style.transformOrigin = '';
      cardRef.current.style.willChange = 'auto';
      cardRef.current.style.height = '';
      cardRef.current.style.overflow = '';
    }
    if (cardShadowRef.current) {
      cardShadowRef.current.style.bottom = '';
      cardShadowRef.current.style.transform = '';
      cardShadowRef.current.style.transformOrigin = '';
      cardShadowRef.current.style.willChange = 'auto';
    }
    if (cardBottomRimRef.current) {
      cardBottomRimRef.current.style.transform = '';
      cardBottomRimRef.current.style.opacity = '0';
    }
    if (lampBottomEdgeRef.current) {
      lampBottomEdgeRef.current.style.transform = '';
    }
    if (pendingBannerWrapRef.current) {
      pendingBannerWrapRef.current.style.opacity = '';
    }
    if (headerMediaRef.current) {
      headerMediaRef.current.style.transform = '';
    }
    if (titleRef.current) {
      titleRef.current.style.transform = '';
    }
    if (vehicleThumbWrapRef.current) {
      vehicleThumbWrapRef.current.style.opacity = '';
      vehicleThumbWrapRef.current.style.transform = '';
    }
    if (lampAtmosphereRef.current) {
      lampAtmosphereRef.current.style.opacity = '';
    }
    if (rayLightingRef.current) {
      rayLightingRef.current.style.opacity = '';
    }
    if (metaCaptionRef.current) {
      metaCaptionRef.current.style.opacity = '';
      metaCaptionRef.current.style.transform = '';
    }
    if (addressWrapRef.current) {
      addressWrapRef.current.style.transform = '';
    }
    if (bodyInnerRef.current) {
      bodyInnerRef.current.style.opacity = '';
      bodyInnerRef.current.style.transform = '';
    }
    if (peekOverlayRef.current) {
      peekOverlayRef.current.style.visibility = 'hidden';
    }
    if (peekPillGhostRef.current) {
      peekPillGhostRef.current.style.opacity = '0';
      peekPillGhostRef.current.style.transform = '';
    }
    if (peekMoreGhostRef.current) {
      peekMoreGhostRef.current.style.opacity = '0';
    }
    if (peekStripGhostRef.current) {
      peekStripGhostRef.current.style.opacity = '0';
      peekStripGhostRef.current.style.transform = '';
    }
    if (sheetWrapRef.current) {
      // Flush transform: 0 with transition: none before restoring CSS transitions.
      void sheetWrapRef.current.offsetWidth;
      sheetWrapRef.current.style.transition = '';
    }
  }, []);

  const cancelActiveSpring = useCallback(
    ({ preserveMorph = false } = {}) => {
      let hadActive = false;
      if (cancelSpringRef.current) {
        cancelSpringRef.current();
        cancelSpringRef.current = null;
        hadActive = true;
      }
      if (cancelAddrExpandSpringRef.current) {
        cancelAddrExpandSpringRef.current();
        cancelAddrExpandSpringRef.current = null;
        hadActive = true;
      }
      if (!preserveMorph) {
        morphRef.current.active = false;
        pendingMorphStartRef.current = null;
        pendingMorphSettleRef.current = null;
        clearMorphStyles();
      }
      return hadActive;
    },
    [clearMorphStyles],
  );

  // Single source of truth for Expanded (p = 1) <-> Mini Peek (p = 0) choreography.
  // Writes ONLY compositor properties (transform, opacity, clip-path) — zero layout thrash,
  // zero backdrop-filter reallocation, and 100% reversible at any slow-drag speed.
  const applyScrubProgress = useCallback(
    (rawP) => {
      const m = morphRef.current;
      m.p = rawP;
      const p = Math.max(0, Math.min(1, rawP));
      const { expH, travel, bannerH, titleScalePeek, titleDyPeek } = m;
      const delta = (1 - p) * travel;
      const bannerShiftY = bannerH > 0 ? -bannerH * (1 - p) : 0;

      if (rawP < 0) {
        const downPx = rubberband(-rawP * travel, 180, 0.5);
        if (sheetWrapRef.current) {
          sheetWrapRef.current.style.transition = 'none';
          sheetWrapRef.current.style.transform = `translate3d(0, ${(travel + downPx).toFixed(2)}px, 0)`;
        }
        if (cardRef.current) {
          cardRef.current.style.transform = '';
          cardRef.current.style.clipPath = `inset(0px 0px ${travel.toFixed(2)}px 0px round 24px)`;
        }
        if (cardShadowRef.current) {
          const shadowScaleY = Math.max(0.05, (expH - travel) / Math.max(1, expH));
          cardShadowRef.current.style.transformOrigin = 'top center';
          cardShadowRef.current.style.transform = `scaleY(${shadowScaleY.toFixed(4)})`;
        }
        if (cardBottomRimRef.current) {
          cardBottomRimRef.current.style.transform = `translate3d(0, ${(-travel).toFixed(2)}px, 0)`;
          cardBottomRimRef.current.style.opacity = '1';
        }
        if (lampBottomEdgeRef.current) {
          lampBottomEdgeRef.current.style.transform = `translate3d(0, ${(-travel).toFixed(2)}px, 0)`;
        }
        onSheetHeightChangeRef.current?.(Math.max(0, expH - travel - downPx), { animated: false });
      } else if (rawP > 1) {
        const overPx = rubberband((rawP - 1) * travel, 180, 0.45);
        const stretch = 1 + overPx / Math.max(260, expH * 2.4);
        if (sheetWrapRef.current) {
          sheetWrapRef.current.style.transition = 'none';
          sheetWrapRef.current.style.transform = `translate3d(0, ${(-overPx * 0.35).toFixed(2)}px, 0)`;
        }
        if (cardRef.current) {
          cardRef.current.style.clipPath = 'none';
          cardRef.current.style.transformOrigin = 'bottom center';
          cardRef.current.style.transform = `scaleY(${stretch.toFixed(4)})`;
        }
        if (cardShadowRef.current) {
          cardShadowRef.current.style.transformOrigin = 'bottom center';
          cardShadowRef.current.style.transform = `scaleY(${stretch.toFixed(4)})`;
        }
        if (cardBottomRimRef.current) {
          cardBottomRimRef.current.style.opacity = '0';
        }
        if (lampBottomEdgeRef.current) {
          lampBottomEdgeRef.current.style.transform = '';
        }
        onSheetHeightChangeRef.current?.(expH * stretch + overPx * 0.35, { animated: false });
      } else {
        if (sheetWrapRef.current) {
          sheetWrapRef.current.style.transition = 'none';
          sheetWrapRef.current.style.transform = `translate3d(0, ${delta.toFixed(2)}px, 0)`;
        }
        if (cardRef.current) {
          cardRef.current.style.transform = '';
          cardRef.current.style.clipPath =
            delta > 0.25 ? `inset(0px 0px ${delta.toFixed(2)}px 0px round 24px)` : 'none';
        }
        if (cardShadowRef.current) {
          if (delta > 0.25) {
            const shadowScaleY = Math.max(0.05, (expH - delta) / Math.max(1, expH));
            cardShadowRef.current.style.transformOrigin = 'top center';
            cardShadowRef.current.style.transform = `scaleY(${shadowScaleY.toFixed(4)})`;
          } else {
            cardShadowRef.current.style.transform = '';
          }
        }
        if (cardBottomRimRef.current) {
          cardBottomRimRef.current.style.transform = `translate3d(0, ${(-delta).toFixed(2)}px, 0)`;
          cardBottomRimRef.current.style.opacity = delta > 0.5 ? '1' : '0';
        }
        if (lampBottomEdgeRef.current) {
          lampBottomEdgeRef.current.style.transform =
            delta > 0.25 ? `translate3d(0, ${(-delta).toFixed(2)}px, 0)` : '';
        }
        onSheetHeightChangeRef.current?.(Math.max(0, expH - delta), { animated: false });
      }

      if (pendingBannerWrapRef.current && bannerH > 0) {
        pendingBannerWrapRef.current.style.opacity = smoothstep(0.55, 1, p).toFixed(3);
      }
      if (headerMediaRef.current && bannerH > 0) {
        headerMediaRef.current.style.transform = `translate3d(0, ${bannerShiftY.toFixed(2)}px, 0)`;
      }

      // Lead (shared anchor): title smoothly scales & aligns between Expanded and Mini Peek
      if (titleRef.current && vehicleThumbSrc) {
        const t = 1 - p;
        const sc = 1 - (1 - titleScalePeek) * t;
        titleRef.current.style.transform = `translate3d(0, ${(titleDyPeek * t).toFixed(2)}px, 0) scale(${sc.toFixed(4)})`;
      }

      // Expanded support group (clears cleanly by p = 0.36-0.40 BEFORE Mini Peek enters at p = 0.34,
      // eliminating overlap between vehicle cutout / More button and address / body / peek strip).
      const carVis = smoothstep(0.38, 0.96, p);
      if (vehicleThumbWrapRef.current) {
        const carT = 1 - carVis;
        vehicleThumbWrapRef.current.style.opacity = carVis.toFixed(3);
        vehicleThumbWrapRef.current.style.transform = `translate3d(${(10 * carT).toFixed(2)}px, ${(3 * carT).toFixed(2)}px, 0) scale(${(1 - 0.06 * carT).toFixed(4)})`;
      }

      // Decoration (optical interior car fog only — card-edge catchlights stay static/lit!)
      const fogVis = smoothstep(0.38, 0.94, p);
      if (lampAtmosphereRef.current) {
        lampAtmosphereRef.current.style.opacity = fogVis.toFixed(3);
      }
      if (rayLightingRef.current) {
        rayLightingRef.current.style.opacity = fogVis.toFixed(3);
      }

      // Support (Row 1): liveness caption clears cleanly before Mini Peek pill enters
      const metaVis = smoothstep(0.4, 0.88, p);
      if (metaCaptionRef.current) {
        metaCaptionRef.current.style.opacity = metaVis.toFixed(3);
        metaCaptionRef.current.style.transform = `translate3d(0, ${(-4 * (1 - metaVis)).toFixed(2)}px, 0)`;
      }

      // Support (Row 2): address + zone pill clears cleanly before 1-line peek strip enters
      const addrVis = smoothstep(0.38, 0.86, p);
      if (addressWrapRef.current) {
        addressWrapRef.current.style.opacity = addrVis.toFixed(3);
        addressWrapRef.current.style.transform = `translate3d(0, ${(-4 * (1 - addrVis)).toFixed(2)}px, 0)`;
      }

      // Support (carried as ONE unified block — clears before Mini Peek strip so lower deck
      // never bleeds behind collapsed text)
      const bodyVis = smoothstep(0.36, 0.88, p);
      if (bodyInnerRef.current) {
        bodyInnerRef.current.style.opacity = bodyVis.toFixed(3);
        bodyInnerRef.current.style.transform = `translate3d(0, ${(bannerShiftY + 8 * (1 - bodyVis)).toFixed(2)}px, 0)`;
      }

      // Mini Peek support group: enters TOGETHER below p = 0.34 (no stagger on high-frequency UI)
      const showPeekOverlay = p < 0.36;
      if (peekOverlayRef.current) {
        peekOverlayRef.current.style.visibility = showPeekOverlay ? 'visible' : 'hidden';
      }
      if (showPeekOverlay) {
        const peekVis = smoothstep(0.66, 1.0, 1 - p);
        if (peekPillGhostRef.current) {
          peekPillGhostRef.current.style.opacity = peekVis.toFixed(3);
          peekPillGhostRef.current.style.transform = `translate3d(0, ${(4 * (1 - peekVis)).toFixed(2)}px, 0) scale(${(0.96 + 0.04 * peekVis).toFixed(4)})`;
        }
        if (peekMoreGhostRef.current) {
          peekMoreGhostRef.current.style.opacity = peekVis.toFixed(3);
        }
        if (peekStripGhostRef.current) {
          peekStripGhostRef.current.style.opacity = peekVis.toFixed(3);
          peekStripGhostRef.current.style.transform = `translate3d(0, ${(4 * (1 - peekVis)).toFixed(2)}px, 0)`;
        }
      }
    },
    [vehicleThumbSrc],
  );

  const initMorphGeometry = useCallback(
    ({ fromCollapsed, peekHOverride = null, initialP, skipInitialApply = false }) => {
      // Only mutate wrapper heights before measuring when expanding from collapsed
      // (when dragging down from expanded, heights are already settled — writing before
      // reading would force a synchronous layout thrash on the first drag frame).
      if (fromCollapsed) {
        if (bodyWrapRef.current) {
          bodyWrapRef.current.style.transition = 'none';
          bodyWrapRef.current.style.height = 'auto';
        }
        if (addressWrapRef.current) {
          addressWrapRef.current.style.transition = 'none';
          addressWrapRef.current.style.height = 'auto';
          addressWrapRef.current.style.opacity = '1';
        }
        if (extraWrapRef.current) {
          extraWrapRef.current.style.transition = 'none';
          extraWrapRef.current.style.height = '0px';
          extraWrapRef.current.style.opacity = '0';
        }
      }

      // Batch all DOM layout reads BEFORE any style writes to prevent forced synchronous layout.
      const expH = cardRef.current?.getBoundingClientRect().height || 360;
      const handleRect = handleWrapRef.current?.getBoundingClientRect();
      const headerRect = headerMediaRef.current?.getBoundingClientRect();
      // Measure the exact vertical gap occupied between the handle and headerMedia
      // (includes PendingRefuelBanner margins/spacing that .height alone misses).
      const bannerH =
        handleRect && headerRect
          ? Math.max(0, headerRect.top - handleRect.bottom)
          : pendingBannerWrapRef.current?.getBoundingClientRect().height || 0;
      let peekH = peekHOverride || 76;
      if (!fromCollapsed) {
        const handleH = handleRect?.height || 0;
        const overlayH = peekOverlayRef.current?.getBoundingClientRect().height || 58;
        peekH = Math.min(expH - 20, Math.max(54, handleH + overlayH));
      }

      let titleScalePeek = 1;
      let titleDyPeek = 0;
      if (vehicleThumbSrc && titleRef.current && peekTitleMeasureRef.current) {
        const tr = titleRef.current.getBoundingClientRect();
        const pr = peekTitleMeasureRef.current.getBoundingClientRect();
        if (tr.height > 0 && pr.height > 0) {
          titleScalePeek = Math.min(1, Math.max(0.75, pr.height / tr.height));
          titleDyPeek = pr.top - tr.top;
        } else {
          titleScalePeek = 0.84;
        }
      }

      if (!fromCollapsed) {
        if (bodyWrapRef.current) bodyWrapRef.current.style.transition = 'none';
        if (addressWrapRef.current) addressWrapRef.current.style.transition = 'none';
        if (extraWrapRef.current) extraWrapRef.current.style.transition = 'none';
      }

      morphRef.current = {
        active: true,
        p: initialP,
        expH,
        peekH,
        travel: Math.max(1, expH - peekH),
        bannerH,
        titleScalePeek,
        titleDyPeek,
      };

      if (cardRef.current) {
        cardRef.current.setAttribute('data-sheet-morphing', 'true');
      }
      if (sheetWrapRef.current) {
        sheetWrapRef.current.style.transition = 'none';
        sheetWrapRef.current.style.willChange = 'transform';
      }
      if (cardShadowRef.current) {
        cardShadowRef.current.style.willChange = 'transform';
      }

      if (!skipInitialApply) {
        applyScrubProgress(initialP);
      }
      if (fromCollapsed && lastCardWidthRef.current === 0) {
        measureLampMetrics(true);
      }
      return morphRef.current;
    },
    [applyScrubProgress, measureLampMetrics, vehicleThumbSrc],
  );

  const finalizeSettledDom = useCallback(
    (targetCollapsed) => {
      if (addressWrapRef.current) {
        addressWrapRef.current.style.transition = '';
        addressWrapRef.current.style.height = targetCollapsed ? '0px' : 'auto';
        addressWrapRef.current.style.opacity = targetCollapsed ? '0' : '1';
      }
      if (extraWrapRef.current) {
        extraWrapRef.current.style.transition = '';
        extraWrapRef.current.style.height = '0px';
        extraWrapRef.current.style.opacity = '0';
      }
      if (bodyWrapRef.current) {
        bodyWrapRef.current.style.transition = '';
        bodyWrapRef.current.style.height = targetCollapsed ? '0px' : 'auto';
      }
      clearMorphStyles();
      if (pendingTodayTripsRef.current) {
        const queuedTrips = pendingTodayTripsRef.current;
        pendingTodayTripsRef.current = null;
        setTodayTrips(queuedTrips);
      }
      if (
        !targetCollapsed &&
        lastCardWidthRef.current === 0 &&
        typeof requestAnimationFrame !== 'undefined'
      ) {
        requestAnimationFrame(() => measureLampMetrics());
      }
    },
    [clearMorphStyles, measureLampMetrics],
  );

  const settleMorphToDetent = useCallback(
    (targetCollapsed) => {
      morphRef.current.active = false;
      morphRef.current.p = targetCollapsed ? 0 : 1;
      if (targetCollapsed === detentRef.current.collapsed && !sheetMorphing) {
        finalizeSettledDom(targetCollapsed);
        return;
      }
      pendingMorphSettleRef.current = { targetCollapsed };
      if (targetCollapsed) {
        setStatusExpanded(false);
        setAddressExpanded(false);
        setExpandedFull(false);
      }
      setCollapsed(targetCollapsed);
      setSheetMorphing(false);
    },
    [finalizeSettledDom, sheetMorphing],
  );

  const startMorphSpringLoop = useCallback(
    (targetCollapsed, velocityPxPerSec = 0, fromDrag = false) => {
      if (cancelSpringRef.current) {
        cancelSpringRef.current();
        cancelSpringRef.current = null;
      }
      const toP = targetCollapsed ? 0 : 1;
      const fromP = morphRef.current.p;
      const travel = Math.max(1, morphRef.current.travel);
      const vp = -velocityPxPerSec / travel;
      const hasMomentum = fromDrag && Math.abs(velocityPxPerSec) > 80;
      // /gestures rule: subtle bounce ONLY on drag flicks (force applied);
      // tap/programmatic toggles are critically damped (zero bounce).
      const dampingRatio = fromDrag ? (hasMomentum ? 0.85 : 0.93) : 1.0;
      const response = fromDrag ? 0.23 : targetCollapsed ? 0.24 : 0.26;
      let settled = false;
      const cancel = animateSpring({
        from: fromP,
        to: toP,
        velocity: vp,
        dampingRatio,
        response,
        precision: 0.002,
        velocityPrecision: 0.02,
        onUpdate: (nextP) => {
          applyScrubProgress(nextP);
        },
        onComplete: () => {
          settled = true;
          cancelSpringRef.current = null;
          settleMorphToDetent(targetCollapsed);
        },
      });
      if (!settled) {
        cancelSpringRef.current = cancel;
      }
    },
    [applyScrubProgress, settleMorphToDetent],
  );

  const runMorphSpring = useCallback(
    (targetCollapsed, velocityPxPerSec = 0, { fromDrag = false } = {}) => {
      if (!morphRef.current.active) {
        if (detentRef.current.collapsed === targetCollapsed) return;
        if (detentRef.current.collapsed) {
          const peekH = cardRef.current?.getBoundingClientRect().height || 76;
          pendingMorphStartRef.current = {
            mode: 'spring',
            peekH,
            initialP: 0,
            targetCollapsed,
            velocityPxPerSec,
            fromDrag,
          };
          setSheetMorphing(true);
          return;
        }
        initMorphGeometry({ fromCollapsed: false, initialP: 1 });
      }
      startMorphSpringLoop(targetCollapsed, velocityPxPerSec, fromDrag);
    },
    [initMorphGeometry, startMorphSpringLoop],
  );

  // Synchronous pre-paint commits for morph entry from Mini Peek and settle cleanup
  // (zero flash, zero flushSync).
  useLayoutEffect(() => {
    if (sheetMorphing && pendingMorphStartRef.current) {
      const req = pendingMorphStartRef.current;
      pendingMorphStartRef.current = null;
      const applyLiveDrag = req.mode === 'drag' && dragRef.current.active;
      initMorphGeometry({
        fromCollapsed: true,
        peekHOverride: req.peekH,
        initialP: req.initialP,
        skipInitialApply: applyLiveDrag,
      });
      if (req.mode === 'spring') {
        startMorphSpringLoop(req.targetCollapsed, req.velocityPxPerSec, req.fromDrag);
      } else if (applyLiveDrag) {
        const travel = Math.max(1, morphRef.current.travel);
        const liveRawP =
          dragRef.current.startP - (dragRef.current.lastY - dragRef.current.dragOriginY) / travel;
        applyScrubProgress(liveRawP);
      }
    } else if (!sheetMorphing && pendingMorphSettleRef.current) {
      const req = pendingMorphSettleRef.current;
      pendingMorphSettleRef.current = null;
      finalizeSettledDom(req.targetCollapsed);
    }
  }, [
    sheetMorphing,
    collapsed,
    initMorphGeometry,
    startMorphSpringLoop,
    applyScrubProgress,
    finalizeSettledDom,
  ]);

  const animateSheetSpring = useCallback(
    ({
      nextCollapsed,
      velocityPxPerSec = 0,
      extraFullH,
      addressFullH,
      targetExtraH,
      targetAddrH,
      targetBodyH,
      curAddrH,
      curExtraH,
      curBodyWrapH,
      curTranslateY,
      isBodyHeightChanging,
      onSettled,
    }) => {
      const finalizeDetentStyles = () => {
        if (dragRef.current.locked) return;
        if (addressWrapRef.current) {
          addressWrapRef.current.style.transition = '';
          addressWrapRef.current.style.height = nextCollapsed ? '0px' : 'auto';
          addressWrapRef.current.style.opacity = nextCollapsed ? '0' : '1';
        }
        if (extraWrapRef.current) {
          extraWrapRef.current.style.transition = '';
          extraWrapRef.current.style.height = `${targetExtraH}px`;
          extraWrapRef.current.style.opacity = targetExtraH > 0 ? '1' : '0';
        }
        if (bodyWrapRef.current) {
          bodyWrapRef.current.style.transition = '';
          bodyWrapRef.current.style.height = nextCollapsed ? '0px' : 'auto';
        }
        if (sheetWrapRef.current) {
          sheetWrapRef.current.style.transition = '';
          sheetWrapRef.current.style.transform = '';
          sheetWrapRef.current.style.opacity = '';
          sheetWrapRef.current.style.willChange = 'auto';
        }
        onSettled?.();
        if (
          !nextCollapsed &&
          lastCardWidthRef.current === 0 &&
          typeof requestAnimationFrame !== 'undefined'
        ) {
          requestAnimationFrame(() => measureLampMetrics());
        }
      };

      const bodyFrom = curBodyWrapH - curTranslateY;
      let springMode = null;
      let from = 0;
      let to = 0;

      if (isBodyHeightChanging && Math.abs(bodyFrom - targetBodyH) >= 0.5) {
        springMode = 'body';
        from = bodyFrom;
        to = targetBodyH;
      } else if (Math.abs(curExtraH - targetExtraH) >= 0.5) {
        springMode = 'extra';
        from = curExtraH;
        to = targetExtraH;
      } else if (Math.abs(curAddrH - targetAddrH) >= 0.5) {
        springMode = 'addr';
        from = curAddrH;
        to = targetAddrH;
      } else if (Math.abs(curTranslateY) >= 0.5) {
        springMode = 'translate';
        from = -curTranslateY;
        to = 0;
      }

      if (!springMode) {
        finalizeDetentStyles();
        return;
      }

      if (addressWrapRef.current) addressWrapRef.current.style.transition = 'none';
      if (extraWrapRef.current) extraWrapRef.current.style.transition = 'none';
      if (bodyWrapRef.current) bodyWrapRef.current.style.transition = 'none';
      if (sheetWrapRef.current) sheetWrapRef.current.style.transition = 'none';

      if (springMode === 'body') {
        if (sheetWrapRef.current) sheetWrapRef.current.style.willChange = 'transform';
      } else if (springMode === 'extra') {
        if (bodyWrapRef.current) {
          bodyWrapRef.current.style.height = 'auto';
        }
        if (curTranslateY !== 0 && sheetWrapRef.current) {
          sheetWrapRef.current.style.willChange = 'transform';
        }
      } else if (springMode === 'addr') {
        if (bodyWrapRef.current && !nextCollapsed) {
          bodyWrapRef.current.style.height = 'auto';
        }
      } else if (springMode === 'translate') {
        if (sheetWrapRef.current) sheetWrapRef.current.style.willChange = 'transform';
      }

      const span = to - from;
      const hasMomentum = Math.abs(velocityPxPerSec) > 40;
      let settled = false;

      const cancel =
        springMode === 'translate' && sheetWrapRef.current
          ? animateSpringWAAPI(sheetWrapRef.current, {
              from,
              to: 0,
              velocity: -velocityPxPerSec,
              dampingRatio: hasMomentum ? 0.85 : 1.0,
              response: 0.22,
              precision: 0.5,
              velocityPrecision: 8,
              buildTransform: (x) => `translate3d(0, ${(-x).toFixed(2)}px, 0)`,
              onComplete: () => {
                settled = true;
                cancelSpringRef.current = null;
                finalizeDetentStyles();
              },
            })
          : animateSpring({
              from,
              to,
              velocity: -velocityPxPerSec,
              dampingRatio: hasMomentum ? 0.85 : 1.0,
              response: 0.22,
              precision: 0.5,
              velocityPrecision: 8,
              onUpdate: (x) => {
                const progress = span !== 0 ? (x - from) / span : 1;
                if (springMode === 'body') {
                  if (x < 0) {
                    if (bodyWrapRef.current) bodyWrapRef.current.style.height = '0px';
                    if (addressWrapRef.current) {
                      addressWrapRef.current.style.height = '0px';
                      addressWrapRef.current.style.opacity = '0';
                    }
                    if (extraWrapRef.current) {
                      extraWrapRef.current.style.height = '0px';
                      extraWrapRef.current.style.opacity = '0';
                    }
                    if (sheetWrapRef.current) {
                      sheetWrapRef.current.style.transform = `translate3d(0, ${(-x).toFixed(2)}px, 0)`;
                    }
                  } else {
                    if (sheetWrapRef.current) {
                      sheetWrapRef.current.style.transform = 'translate3d(0, 0px, 0)';
                    }
                    if (bodyWrapRef.current) {
                      bodyWrapRef.current.style.height = `${x.toFixed(2)}px`;
                    }
                    if (addressWrapRef.current) {
                      const nextAddrH = Math.max(0, curAddrH + (targetAddrH - curAddrH) * progress);
                      const addrOpacity =
                        addressFullH > 0
                          ? Math.max(0, Math.min(1, (nextAddrH / addressFullH) * 1.4))
                          : nextCollapsed
                            ? 0
                            : 1;
                      addressWrapRef.current.style.height = `${nextAddrH.toFixed(2)}px`;
                      addressWrapRef.current.style.opacity = `${addrOpacity.toFixed(3)}`;
                    }
                    if (extraWrapRef.current && curExtraH !== targetExtraH) {
                      const nextExtraH = Math.max(
                        0,
                        curExtraH + (targetExtraH - curExtraH) * progress,
                      );
                      const extraOpacity =
                        extraFullH > 0
                          ? Math.max(0, Math.min(1, nextExtraH / Math.max(1, extraFullH * 0.65)))
                          : 0;
                      extraWrapRef.current.style.height = `${nextExtraH.toFixed(2)}px`;
                      extraWrapRef.current.style.opacity = `${extraOpacity.toFixed(3)}`;
                    }
                  }
                } else if (springMode === 'extra') {
                  const clampedExtraH = Math.max(0, x);
                  if (extraWrapRef.current) {
                    extraWrapRef.current.style.height = `${clampedExtraH.toFixed(2)}px`;
                    extraWrapRef.current.style.opacity =
                      extraFullH > 0
                        ? `${Math.min(1, clampedExtraH / Math.max(1, extraFullH * 0.65)).toFixed(3)}`
                        : '0';
                  }
                  if (curTranslateY !== 0 && sheetWrapRef.current) {
                    const p = Math.min(1, Math.max(0, progress));
                    sheetWrapRef.current.style.transform = `translate3d(0, ${(curTranslateY * (1 - p)).toFixed(2)}px, 0)`;
                  }
                } else if (springMode === 'addr') {
                  const clampedAddrH = Math.max(0, x);
                  if (addressWrapRef.current) {
                    addressWrapRef.current.style.height = `${clampedAddrH.toFixed(2)}px`;
                    addressWrapRef.current.style.opacity =
                      addressFullH > 0
                        ? `${Math.min(1, (clampedAddrH / addressFullH) * 1.4).toFixed(3)}`
                        : nextCollapsed
                          ? '0'
                          : '1';
                  }
                }
              },
              onComplete: () => {
                settled = true;
                cancelSpringRef.current = null;
                finalizeDetentStyles();
              },
            });

      if (!settled) {
        cancelSpringRef.current = cancel;
      }
    },
    [measureLampMetrics],
  );

  const applyDetentStyles = useCallback(
    (nextCollapsed, nextExpandedFull, animate = true, velocityPxPerSec = 0, onSettled = null) => {
      cancelActiveSpring();
      clearTimeout(settleTimerRef.current);
      settleTimerRef.current = null;
      const { coreFullH, extraFullH, addressFullH } = measureSheetHeights();
      const targetExtraH = !nextCollapsed && nextExpandedFull && hasExtraMetrics ? extraFullH : 0;
      const targetAddrH = nextCollapsed ? 0 : addressFullH;
      const targetBodyH = nextCollapsed ? 0 : coreFullH + targetExtraH;

      if (!animate) {
        if (sheetWrapRef.current) {
          sheetWrapRef.current.style.transition = '';
          sheetWrapRef.current.style.transform = '';
          sheetWrapRef.current.style.opacity = '';
          sheetWrapRef.current.style.willChange = 'auto';
        }
        if (addressWrapRef.current) {
          addressWrapRef.current.style.transition = '';
          addressWrapRef.current.style.height = nextCollapsed ? '0px' : 'auto';
          addressWrapRef.current.style.opacity = nextCollapsed ? '0' : '1';
        }
        if (extraWrapRef.current) {
          extraWrapRef.current.style.transition = '';
          extraWrapRef.current.style.height = `${targetExtraH}px`;
          extraWrapRef.current.style.opacity = targetExtraH > 0 ? '1' : '0';
        }
        if (bodyWrapRef.current) {
          bodyWrapRef.current.style.transition = '';
          bodyWrapRef.current.style.height = nextCollapsed ? '0px' : 'auto';
        }
        onSettled?.();
        return;
      }

      const curAddrH = addressWrapRef.current?.offsetHeight ?? 0;
      const curExtraH = extraWrapRef.current?.offsetHeight ?? 0;
      const curBodyWrapH = bodyWrapRef.current?.offsetHeight ?? 0;
      let curTranslateY = 0;
      if (sheetWrapRef.current?.style.transform) {
        const match = sheetWrapRef.current.style.transform.match(
          /translate(?:3d\(\s*0(?:px)?,\s*|Y\()([-\d.]+)px/,
        );
        if (match) curTranslateY = Number(match[1]) || 0;
      }
      const isBodyHeightChanging =
        nextCollapsed ||
        curBodyWrapH < coreFullH - 2 ||
        (!hasExtraMetrics && curBodyWrapH > coreFullH + 2);

      animateSheetSpring({
        nextCollapsed,
        velocityPxPerSec,
        extraFullH,
        addressFullH,
        targetExtraH,
        targetAddrH,
        targetBodyH,
        curAddrH,
        curExtraH,
        curBodyWrapH,
        curTranslateY,
        isBodyHeightChanging,
        onSettled,
      });
    },
    [cancelActiveSpring, measureSheetHeights, hasExtraMetrics, animateSheetSpring],
  );

  const expandFromPeek = useCallback(
    (nextExpandedFull = false, velocityPxPerSec = 0) => {
      if (!detentRef.current.collapsed && !morphRef.current.active) {
        setExpandedFull(nextExpandedFull);
        applyDetentStyles(false, nextExpandedFull, true, velocityPxPerSec);
        return;
      }
      runMorphSpring(false, velocityPxPerSec, { fromDrag: false });
    },
    [applyDetentStyles, runMorphSpring],
  );

  const collapseToPeekAnimated = useCallback(
    (velocityPxPerSec = 0) => {
      if (detentRef.current.collapsed && !morphRef.current.active) return;
      runMorphSpring(true, velocityPxPerSec, { fromDrag: false });
    },
    [runMorphSpring],
  );

  useEffect(
    () => () => {
      cancelActiveSpring();
      if (dismissAnimRef.current) {
        dismissAnimRef.current.cancel();
        dismissAnimRef.current = null;
      }
      clearTimeout(settleTimerRef.current);
      clearTimeout(dismissTimerRef.current);
    },
    [cancelActiveSpring],
  );
  // Initialize and slide-up entrance animation only when opening from closed; switching
  // directly between vehicles keeps the sheet docked without dropping off-screen.
  useLayoutEffect(() => {
    const wasOpen = Boolean(prevDeviceIdRef.current);
    prevDeviceIdRef.current = deviceId;
    if (dismissAnimRef.current) {
      dismissAnimRef.current.cancel();
      dismissAnimRef.current = null;
    }
    clearTimeout(dismissTimerRef.current);
    dismissTimerRef.current = null;
    closingRef.current = false;
    setClosing(false);
    setSheetMorphing(false);
    setCollapsed(false);
    setExpandedFull(false);
    setStatusExpanded(false);
    setAddressExpanded(false);
    if (sheetWrapRef.current) {
      sheetWrapRef.current.style.transition = '';
      sheetWrapRef.current.style.transform = '';
      sheetWrapRef.current.style.opacity = '';
      sheetWrapRef.current.style.willChange = 'auto';
    }
    applyDetentStyles(false, false, false);
    if (!wasOpen) {
      setEntered(false);
      let raf2 = 0;
      const raf1 = requestAnimationFrame(() => {
        raf2 = requestAnimationFrame(() => {
          setEntered(true);
        });
      });
      return () => {
        cancelAnimationFrame(raf1);
        cancelAnimationFrame(raf2);
      };
    }
    setEntered(true);
    return undefined;
  }, [deviceId, applyDetentStyles]);

  // Fetch today's summary (Daily Distance, Max Speed, Drive Time) + 7-day events/trips/stops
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
        // Coalesce trips so traffic stops (deviceStopped with ACC ON) or <5m stops never split a trip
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

        // Only ACC OFF ends a driving trip (never deviceStopped while ACC is ON)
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

        // Active trip start is the continuous ignition session start (never reset by traffic deviceStopped/deviceMoving)
        const engineOnSince = continuousDriveStart || lastIgnitionOn || lastMovingEvt;
        const movingSince = engineOnSince;
        const startOfDayMs = new Date(startOfDay).getTime();
        const filteredTodayTrips = coalescedDesc
          .filter((tr) => new Date(tr.endTime || tr.startTime).getTime() >= startOfDayMs)
          .reverse();
        todayTripsCache.set(getTodayTripsCacheKey(deviceId, userTimezone), filteredTodayTrips);
        if (morphRef.current.active) {
          pendingTodayTripsRef.current = filteredTodayTrips;
        } else {
          setTodayTrips(filteredTodayTrips);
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
      }
    };

    loadTelemetryHistory();
    return () => {
      cancelled = true;
    };
  }, [deviceId, movingVal, userTimezone]);

  // Listen for car marker or search-avatar click to slide sheet back up into default 4-cell view
  useEffect(() => {
    const onExpandSheet = () => {
      if (dismissAnimRef.current) {
        dismissAnimRef.current.cancel();
        dismissAnimRef.current = null;
      }
      clearTimeout(dismissTimerRef.current);
      dismissTimerRef.current = null;
      closingRef.current = false;
      if (sheetWrapRef.current) {
        sheetWrapRef.current.style.transition = '';
        sheetWrapRef.current.style.transform = '';
        sheetWrapRef.current.style.opacity = '';
        sheetWrapRef.current.style.willChange = 'auto';
      }
      setClosing(false);
      setEntered(true);
      expandFromPeek(false, 0);
    };
    window.addEventListener('traccar-expand-sheet', onExpandSheet);
    return () => window.removeEventListener('traccar-expand-sheet', onExpandSheet);
  }, [expandFromPeek]);

  // Auto-collapse to Peek bar when user pans the map or enters Measure Mode
  useEffect(() => {
    const collapseToPeek = () => {
      collapseToPeekAnimated(0);
    };
    window.addEventListener('traccar-collapse-sheet', collapseToPeek);
    if (map) {
      map.on('dragstart', collapseToPeek);
    }
    return () => {
      window.removeEventListener('traccar-collapse-sheet', collapseToPeek);
      if (map) {
        map.off('dragstart', collapseToPeek);
      }
    };
  }, [collapseToPeekAnimated]);

  useEffect(() => {
    onCollapsedChange?.(collapsed);
  }, [collapsed, onCollapsedChange]);

  // Keep MapLocationControls locked to the card's settled top edge on mobile
  // whenever the card opens, resizes (e.g. address expand), or finishes morphing.
  useEffect(() => {
    if (!entered || closing) return undefined;
    const node = cardRef.current;
    if (!node) return undefined;
    const sync = () => {
      if (closingRef.current || morphRef.current.active) return;
      const h = node.getBoundingClientRect().height;
      if (h > 0) {
        const isFirst = !reportedInitialHeightRef.current;
        reportedInitialHeightRef.current = true;
        onSheetHeightChangeRef.current?.(h, {
          animated: isFirst,
          durationMs: isFirst ? tok.motion.spring.expressiveDuration : fast,
        });
      }
    };
    sync();
    if (typeof ResizeObserver === 'undefined') return undefined;
    const ro = new ResizeObserver(sync);
    ro.observe(node);
    return () => ro.disconnect();
  }, [
    entered,
    closing,
    collapsed,
    expandedFull,
    deviceId,
    tok.motion.spring.expressiveDuration,
    fast,
  ]);

  useEffect(
    () => () => {
      onSheetHeightChangeRef.current?.(0, { animated: true, durationMs: fast });
    },
    [fast],
  );

  const triggerAnimatedDismiss = useCallback(
    (velocityPxPerSec = 0) => {
      if (closingRef.current) return;
      closingRef.current = true;
      // Cancel in-flight springs WITHOUT calling clearMorphStyles(), which would reset
      // sheetWrapRef.style.transform to '' and flush layout (jumping the card back to Y=0
      // right before sliding it off-screen).
      if (cancelSpringRef.current) {
        cancelSpringRef.current();
        cancelSpringRef.current = null;
      }
      if (cancelAddrExpandSpringRef.current) {
        cancelAddrExpandSpringRef.current();
        cancelAddrExpandSpringRef.current = null;
      }
      if (dismissAnimRef.current) {
        dismissAnimRef.current.cancel();
        dismissAnimRef.current = null;
      }
      morphRef.current.active = false;
      pendingMorphStartRef.current = null;
      pendingMorphSettleRef.current = null;
      clearTimeout(settleTimerRef.current);
      settleTimerRef.current = null;
      clearTimeout(dismissTimerRef.current);
      setAnchorEl(null);

      let currentY = 0;
      let currentOpacity = 1;
      const wrap = sheetWrapRef.current;
      if (wrap) {
        if (typeof window !== 'undefined' && typeof window.getComputedStyle === 'function') {
          const cs = window.getComputedStyle(wrap);
          const computed = cs.transform;
          const parsedOp = parseFloat(cs.opacity);
          if (Number.isFinite(parsedOp)) currentOpacity = parsedOp;
          if (computed && computed !== 'none') {
            if (typeof DOMMatrix !== 'undefined') {
              const m = new DOMMatrix(computed);
              if (Number.isFinite(m.m42)) currentY = m.m42;
            } else {
              const match = computed.match(/matrix\([^,]+,[^,]+,[^,]+,[^,]+,[^,]+,\s*([-\d.]+)\)/);
              if (match) currentY = Number(match[1]) || 0;
            }
          }
        }
        if (currentY === 0 && wrap.style.transform) {
          const match = wrap.style.transform.match(
            /translate(?:3d\(\s*0(?:px)?,\s*|Y\()([-\d.]+)px/,
          );
          if (match) currentY = Number(match[1]) || 0;
        }
      }

      const cardH = cardRef.current?.getBoundingClientRect().height || wrap?.offsetHeight || 160;
      const bottomGap =
        wrap && typeof window !== 'undefined'
          ? Math.max(0, window.innerHeight - wrap.getBoundingClientRect().bottom)
          : 96;
      const targetY = Math.ceil(cardH + bottomGap + 24);
      const remaining = Math.max(0, targetY - currentY);
      const scaledDur = Math.max(
        90,
        Math.min(fast, Math.round((remaining / Math.max(1, targetY)) * fast)),
      );
      const durMs = velocityPxPerSec > 320 ? Math.max(85, Math.round(scaledDur * 0.78)) : scaledDur;

      onSheetHeightChangeRef.current?.(0, { animated: true, durationMs: durMs });

      let closed = false;
      const finishClose = () => {
        if (closed) return;
        closed = true;
        clearTimeout(dismissTimerRef.current);
        dismissTimerRef.current = null;
        dismissAnimRef.current = null;
        onClose();
      };

      if (wrap) {
        wrap.style.willChange = 'transform, opacity';
        wrap.style.transition = 'none';
        if (typeof wrap.animate === 'function') {
          const anim = wrap.animate(
            [
              {
                transform: `translate3d(0, ${currentY.toFixed(2)}px, 0)`,
                opacity: currentOpacity,
              },
              {
                transform: `translate3d(0, ${targetY}px, 0)`,
                opacity: 0,
              },
            ],
            { duration: durMs, easing: ease, fill: 'forwards' },
          );
          dismissAnimRef.current = anim;
          anim.onfinish = finishClose;
        } else {
          wrap.style.transition = `transform ${durMs}ms ${ease}, opacity ${durMs}ms ${ease}`;
          wrap.style.transform = `translate3d(0, ${targetY}px, 0)`;
          wrap.style.opacity = '0';
        }
      }
      setClosing(true);
      dismissTimerRef.current = setTimeout(finishClose, durMs + 48);
    },
    [ease, fast, onClose],
  );

  // Whole-card pointer physics with 6px vertical drag-slop disambiguation.
  // Scrubs the entire sheet 1:1 on the GPU compositor (transform + clip-path + opacity)
  // with zero per-frame layout mutations while keeping bottom 100% anchored to navbar.
  const beginPointerTrack = (clientX, clientY, target, touchId = null) => {
    if (closingRef.current) return false;
    if (target?.closest?.('input, textarea, select, [data-no-drag]')) return false;
    const wasMorphing = morphRef.current.active;
    const interruptedSpring = cancelActiveSpring({ preserveMorph: wasMorphing });
    clearTimeout(settleTimerRef.current);
    settleTimerRef.current = null;
    // Pre-promote compositor layers on pointer down so GPU layer creation finishes
    // during the 6px drag-slop window instead of stalling the first movement frame.
    if (sheetWrapRef.current) sheetWrapRef.current.style.willChange = 'transform';
    if (cardShadowRef.current) cardShadowRef.current.style.willChange = 'transform';
    let startTranslateY = 0;
    if (!wasMorphing && sheetWrapRef.current?.style.transform) {
      const match = sheetWrapRef.current.style.transform.match(
        /translate(?:3d\(\s*0(?:px)?,\s*|Y\()([-\d.]+)px/,
      );
      if (match) startTranslateY = Number(match[1]) || 0;
    }

    const inExtraScroll = Boolean(
      expandedFull &&
      extraInnerRef.current?.contains(target) &&
      extraInnerRef.current.scrollHeight > extraInnerRef.current.clientHeight + 1,
    );

    dragRef.current = {
      active: true,
      locked: false,
      touchId,
      mode: null,
      inExtraScroll,
      interruptedSpring: interruptedSpring || wasMorphing,
      startX: clientX,
      startY: clientY,
      lastY: clientY,
      samples: [{ y: clientY, t: performance.now() }],
      coreFullH: 210,
      extraFullH: 0,
      addressFullH: 0,
      startBodyH: 210,
      startExtraH: 0,
      startTranslateY,
      startP: wasMorphing ? morphRef.current.p : collapsed ? 0 : 1,
      dragOriginY: clientY,
    };
    return true;
  };

  const updatePointerTrack = (clientX, clientY) => {
    const st = dragRef.current;
    if (!st.active) return;
    // Rolling 100ms velocity window: a flick at the tail of a slow drag must
    // register even though the whole gesture's average velocity is tiny.
    const now = performance.now();
    st.samples.push({ y: clientY, t: now });
    while (st.samples.length > 1 && now - st.samples[0].t > 100) st.samples.shift();
    const dx = clientX - st.startX;
    const dy = clientY - st.startY;

    if (!st.locked) {
      if (Math.abs(dx) > 9 && Math.abs(dx) > Math.abs(dy) * 1.2) {
        st.active = false;
        st.touchId = null;
        return;
      }
      if (Math.abs(dy) >= 6) {
        if (st.inExtraScroll) {
          const atTopPullingDown = dy > 0 && (extraInnerRef.current?.scrollTop ?? 0) <= 0;
          if (!atTopPullingDown) {
            st.active = false;
            st.touchId = null;
            return;
          }
        }
        st.locked = true;
        if (sheetWrapRef.current) sheetWrapRef.current.style.willChange = 'transform';
        const liveExtraHNow =
          !morphRef.current.active && (expandedFull || hasExtraMetrics) && extraWrapRef.current
            ? extraWrapRef.current.offsetHeight
            : 0;
        if (!morphRef.current.active && (expandedFull || liveExtraHNow > 2)) {
          st.mode = 'extra';
        } else if (!morphRef.current.active && !collapsed && dy < 0 && hasExtraMetrics) {
          st.mode = 'extra';
        } else {
          st.mode = 'collapse';
        }
        if (st.mode === 'extra') {
          const { coreFullH, extraFullH, addressFullH } = measureSheetHeights();
          const rawBodyWrapH = bodyWrapRef.current
            ? bodyWrapRef.current.offsetHeight
            : collapsed
              ? 0
              : coreFullH;
          st.coreFullH = coreFullH;
          st.extraFullH = extraFullH;
          st.addressFullH = addressFullH;
          st.startExtraH = liveExtraHNow;
          st.startBodyH = Math.min(coreFullH, Math.max(0, rawBodyWrapH - liveExtraHNow));
        }
      } else {
        return;
      }
    }

    st.lastY = clientY;

    if (st.mode === 'extra') {
      if (sheetWrapRef.current && sheetWrapRef.current.style.transform) {
        sheetWrapRef.current.style.transition = 'none';
        sheetWrapRef.current.style.transform = 'translate3d(0, 0px, 0)';
      }
      if (extraWrapRef.current) {
        if (bodyWrapRef.current) {
          bodyWrapRef.current.style.transition = 'none';
          bodyWrapRef.current.style.height = 'auto';
        }
        const rawExtra = st.startExtraH - dy;
        const liveExtraH =
          rawExtra > st.extraFullH
            ? st.extraFullH + rubberband(rawExtra - st.extraFullH, 180, 0.5)
            : Math.max(0, rawExtra);
        extraWrapRef.current.style.transition = 'none';
        extraWrapRef.current.style.height = `${liveExtraH}px`;
        extraWrapRef.current.style.opacity =
          st.extraFullH > 0
            ? `${Math.min(1, liveExtraH / Math.max(1, st.extraFullH * 0.65))}`
            : '0';
      }
    } else {
      // Pure GPU compositor scrub (Expanded p=1 <-> Mini Peek p=0)
      if (collapsed && !morphRef.current.active) {
        if (dy >= 0) {
          // Pulling DOWN on resting Mini Peek -> direct 1:1 dismiss drag with smooth fade toward navbar
          const liveY = Math.max(0, st.startTranslateY + dy);
          const dragOpacity = Math.max(0.18, 1 - Math.max(0, liveY - 8) / 96);
          if (sheetWrapRef.current) {
            sheetWrapRef.current.style.transition = 'none';
            sheetWrapRef.current.style.transform = `translate3d(0, ${liveY.toFixed(2)}px, 0)`;
            sheetWrapRef.current.style.opacity = dragOpacity.toFixed(3);
          }
          const peekH = cardRef.current?.offsetHeight || 76;
          onSheetHeightChangeRef.current?.(Math.max(0, peekH - liveY), { animated: false });
          return;
        }
        // Dragging UP from resting Mini Peek -> mount full card pinned at p = 0 before paint
        if (!pendingMorphStartRef.current) {
          const peekH = cardRef.current?.getBoundingClientRect().height || 76;
          pendingMorphStartRef.current = {
            mode: 'drag',
            peekH,
            initialP: 0,
            targetCollapsed: false,
            velocityPxPerSec: 0,
            fromDrag: true,
          };
          st.startP = 0;
          st.dragOriginY = clientY;
          setSheetMorphing(true);
        }
        return;
      } else if (!collapsed && !morphRef.current.active) {
        initMorphGeometry({ fromCollapsed: false, initialP: 1, skipInitialApply: true });
        st.startP = 1;
        st.dragOriginY = clientY;
      }

      const travel = Math.max(1, morphRef.current.travel);
      const rawP = st.startP - (clientY - st.dragOriginY) / travel;
      applyScrubProgress(rawP);
    }
  };

  // Coalesce move-driven DOM writes to one per frame: pointer streams fire
  // faster than the compositor, so only the latest point matters.
  // Before drag lock, evaluate slop synchronously so lock engages with zero rAF delay.
  const flushPointerMove = () => {
    moveRafRef.current = 0;
    const { x, y } = pendingPointRef.current;
    updatePointerTrack(x, y);
  };

  const schedulePointerMove = (clientX, clientY) => {
    pendingPointRef.current = { x: clientX, y: clientY };
    if (dragRef.current.active && !dragRef.current.locked) {
      updatePointerTrack(clientX, clientY);
      return;
    }
    if (!moveRafRef.current) moveRafRef.current = requestAnimationFrame(flushPointerMove);
  };

  const stopScheduledMove = (flush = false) => {
    if (moveRafRef.current) {
      cancelAnimationFrame(moveRafRef.current);
      moveRafRef.current = 0;
      if (flush) {
        const { x, y } = pendingPointRef.current;
        updatePointerTrack(x, y);
      }
    }
  };

  const finishPointerTrack = (clientY, target) => {
    const st = dragRef.current;
    if (!st.active) return;
    st.active = false;
    st.touchId = null;
    const wasLocked = st.locked;
    const interruptedSpring = st.interruptedSpring;
    const mode = st.mode;
    st.locked = false;
    st.interruptedSpring = false;
    st.mode = null;

    const endY = clientY ?? st.lastY;
    const now = performance.now();
    const dy = endY - st.startY;
    st.samples.push({ y: endY, t: now });
    const windowSamples = st.samples.filter((s) => now - s.t <= 100);
    const anchor = windowSamples.length ? windowSamples[0] : { y: endY, t: now };
    const vyPxPerSec = (endY - anchor.y) / Math.max(0.012, (now - anchor.t) / 1000);
    const projectedDeltaH = project(-vyPxPerSec, 0.996);

    if (!wasLocked) {
      if (morphRef.current.active) {
        runMorphSpring(morphRef.current.p < 0.5, 0, { fromDrag: false });
      } else if (
        collapsed &&
        !target?.closest?.('button, a, input, [role="button"], [data-sheet-handle]')
      ) {
        expandFromPeek(false, 0);
      } else if (interruptedSpring) {
        applyDetentStyles(detentRef.current.collapsed, detentRef.current.expandedFull, true);
      } else {
        if (sheetWrapRef.current) sheetWrapRef.current.style.willChange = 'auto';
        if (cardShadowRef.current) cardShadowRef.current.style.willChange = 'auto';
      }
      return;
    }

    // Suppress synthetic click that browsers fire right after dragging on a button/link
    suppressClickUntilRef.current = performance.now() + 260;

    if (mode === 'extra') {
      const liveExtraH = Math.max(0, Math.min(st.extraFullH, st.startExtraH - dy));
      const projectedExtraH = liveExtraH + projectedDeltaH;
      const nextExpandedFull = expandedFull
        ? !(dy > 16 || vyPxPerSec > 110 || projectedExtraH < st.extraFullH * 0.65)
        : hasExtraMetrics &&
          (dy < -16 || vyPxPerSec < -110 || projectedExtraH > st.extraFullH * 0.25);
      if (nextExpandedFull !== expandedFull) {
        triggerHaptic('snap');
      }
      setExpandedFull(nextExpandedFull);
      applyDetentStyles(false, nextExpandedFull, true, vyPxPerSec);
      return;
    }

    // Direct downward drag on resting Mini Peek -> dismiss or snap back via WAAPI spring
    if (collapsed && !morphRef.current.active && !pendingMorphStartRef.current) {
      if (dy > 24 || vyPxPerSec > 120) {
        triggerAnimatedDismiss(vyPxPerSec);
        return;
      }
      applyDetentStyles(true, false, true, vyPxPerSec);
      return;
    }

    // Morph scrub release: decide target detent using both distance AND velocity projection
    const travel = Math.max(1, morphRef.current.travel);
    const liveP = morphRef.current.active
      ? morphRef.current.p
      : Math.max(0, Math.min(1, st.startP - (endY - st.dragOriginY) / travel));
    const projectedP = liveP + projectedDeltaH / travel;
    const nextCollapsed = collapsed
      ? !(dy < -18 || vyPxPerSec < -140 || projectedP > 0.3)
      : Boolean(dy > 20 || vyPxPerSec > 140 || projectedP < 0.7);

    if (nextCollapsed !== collapsed) {
      triggerHaptic('snap');
    }
    if (pendingMorphStartRef.current) {
      pendingMorphStartRef.current = {
        ...pendingMorphStartRef.current,
        mode: 'spring',
        initialP: liveP,
        targetCollapsed: nextCollapsed,
        velocityPxPerSec: vyPxPerSec,
        fromDrag: true,
      };
      return;
    }
    runMorphSpring(nextCollapsed, vyPxPerSec, { fromDrag: true });
  };

  const handleTouchStart = (e) => {
    if (dragRef.current.active) return;
    const touch = e.changedTouches?.[0] || e.touches?.[0];
    if (!touch) return;
    beginPointerTrack(touch.clientX, touch.clientY, e.target, touch.identifier);
  };

  const handleTouchMove = (e) => {
    const st = dragRef.current;
    if (!st.active || st.touchId == null) return;
    const touch = Array.from(e.touches || []).find((tItem) => tItem.identifier === st.touchId);
    if (!touch) return;
    schedulePointerMove(touch.clientX, touch.clientY);
  };

  const handleTouchEnd = (e) => {
    const st = dragRef.current;
    if (!st.active) return;
    stopScheduledMove(true);
    if (st.touchId != null) {
      const touch = Array.from(e.changedTouches || []).find(
        (tItem) => tItem.identifier === st.touchId,
      );
      if (!touch) return;
      finishPointerTrack(touch.clientY, e.target);
    } else {
      finishPointerTrack(e.changedTouches?.[0]?.clientY, e.target);
    }
  };

  const handlePointerCancel = () => {
    stopScheduledMove(false);
    const st = dragRef.current;
    if (!st.active) return;
    const wasLocked = st.locked;
    st.active = false;
    st.touchId = null;
    st.locked = false;
    st.mode = null;
    st.samples = [];
    if (wasLocked || morphRef.current.active) {
      if (morphRef.current.active) {
        runMorphSpring(detentRef.current.collapsed, 0, { fromDrag: false });
      } else {
        applyDetentStyles(detentRef.current.collapsed, detentRef.current.expandedFull, true);
      }
    } else {
      if (sheetWrapRef.current) sheetWrapRef.current.style.willChange = 'auto';
      if (cardShadowRef.current) cardShadowRef.current.style.willChange = 'auto';
    }
  };

  const handleMouseDown = (e) => {
    if (e.button !== 0 || dragRef.current.active) return;
    if (!beginPointerTrack(e.clientX, e.clientY, e.target, null)) return;
    const onMove = (ev) => schedulePointerMove(ev.clientX, ev.clientY);
    const onUp = (ev) => {
      stopScheduledMove(true);
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
      finishPointerTrack(ev.clientY, ev.target);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  const handleClickCapture = (e) => {
    if (performance.now() < suppressClickUntilRef.current) {
      e.stopPropagation();
      e.preventDefault();
    }
  };

  const hasDeviceCard = Boolean(device);
  useEffect(() => {
    const el = cardRef.current;
    if (!el) return undefined;
    const onTouchMove = (e) => {
      if (dragRef.current.locked) {
        e.preventDefault();
      }
    };
    el.addEventListener('touchmove', onTouchMove, { passive: false });
    return () => el.removeEventListener('touchmove', onTouchMove);
  }, [hasDeviceCard]);

  // A cancelled gesture (system gesture, window blur, touchcancel) must drop
  // the drag without leaving the sheet frozen between detents.
  const cancelDragRef = useRef(null);
  cancelDragRef.current = handlePointerCancel;
  useEffect(() => {
    const onCancel = () => cancelDragRef.current?.();
    window.addEventListener('blur', onCancel);
    return () => {
      window.removeEventListener('blur', onCancel);
      cancelAnimationFrame(moveRafRef.current);
      moveRafRef.current = 0;
    };
  }, []);

  // Saved Zones + 1-Tap Park Watch live from the Traccar geofence store.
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

  const attrs = position?.attributes || {};
  const isFuelCut = isFuelCutPosition(position);
  const ignition = Boolean(attrs.ignition);
  const recentIgnitionOffMs = msSince(activityInfo?.lastIgnitionOff);
  const recentIgnitionOnMs = msSince(activityInfo?.lastIgnitionOn);
  // If ACC turned off < 5m ago after an active drive, the driving trip hasn't ended yet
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

  // Re-measure the sheet when a geofence or alert surface appears/disappears so the
  // resting detents stay exact (no phantom gap under the action row).
  useEffect(() => {
    if (
      dragRef.current.active ||
      morphRef.current.active ||
      closingRef.current ||
      cancelSpringRef.current ||
      pendingMorphStartRef.current ||
      pendingMorphSettleRef.current
    ) {
      return;
    }
    applyDetentStyles(detentRef.current.collapsed, detentRef.current.expandedFull, true);
  }, [
    hasParkWatch,
    hasCurrentZone,
    isMoving,
    isPowerCut,
    todayTrips.length,
    pendingRefuels.length,
    applyDetentStyles,
  ]);

  const sat = attrs.sat != null ? Number(attrs.sat) : attrs.io5 != null ? Number(attrs.io5) : null;
  const rssi =
    attrs.rssi != null ? Number(attrs.rssi) : attrs.io6 != null ? Number(attrs.io6) : null;
  const totalDist = attrs.totalDistance ?? position?.totalDistance ?? 0;

  // Live Daily Distance: today's summary distance + any new odometer delta since summary was fetched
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

  // Compute live duration for Parked / Driving / ACC On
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

  // Smart Car Battery / Alternator Diagnosis (cross-checks voltage with ignition state)
  const voltageTone = (() => {
    if (isPowerCut) {
      return {
        fg: tok.crimson.text,
        tag: 'Unplugged',
        sub: batt != null ? `Tracker ${batt}% backup` : 'External power disconnected',
      };
    }
    if (voltage == null) {
      return {
        fg: tok.neutral.text,
        tag: '—',
        sub: null,
      };
    }
    if (ignition) {
      if (voltage >= 13.4) {
        return {
          fg: tok.emerald.text,
          tag: 'Charging',
          sub: 'Alternator normal',
        };
      }
      if (voltage < 13.2) {
        return {
          fg: tok.amber.text,
          tag: 'Alt Low',
          sub: 'Alternator low',
        };
      }
      return {
        fg: tok.emerald.text,
        tag: 'Active',
        sub: 'Engine running',
      };
    }
    if (voltage < 12.0) {
      return {
        fg: tok.amber.text,
        tag: 'Weak',
        sub: `~${estSoc}% charge`,
      };
    }
    if (voltage >= 12.4) {
      return {
        fg: tok.accent.onGlassText,
        tag: 'Healthy',
        sub: `~${estSoc}% charge`,
      };
    }
    return {
      fg: tok.accent.onGlassText,
      tag: 'Fair',
      sub: `~${estSoc}% charge`,
    };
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

  const renderInstrumentCell = (key, idx, total) => {
    const spanFull = total % 2 === 1 && idx === total - 1 && total > 1;
    const isLeftCol = !spanFull && idx % 2 === 0;
    const isBottomRow = idx >= 2;
    const cellClasses = cx(
      classes.instrumentCell,
      isLeftCol && total > 1 && classes.cellBorderRight,
      isBottomRow && classes.cellBorderTop,
    );
    const cellStyle = spanFull ? { gridColumn: '1 / -1' } : undefined;

    switch (key) {
      case 'speed': {
        const cardinal = getCompassCardinal(position?.course);
        const arrow = formatCourse(position?.course);
        const cardinalWord = CARDINAL_WORDS[cardinal] || cardinal;
        return (
          <div key={key} className={cellClasses} style={cellStyle}>
            <div className={classes.metricLabel}>Speed</div>
            <div className={classes.cellValueRow}>
              <div className={classes.metricPrimary}>
                <TelemetryNumber value={Math.round(speedNum)} />{' '}
                <span className={classes.metricUnit}>{speedUnitStr}</span>
              </div>
              {isMoving ? (
                <span
                  className={classes.cellBadge}
                  title={`Heading ${cardinalWord} (${Math.round(position?.course || 0)}°)`}
                  aria-label={`Heading ${cardinalWord}, ${Math.round(position?.course || 0)} degrees`}
                >
                  <span style={{ color: stateBadge.fg, fontWeight: 800 }}>{arrow}</span>
                  <span>{cardinal}</span>
                </span>
              ) : (
                <span className={classes.cellBadge} aria-label="Stationary">
                  Stationary
                </span>
              )}
            </div>
            {topSpeedVal != null && (
              <div className={classes.cellSubLabel}>
                {`Top today: ${topSpeedVal} ${speedUnitStr}`}
              </div>
            )}
          </div>
        );
      }

      case 'power':
      case 'battery':
        return (
          <div key={key} className={cellClasses} style={cellStyle}>
            <div className={classes.metricLabel}>Car Battery</div>
            <div className={classes.cellValueRow}>
              <div className={classes.metricPrimary} style={{ color: voltageTone.fg }}>
                {isPowerCut ? (
                  'Unplugged'
                ) : (
                  <>
                    <TelemetryNumber
                      value={voltage}
                      format={{ minimumFractionDigits: 1, maximumFractionDigits: 1 }}
                    />{' '}
                    <span className={classes.metricUnit}>V</span>
                  </>
                )}
              </div>
              <span className={classes.cellBadge} style={{ color: voltageTone.fg }}>
                {isPowerCut ? 'Power Cut' : voltageTone.tag}
              </span>
            </div>
            {voltageTone.sub && <div className={classes.cellSubLabel}>{voltageTone.sub}</div>}
          </div>
        );

      case 'ignition':
      case 'status':
      case 'Status': {
        const relayColor = isFuelCut ? tok.crimson.text : tok.emerald.text;
        const fuelSchedule = device?.attributes?.fuelSchedule;
        const scheduleNote =
          fuelSchedule?.enabled && fuelSchedule.cutTime && fuelSchedule.restoreTime
            ? ` · Auto ${fuelSchedule.cutTime}–${fuelSchedule.restoreTime}`
            : '';
        return (
          <div key={key} className={cellClasses} style={cellStyle}>
            <div className={classes.metricLabel}>Ignition</div>
            <div className={classes.cellValueRow}>
              <div
                className={classes.metricPrimary}
                style={{ fontSize: 'clamp(0.74rem, 3.9cqi, 1.08rem)' }}
              >
                {ignition ? 'Engine On' : 'Engine Off'}
              </div>
              <span className={classes.cellBadge} style={{ color: relayColor }}>
                {isFuelCut ? 'Fuel Cut' : 'Fuel OK'}
              </span>
            </div>
            <div className={classes.cellSubLabel}>
              {batt != null ? `Backup ${batt}%` : 'Starter relay'}
              {scheduleNote}
            </div>
          </div>
        );
      }

      case 'dailyDistance':
      case 'distance':
        return (
          <div key={key} className={cellClasses} style={cellStyle}>
            <div className={classes.metricLabel}>Today&apos;s Drive</div>
            <div className={classes.cellValueRow}>
              <div className={classes.metricPrimary}>
                <TelemetryNumber
                  value={rawDailyDist}
                  format={{ minimumFractionDigits: 1, maximumFractionDigits: 1 }}
                />{' '}
                <span className={classes.metricUnit}>{distUnitStr}</span>
              </div>
              <span className={classes.cellBadge}>
                {todayDriveTimeStr || (liveDailyMeters > 0 ? 'Active' : '0m')}
              </span>
            </div>
            <div className={classes.cellSubLabel}>
              {lastTripDistVal != null
                ? `Last trip: ${lastTripDistVal} ${distUnitStr}`
                : totalDist > 0
                  ? `Total: ${Math.round(distanceFromMeters(totalDist, distanceUnit)).toLocaleString()} ${distUnitStr}`
                  : ''}
            </div>
          </div>
        );

      case 'totalDistance':
      case 'odometer':
        return (
          <div key={key} className={cellClasses} style={cellStyle}>
            <div className={classes.metricLabel}>Odometer</div>
            <div className={classes.cellValueRow}>
              <div className={classes.metricPrimary}>
                <TelemetryNumber
                  value={distanceFromMeters(totalDist, distanceUnit)}
                  format={{ minimumFractionDigits: 1, maximumFractionDigits: 1 }}
                />{' '}
                <span className={classes.metricUnit}>{distUnitStr}</span>
              </div>
            </div>
          </div>
        );

      case 'sat':
      case 'Telemetry': {
        const satGood = (sat ?? 0) >= 7;
        return (
          <div key={key} className={cellClasses} style={cellStyle}>
            <div className={classes.metricLabel}>GPS Satellites</div>
            <div className={classes.cellValueRow}>
              <div className={classes.metricPrimary}>
                <TelemetryNumber value={sat} /> <span className={classes.metricUnit}>sat</span>
              </div>
              <span
                className={classes.cellBadge}
                style={{ color: satGood ? tok.accent.text : tok.amber.text }}
              >
                {satGood ? 'Locked' : 'Weak'}
              </span>
            </div>
          </div>
        );
      }

      case 'rssi': {
        const gsmStrong = (signalPct ?? 0) >= 65;
        return (
          <div key={key} className={cellClasses} style={cellStyle}>
            <div className={classes.metricLabel}>GSM Signal</div>
            <div className={classes.cellValueRow}>
              <div className={classes.metricPrimary}>
                <TelemetryNumber value={signalPct} /> <span className={classes.metricUnit}>%</span>
              </div>
              <span
                className={classes.cellBadge}
                style={{ color: gsmStrong ? tok.emerald.text : tok.amber.text }}
              >
                {gsmStrong ? 'Strong' : 'Fair'}
              </span>
            </div>
            {rssi != null && <div className={classes.cellSubLabel}>{`${rssi}/31 CSQ`}</div>}
          </div>
        );
      }

      case 'batteryLevel':
        return (
          <div key={key} className={cellClasses} style={cellStyle}>
            <div className={classes.metricLabel}>Backup Battery</div>
            <div className={classes.cellValueRow}>
              <div className={classes.metricPrimary}>
                <TelemetryNumber value={batt} /> <span className={classes.metricUnit}>%</span>
              </div>
              <span className={classes.cellBadge} style={{ color: tok.emerald.text }}>
                {batt != null && batt < 90 ? 'Backup' : 'Full'}
              </span>
            </div>
          </div>
        );

      case 'hours': {
        const hrsNum = attrs.hours != null ? Number(attrs.hours) / 3600000 : 0;
        return (
          <div key={key} className={cellClasses} style={cellStyle}>
            <div className={classes.metricLabel}>Engine Hours</div>
            <div className={classes.cellValueRow}>
              <div className={classes.metricPrimary}>
                <TelemetryNumber
                  value={hrsNum}
                  format={{ minimumFractionDigits: 1, maximumFractionDigits: 1 }}
                />{' '}
                <span className={classes.metricUnit}>h</span>
              </div>
            </div>
          </div>
        );
      }

      case 'course': {
        const cardinal = getCompassCardinal(position?.course);
        const cardinalWord = CARDINAL_WORDS[cardinal] || cardinal;
        return (
          <div key={key} className={cellClasses} style={cellStyle}>
            <div className={classes.metricLabel}>Heading</div>
            <div className={classes.cellValueRow}>
              <div className={classes.metricPrimary} style={{ flexShrink: 0 }}>
                {isMoving ? (
                  <>
                    <TelemetryNumber value={Math.round(position?.course || 0)} />{' '}
                    <span className={classes.metricUnit}>°</span>
                  </>
                ) : (
                  '—'
                )}
              </div>
              {isMoving ? (
                <span
                  className={classes.cellBadge}
                  title={`Heading ${cardinalWord} (${Math.round(position?.course || 0)}°)`}
                  aria-label={`Heading ${cardinalWord}, ${Math.round(position?.course || 0)} degrees`}
                >
                  {formatCourse(position?.course)} {cardinal}
                </span>
              ) : (
                <span className={classes.cellBadge}>Stationary</span>
              )}
            </div>
          </div>
        );
      }

      default: {
        const isProp = Object.prototype.hasOwnProperty.call(position, key);
        const label = positionAttributes[key]?.name || key;
        return (
          <div key={key} className={cellClasses} style={cellStyle}>
            <div className={classes.metricLabel}>{label}</div>
            <div className={classes.cellValueRow}>
              <div
                className={classes.metricPrimary}
                style={{ fontSize: 'clamp(0.92rem, 4.1cqi, 1.08rem)' }}
              >
                <PositionValue
                  position={position}
                  property={isProp ? key : null}
                  attribute={isProp ? null : key}
                />
              </div>
            </div>
          </div>
        );
      }
    }
  };

  // Sheet bottom is ALWAYS anchored to the navbar (translateY = 0 when open).
  // Only entrance, close dismissal, and mobile list-open duck translate the outer container.
  const sheetTranslateY =
    !entered || closing || hidden
      ? `calc(100% + 84px + ${theme.dimensions.floatingNavBottomCss})`
      : '0px';
  const sheetMotion =
    closing || hidden
      ? `transform ${fast}ms ${ease}, opacity ${fast}ms ${ease}`
      : [
          `transform ${base}ms ${ease}, opacity ${fast}ms ${ease}`,
          `transform ${tok.motion.spring.expressiveDuration}ms ${tok.motion.spring.expressive}, opacity ${fast}ms ${ease}`,
        ];
  const linkParts = [];
  if (sat != null) linkParts.push(`${sat} sat`);
  if (signalPct != null) linkParts.push(`${signalPct}% GSM`);
  if (batt != null && (batt < 95 || isPowerCut)) {
    linkParts.push(`${batt}% backup`);
  }

  // Keyboard Escape dismisses StatusCard when no modal/menu is open.
  useEffect(() => {
    if (!device || hidden || confirmFuelModal || Boolean(anchorEl) || Boolean(fuelLogPending)) {
      return undefined;
    }
    const onKeyDown = (event) => {
      if (event.key !== 'Escape') return;
      const target = event.target;
      const typing =
        target instanceof HTMLElement &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);
      if (typing) return;
      event.preventDefault();
      triggerAnimatedDismiss();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [device, hidden, confirmFuelModal, anchorEl, fuelLogPending, triggerAnimatedDismiss]);

  const handleCycleSheetDetent = () => {
    if (collapsed || (morphRef.current.active && morphRef.current.p < 0.5)) {
      expandFromPeek(false, 0);
    } else if (!expandedFull && hasExtraMetrics) {
      setExpandedFull(true);
      applyDetentStyles(false, true, true);
    } else {
      collapseToPeekAnimated(0);
    }
  };

  useLayoutEffect(() => {
    if (pendingAddrFromHRef.current == null) return undefined;
    const fromH = pendingAddrFromHRef.current;
    pendingAddrFromHRef.current = null;
    const wrap = addressWrapRef.current;
    const inner = addressInnerRef.current;
    if (collapsed || dragRef.current.active || !wrap || !inner) {
      if (wrap) {
        wrap.style.height = collapsed ? '0px' : 'auto';
      }
      return undefined;
    }
    if (cancelAddrExpandSpringRef.current) {
      cancelAddrExpandSpringRef.current();
      cancelAddrExpandSpringRef.current = null;
    }
    wrap.style.transition = '';
    wrap.style.height = 'auto';
    const toH = inner.offsetHeight;
    if (Math.abs(toH - fromH) < 1) {
      return undefined;
    }
    wrap.style.height = `${fromH}px`;
    let settled = false;
    const cancel = animateSpring({
      from: fromH,
      to: toH,
      dampingRatio: 0.94,
      response: 0.2,
      precision: 0.5,
      velocityPrecision: 8,
      onUpdate: (h) => {
        if (addressWrapRef.current) {
          addressWrapRef.current.style.height = `${Math.max(0, h).toFixed(2)}px`;
        }
      },
      onComplete: () => {
        settled = true;
        cancelAddrExpandSpringRef.current = null;
        if (addressWrapRef.current && !dragRef.current.locked && !detentRef.current.collapsed) {
          addressWrapRef.current.style.height = 'auto';
        }
      },
    });
    if (!settled) {
      cancelAddrExpandSpringRef.current = cancel;
    }
    return undefined;
  }, [addressExpanded, collapsed]);

  const handleAddressTap = () => {
    if (typeof window !== 'undefined' && window.getSelection?.()?.toString()) {
      return;
    }
    if (!detentRef.current.collapsed && addressWrapRef.current) {
      pendingAddrFromHRef.current = addressWrapRef.current.offsetHeight;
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

  useEffect(
    () => () => {
      window.clearTimeout(addressCopyTimerRef.current);
    },
    [],
  );

  const moreActionsIcon = (
    <MoreVertRoundedIcon
      sx={{
        fontSize: 19,
        transform: anchorEl ? 'rotate(90deg)' : 'rotate(0deg)',
        transition: anchorEl
          ? `transform ${base}ms ${ease}`
          : `transform ${tok.motion.duration.exit}ms ${ease}`,
        ...(anchorEl && {
          '@supports (transition-timing-function: linear(0, 1))': {
            transition: `transform ${tok.motion.spring.standardDuration}ms ${tok.motion.spring.standard}`,
          },
        }),
        '@media (prefers-reduced-motion: reduce)': {
          transform: 'none',
        },
      }}
    />
  );

  const hasVehicleThumb = Boolean(vehicleThumbSrc);
  const edgeLampsOn = Boolean(hasVehicleThumb && ignition);
  const fogLampsOn = Boolean(showVehicleThumb && ignition);
  const addressWraps = hasVehicleThumb || addressExpanded;
  const inlineZoneBadge = Boolean(hasVehicleThumb && currentZone && isExpandedLayout);
  const zoneBadge = currentZone && (
    <Box
      ref={zoneBadgeRef}
      component="button"
      type="button"
      className="no-drag"
      data-testid="current-zone-badge"
      title={currentZone.name}
      onClick={(e) => {
        e.stopPropagation();
        navigate(`/geofences?id=${currentZone.id}`);
      }}
      sx={{
        position: 'relative',
        display: 'inline-flex',
        alignItems: 'center',
        gap: hasVehicleThumb ? '2.5px' : '3px',
        verticalAlign: hasVehicleThumb ? 'middle' : undefined,
        alignSelf: hasVehicleThumb ? undefined : addressWraps ? 'flex-start' : 'center',
        mr: hasVehicleThumb ? '5px' : 0,
        mt: hasVehicleThumb ? '-1.5px' : addressWraps ? '1px' : 0,
        maxWidth: hasVehicleThumb ? 'min(100%, 124px)' : '42%',
        minWidth: 0,
        overflow: 'hidden',
        height: hasVehicleThumb ? 15.5 : undefined,
        minHeight: hasVehicleThumb ? 15.5 : 20,
        px: hasVehicleThumb ? '5.5px' : '8px',
        py: hasVehicleThumb ? 0 : '2px',
        borderRadius: '999px',
        border: 'none',
        backgroundColor: tok.accent.soft,
        color: tok.accent.onGlassText,
        boxShadow: tok.shadow.badge,
        fontSize: hasVehicleThumb ? '0.61rem' : '0.67rem',
        lineHeight: 1,
        fontWeight: 700,
        letterSpacing: '0.01em',
        whiteSpace: 'nowrap',
        flexShrink: 1,
        cursor: 'pointer',
        fontFamily: 'inherit',
        transition: `background-color ${fast}ms ${ease}, transform ${fast}ms ${ease}`,
        '@media (hover: hover) and (pointer: fine)': {
          '&:hover': { backgroundColor: tok.accent.softHover },
        },
        '&:active:not(:disabled)': { transform: tok.press.button },
        // Compositor-only Sky Azure headlamp specular glint (zero box-shadow repaint)
        '&::before': {
          content: '""',
          position: 'absolute',
          inset: 0,
          borderRadius: 'inherit',
          pointerEvents: 'none',
          backgroundImage: darkMode
            ? 'linear-gradient(108deg, rgba(96, 165, 250, 0) 22%, rgba(96, 165, 250, 0.16) 70%, rgba(165, 212, 255, 0.30) 100%)'
            : 'linear-gradient(108deg, rgba(37, 99, 235, 0) 24%, rgba(59, 130, 246, 0.12) 74%, rgba(37, 99, 235, 0.22) 100%)',
          boxShadow: darkMode
            ? 'inset -1px 0.75px 0 rgba(165, 212, 255, 0.46)'
            : 'inset -1px 0.75px 0 rgba(59, 130, 246, 0.34)',
          opacity: inlineZoneBadge && ignition ? 1 : 0,
          transition: sheetMorphing ? 'none' : `opacity ${ignition ? 340 : 180}ms ${ease}`,
        },
        '&::after': {
          content: '""',
          position: 'absolute',
          left: 0,
          right: 0,
          top: '50%',
          transform: 'translateY(-50%)',
          height: 'max(100%, 44px)',
        },
      }}
    >
      {hasVehicleThumb && (
        <PlaceRoundedIcon
          aria-hidden="true"
          sx={{ fontSize: 10.5, flexShrink: 0, ml: '-1.5px', opacity: 0.92 }}
        />
      )}
      <Box
        component="span"
        dir="auto"
        sx={{
          display: 'block',
          minWidth: 0,
          overflow: 'hidden',
          textOverflow: 'ellipsis',
          whiteSpace: 'nowrap',
        }}
      >
        {currentZone.name}
      </Box>
    </Box>
  );

  const addressSection = position && showAddress && (
    <div
      ref={addressWrapRef}
      inert={!isExpandedLayout}
      style={{
        overflow: 'hidden',
        contain: 'layout style',
        minWidth: 0,
        width: '100%',
        pointerEvents: isExpandedLayout ? 'auto' : 'none',
      }}
    >
      <div ref={addressInnerRef} style={{ minWidth: 0, width: '100%' }}>
        <div
          className={classes.addressRow}
          style={{
            alignItems: addressWraps ? 'flex-start' : 'center',
            gap: 6,
            paddingTop: hasVehicleThumb ? 0 : 1,
            paddingBottom: hasVehicleThumb ? 0 : 1,
            minHeight: hasVehicleThumb ? 20 : 24,
          }}
        >
          {!inlineZoneBadge && (
            <PlaceRoundedIcon
              aria-hidden="true"
              sx={{
                fontSize: 13.5,
                color: tok.accent.onGlassText,
                flexShrink: 0,
                ml: '-2px',
                mt: addressWraps ? '2.5px' : 0,
              }}
            />
          )}
          <Box
            component={hasVehicleThumb ? 'div' : 'button'}
            type={hasVehicleThumb ? undefined : 'button'}
            role={hasVehicleThumb ? 'button' : undefined}
            tabIndex={hasVehicleThumb ? (collapsed ? -1 : 0) : undefined}
            className={cx(classes.addressText, 'no-drag')}
            onClick={handleAddressTap}
            onKeyDown={
              hasVehicleThumb
                ? (e) => {
                    if (e.target !== e.currentTarget) return;
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      handleAddressTap();
                    }
                  }
                : undefined
            }
            aria-expanded={Boolean(addressExpanded)}
            title={addressCopied ? 'Address copied' : 'Tap to expand and copy address'}
            aria-label="Expand and copy vehicle address"
            sx={{
              position: 'relative',
              appearance: 'none',
              border: 'none',
              background: 'transparent',
              padding: 0,
              margin: 0,
              minHeight: hasVehicleThumb ? 20 : 24,
              textAlign: 'left',
              fontFamily: 'inherit',
              fontSize: hasVehicleThumb
                ? 'clamp(0.69rem, 2.8cqi, 0.75rem)'
                : 'clamp(0.73rem, 3.05cqi, 0.81rem)',
              lineHeight: hasVehicleThumb ? 1.44 : 1.34,
              fontWeight: hasVehicleThumb ? (darkMode ? 500 : 550) : 500,
              letterSpacing: hasVehicleThumb ? '0.004em' : undefined,
              color: addressExpanded ? tok.text.primary : tok.text.onGlassSecondary,
              opacity: addressExpanded ? 1 : darkMode ? 0.92 : 0.95,
              cursor: 'pointer',
              userSelect: 'text',
              display: 'flex',
              alignItems: addressWraps ? 'flex-start' : 'center',
              flex: '1 1 0%',
              minWidth: 0,
              maxWidth: '100%',
              overflow: 'visible',
              gap: 0.75,
              whiteSpace: addressWraps ? 'normal' : 'nowrap',
              '&:focus-visible': {
                outline: `2px solid ${tok.focusRing}`,
                outlineOffset: 2,
                borderRadius: '4px',
              },
              '&::after': {
                content: '""',
                position: 'absolute',
                left: 0,
                right: 0,
                top: '50%',
                transform: 'translateY(-50%)',
                height: 'max(100%, 44px)',
              },
            }}
          >
            <span
              dir="auto"
              style={
                addressExpanded
                  ? {
                      position: 'relative',
                      zIndex: 1,
                      display: 'block',
                      flex: '1 1 auto',
                      minWidth: 0,
                      maxWidth: '100%',
                      overflow: 'visible',
                      textOverflow: 'clip',
                      whiteSpace: 'normal',
                      overflowWrap: 'anywhere',
                      wordBreak: 'break-word',
                    }
                  : hasVehicleThumb
                    ? {
                        position: 'relative',
                        zIndex: 1,
                        display: '-webkit-box',
                        WebkitLineClamp: 3,
                        WebkitBoxOrient: 'vertical',
                        flex: '1 1 auto',
                        minWidth: 0,
                        maxWidth: '100%',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'normal',
                        overflowWrap: 'anywhere',
                        wordBreak: 'break-word',
                      }
                    : {
                        position: 'relative',
                        zIndex: 1,
                        display: 'block',
                        flex: '1 1 auto',
                        minWidth: 0,
                        maxWidth: '100%',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap',
                        overflowWrap: 'anywhere',
                        wordBreak: 'break-word',
                      }
              }
            >
              {hasVehicleThumb && isExpandedLayout && zoneBadge}
              <AddressValue
                latitude={position.latitude}
                longitude={position.longitude}
                originalAddress={position.address}
              />
            </span>
            {addressCopied && (
              <CheckRoundedIcon
                sx={{
                  fontSize: 14,
                  color: tok.emerald.text,
                  flexShrink: 0,
                  mt: addressWraps ? '2px' : 0,
                }}
              />
            )}
          </Box>
          {!hasVehicleThumb && isExpandedLayout && zoneBadge}
          <Box
            component="span"
            role="status"
            aria-live="polite"
            sx={{
              position: 'absolute',
              width: '1px',
              height: '1px',
              padding: 0,
              margin: '-1px',
              overflow: 'hidden',
              clip: 'rect(0, 0, 0, 0)',
              whiteSpace: 'nowrap',
              border: 0,
            }}
          >
            {addressCopied ? 'Address copied' : ''}
          </Box>
        </div>
      </div>
    </div>
  );

  const peekSummaryNode = position
    ? (() => {
        const peekItems = [
          userDistanceAway,
          Number(speedVal) > 0 ? `${speedVal} ${speedUnitStr}` : null,
          powerState.peekLabel,
          currentZone ? currentZone.name : null,
          position.address ||
            (Number.isFinite(position.latitude) && Number.isFinite(position.longitude)
              ? `${position.latitude.toFixed(4)}, ${position.longitude.toFixed(4)}`
              : null),
        ].filter(Boolean);
        if (!isPowerCut || !powerState.peekLabel) {
          return peekItems.join(' · ');
        }
        return peekItems.map((item, idx) => (
          <span key={`${item}-${idx}`}>
            {idx > 0 ? ' · ' : ''}
            {item === powerState.peekLabel ? (
              <span style={{ color: tok.crimson.text, fontWeight: 700 }}>{item}</span>
            ) : (
              item
            )}
          </span>
        ));
      })()
    : null;

  return (
    <>
      <div className={classes.root}>
        {device && (
          <Box
            ref={sheetWrapRef}
            aria-hidden={hidden || undefined}
            sx={{
              position: 'relative',
              transform: `translate3d(0, ${sheetTranslateY}, 0)`,
              willChange: !entered || closing || hidden ? 'transform, opacity' : 'auto',
              opacity: hidden || closing ? 0 : 1,
              pointerEvents: hidden ? 'none' : undefined,
              transition: sheetMotion,
            }}
          >
            {/* GPU-composited outer drop shadow sibling (scales cleanly via scaleY during clip-path morph) */}
            <Box ref={cardShadowRef} aria-hidden="true" className={classes.cardOuterShadow} />

            {/* Entire Card surface is draggable with 6px vertical drag-slop disambiguation */}
            <Card
              ref={cardRef}
              elevation={0}
              className={classes.card}
              onTouchStart={handleTouchStart}
              onTouchMove={handleTouchMove}
              onTouchEnd={handleTouchEnd}
              onTouchCancel={handlePointerCancel}
              onMouseDown={handleMouseDown}
              onClickCapture={handleClickCapture}
            >
              {/* Moving 1px bottom glass rim cap locked to the bottom clip-path edge during morph */}
              <Box
                ref={cardBottomRimRef}
                aria-hidden="true"
                sx={{
                  position: 'absolute',
                  left: 0,
                  right: 0,
                  bottom: 0,
                  height: 28,
                  borderBottomLeftRadius: 24,
                  borderBottomRightRadius: 24,
                  pointerEvents: 'none',
                  zIndex: 4,
                  opacity: 0,
                  boxShadow: darkMode
                    ? 'inset 0 -1px 0 0 rgba(255, 255, 255, 0.09), inset 1px 0 0 0 rgba(255, 255, 255, 0.06), inset -1px 0 0 0 rgba(255, 255, 255, 0.06)'
                    : 'inset 0 -1px 0 0 rgba(11, 17, 30, 0.08), inset 1px 0 0 0 rgba(11, 17, 30, 0.05), inset -1px 0 0 0 rgba(11, 17, 30, 0.05)',
                  WebkitMaskImage: 'linear-gradient(to top, black 0%, black 58%, transparent 100%)',
                  maskImage: 'linear-gradient(to top, black 0%, black 58%, transparent 100%)',
                }}
              />
              {/* Layer 0: Shared GPU-composited back volumetric lamp fog + persistent top-left corner graze */}
              <CardLampBack
                metrics={lampMetrics}
                car={lampCar}
                darkMode={darkMode}
                hasBrake={Boolean(vehicleBrakeSrc)}
                lampsOn={fogLampsOn}
                edgeLampsOn={edgeLampsOn}
                ease={ease}
                immediate={sheetMorphing || collapsed}
                fogRef={lampAtmosphereRef}
                fogOpacity={showVehicleThumb ? 1 : 0}
              />

              {/* Layer 3: Shared foreground bumper/tail veil + persistent ray-guided card-edge catchlights */}
              <CardLampFront
                metrics={lampMetrics}
                car={lampCar}
                darkMode={darkMode}
                hasBrake={Boolean(vehicleBrakeSrc)}
                lampsOn={fogLampsOn}
                edgeLampsOn={edgeLampsOn}
                showLeftBleed={hasVehicleThumb}
                ease={ease}
                immediate={sheetMorphing || collapsed}
                fogRef={rayLightingRef}
                bottomEdgeRef={lampBottomEdgeRef}
                fogOpacity={showVehicleThumb ? 1 : 0}
              />
              <button
                ref={handleWrapRef}
                type="button"
                data-sheet-handle="true"
                className={classes.sheetHandleWrap}
                aria-expanded={!collapsed}
                onClick={handleCycleSheetDetent}
                aria-label={
                  collapsed
                    ? 'Expand vehicle sheet'
                    : hasExtraMetrics && !expandedFull
                      ? `Expand vehicle sheet for ${extraMetricKeys.length} more metrics`
                      : 'Collapse vehicle sheet to mini peek'
                }
                title={
                  collapsed
                    ? 'Tap or drag to expand'
                    : hasExtraMetrics && !expandedFull
                      ? `Tap or drag up for ${extraMetricKeys.length} more metrics`
                      : 'Tap or drag down to collapse'
                }
              >
                <div className={classes.sheetHandle} />
              </button>

              {isExpandedLayout && !readonly && !deviceReadonly && (
                <div ref={pendingBannerWrapRef}>
                  <PendingRefuelBanner
                    flush
                    pendingRefuels={pendingRefuels}
                    onLog={(item) => setFuelLogPending(item)}
                    onDismiss={handleDismissPendingRefuel}
                  />
                </div>
              )}

              <CardMedia
                ref={headerMediaRef}
                className={cx(deviceImage && classes.media)}
                image={deviceImage && `api/media/${device.uniqueId}/${deviceImage}`}
              >
                <div
                  className={classes.header}
                  style={showVehicleThumb && !statusExpanded ? { gap: 0 } : undefined}
                >
                  {/* Pixel-matched Mini Peek scrub overlay: hidden at rest, cross-fades cleanly
                      at p < 0.44 during slow drag or spring morph so 0px jumps on settle */}
                  {isExpandedLayout && position && (
                    <Box
                      ref={peekOverlayRef}
                      aria-hidden="true"
                      sx={{
                        position: 'absolute',
                        top: 0,
                        left: 0,
                        right: 0,
                        padding: 'inherit',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 'clamp(2px, 0.8cqi, 4px)',
                        pointerEvents: 'none',
                        visibility: 'hidden',
                        zIndex: 3,
                      }}
                    >
                      <Box
                        sx={{
                          display: 'grid',
                          gridTemplateColumns: 'minmax(0, 1fr) auto',
                          alignItems: 'center',
                          gap: 1,
                          minHeight: 28,
                          width: '100%',
                        }}
                      >
                        <Box
                          sx={{
                            display: 'flex',
                            flexDirection: 'row',
                            flexWrap: 'nowrap',
                            alignItems: 'center',
                            columnGap: 'clamp(6px, 2cqi, 8px)',
                            minWidth: 0,
                          }}
                        >
                          <Typography
                            ref={peekTitleMeasureRef}
                            component="span"
                            variant="subtitle1"
                            dir="auto"
                            sx={{
                              margin: 0,
                              visibility: 'hidden',
                              flexShrink: 1,
                              minWidth: 0,
                              maxWidth: '100%',
                              fontWeight: 700,
                              lineHeight: 1.14,
                              fontSize: 'clamp(0.94rem, 4.6cqi, 1.24rem)',
                              letterSpacing: '-0.025em',
                              overflow: 'hidden',
                              textOverflow: 'ellipsis',
                              whiteSpace: 'nowrap',
                            }}
                          >
                            {device.name}
                          </Typography>
                          {hasVehicleThumb && (
                            <Box
                              ref={peekPillGhostRef}
                              sx={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '4px',
                                pl: 'clamp(8px, 2.4cqi, 10px)',
                                pr: 'clamp(5px, 1.8cqi, 7px)',
                                minHeight: 24,
                                borderRadius: 999,
                                backgroundColor: stateBadge.bg,
                                color: stateBadge.fg,
                                boxShadow: tok.shadow.badge,
                                fontSize: 'clamp(0.68rem, 2.85cqi, 0.74rem)',
                                fontWeight: 600,
                                letterSpacing: '0.005em',
                                whiteSpace: 'nowrap',
                                flexShrink: 0,
                                transformOrigin: 'left center',
                                opacity: 0,
                              }}
                            >
                              <span>{stateBadge.label}</span>
                              {stateBadge.duration && (
                                <>
                                  <Box component="span" sx={{ opacity: 0.45 }}>
                                    ·
                                  </Box>
                                  <Box
                                    component="span"
                                    sx={{
                                      fontWeight: 500,
                                      opacity: 0.86,
                                      fontVariantNumeric: 'tabular-nums',
                                    }}
                                  >
                                    {stateBadge.duration}
                                  </Box>
                                </>
                              )}
                              <KeyboardArrowDownRoundedIcon
                                sx={{ fontSize: 14.5, ml: '1px', mr: '-1px', opacity: 0.72 }}
                              />
                            </Box>
                          )}
                        </Box>
                        {hasVehicleThumb && (
                          <Box
                            ref={peekMoreGhostRef}
                            sx={{
                              width: 28,
                              height: 28,
                              borderRadius: 999,
                              display: 'inline-flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              color: tok.text.onGlassSecondary,
                              backgroundColor: tok.surface.glassControl,
                              boxShadow: tok.shadow.glassControl,
                              opacity: 0,
                            }}
                          >
                            <MoreVertRoundedIcon sx={{ fontSize: 19 }} />
                          </Box>
                        )}
                      </Box>
                      <div
                        ref={peekStripGhostRef}
                        className={classes.metaRow}
                        style={{ opacity: 0 }}
                      >
                        <Box
                          sx={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: 0.75,
                            color: tok.text.onGlassSecondary,
                            minWidth: 0,
                            flex: 1,
                          }}
                        >
                          <Box
                            sx={{
                              width: 8,
                              height: 8,
                              borderRadius: '50%',
                              backgroundColor: isFreshFix ? tok.emerald.solid : tok.amber.solid,
                              flexShrink: 0,
                            }}
                          />
                          <Typography
                            variant="caption"
                            sx={{
                              color: tok.text.onGlassSecondary,
                              fontSize: 'clamp(0.68rem, 2.95cqi, 0.76rem)',
                              fontWeight: 600,
                              fontVariantNumeric: 'tabular-nums',
                              overflow: 'hidden',
                              textOverflow: 'ellipsis',
                              whiteSpace: 'nowrap',
                            }}
                          >
                            {peekSummaryNode}
                          </Typography>
                        </Box>
                      </div>
                    </Box>
                  )}
                  {/* Option A Open Stage Split Header (Left = Name + Live line + State pill, Right = Optical 3/4 Studio Hero, Full-width Location Strip below) */}
                  <Box
                    sx={{
                      display: 'grid',
                      gridTemplateColumns: 'minmax(0, 1fr) auto',
                      alignItems: 'center',
                      gap: showVehicleThumb ? 'clamp(8px, 2.5cqi, 12px)' : 1,
                      width: '100%',
                    }}
                  >
                    <Box
                      sx={{
                        minWidth: 0,
                        ...(showVehicleThumb && {
                          alignSelf: 'center',
                          display: 'flex',
                          flexDirection: 'column',
                          gap: '5px',
                        }),
                      }}
                    >
                      <Box
                        sx={{
                          display: 'flex',
                          flexDirection: 'row',
                          flexWrap: showVehicleThumb ? 'wrap' : 'nowrap',
                          alignItems: 'center',
                          columnGap: 'clamp(6px, 2cqi, 8px)',
                          rowGap: showVehicleThumb ? '3px' : 0,
                          minWidth: 0,
                        }}
                      >
                        <Typography
                          ref={titleRef}
                          component="h1"
                          variant="subtitle1"
                          dir="auto"
                          sx={{
                            margin: 0,
                            flexShrink: 1,
                            minWidth: 0,
                            maxWidth: '100%',
                            transformOrigin: 'left top',
                            fontWeight: 700,
                            lineHeight: 1.14,
                            fontSize: showVehicleThumb
                              ? 'clamp(1.18rem, 5.4cqi, 1.36rem)'
                              : 'clamp(0.94rem, 4.6cqi, 1.24rem)',
                            letterSpacing: '-0.025em',
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            whiteSpace: 'nowrap',
                          }}
                        >
                          {device.name}
                        </Typography>

                        {showVehicleThumb && position && (
                          <Box
                            ref={metaCaptionRef}
                            sx={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '5px',
                              minWidth: 0,
                              maxWidth: '100%',
                              flexShrink: 0,
                              pt: '1px',
                            }}
                          >
                            <Box
                              component="span"
                              sx={{
                                width: 6.5,
                                height: 6.5,
                                borderRadius: '50%',
                                flexShrink: 0,
                                backgroundColor:
                                  device?.status === 'offline'
                                    ? tok.neutral.solid
                                    : isFreshFix
                                      ? tok.emerald.solid
                                      : tok.amber.solid,
                              }}
                            />
                            <Typography
                              variant="caption"
                              sx={{
                                color: statusMetaColor,
                                fontSize: 'clamp(0.71rem, 3cqi, 0.77rem)',
                                fontWeight: 500,
                                fontVariantNumeric: 'tabular-nums',
                                lineHeight: 1.2,
                                whiteSpace: 'nowrap',
                                overflow: 'hidden',
                                textOverflow: 'ellipsis',
                                minWidth: 0,
                              }}
                            >
                              {device?.status === 'offline'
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
                                          }`}
                            </Typography>
                          </Box>
                        )}

                        <Box
                          ref={stateBadgeWrapRef}
                          aria-hidden={showVehicleThumb || undefined}
                          sx={
                            !showVehicleThumb
                              ? {
                                  display: 'inline-flex',
                                  flexShrink: 0,
                                  transformOrigin: 'left center',
                                }
                              : {
                                  position: 'absolute',
                                  left: 0,
                                  top: 0,
                                  width: 0,
                                  height: 0,
                                  overflow: 'hidden',
                                  opacity: 0,
                                  visibility: 'hidden',
                                  pointerEvents: 'none',
                                }
                          }
                        >
                          <Box
                            ref={stateBadgeRef}
                            component="button"
                            type="button"
                            className="no-drag"
                            data-testid="statuscard-state-pill"
                            tabIndex={showVehicleThumb ? -1 : 0}
                            aria-label={`${stateBadge.label}${
                              stateBadge.duration ? ` ${stateBadge.duration}` : ''
                            } — tap for timeline details`}
                            aria-expanded={statusExpanded}
                            onClick={(e) => {
                              e.stopPropagation();
                              if (!showVehicleThumb) {
                                setStatusExpanded((prev) => !prev);
                              }
                            }}
                            sx={{
                              appearance: 'none',
                              border: 'none',
                              boxShadow: tok.shadow.badge,
                              outline: 'none',
                              cursor: 'pointer',
                              position: 'relative',
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '4px',
                              pl: 'clamp(8px, 2.4cqi, 10px)',
                              pr: 'clamp(5px, 1.8cqi, 7px)',
                              py: 0,
                              minHeight: 24,
                              borderRadius: 999,
                              backgroundColor: stateBadge.bg,
                              color: stateBadge.fg,
                              fontFamily: 'inherit',
                              fontSize: 'clamp(0.68rem, 2.85cqi, 0.74rem)',
                              fontWeight: 600,
                              letterSpacing: '0.005em',
                              whiteSpace: 'nowrap',
                              flexShrink: 0,
                              // 44px touch target without enlarging the visual pill
                              '&::after': {
                                content: '""',
                                position: 'absolute',
                                top: '50%',
                                left: '50%',
                                transform: 'translate(-50%, -50%)',
                                width: 'max(100%, 44px)',
                                height: 'max(100%, 44px)',
                              },
                              transition: `background-color ${fast}ms ${ease}, color ${fast}ms ${ease}, transform ${fast}ms ${ease}`,
                              '@media (hover: hover) and (pointer: fine)': {
                                '&:hover': {
                                  filter: 'brightness(1.04)',
                                },
                              },
                              '&:active:not(:disabled)': {
                                transform: tok.press.button,
                              },
                            }}
                          >
                            <span>{stateBadge.label}</span>
                            {stateBadge.duration && (
                              <>
                                <Box component="span" sx={{ opacity: 0.45 }}>
                                  ·
                                </Box>
                                <Box
                                  component="span"
                                  sx={{
                                    fontWeight: 500,
                                    opacity: 0.86,
                                    fontVariantNumeric: 'tabular-nums',
                                  }}
                                >
                                  {stateBadge.duration}
                                </Box>
                              </>
                            )}
                            <KeyboardArrowDownRoundedIcon
                              sx={{
                                fontSize: 14.5,
                                ml: '1px',
                                mr: '-1px',
                                opacity: 0.72,
                                transition: `transform ${fast}ms ${ease}`,
                                transform: statusExpanded ? 'rotate(180deg)' : 'rotate(0deg)',
                              }}
                            />
                          </Box>
                        </Box>
                      </Box>
                      {hasVehicleThumb && isExpandedLayout && addressSection}
                    </Box>

                    <Box
                      sx={{
                        position: 'relative',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'flex-end',
                      }}
                    >
                      {vehicleThumbSrc && (
                        <Box
                          ref={vehicleThumbWrapRef}
                          sx={
                            showVehicleThumb
                              ? { display: 'inline-flex', transformOrigin: 'right center' }
                              : {
                                  position: 'absolute',
                                  right: 0,
                                  top: 0,
                                  width: 0,
                                  height: 0,
                                  overflow: 'hidden',
                                  opacity: 0,
                                  visibility: 'hidden',
                                  pointerEvents: 'none',
                                }
                          }
                          aria-hidden={!showVehicleThumb || undefined}
                        >
                          <Tooltip
                            title={
                              showVehicleThumb
                                ? `Open ${vehiclePreset?.shortLabel || 'Garage'}`
                                : ''
                            }
                          >
                            <Box
                              component="button"
                              type="button"
                              className="no-drag"
                              data-testid="statuscard-vehicle-thumb"
                              data-vehicle-lit={vehicleLitSrc && ignition ? 'true' : 'false'}
                              data-vehicle-moving={isMoving ? 'true' : 'false'}
                              aria-label={`Open ${vehiclePreset?.shortLabel || 'vehicle'} in Garage`}
                              tabIndex={showVehicleThumb ? 0 : -1}
                              onClick={() => {
                                if (showVehicleThumb) navigate(`/garage?deviceId=${deviceId}`);
                              }}
                              sx={{
                                border: 'none',
                                background: 'transparent',
                                padding: 0,
                                margin: 0,
                                my: '-4px',
                                mr: '-3px',
                                cursor: 'pointer',
                                position: 'relative',
                                display: 'inline-flex',
                                alignItems: 'center',
                                justifyContent: 'flex-end',
                                width: 'clamp(132px, 38cqi, 156px)',
                                height: 'clamp(74px, 20.5cqi, 88px)',
                                borderRadius: 2,
                                flexShrink: 0,
                                transition: `transform ${fast}ms ${ease}`,
                                '&::after': {
                                  content: '""',
                                  position: 'absolute',
                                  top: '50%',
                                  left: '50%',
                                  transform: 'translate(-50%, -50%)',
                                  width: 'max(100%, 44px)',
                                  height: 'max(100%, 44px)',
                                },
                                '&:active': {
                                  transform: tok.press.button,
                                },
                              }}
                            >
                              {/* Dual-layer pixel-locked vehicle rig: grounded 3-tire contact shadow + ambient-wrapped base + headlamp/brake overlays */}
                              <Box
                                ref={vehicleRigRef}
                                sx={{
                                  position: 'relative',
                                  zIndex: 1,
                                  width: '100%',
                                  height: '100%',
                                  pointerEvents: 'none',
                                  userSelect: 'none',
                                }}
                              >
                                {/* Exact silhouette-derived tire contact shadow masked strictly to bottom 36% (zero roof halo, zero clunky ellipses) */}
                                <Box
                                  component="img"
                                  src={vehicleThumbSrc}
                                  alt=""
                                  aria-hidden="true"
                                  draggable={false}
                                  sx={{
                                    position: 'absolute',
                                    inset: 0,
                                    width: '100%',
                                    height: '100%',
                                    objectFit: 'contain',
                                    objectPosition: 'right center',
                                    transform: 'translate3d(0, 3px, 0)',
                                    filter: 'brightness(0) blur(3.5px)',
                                    opacity: darkMode ? 0.52 : 0.22,
                                    WebkitMaskImage:
                                      'linear-gradient(to bottom, transparent 64%, rgba(0, 0, 0, 0.45) 78%, black 92%)',
                                    maskImage:
                                      'linear-gradient(to bottom, transparent 64%, rgba(0, 0, 0, 0.45) 78%, black 92%)',
                                    pointerEvents: 'none',
                                    userSelect: 'none',
                                  }}
                                />
                                <Box
                                  ref={vehicleImgRef}
                                  component="img"
                                  src={vehicleThumbSrc}
                                  alt={vehiclePreset?.subtitle || device.name}
                                  draggable={false}
                                  loading="eager"
                                  decoding="async"
                                  fetchPriority="high"
                                  onLoad={measureLampMetrics}
                                  sx={{
                                    position: 'relative',
                                    width: '100%',
                                    height: '100%',
                                    objectFit: 'contain',
                                    objectPosition: 'right center',
                                    pointerEvents: 'none',
                                    userSelect: 'none',
                                  }}
                                />
                                {vehicleLitSrc && (
                                  <Box
                                    component="img"
                                    src={vehicleLitSrc}
                                    alt=""
                                    aria-hidden="true"
                                    data-testid="vehicle-headlights-overlay"
                                    draggable={false}
                                    loading="eager"
                                    decoding="async"
                                    sx={{
                                      position: 'absolute',
                                      inset: 0,
                                      width: '100%',
                                      height: '100%',
                                      objectFit: 'contain',
                                      objectPosition: 'right center',
                                      opacity: ignition ? 1 : 0,
                                      transition: `opacity ${ignition ? 300 : 180}ms ${ease}`,
                                      pointerEvents: 'none',
                                      userSelect: 'none',
                                    }}
                                  />
                                )}
                                {vehicleBrakeSrc && (
                                  <Box
                                    component="img"
                                    src={vehicleBrakeSrc}
                                    alt=""
                                    aria-hidden="true"
                                    data-testid="vehicle-brake-overlay"
                                    draggable={false}
                                    loading="eager"
                                    decoding="async"
                                    sx={{
                                      position: 'absolute',
                                      inset: 0,
                                      width: '100%',
                                      height: '100%',
                                      objectFit: 'contain',
                                      objectPosition: 'right center',
                                      opacity: ignition ? 1 : 0,
                                      transition: `opacity ${ignition ? 220 : 140}ms ${ease}`,
                                      pointerEvents: 'none',
                                      userSelect: 'none',
                                    }}
                                  />
                                )}
                              </Box>
                            </Box>
                          </Tooltip>
                        </Box>
                      )}

                      {!showVehicleThumb && (
                        <IconButton
                          ref={peekMoreBtnRef}
                          size="small"
                          className={cx(classes.headerIconBtn, 'no-drag')}
                          aria-label="More vehicle actions"
                          aria-haspopup="menu"
                          aria-expanded={Boolean(anchorEl)}
                          onClick={(e) => {
                            e.stopPropagation();
                            menuOpenedAtRef.current = Date.now();
                            setAnchorEl(e.currentTarget);
                          }}
                          sx={
                            anchorEl
                              ? {
                                  backgroundColor: tok.accent.soft,
                                  '--omp-btn-rest-bg': tok.accent.soft,
                                  color: tok.accent.text,
                                  boxShadow: tok.shadow.badge,
                                }
                              : undefined
                          }
                        >
                          {moreActionsIcon}
                        </IconButton>
                      )}
                    </Box>
                  </Box>

                  {/* Smoothly Animated Status Timeline Drawer */}
                  {position && (isExpandedLayout || statusExpanded) && (
                    <div
                      inert={!statusExpanded}
                      style={{
                        display: 'grid',
                        gridTemplateRows: statusExpanded ? '1fr' : '0fr',
                        opacity: statusExpanded ? 1 : 0,
                        pointerEvents: statusExpanded ? 'auto' : 'none',
                        transition: statusExpanded
                          ? `grid-template-rows ${base}ms ${ease}, opacity ${fast}ms ${ease}`
                          : `grid-template-rows ${fast}ms ${ease}, opacity ${tok.motion.duration.exit}ms ${ease}`,
                      }}
                    >
                      <div style={{ overflow: 'hidden', minHeight: 0 }}>
                        <div
                          className={classes.stateDetailBox}
                          data-testid="state-timeline-details"
                        >
                          <div className={classes.stateDetailRow}>
                            <span className={classes.stateDetailLabel}>
                              <Box
                                sx={{
                                  width: 8,
                                  height: 8,
                                  borderRadius: '50%',
                                  backgroundColor: tok.accent.solid,
                                }}
                              />
                              {isMoving ? 'Driving since' : 'Parked since'}
                            </span>
                            <span className={classes.stateDetailValue}>
                              {isMoving
                                ? `${formatTimestampNice(
                                    activityInfo?.movingSince ||
                                      activityInfo?.engineOnSince ||
                                      position?.fixTime,
                                    userTimezone,
                                  )}${durationText ? ` (${durationText})` : ''}`
                                : `${formatTimestampNice(activeSinceTime, userTimezone)}${
                                    durationText ? ` (${durationText})` : ''
                                  }`}
                            </span>
                          </div>
                          <div className={classes.stateDetailRow}>
                            <span className={classes.stateDetailLabel}>
                              <Box
                                sx={{
                                  width: 8,
                                  height: 8,
                                  borderRadius: '50%',
                                  backgroundColor: tok.emerald.solid,
                                }}
                              />
                              {isMoving ? 'Engine on since' : 'Last trip'}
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
                                  ? `${formatTimestampNice(activityInfo.lastTripStart, userTimezone)}${(() => {
                                      if (!activityInfo.lastTripEnd) return '';
                                      const endDt = new Date(activityInfo.lastTripEnd);
                                      if (Number.isNaN(endDt.getTime())) return '';
                                      return ` – ${new Intl.DateTimeFormat('en-US', {
                                        timeZone: userTimezone,
                                        hour: 'numeric',
                                        minute: '2-digit',
                                        hour12: true,
                                      }).format(endDt)}`;
                                    })()}`
                                  : '—'}
                            </span>
                          </div>
                        </div>
                      </div>
                    </div>
                  )}

                  {/* Full-Width Location Strip (when no studio thumb is configured) */}
                  {!hasVehicleThumb && isExpandedLayout && addressSection}

                  {/* Row 3: Streamlined Link & Freshness Strip (1-line summary when collapsed, or when no studio thumb) */}
                  {position && (!isExpandedLayout || !hasVehicleThumb) && (
                    <div ref={peekStripRef} className={classes.metaRow}>
                      <Box
                        sx={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: 0.75,
                          color: tok.text.onGlassSecondary,
                          minWidth: 0,
                          flex: 1,
                        }}
                      >
                        <Box
                          sx={{
                            width: 8,
                            height: 8,
                            borderRadius: '50%',
                            backgroundColor: isFreshFix ? tok.emerald.solid : tok.amber.solid,
                            flexShrink: 0,
                          }}
                        />
                        <Typography
                          variant="caption"
                          sx={{
                            color: tok.text.onGlassSecondary,
                            fontSize: 'clamp(0.68rem, 2.95cqi, 0.76rem)',
                            fontWeight: 600,
                            fontVariantNumeric: 'tabular-nums',
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            whiteSpace: 'nowrap',
                          }}
                        >
                          {!isExpandedLayout
                            ? peekSummaryNode
                            : `${isFreshFix ? 'Live' : 'Updated'} · ${formatAgeShort(
                                position.fixTime,
                              )}${userDistanceAway ? ` · ${userDistanceAway}` : ''}`}
                        </Typography>
                      </Box>

                      {isExpandedLayout && linkParts.length > 0 && (
                        <Typography
                          variant="caption"
                          sx={{
                            color: tok.text.onGlassSecondary,
                            fontSize: 'clamp(0.68rem, 2.95cqi, 0.76rem)',
                            fontWeight: 600,
                            fontVariantNumeric: 'tabular-nums',
                            textAlign: 'right',
                            whiteSpace: 'nowrap',
                            flexShrink: 0,
                          }}
                        >
                          {linkParts.join('  ·  ')}
                        </Typography>
                      )}
                    </div>
                  )}
                </div>
              </CardMedia>

              {/* Dynamic body anchored at bottom; height scrubs 1:1 with pointer drag */}
              <div
                ref={bodyWrapRef}
                style={{
                  position: 'relative',
                  zIndex: 2,
                  overflow: 'hidden',
                  contain: 'layout style',
                }}
              >
                <div ref={bodyInnerRef}>
                  {position && (
                    <CardContent
                      className={classes.content}
                      sx={{
                        paddingBottom:
                          isFuelCut || isPowerCut || activeParkWatch || todayTrips.length > 0
                            ? '6px !important'
                            : '0px !important',
                        transition: `padding-bottom ${base}ms ${ease}`,
                      }}
                    >
                      <Collapse in={Boolean(isFuelCut)} timeout={240}>
                        <Box
                          sx={{
                            mb: 1,
                            px: 1,
                            py: 0.5,
                            borderRadius: '8px',
                            backgroundColor: tok.crimson.soft,
                            color: tok.crimson.text,
                            display: 'flex',
                            alignItems: 'center',
                            gap: 0.5,
                            fontWeight: 700,
                            fontSize: '0.75rem',
                          }}
                        >
                          <LockRoundedIcon sx={{ fontSize: 16 }} />
                          <span>Immobilizer engaged — fuel supply cut</span>
                        </Box>
                      </Collapse>

                      <Collapse in={Boolean(isPowerCut)} timeout={240}>
                        <Box
                          data-testid="power-cut-banner"
                          sx={{
                            mb: 1,
                            px: 1,
                            py: 0.5,
                            borderRadius: '8px',
                            backgroundColor: tok.crimson.soft,
                            border: `1px solid ${tok.crimson.border}`,
                            color: tok.crimson.text,
                            display: 'flex',
                            alignItems: 'center',
                            gap: 0.5,
                            fontWeight: 700,
                            fontSize: '0.75rem',
                          }}
                        >
                          <PowerOffRoundedIcon sx={{ fontSize: 16, flexShrink: 0 }} />
                          <span>{powerState.bannerText}</span>
                        </Box>
                      </Collapse>

                      <Box
                        inert={!activeParkWatch}
                        sx={{
                          display: 'grid',
                          gridTemplateRows: activeParkWatch ? '1fr' : '0fr',
                          opacity: activeParkWatch ? 1 : 0,
                          marginBottom: activeParkWatch && todayTrips.length > 0 ? 1 : 0,
                          pointerEvents: activeParkWatch ? 'auto' : 'none',
                          transition: activeParkWatch
                            ? `grid-template-rows ${base}ms ${ease}, opacity ${base}ms ${ease}, margin-bottom ${base}ms ${ease}`
                            : `grid-template-rows ${fast}ms ${ease}, opacity ${tok.motion.duration.exit}ms ${ease}, margin-bottom ${fast}ms ${ease}`,
                        }}
                      >
                        <Box sx={{ overflow: 'hidden', minHeight: 0 }}>
                          <Box
                            data-testid="park-watch-banner"
                            sx={{
                              px: 1.25,
                              py: 0.85,
                              borderRadius: '10px',
                              backgroundColor: parkWatchBreached
                                ? tok.crimson.soft
                                : tok.emerald.soft,
                              border: `1px solid ${
                                parkWatchBreached ? tok.crimson.border : tok.emerald.border
                              }`,
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'space-between',
                              gap: 1,
                              transform: activeParkWatch ? 'translateY(0)' : 'translateY(-4px)',
                              transition: `transform ${activeParkWatch ? base : fast}ms ${ease}`,
                              '@media (prefers-reduced-motion: reduce)': {
                                transform: 'none',
                                transition: 'none',
                              },
                            }}
                          >
                            <ShieldRoundedIcon
                              sx={{
                                fontSize: 17,
                                color: parkWatchBreached ? tok.crimson.text : tok.emerald.text,
                                flexShrink: 0,
                              }}
                            />
                            <Box sx={{ minWidth: 0, flex: 1 }}>
                              <Box
                                sx={{
                                  fontSize: '0.76rem',
                                  fontWeight: 700,
                                  lineHeight: 1.2,
                                  color: parkWatchBreached ? tok.crimson.text : tok.emerald.text,
                                }}
                              >
                                {parkWatchBreached ? 'Park Watch Triggered' : 'Park Watch Active'}
                              </Box>
                              <Box
                                sx={{
                                  fontSize: '0.68rem',
                                  fontWeight: 550,
                                  lineHeight: 1.25,
                                  mt: '2px',
                                  color: tok.text.onGlassSecondary,
                                }}
                              >
                                {parkWatchBreached
                                  ? `Moved outside ${parkWatchRadiusLabel} ring`
                                  : `Alert if moved >${parkWatchRadiusLabel}`}
                              </Box>
                            </Box>
                            <Box
                              component="button"
                              type="button"
                              data-testid="disarm-park-watch-btn"
                              disabled={busyParkWatch}
                              tabIndex={activeParkWatch ? 0 : -1}
                              onClick={handleDisarmParkWatch}
                              sx={{
                                position: 'relative',
                                height: 30,
                                px: 1.5,
                                borderRadius: '999px',
                                border: 'none',
                                backgroundColor: tok.surface.glassControl,
                                color: tok.text.primary,
                                boxShadow: tok.shadow.glassControl,
                                fontFamily: 'inherit',
                                fontSize: '0.72rem',
                                fontWeight: 650,
                                cursor: 'pointer',
                                flexShrink: 0,
                                transition: `background-color ${fast}ms ${ease}, transform ${fast}ms ${ease}`,
                                '&::after': {
                                  content: '""',
                                  position: 'absolute',
                                  left: 0,
                                  right: 0,
                                  top: '50%',
                                  transform: 'translateY(-50%)',
                                  height: 'max(100%, 44px)',
                                },
                                '@media (hover: hover) and (pointer: fine)': {
                                  '&:hover:not(:disabled)': {
                                    backgroundColor: tok.surface.glassControlHover,
                                  },
                                },
                                '&:active:not(:disabled)': { transform: tok.press.button },
                                '&:disabled': { opacity: 0.62, cursor: 'default' },
                              }}
                            >
                              Disarm
                            </Box>
                          </Box>
                        </Box>
                      </Box>

                      <Box
                        data-testid="activity-ribbon-collapse"
                        inert={todayTrips.length === 0}
                        sx={{
                          display: 'grid',
                          gridTemplateRows: todayTrips.length > 0 ? '1fr' : '0fr',
                          opacity: todayTrips.length > 0 ? 1 : 0,
                          pointerEvents: todayTrips.length > 0 ? 'auto' : 'none',
                          transition:
                            todayTrips.length > 0
                              ? `grid-template-rows ${base}ms ${ease}, opacity ${fast}ms ${ease}`
                              : `grid-template-rows ${fast}ms ${ease}, opacity ${tok.motion.duration.exit}ms ${ease}`,
                          '@media (prefers-reduced-motion: reduce)': {
                            transition: 'none',
                          },
                        }}
                      >
                        <Box sx={{ overflow: 'hidden', minHeight: 0 }}>
                          {todayTrips.length > 0 && (
                            <Box
                              sx={{
                                transform:
                                  todayTrips.length > 0
                                    ? 'translate3d(0, 0, 0)'
                                    : 'translate3d(0, -4px, 0)',
                                transition: `transform ${base}ms ${ease}`,
                                '@media (prefers-reduced-motion: reduce)': {
                                  transform: 'none',
                                  transition: 'none',
                                },
                              }}
                            >
                              <ActivityRibbon
                                bare
                                headlightOn={fogLampsOn}
                                brakeOn={Boolean(fogLampsOn && vehicleBrakeSrc)}
                                segments={todayTrips}
                                totalTodayKm={rawDailyDist}
                                distUnit={distanceUnit}
                                distUnitStr={distUnitStr}
                                speedUnit={speedUnit}
                                speedUnitStr={speedUnitStr}
                                userTimezone={userTimezone}
                              />
                            </Box>
                          )}
                        </Box>
                      </Box>
                    </CardContent>
                  )}

                  {/* Unified Atmospheric Glass Lower Deck (Concentric Frosted Instrument Well + Frosted Pill Row) */}
                  <Box
                    data-testid="statuscard-split-deck"
                    sx={{
                      background: tok.surface.atmosphericDeck,
                      borderTop: `${tok.lineWidth} solid ${tok.surface.glassDivider}`,
                      color: tok.text.primary,
                      px: 'clamp(10px, 3.4cqi, 14px)',
                      pt: 1.1,
                      pb: 'clamp(10px, 3cqi, 13px)',
                      borderBottomLeftRadius: 24,
                      borderBottomRightRadius: 24,
                    }}
                  >
                    {position && (
                      <Box
                        ref={instrumentWellRef}
                        data-testid="instrument-well"
                        className={classes.coreGridTouch}
                        sx={{
                          position: 'relative',
                          overflow: 'hidden',
                          display: 'grid',
                          gridTemplateColumns: 'repeat(3, minmax(0, 1fr))',
                          alignItems: 'stretch',
                          borderRadius: '12px',
                          backgroundColor: tok.surface.atmosphericWell,
                          boxShadow: tok.shadow.atmosphericWell,
                          px: 'clamp(10px, 3cqi, 14px)',
                          py: 'clamp(8px, 2.4cqi, 10px)',
                        }}
                      >
                        {/* Ray-guided reflections & directional micro-shadows on the recessed instrument well */}
                        {hasVehicleThumb && (
                          <Box
                            aria-hidden="true"
                            sx={{
                              position: 'absolute',
                              inset: 0,
                              pointerEvents: 'none',
                              zIndex: 2,
                            }}
                          >
                            {/* Subtle volumetric specular bounce across the recessed well floor */}
                            <Box
                              data-testid="well-headlight-floor-wash"
                              sx={{
                                position: 'absolute',
                                inset: 0,
                                background: darkMode
                                  ? 'radial-gradient(ellipse 52% 95% at 22% 0%, rgba(214, 232, 255, 0.065) 0%, rgba(154, 198, 255, 0.018) 54%, transparent 82%)'
                                  : 'radial-gradient(ellipse 52% 95% at 22% 0%, rgba(37, 99, 235, 0.04) 0%, transparent 76%)',
                                opacity: ignition ? 1 : 0,
                                transition: `opacity ${ignition ? 340 : 180}ms ${ease}`,
                              }}
                            />
                            {vehicleBrakeSrc && (
                              <Box
                                data-testid="well-brake-floor-wash"
                                sx={{
                                  position: 'absolute',
                                  inset: 0,
                                  background: darkMode
                                    ? 'radial-gradient(ellipse 42% 95% at 88% 0%, rgba(255, 48, 72, 0.085) 0%, rgba(220, 22, 48, 0.024) 54%, transparent 82%)'
                                    : 'radial-gradient(ellipse 42% 95% at 88% 0%, rgba(220, 28, 52, 0.045) 0%, transparent 76%)',
                                  opacity: ignition ? 1 : 0,
                                  transition: `opacity ${ignition ? 240 : 140}ms ${ease}`,
                                }}
                              />
                            )}
                            <Box
                              data-testid="well-headlight-glint"
                              sx={{
                                position: 'absolute',
                                top: 0,
                                left: '2%',
                                width: '44%',
                                height: '1px',
                                background: darkMode
                                  ? 'linear-gradient(90deg, transparent 0%, rgba(226, 239, 255, 0.16) 50%, transparent 100%)'
                                  : 'linear-gradient(90deg, transparent 0%, rgba(37, 99, 235, 0.11) 50%, transparent 100%)',
                                opacity: ignition ? 0.9 : 0,
                                transition: `opacity ${ignition ? 340 : 180}ms ${ease}`,
                              }}
                            />
                            <Box
                              data-testid="well-divider-headlight"
                              sx={{
                                position: 'absolute',
                                top: '8px',
                                left: 'calc(33.33% - 2.5px)',
                                width: '3px',
                                height: '52px',
                                backgroundImage: darkMode
                                  ? 'linear-gradient(90deg, rgba(0, 0, 0, 0.42) 0px, rgba(0, 0, 0, 0.42) 2px, transparent 2px), linear-gradient(180deg, rgba(232, 242, 255, 0.20) 0%, rgba(232, 242, 255, 0.06) 58%, transparent 100%)'
                                  : 'linear-gradient(180deg, rgba(37, 99, 235, 0.14) 0%, rgba(37, 99, 235, 0.05) 58%, transparent 100%)',
                                backgroundSize: darkMode ? '2px 100%, 1px 100%' : '1px 100%',
                                backgroundPosition: darkMode ? '0 0, 2px 0' : '2px 0',
                                backgroundRepeat: 'no-repeat',
                                opacity: ignition ? 0.9 : 0,
                                transition: `opacity ${ignition ? 320 : 180}ms ${ease}`,
                              }}
                            />
                            {vehicleBrakeSrc && (
                              <>
                                <Box
                                  data-testid="well-brake-glint"
                                  sx={{
                                    position: 'absolute',
                                    top: 0,
                                    right: '2%',
                                    width: '34%',
                                    height: '1px',
                                    background: darkMode
                                      ? 'linear-gradient(90deg, transparent 0%, rgba(255, 62, 82, 0.22) 58%, transparent 100%)'
                                      : 'linear-gradient(90deg, transparent 0%, rgba(220, 28, 52, 0.14) 58%, transparent 100%)',
                                    opacity: ignition ? 0.92 : 0,
                                    transition: `opacity ${ignition ? 240 : 140}ms ${ease}`,
                                  }}
                                />
                                <Box
                                  data-testid="well-divider-brake"
                                  sx={{
                                    position: 'absolute',
                                    top: '8px',
                                    left: 'calc(66.66% - 2.5px)',
                                    width: '3px',
                                    height: '48px',
                                    backgroundImage: darkMode
                                      ? 'linear-gradient(90deg, rgba(0, 0, 0, 0.42) 0px, rgba(0, 0, 0, 0.42) 2px, transparent 2px), linear-gradient(180deg, rgba(255, 70, 92, 0.24) 0%, rgba(255, 70, 92, 0.07) 56%, transparent 100%)'
                                      : 'linear-gradient(180deg, rgba(220, 28, 52, 0.15) 0%, rgba(220, 28, 52, 0.05) 56%, transparent 100%)',
                                    backgroundSize: darkMode ? '2px 100%, 1px 100%' : '1px 100%',
                                    backgroundPosition: darkMode ? '0 0, 2px 0' : '2px 0',
                                    backgroundRepeat: 'no-repeat',
                                    opacity: ignition ? 0.92 : 0,
                                    transition: `opacity ${ignition ? 240 : 140}ms ${ease}`,
                                  }}
                                />
                              </>
                            )}
                          </Box>
                        )}
                        {/* Column 1: Interactive Parked/Speed Readout */}
                        <Box
                          component="button"
                          type="button"
                          className="no-drag"
                          onClick={(e) => {
                            e.stopPropagation();
                            setStatusExpanded((prev) => !prev);
                          }}
                          aria-expanded={statusExpanded}
                          sx={{
                            appearance: 'none',
                            border: 'none',
                            background: 'transparent',
                            padding: 0,
                            pr: 'clamp(6px, 2cqi, 10px)',
                            margin: 0,
                            textAlign: 'left',
                            fontFamily: 'inherit',
                            color: 'inherit',
                            cursor: 'pointer',
                            minWidth: 0,
                            position: 'relative',
                            borderRight: `${tok.lineWidth} solid ${tok.surface.glassDivider}`,
                            transition: `transform ${fast}ms ${ease}, opacity ${fast}ms ${ease}`,
                            '&::after': {
                              content: '""',
                              position: 'absolute',
                              inset: '-4px 0',
                            },
                            '@media (hover: hover) and (pointer: fine)': {
                              '&:hover': { opacity: 0.88 },
                            },
                            '&:active': { transform: 'scale(0.975)', opacity: 0.84 },
                          }}
                        >
                          <Box
                            sx={{
                              fontSize: '0.68rem',
                              fontWeight: 600,
                              color: tok.text.onGlassSecondary,
                              whiteSpace: 'nowrap',
                              overflow: 'hidden',
                              textOverflow: 'ellipsis',
                            }}
                          >
                            {isMoving ? 'Speed' : stateBadge.label}
                          </Box>
                          <Box
                            sx={{
                              fontSize: 'clamp(0.95rem, 4.2cqi, 1.10rem)',
                              fontWeight: 700,
                              lineHeight: 1.18,
                              mt: '2px',
                              fontVariantNumeric: 'tabular-nums',
                              letterSpacing: '-0.025em',
                              color: tok.text.primary,
                              whiteSpace: 'nowrap',
                              overflow: 'hidden',
                              textOverflow: 'ellipsis',
                            }}
                          >
                            {isMoving
                              ? `${speedVal} ${speedUnitStr}`
                              : stateBadge.duration || 'Now'}
                          </Box>
                          <Box
                            sx={{
                              fontSize: '0.65rem',
                              fontWeight: 550,
                              color: tok.text.onGlassSecondary,
                              mt: '2px',
                              fontVariantNumeric: 'tabular-nums',
                              whiteSpace: 'nowrap',
                              overflow: 'hidden',
                              textOverflow: 'ellipsis',
                            }}
                          >
                            {isMoving
                              ? topSpeedVal
                                ? `Peak ${topSpeedVal}`
                                : `${rawDailyDist.toFixed(1)} ${distUnitStr}`
                              : activeSinceTime
                                ? `Since ${dayjs(activeSinceTime).format('h:mm A')}`
                                : lastTripDistVal
                                  ? `Last ${lastTripDistVal} ${distUnitStr}`
                                  : 'Ready'}
                          </Box>
                        </Box>

                        {/* Column 2: Car Battery Voltage & Charge */}
                        <Box
                          sx={{
                            px: 'clamp(8px, 2.4cqi, 12px)',
                            minWidth: 0,
                            borderRight: `${tok.lineWidth} solid ${tok.surface.glassDivider}`,
                          }}
                        >
                          <Box
                            sx={{
                              fontSize: '0.68rem',
                              fontWeight: 600,
                              color: tok.text.onGlassSecondary,
                              whiteSpace: 'nowrap',
                            }}
                          >
                            Battery
                          </Box>
                          <Box
                            sx={{
                              fontSize: 'clamp(0.95rem, 4.2cqi, 1.10rem)',
                              fontWeight: 700,
                              lineHeight: 1.18,
                              mt: '2px',
                              fontVariantNumeric: 'tabular-nums',
                              letterSpacing: '-0.025em',
                              whiteSpace: 'nowrap',
                              color: isPowerCut ? tok.crimson.text : tok.text.primary,
                            }}
                          >
                            {powerState.deckPrimary}
                          </Box>
                          <Box
                            sx={{
                              fontSize: '0.65rem',
                              fontWeight: isPowerCut ? 600 : 550,
                              color:
                                isPowerCut && isBackupLow
                                  ? tok.crimson.text
                                  : tok.text.onGlassSecondary,
                              mt: '2px',
                              fontVariantNumeric: 'tabular-nums',
                              whiteSpace: 'nowrap',
                              overflow: 'hidden',
                              textOverflow: 'ellipsis',
                            }}
                          >
                            {powerState.deckSub}
                          </Box>
                        </Box>

                        {/* Column 3: Ignition & Fuel Relay */}
                        <Box sx={{ pl: 'clamp(8px, 2.4cqi, 12px)', minWidth: 0 }}>
                          <Box
                            sx={{
                              fontSize: '0.68rem',
                              fontWeight: 600,
                              color: tok.text.onGlassSecondary,
                              whiteSpace: 'nowrap',
                            }}
                          >
                            Engine
                          </Box>
                          <Box
                            sx={{
                              fontSize: 'clamp(0.95rem, 4.2cqi, 1.10rem)',
                              fontWeight: 700,
                              lineHeight: 1.18,
                              mt: '2px',
                              letterSpacing: '-0.025em',
                              color: tok.text.primary,
                              whiteSpace: 'nowrap',
                            }}
                          >
                            {ignitionVal ? 'ACC On' : 'ACC Off'}
                          </Box>
                          <Box
                            sx={{
                              display: 'flex',
                              alignItems: 'center',
                              gap: '5px',
                              fontSize: '0.65rem',
                              fontWeight: 600,
                              color: isFuelCut ? tok.crimson.text : tok.emerald.text,
                              mt: '2px',
                              whiteSpace: 'nowrap',
                              overflow: 'hidden',
                              textOverflow: 'ellipsis',
                            }}
                          >
                            <Box
                              component="span"
                              sx={{
                                width: 6,
                                height: 6,
                                borderRadius: '50%',
                                flexShrink: 0,
                                backgroundColor: isFuelCut ? tok.crimson.solid : tok.emerald.solid,
                              }}
                            />
                            <span>{isFuelCut ? 'Fuel Cut' : 'Relay OK'}</span>
                          </Box>
                        </Box>
                      </Box>
                    )}

                    {/* Additional Configured Items (Scrubbed 1:1 on upward drag) */}
                    {position && hasExtraMetrics && (
                      <div
                        ref={extraWrapRef}
                        className={classes.extraWrapOuter}
                        style={{ marginTop: 8, contain: 'layout style' }}
                      >
                        <div
                          ref={extraInnerRef}
                          className={cx(classes.instrumentGrid, classes.extraGridWrap)}
                          style={{
                            borderTop: `${tok.lineWidth} solid ${tok.surface.glassDivider}`,
                          }}
                          data-testid="extra-configured-metrics"
                        >
                          {extraMetricKeys.map((key, idx) =>
                            renderInstrumentCell(key, idx, extraMetricKeys.length),
                          )}
                        </div>
                      </div>
                    )}

                    {/* Frosted Action Pill Row + Sole Luminous Sky Azure Go CTA */}
                    <Box
                      ref={actionRowRef}
                      className="no-drag"
                      sx={{
                        display: 'grid',
                        gridTemplateColumns: hasVehicleThumb
                          ? 'repeat(4, minmax(0, 1fr)) clamp(32px, 8.8cqi, 36px)'
                          : 'repeat(4, minmax(0, 1fr))',
                        gap: '6px',
                        mt: position ? 1.1 : 0,
                        touchAction: 'none',
                      }}
                    >
                      <Box
                        component="button"
                        type="button"
                        data-testid="split-replay-btn"
                        disabled={disableActions || !position}
                        onClick={() => navigate(`/replay?deviceId=${deviceId}`)}
                        sx={{
                          position: 'relative',
                          height: 'clamp(34px, 9cqi, 36px)',
                          px: 0.75,
                          borderRadius: '12px',
                          border: 'none',
                          background: tok.surface.atmosphericPill,
                          boxShadow: tok.shadow.atmosphericPill,
                          color: tok.text.primary,
                          fontFamily: 'inherit',
                          fontSize: 'clamp(0.70rem, 2.85cqi, 0.76rem)',
                          fontWeight: 600,
                          whiteSpace: 'nowrap',
                          cursor: 'pointer',
                          transition: `transform ${fast}ms ${ease}, background-color ${fast}ms ${ease}, border-color ${fast}ms ${ease}, color ${fast}ms ${ease}`,
                          '&::after': {
                            content: '""',
                            position: 'absolute',
                            left: 0,
                            right: 0,
                            top: '50%',
                            transform: 'translateY(-50%)',
                            height: 'max(100%, 44px)',
                          },
                          '@media (hover: hover) and (pointer: fine)': {
                            '&:hover:not(:disabled)': {
                              background: tok.surface.atmosphericPillHover,
                            },
                          },
                          '&:active:not(:disabled)': { transform: tok.press.button },
                          '&:disabled': { opacity: 0.62, cursor: 'default' },
                        }}
                      >
                        Replay
                      </Box>

                      <Box
                        component="button"
                        type="button"
                        data-testid={activeParkWatch ? 'split-watch-toggle' : 'arm-park-watch-btn'}
                        disabled={
                          busyParkWatch ||
                          disableActions ||
                          deviceReadonly ||
                          readonly ||
                          (!activeParkWatch && (isMoving || !position))
                        }
                        onClick={activeParkWatch ? handleDisarmParkWatch : handleArmParkWatch}
                        sx={{
                          position: 'relative',
                          height: 'clamp(34px, 9cqi, 36px)',
                          px: 0.75,
                          borderRadius: '12px',
                          border: activeParkWatch ? `1px solid ${tok.emerald.border}` : 'none',
                          background: activeParkWatch
                            ? tok.emerald.soft
                            : tok.surface.atmosphericPill,
                          boxShadow: activeParkWatch
                            ? tok.shadow.badge
                            : tok.shadow.atmosphericPill,
                          color: activeParkWatch ? tok.emerald.text : tok.text.primary,
                          fontFamily: 'inherit',
                          fontSize: 'clamp(0.70rem, 2.85cqi, 0.76rem)',
                          fontWeight: activeParkWatch ? 700 : 600,
                          whiteSpace: 'nowrap',
                          cursor: 'pointer',
                          transition: `transform ${fast}ms ${ease}, background-color ${fast}ms ${ease}, border-color ${fast}ms ${ease}, color ${fast}ms ${ease}`,
                          '&::after': {
                            content: '""',
                            position: 'absolute',
                            left: 0,
                            right: 0,
                            top: '50%',
                            transform: 'translateY(-50%)',
                            height: 'max(100%, 44px)',
                          },
                          '@media (hover: hover) and (pointer: fine)': {
                            '&:hover:not(:disabled)': {
                              background: activeParkWatch
                                ? tok.emerald.softHover
                                : tok.surface.atmosphericPillHover,
                            },
                          },
                          '&:active:not(:disabled)': { transform: tok.press.button },
                          '&:disabled': { opacity: 0.62, cursor: 'default' },
                        }}
                      >
                        {activeParkWatch ? 'Armed' : 'Watch'}
                      </Box>

                      <Box
                        component="button"
                        type="button"
                        disabled={disableActions || deviceReadonly || readonly || limitCommands}
                        onClick={() => setConfirmFuelModal(true)}
                        sx={{
                          position: 'relative',
                          height: 'clamp(34px, 9cqi, 36px)',
                          px: 0.75,
                          borderRadius: '12px',
                          border: 'none',
                          background: isFuelCut
                            ? tok.emerald.solid
                            : tok.surface.atmosphericDangerBg,
                          boxShadow: isFuelCut ? tok.shadow.button : tok.shadow.atmosphericDanger,
                          color: isFuelCut ? tok.emerald.onSolid : tok.crimson.text,
                          fontFamily: 'inherit',
                          fontSize: 'clamp(0.70rem, 2.85cqi, 0.76rem)',
                          fontWeight: 600,
                          whiteSpace: 'nowrap',
                          cursor: 'pointer',
                          transition: `transform ${fast}ms ${ease}, filter ${fast}ms ${ease}`,
                          '&::after': {
                            content: '""',
                            position: 'absolute',
                            left: 0,
                            right: 0,
                            top: '50%',
                            transform: 'translateY(-50%)',
                            height: 'max(100%, 44px)',
                          },
                          '@media (hover: hover) and (pointer: fine)': {
                            '&:hover:not(:disabled)': { filter: 'brightness(1.06)' },
                          },
                          '&:active:not(:disabled)': { transform: tok.press.button },
                          '&:disabled': { opacity: 0.62, cursor: 'default' },
                        }}
                      >
                        {isFuelCut ? 'Restore' : 'Cut Fuel'}
                      </Box>

                      <Box
                        component="a"
                        draggable={false}
                        target={position ? '_blank' : undefined}
                        rel={position ? 'noreferrer' : undefined}
                        aria-label="Get directions to vehicle in Google Maps"
                        aria-disabled={!position}
                        onClick={(e) => {
                          if (!position) e.preventDefault();
                        }}
                        href={
                          position
                            ? `https://www.google.com/maps/dir/?api=1&destination=${position.latitude}%2C${position.longitude}`
                            : undefined
                        }
                        sx={{
                          position: 'relative',
                          display: 'inline-flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          gap: '4px',
                          height: 'clamp(34px, 9cqi, 36px)',
                          px: 1,
                          borderRadius: '12px',
                          textDecoration: 'none',
                          background: tok.surface.atmosphericCta,
                          color: tok.text.onAtmosphericCta,
                          boxShadow: tok.shadow.atmosphericCta,
                          fontFamily: 'inherit',
                          fontSize: 'clamp(0.72rem, 2.9cqi, 0.78rem)',
                          fontWeight: 650,
                          whiteSpace: 'nowrap',
                          cursor: position ? 'pointer' : 'default',
                          opacity: position ? 1 : 0.45,
                          transition: `transform ${fast}ms ${ease}, background-color ${fast}ms ${ease}, border-color ${fast}ms ${ease}, color ${fast}ms ${ease}`,
                          '&::after': {
                            content: '""',
                            position: 'absolute',
                            left: 0,
                            right: 0,
                            top: '50%',
                            transform: 'translateY(-50%)',
                            height: 'max(100%, 44px)',
                          },
                          '@media (hover: hover) and (pointer: fine)': {
                            '&:hover': {
                              background: tok.surface.atmosphericCtaHover,
                            },
                          },
                          '&:active': { transform: tok.press.button },
                        }}
                      >
                        <DirectionsRoundedIcon sx={{ fontSize: 15, flexShrink: 0 }} />
                        <span>Go</span>
                      </Box>

                      {hasVehicleThumb && (
                        <Box
                          component="button"
                          type="button"
                          className="no-drag"
                          aria-label="More vehicle actions"
                          aria-haspopup="menu"
                          aria-expanded={Boolean(anchorEl)}
                          onClick={(e) => {
                            e.stopPropagation();
                            menuOpenedAtRef.current = Date.now();
                            setAnchorEl(e.currentTarget);
                          }}
                          sx={{
                            appearance: 'none',
                            cursor: 'pointer',
                            position: 'relative',
                            display: 'inline-flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            width: 'clamp(34px, 9cqi, 36px)',
                            height: 'clamp(34px, 9cqi, 36px)',
                            p: 0,
                            borderRadius: '12px',
                            border: 'none',
                            background: anchorEl
                              ? tok.surface.atmosphericPillActive
                              : tok.surface.atmosphericPill,
                            boxShadow: tok.shadow.atmosphericPill,
                            color: anchorEl ? tok.accent.onGlassText : tok.text.primary,
                            transition: `transform ${fast}ms ${ease}, background-color ${fast}ms ${ease}, border-color ${fast}ms ${ease}, color ${fast}ms ${ease}`,
                            '&::after': {
                              content: '""',
                              position: 'absolute',
                              top: '50%',
                              left: '50%',
                              transform: 'translate(-50%, -50%)',
                              width: 'max(100%, 44px)',
                              height: 'max(100%, 44px)',
                            },
                            '@media (hover: hover) and (pointer: fine)': {
                              '&:hover': {
                                background: anchorEl
                                  ? tok.surface.atmosphericPillActive
                                  : tok.surface.atmosphericPillHover,
                              },
                            },
                            '&:active': { transform: tok.press.icon },
                          }}
                        >
                          {moreActionsIcon}
                        </Box>
                      )}
                    </Box>
                  </Box>
                </div>
              </div>
            </Card>
          </Box>
        )}
      </div>

      <Menu
        anchorEl={anchorEl}
        open={Boolean(anchorEl)}
        onClose={() => setAnchorEl(null)}
        anchorOrigin={{ vertical: 'top', horizontal: 'right' }}
        transformOrigin={{ vertical: 'bottom', horizontal: 'right' }}
        transitionDuration={{ enter: 180, exit: 120 }}
        slotProps={{
          paper: {
            sx: {
              minWidth: 185,
              mt: -0.5,
              transformOrigin: 'bottom right !important',
            },
          },
        }}
      >
        {!shareDisabled && !user.temporary && (
          <MenuItem
            onClick={() => {
              if (Date.now() - menuOpenedAtRef.current < 200) return;
              setAnchorEl(null);
              navigate(`/settings/device/${deviceId}/share`);
            }}
          >
            <ShareRoundedIcon fontSize="small" sx={{ mr: 1.5 }} />
            Share location
          </MenuItem>
        )}
        {position && (
          <MenuItem
            component="a"
            target="_blank"
            rel="noreferrer"
            onClick={() => setAnchorEl(null)}
            href={`https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=${position.latitude}%2C${position.longitude}&heading=${position.course}`}
          >
            <StreetviewRoundedIcon fontSize="small" sx={{ mr: 1.5 }} />
            {t('linkStreetView')}
          </MenuItem>
        )}
        <MenuItem
          onClick={() => {
            if (Date.now() - menuOpenedAtRef.current < 200) return;
            setAnchorEl(null);
            window.dispatchEvent(new CustomEvent('traccar-toggle-ruler'));
          }}
        >
          <StraightenRoundedIcon fontSize="small" sx={{ mr: 1.5 }} />
          Measure distance
        </MenuItem>
        {position && (
          <MenuItem
            data-testid="quick-zone-btn"
            onClick={() => {
              if (Date.now() - menuOpenedAtRef.current < 200) return;
              setAnchorEl(null);
              navigate(
                currentZone
                  ? `/geofences?id=${currentZone.id}`
                  : `/geofences?new=1&deviceId=${deviceId}`,
              );
            }}
          >
            {currentZone ? (
              <PlaceRoundedIcon fontSize="small" sx={{ mr: 1.5 }} />
            ) : (
              <AddLocationAltRoundedIcon fontSize="small" sx={{ mr: 1.5 }} />
            )}
            {currentZone ? 'Edit Zone' : 'Save Zone'}
          </MenuItem>
        )}
        {((!deviceReadonly && !limitCommands) || position) && <Divider sx={{ my: 0.5 }} />}
        {!deviceReadonly && !limitCommands && (
          <MenuItem
            onClick={() => {
              if (Date.now() - menuOpenedAtRef.current < 200) return;
              setAnchorEl(null);
              navigate(`/settings/device/${deviceId}/command`);
            }}
          >
            <SettingsRemoteRoundedIcon fontSize="small" sx={{ mr: 1.5 }} />
            Tracker control
          </MenuItem>
        )}
        {position && (
          <MenuItem
            onClick={() => {
              if (Date.now() - menuOpenedAtRef.current < 200) return;
              setAnchorEl(null);
              navigate(`/position/${position.id}`);
            }}
          >
            <InfoRoundedIcon fontSize="small" sx={{ mr: 1.5 }} />
            Diagnostics
          </MenuItem>
        )}
      </Menu>

      {/* 1-Tap Safety Confirmation Modal for Fuel Cut / Restore */}
      {confirmFuelModal && (
        <Dialog
          open
          onClose={() => !sendingFuel && setConfirmFuelModal(false)}
          maxWidth="xs"
          fullWidth
        >
          <DialogTitle sx={{ fontWeight: 700 }}>
            {isFuelCut ? 'Restore Fuel?' : 'Cut Fuel?'}
          </DialogTitle>
          <DialogContent>
            <DialogContentText>
              {isFuelCut
                ? `Immediately restores fuel supply to ${device?.name}.`
                : `Cuts fuel to ${device?.name} once speed drops below 20 km/h.`}
            </DialogContentText>
          </DialogContent>
          <DialogActions sx={{ px: 3, pb: 2.5 }}>
            <Button
              variant="outlined"
              disabled={sendingFuel}
              onClick={() => setConfirmFuelModal(false)}
              sx={{
                boxShadow: tok.shadow.button,
                '&:active:not(:disabled)': { transform: tok.press.button },
              }}
            >
              {t('sharedCancel')}
            </Button>
            <Button
              variant="contained"
              color={isFuelCut ? 'secondary' : 'error'}
              disabled={sendingFuel}
              onClick={handleFuelToggle}
              // Restore is semantic emerald; only the primary CTA owns cyan (Law 6).
              // The theme's `contained` override paints every non-error button
              // with the accent fill, so the emerald tone is set here.
              sx={
                isFuelCut
                  ? {
                      backgroundColor: tok.emerald.solid,
                      color: tok.emerald.onSolid,
                      boxShadow: tok.shadow.button,
                      '@media (hover: hover) and (pointer: fine)': {
                        '&:hover:not(:disabled)': {
                          backgroundColor: tok.emerald.fill,
                          filter: 'none',
                        },
                      },
                      '&:active:not(:disabled)': {
                        backgroundColor: tok.emerald.fill,
                        filter: 'none',
                        transform: tok.press.button,
                      },
                    }
                  : {
                      '&:active:not(:disabled)': { transform: tok.press.button },
                    }
              }
            >
              {sendingFuel ? 'Sending...' : isFuelCut ? 'Restore Fuel' : 'Cut Fuel'}
            </Button>
          </DialogActions>
        </Dialog>
      )}

      <FuelLogSheet
        open={Boolean(fuelLogPending)}
        onClose={() => setFuelLogPending(null)}
        device={device}
        position={position}
        pendingItem={fuelLogPending}
      />
    </>
  );
};

export default StatusCard;
