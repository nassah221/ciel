import { useState, useEffect, useLayoutEffect, useRef, useCallback } from 'react';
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
import DirectionsCarRoundedIcon from '@mui/icons-material/DirectionsCarRounded';
import InfoRoundedIcon from '@mui/icons-material/InfoRounded';
import PlaceRoundedIcon from '@mui/icons-material/PlaceRounded';
import MyLocationRoundedIcon from '@mui/icons-material/MyLocationRounded';
import StraightenRoundedIcon from '@mui/icons-material/StraightenRounded';
import LockRoundedIcon from '@mui/icons-material/LockRounded';
import KeyboardArrowDownRoundedIcon from '@mui/icons-material/KeyboardArrowDownRounded';
import ShareRoundedIcon from '@mui/icons-material/ShareRounded';
import StreetviewRoundedIcon from '@mui/icons-material/StreetviewRounded';
import ShieldRoundedIcon from '@mui/icons-material/ShieldRounded';
import AddLocationAltRoundedIcon from '@mui/icons-material/AddLocationAltRounded';

import ActivityRibbon from './ActivityRibbon';
import FuelLogSheet from './FuelLogSheet';
import PendingRefuelBanner from './PendingRefuelBanner';
import TelemetryNumber from './TelemetryNumber';
import {
  getVehicleImageSrc,
  preloadVehicleImage,
  resolveVehiclePreset,
} from '../util/vehicleModels';
import { dismissPendingRefuel, getPendingRefuels, restorePendingRefuel } from '../util/fuelLedger';
import { registerToastAction } from '../util/toastActions';

import { useTranslation } from './LocalizationProvider';
import AddressValue from './AddressValue';
import PositionValue from './PositionValue';
import usePositionAttributes from '../attributes/usePositionAttributes';
import { useDeviceReadonly, useRestriction } from '../util/permissions';
import { useCatch } from '../../reactHelper';
import { useAttributePreference } from '../util/preferences';
import { formatAgeShort, formatCourse, isFuelCutPosition } from '../util/formatter';
import { formatDurationMs } from '../util/duration';
import {
  distanceFromMeters,
  distanceUnitString,
  speedFromKnots,
  speedUnitString,
} from '../util/converter';
import { map } from '../../map/core/MapView';
import { distanceMeters, toMapCoordinates } from '../../map/core/mapUtil';
import { followZoom } from '../../map/core/mapZoom';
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
import { animateSpring, project, rubberband } from '../util/fluidPhysics';
import { triggerHaptic } from '../util/haptics';

/** Milliseconds elapsed since an ISO timestamp (Infinity when missing). */
const msSince = (time) => (time ? Date.now() - new Date(time).getTime() : Infinity);

/** Vertical camera offset so the vehicle stays centered above the card on mobile & desktop. */
const sheetCameraOffset = (isCollapsed) =>
  typeof window !== 'undefined' && window.innerWidth < 900
    ? [0, isCollapsed ? -44 : -152]
    : [0, isCollapsed ? -44 : -155];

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

const estimateBatterySoc = (voltage) => {
  if (voltage == null) return null;
  if (voltage >= 12.65) return 100;
  if (voltage >= 12.55) return 90;
  if (voltage >= 12.45) return 80;
  if (voltage >= 12.35) return 70;
  if (voltage >= 12.25) return 60;
  if (voltage >= 12.15) return 50;
  if (voltage >= 12.05) return 40;
  if (voltage >= 11.95) return 25;
  return 15;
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

const useStyles = makeStyles()((theme, { desktopPadding, desktopMinLeft }) => {
  const t = theme.tokens;
  const desktopCardWidth = 'clamp(368px, 32vw, 424px)';
  // One easing curve + one duration set for the whole card (docs §2).
  const motion = {
    easing: t.motion.easing,
    fast: t.motion.duration.fast,
    base: t.motion.duration.base,
    slow: t.motion.duration.slow,
  };
  // Shared geometry for all four action pills. `flex: 1 1 auto` sizes each pill
  // from its own icon + gap + label width and spreads the leftover slack
  // evenly, so no label is squeezed against its trailing edge.
  const actionBtnBase = {
    appearance: 'none',
    border: 'none',
    outline: 'none',
    margin: 0,
    position: 'relative',
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    flex: '1 1 auto',
    minWidth: 0,
    gap: 'clamp(3.5px, 1.2cqi, 5px)',
    height: 'clamp(32px, 9.2cqi, 38px)',
    padding: '0 clamp(6px, 2.2cqi, 10px)',
    borderRadius: 999,
    fontFamily: theme.typography.fontFamily,
    fontSize: 'clamp(0.69rem, 3cqi, 0.8rem)',
    lineHeight: 1,
    whiteSpace: 'nowrap',
    cursor: 'pointer',
    textDecoration: 'none',
    boxSizing: 'border-box',
    transition: `transform ${motion.fast}ms ${motion.easing}, background-color ${motion.fast}ms ${motion.easing}, box-shadow ${motion.fast}ms ${motion.easing}, opacity ${motion.fast}ms ${motion.easing}`,
    // M3 optical compensation: a 24×24 viewBox glyph carries ~2.1px of
    // transparent left sidebearing, so leftEdgeToInk would exceed
    // rightEdgeAfterText without pulling the icon left.
    '& > svg': {
      marginLeft: -2,
      flexShrink: 0,
    },
    // Law 2: 44px vertical hit-area without inflating the visual pill.
    '&::after': {
      content: '""',
      position: 'absolute',
      left: 0,
      right: 0,
      top: '50%',
      transform: 'translateY(-50%)',
      height: 'max(100%, 44px)',
    },
    '&:active:not(:disabled)': {
      transform: t.press.button,
    },
    '&:disabled': {
      opacity: 0.45,
      cursor: 'default',
    },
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
    card: {
      pointerEvents: 'auto',
      containerType: 'inline-size',
      touchAction: 'none',
      userSelect: 'none',
      '& button, & a': {
        touchAction: 'none',
      },
      backgroundColor: t.surface.sheetGlass,
      backgroundImage: t.surface.glassSheen,
      [theme.breakpoints.up('md')]: {
        width: desktopCardWidth,
        maxWidth: '94vw',
        borderRadius: 24,
        backgroundColor: t.surface.sheetGlass,
        backgroundImage: t.surface.glassSheen,
        backdropFilter: t.glass.sheetFilter,
        WebkitBackdropFilter: t.glass.sheetFilter,
        border: 'none',
        boxShadow: t.shadow.glassSheet,
        '@media (prefers-reduced-transparency: reduce)': {
          backgroundColor: t.surface.deck,
          backgroundImage: 'none',
          backdropFilter: 'none',
          WebkitBackdropFilter: 'none',
          boxShadow: t.shadow.modal,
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
        boxShadow: t.shadow.glassSheet,
        '@media (prefers-reduced-transparency: reduce)': {
          backgroundColor: t.surface.deck,
          backgroundImage: 'none',
          backdropFilter: 'none',
          WebkitBackdropFilter: 'none',
          boxShadow: t.shadow.modal,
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
      minHeight: 28,
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      paddingTop: 11,
      paddingBottom: 11,
      touchAction: 'none',
      cursor: 'grab',
      '&::after': {
        content: '""',
        position: 'absolute',
        left: 0,
        right: 0,
        top: -14,
        bottom: -4,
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
    floatingCenterFab: {
      pointerEvents: 'auto',
      position: 'absolute',
      right: theme.spacing(1.75),
      [theme.breakpoints.down('md')]: {
        right: 2,
      },
      top: -48,
      width: 40,
      height: 40,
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
      backgroundColor: t.surface.navGlass,
      backgroundImage: t.surface.glassSheen,
      '--omp-btn-rest-bg': t.surface.navGlass,
      border: 'none',
      boxShadow: t.shadow.floatingNav,
      backdropFilter: t.glass.chromeFilter,
      WebkitBackdropFilter: t.glass.chromeFilter,
      '@media (prefers-reduced-transparency: reduce)': {
        backgroundColor: t.surface.deck,
        backgroundImage: 'none',
        backdropFilter: 'none',
        WebkitBackdropFilter: 'none',
        boxShadow: t.shadow.card,
      },
      '@media (prefers-contrast: more)': {
        backgroundColor: t.surface.deck,
        backdropFilter: 'none',
        WebkitBackdropFilter: 'none',
        border: t.glass.contrastBorder,
      },
      transition: `transform ${motion.fast}ms ${motion.easing}, background-color ${motion.fast}ms ${motion.easing}, box-shadow ${motion.fast}ms ${motion.easing}, color ${motion.fast}ms ${motion.easing}`,
      '@media (hover: hover)': {
        '&:hover': {
          backgroundColor: t.surface.hover,
        },
      },
      '&:active:not(:disabled):not(.Mui-disabled)': {
        transform: t.press.icon,
      },
    },
    floatingMyLocationFab: {
      pointerEvents: 'auto',
      position: 'absolute',
      right: theme.spacing(1.75),
      [theme.breakpoints.down('md')]: {
        right: 2,
      },
      top: -96,
      width: 40,
      height: 40,
      borderRadius: 999,
      '&::after': {
        content: '""',
        position: 'absolute',
        top: '50%',
        left: '50%',
        transform: 'translate(-50%, -50%)',
        width: 'max(100%, 44px)',
        height: 'max(100%, 44px)',
      },
      backgroundColor: t.surface.navGlass,
      backgroundImage: t.surface.glassSheen,
      '--omp-btn-rest-bg': t.surface.navGlass,
      border: 'none',
      boxShadow: t.shadow.floatingNav,
      backdropFilter: t.glass.chromeFilter,
      WebkitBackdropFilter: t.glass.chromeFilter,
      '@media (prefers-reduced-transparency: reduce)': {
        backgroundColor: t.surface.deck,
        backgroundImage: 'none',
        backdropFilter: 'none',
        WebkitBackdropFilter: 'none',
        boxShadow: t.shadow.card,
      },
      '@media (prefers-contrast: more)': {
        backgroundColor: t.surface.deck,
        backdropFilter: 'none',
        WebkitBackdropFilter: 'none',
        border: t.glass.contrastBorder,
      },
      transition: `transform ${motion.fast}ms ${motion.easing}, background-color ${motion.fast}ms ${motion.easing}, box-shadow ${motion.fast}ms ${motion.easing}, color ${motion.fast}ms ${motion.easing}`,
      '@media (hover: hover)': {
        '&:hover': {
          backgroundColor: t.surface.hover,
        },
      },
      '&:active:not(:disabled):not(.Mui-disabled)': {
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
      zIndex: 1,
      display: 'flex',
      flexDirection: 'column',
      gap: 'clamp(4px, 1.5cqi, 8px)',
      padding: '0 clamp(10px, 4cqi, 18px) clamp(8px, 2cqi, 8px)',
      [theme.breakpoints.up('md')]: {
        paddingTop: 14,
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
      transition: `transform ${motion.fast}ms ${motion.easing}, background-color ${motion.fast}ms ${motion.easing}, box-shadow ${motion.fast}ms ${motion.easing}, color ${motion.fast}ms ${motion.easing}`,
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
    addressDot: {
      width: 8,
      height: 8,
      borderRadius: '50%',
      backgroundColor: t.accent.text,
      flexShrink: 0,
    },
    addressText: {
      fontSize: 'clamp(0.68rem, 3.4cqi, 0.88rem)',
      lineHeight: 1.35,
      fontWeight: 600,
      color: t.text.primary,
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
      padding: 'clamp(4px, 0.6cqi, 4px) clamp(10px, 4cqi, 18px) clamp(8px, 2cqi, 8px)',
      '&:last-child': {
        paddingBottom: 'clamp(8px, 2cqi, 8px)',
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
    instrumentWell: {
      borderRadius: 12,
      backgroundColor: t.surface.glassWell,
      border: 'none',
      boxShadow: t.shadow.glassWell,
      overflow: 'hidden',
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
    actions: {
      display: 'flex',
      alignItems: 'center',
      gap: 'clamp(5px, 1.8cqi, 8px)',
      padding: 'clamp(4px, 0.7cqi, 4px) clamp(10px, 4cqi, 18px) clamp(8px, 2.8cqi, 12px)',
      touchAction: 'none',
    },
    tonalActionBtn: {
      ...actionBtnBase,
      backgroundColor: t.surface.glassControl,
      boxShadow: t.shadow.glassControl,
      color: t.text.primary,
      fontWeight: 600,
      '@media (hover: hover)': {
        '&:hover': {
          backgroundColor: t.surface.glassControlHover,
        },
      },
    },
    dangerActionBtn: {
      ...actionBtnBase,
      backgroundColor: t.crimson.soft,
      boxShadow: t.shadow.badge,
      color: t.crimson.text,
      fontWeight: 700,
      '@media (hover: hover)': {
        '&:hover': {
          backgroundColor: t.crimson.softHover,
        },
      },
    },
    restoreActionBtn: {
      ...actionBtnBase,
      // Restore is a semantic recovery action, not a brand CTA — Law 6 keeps
      // solid cyan exclusively for Navigate.
      backgroundColor: t.emerald.solid,
      boxShadow: t.shadow.button,
      color: t.emerald.onSolid,
      fontWeight: 700,
      '@media (hover: hover)': {
        '&:hover': {
          backgroundColor: t.emerald.fill,
        },
      },
    },
    primaryActionBtn: {
      ...actionBtnBase,
      backgroundColor: t.accent.solid,
      boxShadow: t.shadow.primary,
      color: t.accent.onSolid,
      fontWeight: 700,
      '@media (hover: hover)': {
        '&:hover': {
          backgroundColor: t.accent.fill,
        },
      },
    },
  };
});

const StatusCard = ({
  deviceId,
  position,
  onClose,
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

  useEffect(() => {
    if (vehicleThumbSrc) preloadVehicleImage(vehicleThumbSrc);
  }, [vehicleThumbSrc]);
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
  const showVehicleThumb = Boolean(vehicleThumbSrc && !collapsed);
  const [entered, setEntered] = useState(false);
  const [closing, setClosing] = useState(false);
  const [followMode, setFollowMode] = useState(true);
  const [userLocFocused, setUserLocFocused] = useState(false);
  const { coords: userCoords, status: userLocStatus, requestLocation } = useUserLocation();
  const sheetWrapRef = useRef(null);
  const cardRef = useRef(null);
  const addressWrapRef = useRef(null);
  const addressInnerRef = useRef(null);
  const bodyWrapRef = useRef(null);
  const bodyInnerRef = useRef(null);
  const extraWrapRef = useRef(null);
  const extraInnerRef = useRef(null);
  const settleTimerRef = useRef(null);
  const cancelSpringRef = useRef(null);
  const cancelAddrExpandSpringRef = useRef(null);
  const pendingAddrFromHRef = useRef(null);
  const dismissTimerRef = useRef(null);
  const closingRef = useRef(false);
  const prevDeviceIdRef = useRef(null);
  const detentRef = useRef({ collapsed: false, expandedFull: false });
  detentRef.current = { collapsed, expandedFull };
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
  const [todayTrips, setTodayTrips] = useState([]);
  const [activityInfo, setActivityInfo] = useState(null);
  const [statusExpanded, setStatusExpanded] = useState(false);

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

  const cancelActiveSpring = useCallback(() => {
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
    return hadActive;
  }, []);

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
          sheetWrapRef.current.style.willChange = 'auto';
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

      const cancel = animateSpring({
        from,
        to,
        velocity: -velocityPxPerSec,
        dampingRatio: hasMomentum ? 0.85 : 0.94,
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
                sheetWrapRef.current.style.transform = `translateY(${(-x).toFixed(2)}px)`;
              }
            } else {
              if (sheetWrapRef.current) {
                sheetWrapRef.current.style.transform = 'translateY(0px)';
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
                const nextExtraH = Math.max(0, curExtraH + (targetExtraH - curExtraH) * progress);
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
              sheetWrapRef.current.style.transform = `translateY(${(curTranslateY * (1 - p)).toFixed(2)}px)`;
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
          } else if (springMode === 'translate') {
            if (sheetWrapRef.current) {
              sheetWrapRef.current.style.transform = `translateY(${(-x).toFixed(2)}px)`;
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
    [],
  );

  const applyDetentStyles = useCallback(
    (nextCollapsed, nextExpandedFull, animate = true, velocityPxPerSec = 0) => {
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
        return;
      }

      const curAddrH = addressWrapRef.current?.offsetHeight ?? 0;
      const curExtraH = extraWrapRef.current?.offsetHeight ?? 0;
      const curBodyWrapH = bodyWrapRef.current?.offsetHeight ?? 0;
      let curTranslateY = 0;
      if (sheetWrapRef.current?.style.transform) {
        const match = sheetWrapRef.current.style.transform.match(/translateY\(([-\d.]+)px\)/);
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
      });
    },
    [cancelActiveSpring, measureSheetHeights, hasExtraMetrics, animateSheetSpring],
  );

  useEffect(
    () => () => {
      cancelActiveSpring();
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
    clearTimeout(dismissTimerRef.current);
    dismissTimerRef.current = null;
    closingRef.current = false;
    setClosing(false);
    setCollapsed(false);
    setExpandedFull(false);
    setStatusExpanded(false);
    setAddressExpanded(false);
    setFollowMode(true);
    if (sheetWrapRef.current) {
      sheetWrapRef.current.style.transition = '';
      sheetWrapRef.current.style.transform = '';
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
        setTodayTrips(filteredTodayTrips);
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
      clearTimeout(dismissTimerRef.current);
      dismissTimerRef.current = null;
      closingRef.current = false;
      if (sheetWrapRef.current) {
        sheetWrapRef.current.style.transition = '';
        sheetWrapRef.current.style.transform = '';
        sheetWrapRef.current.style.willChange = 'auto';
      }
      setClosing(false);
      setCollapsed(false);
      setExpandedFull(false);
      setFollowMode(true);
      setEntered(true);
      applyDetentStyles(false, false, true);
    };
    window.addEventListener('traccar-expand-sheet', onExpandSheet);
    return () => window.removeEventListener('traccar-expand-sheet', onExpandSheet);
  }, [applyDetentStyles]);

  // Auto-collapse to Peek bar when user pans the map or enters Measure Mode
  useEffect(() => {
    const collapseToPeek = () => {
      setFollowMode(false);
      setStatusExpanded(false);
      setAddressExpanded(false);
      setExpandedFull(false);
      setCollapsed(true);
      applyDetentStyles(true, false, true);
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
  }, [applyDetentStyles]);

  // Camera lock when Follow Mode is active (sheet-aware offset keeps car centered above sheet)
  useEffect(() => {
    if (followMode && position && map) {
      map.easeTo({
        center: toMapCoordinates(position.longitude, position.latitude),
        zoom: followZoom(map.getZoom()),
        offset: sheetCameraOffset(collapsed),
        duration: 600,
      });
    }
  }, [followMode, position, collapsed]);

  const triggerAnimatedDismiss = useCallback(() => {
    if (closingRef.current) return;
    closingRef.current = true;
    cancelActiveSpring();
    clearTimeout(settleTimerRef.current);
    settleTimerRef.current = null;
    clearTimeout(dismissTimerRef.current);
    setAnchorEl(null);
    if (sheetWrapRef.current) {
      sheetWrapRef.current.style.willChange = 'transform';
      sheetWrapRef.current.style.transition = `transform ${fast}ms ${ease}`;
      sheetWrapRef.current.style.transform = `translateY(calc(100% + 84px + ${theme.dimensions.floatingNavBottomCss}))`;
    }
    setClosing(true);
    dismissTimerRef.current = setTimeout(() => {
      dismissTimerRef.current = null;
      onClose();
    }, fast);
  }, [cancelActiveSpring, ease, fast, onClose, theme.dimensions.floatingNavBottomCss]);

  // Whole-card pointer physics with 6px vertical drag-slop disambiguation
  // Scrubs sheet height 1:1 via DOM refs at 120fps while keeping bottom 100% anchored to navbar.
  const beginPointerTrack = (clientX, clientY, target, touchId = null) => {
    if (closingRef.current) return false;
    if (target?.closest?.('input, textarea, select, [data-no-drag]')) return false;
    const interruptedSpring = cancelActiveSpring();
    clearTimeout(settleTimerRef.current);
    settleTimerRef.current = null;
    const { coreFullH, extraFullH, addressFullH } = measureSheetHeights();
    const startExtraH = extraWrapRef.current ? extraWrapRef.current.offsetHeight : 0;
    const rawBodyWrapH = bodyWrapRef.current
      ? bodyWrapRef.current.offsetHeight
      : collapsed
        ? 0
        : coreFullH;
    const startBodyH = Math.min(coreFullH, Math.max(0, rawBodyWrapH - startExtraH));
    const startAddrH = addressWrapRef.current
      ? addressWrapRef.current.offsetHeight
      : collapsed
        ? 0
        : addressFullH;
    let startTranslateY = 0;
    if (sheetWrapRef.current?.style.transform) {
      const match = sheetWrapRef.current.style.transform.match(/translateY\(([-\d.]+)px\)/);
      if (match) startTranslateY = Number(match[1]) || 0;
    }

    // Interruptibility rule (/gestures): if the user catches the sheet mid-transition,
    // freeze in-flight transitions at their live computed pixel heights so
    // the card never jumps or continues animating under the finger.
    const hasInlineTransition = (el) =>
      Boolean(el && el.style.transition && el.style.transition !== 'none');
    if (
      addressWrapRef.current &&
      (interruptedSpring || hasInlineTransition(addressWrapRef.current))
    ) {
      addressWrapRef.current.style.transition = '';
      addressWrapRef.current.style.height = `${startAddrH}px`;
    }
    if (extraWrapRef.current && (interruptedSpring || hasInlineTransition(extraWrapRef.current))) {
      extraWrapRef.current.style.transition = '';
      extraWrapRef.current.style.height = `${startExtraH}px`;
    }
    if (bodyWrapRef.current && (interruptedSpring || hasInlineTransition(bodyWrapRef.current))) {
      bodyWrapRef.current.style.transition = '';
      bodyWrapRef.current.style.height = startExtraH > 2 ? 'auto' : `${startBodyH}px`;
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
      interruptedSpring,
      startX: clientX,
      startY: clientY,
      lastY: clientY,
      samples: [{ y: clientY, t: performance.now() }],
      coreFullH,
      extraFullH,
      addressFullH,
      startBodyH,
      startExtraH,
      startTranslateY,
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
        if (expandedFull || st.startExtraH > 2) {
          st.mode = 'extra';
        } else if (collapsed || st.startBodyH < st.coreFullH - 2) {
          st.mode = 'collapse';
        } else {
          st.mode = dy < 0 ? 'extra' : 'collapse';
        }
      } else {
        return;
      }
    }

    st.lastY = clientY;

    if (st.mode === 'extra') {
      if (sheetWrapRef.current && sheetWrapRef.current.style.transform) {
        sheetWrapRef.current.style.transition = 'none';
        sheetWrapRef.current.style.transform = 'translateY(0px)';
      }
      if (extraWrapRef.current) {
        // Half Expand <-> Full Expand: bodyWrapRef stays 'auto' so the button row stays locked.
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
      } else if (bodyWrapRef.current) {
        // No extra configured metrics: rubber-band upward overshoot past Default 4-Cell.
        const upwardOvershoot = Math.max(0, -dy);
        bodyWrapRef.current.style.transition = 'none';
        bodyWrapRef.current.style.height = `${st.coreFullH + rubberband(upwardOvershoot, 180, 0.5)}px`;
      }
    } else {
      // Half Expand <-> Collapsed (Mini Peek): extraWrapRef stays 0, bodyWrapRef + addressWrapRef scrub 0..full
      if (extraWrapRef.current) {
        extraWrapRef.current.style.transition = 'none';
        extraWrapRef.current.style.height = '0px';
        extraWrapRef.current.style.opacity = '0';
      }
      const rawBody = st.startBodyH - st.startTranslateY - dy;
      if (addressWrapRef.current) {
        const addrProgress =
          st.coreFullH > 0 ? Math.max(0, Math.min(1, rawBody / st.coreFullH)) : 1;
        addressWrapRef.current.style.transition = 'none';
        addressWrapRef.current.style.height = `${addrProgress * st.addressFullH}px`;
        addressWrapRef.current.style.opacity = `${Math.min(1, addrProgress * 1.4)}`;
      }
      if (rawBody < 0) {
        if (bodyWrapRef.current) {
          bodyWrapRef.current.style.transition = 'none';
          bodyWrapRef.current.style.height = '0px';
        }
        if (sheetWrapRef.current) {
          const pullDown = collapsed ? -rawBody : rubberband(-rawBody, 180, 0.5);
          sheetWrapRef.current.style.transition = 'none';
          sheetWrapRef.current.style.transform = `translateY(${pullDown}px)`;
        }
      } else {
        if (sheetWrapRef.current && sheetWrapRef.current.style.transform) {
          sheetWrapRef.current.style.transition = 'none';
          sheetWrapRef.current.style.transform = 'translateY(0px)';
        }
        if (bodyWrapRef.current) {
          const liveBodyH =
            rawBody > st.coreFullH
              ? st.coreFullH + rubberband(rawBody - st.coreFullH, 180, 0.5)
              : rawBody;
          bodyWrapRef.current.style.transition = 'none';
          bodyWrapRef.current.style.height = `${liveBodyH}px`;
        }
      }
    }
  };

  // Coalesce move-driven DOM writes to one per frame: pointer streams fire
  // faster than the compositor, so only the latest point matters.
  const flushPointerMove = () => {
    moveRafRef.current = 0;
    const { x, y } = pendingPointRef.current;
    updatePointerTrack(x, y);
  };

  const schedulePointerMove = (clientX, clientY) => {
    pendingPointRef.current = { x: clientX, y: clientY };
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
      if (
        collapsed &&
        !target?.closest?.('button, a, input, [role="button"], [data-sheet-handle]')
      ) {
        setCollapsed(false);
        setExpandedFull(false);
        applyDetentStyles(false, false, true);
      } else if (interruptedSpring) {
        applyDetentStyles(detentRef.current.collapsed, detentRef.current.expandedFull, true);
      }
      return;
    }

    // Suppress synthetic click that browsers fire right after dragging on a button/link
    suppressClickUntilRef.current = performance.now() + 260;

    let nextCollapsed;
    let nextExpandedFull;

    if (mode === 'extra') {
      nextCollapsed = false;
      const liveExtraH = Math.max(0, Math.min(st.extraFullH, st.startExtraH - dy));
      const projectedExtraH = liveExtraH + projectedDeltaH;
      if (expandedFull) {
        nextExpandedFull = !(dy > 16 || vyPxPerSec > 110 || projectedExtraH < st.extraFullH * 0.65);
      } else {
        nextExpandedFull =
          hasExtraMetrics &&
          (dy < -16 || vyPxPerSec < -110 || projectedExtraH > st.extraFullH * 0.25);
      }
    } else {
      nextExpandedFull = false;
      const liveBodyH = Math.max(
        0,
        Math.min(st.coreFullH, st.startBodyH - st.startTranslateY - dy),
      );
      const projectedBodyH = liveBodyH + projectedDeltaH;
      if (collapsed) {
        if (dy > 24 || vyPxPerSec > 120) {
          triggerAnimatedDismiss();
          return;
        }
        nextCollapsed = !(dy < -14 || vyPxPerSec < -140 || projectedBodyH > st.coreFullH * 0.25);
      } else {
        nextCollapsed = Boolean(
          dy > 18 || vyPxPerSec > 140 || projectedBodyH < st.coreFullH * 0.75,
        );
        if (nextCollapsed) {
          setStatusExpanded(false);
          setAddressExpanded(false);
        }
      }
    }

    if (nextCollapsed !== collapsed || nextExpandedFull !== expandedFull) {
      triggerHaptic('snap');
    }

    setCollapsed(nextCollapsed);
    setExpandedFull(nextExpandedFull);
    applyDetentStyles(nextCollapsed, nextExpandedFull, true, vyPxPerSec);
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
    if (wasLocked) {
      applyDetentStyles(detentRef.current.collapsed, detentRef.current.expandedFull, true);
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

  const handleCenterOnCar = () => {
    setCollapsed(false);
    setUserLocFocused(false);
    applyDetentStyles(false, expandedFull, true);
    if (position && map) {
      map.easeTo({
        center: toMapCoordinates(position.longitude, position.latitude),
        zoom: followZoom(map.getZoom()),
        offset: sheetCameraOffset(false),
        duration: 650,
      });
      setFollowMode(true);
    }
  };

  const handleCenterOnUser = async () => {
    try {
      const loc = await requestLocation();
      setFollowMode(false);
      setUserLocFocused(true);
      if (map) {
        map.easeTo({
          center: toMapCoordinates(loc.longitude, loc.latitude),
          zoom: Math.max(map.getZoom(), 15),
          offset: sheetCameraOffset(detentRef.current.collapsed),
          duration: 650,
        });
      }
    } catch (err) {
      dispatch(
        messagesActions.push({
          message: err?.message || 'Could not get your location',
          severity: 'warning',
        }),
      );
    }
  };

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

  // Re-measure the sheet when a geofence surface appears/disappears so the
  // resting detents stay exact (no phantom gap under the action row).
  useEffect(() => {
    if (dragRef.current.active || closingRef.current) return;
    applyDetentStyles(detentRef.current.collapsed, detentRef.current.expandedFull, true);
  }, [
    hasParkWatch,
    hasCurrentZone,
    isMoving,
    todayTrips.length,
    showVehicleThumb,
    pendingRefuels.length,
    applyDetentStyles,
  ]);

  const voltage =
    attrs.power != null ? Number(attrs.power) : attrs.io7 != null ? Number(attrs.io7) / 10.0 : null;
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
    const cmdType = isFuelCut ? 'engineResume' : 'engineStop';
    try {
      const response = await fetchOrThrow('api/commands/send', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          deviceId,
          type: cmdType,
        }),
      });
      const queued = response.status === 202;
      recordDispatchedCommand({
        deviceId,
        type: cmdType,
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
  const estSoc = estimateBatterySoc(voltage);
  const voltageTone = (() => {
    if (voltage == null) {
      return {
        fg: tok.neutral.text,
        tag: '—',
        sub: null,
      };
    }
    if (voltage < 5.0) {
      return {
        fg: tok.crimson.text,
        tag: 'Power Cut',
        sub: 'External power disconnected',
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
                <TelemetryNumber
                  value={voltage}
                  format={{ minimumFractionDigits: 1, maximumFractionDigits: 1 }}
                />{' '}
                <span className={classes.metricUnit}>V</span>
              </div>
              <span className={classes.cellBadge} style={{ color: voltageTone.fg }}>
                {voltageTone.tag}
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
  if (batt != null && (batt < 95 || (voltage != null && voltage < 5))) {
    linkParts.push(`${batt}% batt`);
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
    if (collapsed) {
      setCollapsed(false);
      setExpandedFull(false);
      applyDetentStyles(false, false, true);
    } else if (!expandedFull && hasExtraMetrics) {
      setExpandedFull(true);
      applyDetentStyles(false, true, true);
    } else {
      setCollapsed(true);
      setExpandedFull(false);
      setStatusExpanded(false);
      setAddressExpanded(false);
      applyDetentStyles(true, false, true);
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

  const addressWraps = showVehicleThumb || addressExpanded;
  const zoneBadge = currentZone && (
    <Box
      component="button"
      type="button"
      data-testid="current-zone-badge"
      title={currentZone.name}
      onClick={() => navigate(`/geofences?id=${currentZone.id}`)}
      sx={{
        position: 'relative',
        display: 'inline-flex',
        alignItems: 'center',
        alignSelf: !showVehicleThumb && addressExpanded ? 'flex-start' : 'center',
        maxWidth: showVehicleThumb ? '100%' : '45%',
        minWidth: 0,
        overflow: 'hidden',
        minHeight: 24,
        px: '7px',
        py: '1px',
        borderRadius: '999px',
        border: 'none',
        backgroundColor: tok.accent.soft,
        color: tok.accent.onGlassText,
        boxShadow: tok.shadow.badge,
        fontSize: '0.68rem',
        fontWeight: 700,
        whiteSpace: 'nowrap',
        flexShrink: 1,
        cursor: 'pointer',
        fontFamily: 'inherit',
        transition: `background-color ${fast}ms ${ease}, box-shadow ${fast}ms ${ease}, transform ${fast}ms ${ease}`,
        '@media (hover: hover) and (pointer: fine)': {
          '&:hover': { backgroundColor: tok.accent.softHover },
        },
        '&:active:not(:disabled)': { transform: tok.press.button },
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
      inert={collapsed}
      style={{
        overflow: 'hidden',
        minWidth: 0,
        width: '100%',
        pointerEvents: collapsed ? 'none' : 'auto',
      }}
    >
      <div ref={addressInnerRef} style={{ minWidth: 0, width: '100%' }}>
        <div
          className={classes.addressRow}
          style={{ alignItems: addressWraps ? 'flex-start' : 'center' }}
        >
          <span className={classes.addressDot} style={{ marginTop: addressWraps ? '0.42em' : 0 }} />
          <Box
            component="button"
            type="button"
            className={cx(classes.addressText, 'no-drag')}
            onClick={handleAddressTap}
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
              minHeight: 24,
              textAlign: 'left',
              fontFamily: 'inherit',
              fontSize: showVehicleThumb ? 'clamp(0.74rem, 3.15cqi, 0.84rem)' : 'inherit',
              lineHeight: showVehicleThumb ? 1.32 : 'inherit',
              fontWeight: showVehicleThumb ? 500 : 'inherit',
              color: 'inherit',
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
                  : showVehicleThumb
                    ? {
                        position: 'relative',
                        zIndex: 1,
                        display: '-webkit-box',
                        WebkitLineClamp: 2,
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
          {!showVehicleThumb && zoneBadge}
        </div>
        {showVehicleThumb && zoneBadge && (
          <Box
            sx={{
              display: 'flex',
              alignItems: 'center',
              pl: '14px',
              pt: '2px',
              pb: '2px',
              minWidth: 0,
            }}
          >
            {zoneBadge}
          </Box>
        )}
      </div>
    </div>
  );

  return (
    <>
      <div className={classes.root}>
        {device && (
          <Box
            ref={sheetWrapRef}
            aria-hidden={hidden || undefined}
            sx={{
              position: 'relative',
              transform: `translateY(${sheetTranslateY})`,
              opacity: hidden ? 0 : 1,
              pointerEvents: hidden ? 'none' : undefined,
              transition: sheetMotion,
            }}
          >
            {/* Floating "Center on Selected Car" FAB riding right above the sheet */}
            {position && (
              <Tooltip title={followMode ? 'Following' : 'Center on vehicle'}>
                <IconButton
                  className={classes.floatingCenterFab}
                  aria-label="Center map on selected vehicle"
                  onClick={handleCenterOnCar}
                  sx={{
                    color: followMode ? tok.accent.onGlassText : tok.text.secondary,
                  }}
                >
                  <DirectionsCarRoundedIcon sx={{ fontSize: 20 }} />
                </IconButton>
              </Tooltip>
            )}
            <Tooltip title="My location">
              <IconButton
                className={classes.floatingMyLocationFab}
                aria-label="Center map on my location"
                onClick={handleCenterOnUser}
                sx={{
                  color:
                    userLocFocused && userLocStatus === 'active'
                      ? tok.accent.onGlassText
                      : tok.text.secondary,
                }}
              >
                <MyLocationRoundedIcon sx={{ fontSize: 20 }} />
              </IconButton>
            </Tooltip>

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
              <button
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

              {!collapsed && !readonly && !deviceReadonly && (
                <PendingRefuelBanner
                  flush
                  pendingRefuels={pendingRefuels}
                  onLog={(item) => setFuelLogPending(item)}
                  onDismiss={handleDismissPendingRefuel}
                />
              )}

              <CardMedia
                className={cx(deviceImage && classes.media)}
                image={deviceImage && `api/media/${device.uniqueId}/${deviceImage}`}
              >
                <div className={classes.header}>
                  {/* Option B: Full Asymmetric Split Header (Left = Name + Meta + Address, Right = Unobstructed Flush Car) */}
                  <Box
                    sx={{
                      display: 'grid',
                      gridTemplateColumns: showVehicleThumb
                        ? 'minmax(0, 1fr) auto'
                        : 'minmax(0, 1fr) auto',
                      alignItems: 'center',
                      gap: 1,
                      width: '100%',
                    }}
                  >
                    <Box sx={{ minWidth: 0 }}>
                      <Box
                        sx={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: 'clamp(6px, 2cqi, 8px)',
                          minWidth: 0,
                        }}
                      >
                        <Typography
                          component="h1"
                          variant="subtitle1"
                          dir="auto"
                          sx={{
                            margin: 0,
                            fontWeight: 800,
                            lineHeight: 1.12,
                            fontSize: showVehicleThumb
                              ? 'clamp(1.14rem, 5.4cqi, 1.38rem)'
                              : 'clamp(0.92rem, 4.6cqi, 1.28rem)',
                            letterSpacing: '-0.025em',
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            whiteSpace: 'nowrap',
                          }}
                        >
                          {device.name}
                        </Typography>

                        {showVehicleThumb && (
                          <Box
                            component="span"
                            sx={{
                              width: 8,
                              height: 8,
                              borderRadius: '50%',
                              flexShrink: 0,
                              backgroundColor: isFreshFix ? tok.emerald.solid : tok.amber.solid,
                            }}
                          />
                        )}

                        {!showVehicleThumb && (
                          <Box
                            component="button"
                            type="button"
                            className="no-drag"
                            aria-label={`${stateBadge.label}${
                              stateBadge.duration ? ` ${stateBadge.duration}` : ''
                            } — tap for timeline details`}
                            aria-expanded={statusExpanded}
                            onClick={(e) => {
                              e.stopPropagation();
                              if (collapsed) {
                                setCollapsed(false);
                                setStatusExpanded(true);
                                applyDetentStyles(false, false, true);
                              } else {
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
                              gap: 'clamp(3px, 1.4cqi, 6px)',
                              pl: 'clamp(6px, 2.4cqi, 9px)',
                              pr: 'clamp(5px, 2cqi, 8px)',
                              py: 0.5,
                              minHeight: 24,
                              borderRadius: 999,
                              backgroundColor: stateBadge.bg,
                              color: stateBadge.fg,
                              fontFamily: 'inherit',
                              fontSize: 'clamp(0.66rem, 2.8cqi, 0.74rem)',
                              fontWeight: 700,
                              letterSpacing: '0.01em',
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
                              transition: `background-color ${fast}ms ${ease}, box-shadow ${fast}ms ${ease}, color ${fast}ms ${ease}, transform ${fast}ms ${ease}`,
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
                            <span>
                              {stateBadge.label}
                              {stateBadge.duration ? ` · ${stateBadge.duration}` : ''}
                            </span>
                            <KeyboardArrowDownRoundedIcon
                              sx={{
                                fontSize: 16,
                                ml: 0.1,
                                mr: -0.2,
                                transition: `transform ${fast}ms ${ease}`,
                                transform: statusExpanded ? 'rotate(180deg)' : 'rotate(0deg)',
                              }}
                            />
                          </Box>
                        )}
                      </Box>

                      {showVehicleThumb && position && (
                        <Typography
                          variant="caption"
                          sx={{
                            display: 'block',
                            mt: '4px',
                            mb: '2px',
                            fontFamily: tok.font?.mono,
                            color: tok.accent.onGlassText,
                            fontSize: 'clamp(0.65rem, 2.75cqi, 0.72rem)',
                            fontWeight: 500,
                            fontVariantNumeric: 'tabular-nums',
                            whiteSpace: 'nowrap',
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                          }}
                        >
                          {`${isFreshFix ? 'Live' : 'Updated'} · ${formatAgeShort(position.fixTime)}${
                            userDistanceAway ? ` · ${userDistanceAway}` : ''
                          }`}
                        </Typography>
                      )}

                      {showVehicleThumb && addressSection}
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
                          sx={
                            showVehicleThumb
                              ? { display: 'inline-flex' }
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
                                cursor: 'pointer',
                                position: 'relative',
                                display: 'inline-flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                                width: 'clamp(120px, 34cqi, 146px)',
                                height: 'clamp(82px, 23.5cqi, 98px)',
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
                              <Box
                                component="img"
                                src={vehicleThumbSrc}
                                alt={vehiclePreset?.subtitle || device.name}
                                draggable={false}
                                loading="eager"
                                decoding="sync"
                                fetchPriority="high"
                                sx={{
                                  width: '100%',
                                  height: '100%',
                                  objectFit: 'contain',
                                  filter: darkMode
                                    ? 'drop-shadow(0 10px 14px rgba(3, 8, 20, 0.56))'
                                    : 'drop-shadow(0 8px 12px rgba(11, 17, 30, 0.20))',
                                  pointerEvents: 'none',
                                  userSelect: 'none',
                                }}
                              />
                            </Box>
                          </Tooltip>
                        </Box>
                      )}

                      {!showVehicleThumb && (
                        <IconButton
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
                  {position && (
                    <div
                      inert={!(statusExpanded && !collapsed)}
                      style={{
                        display: 'grid',
                        gridTemplateRows: statusExpanded && !collapsed ? '1fr' : '0fr',
                        opacity: statusExpanded && !collapsed ? 1 : 0,
                        pointerEvents: statusExpanded && !collapsed ? 'auto' : 'none',
                        transition:
                          statusExpanded && !collapsed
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

                  {/* Row 2: Promoted Primary Address Line (when header thumb is hidden/collapsed) */}
                  {!showVehicleThumb && addressSection}

                  {/* Row 3: Streamlined Link & Freshness Strip (1-line summary when collapsed, or when no studio thumb) */}
                  {position && (collapsed || !showVehicleThumb) && (
                    <div className={classes.metaRow}>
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
                          {collapsed
                            ? [
                                userDistanceAway,
                                Number(speedVal) > 0 ? `${speedVal} ${speedUnitStr}` : null,
                                voltage != null ? `${voltage.toFixed(1)} V` : null,
                                currentZone ? currentZone.name : null,
                                position.address ||
                                  (Number.isFinite(position.latitude) &&
                                  Number.isFinite(position.longitude)
                                    ? `${position.latitude.toFixed(4)}, ${position.longitude.toFixed(4)}`
                                    : null),
                              ]
                                .filter(Boolean)
                                .join(' · ')
                            : `${isFreshFix ? 'Live' : 'Updated'} · ${formatAgeShort(
                                position.fixTime,
                              )}${userDistanceAway ? ` · ${userDistanceAway}` : ''}`}
                        </Typography>
                      </Box>

                      {!collapsed && linkParts.length > 0 && (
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
                  overflow: 'hidden',
                }}
              >
                <div ref={bodyInnerRef}>
                  {position && (isFuelCut || activeParkWatch || todayTrips.length > 0) && (
                    <CardContent className={classes.content}>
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

                      {activeParkWatch && (
                        <Box
                          data-testid="park-watch-banner"
                          sx={{
                            mb: todayTrips.length > 0 ? 1 : 0,
                            px: 1.25,
                            py: 0.85,
                            borderRadius: '10px',
                            backgroundColor: parkWatchBreached ? tok.crimson.soft : tok.amber.soft,
                            boxShadow: tok.shadow.badge,
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            gap: 1,
                          }}
                        >
                          <ShieldRoundedIcon
                            sx={{
                              fontSize: 17,
                              color: parkWatchBreached ? tok.crimson.text : tok.amber.text,
                              flexShrink: 0,
                            }}
                          />
                          <Box sx={{ minWidth: 0, flex: 1 }}>
                            <Box
                              sx={{
                                fontSize: '0.76rem',
                                fontWeight: 800,
                                lineHeight: 1.2,
                                color: parkWatchBreached ? tok.crimson.text : tok.amber.text,
                              }}
                            >
                              {parkWatchBreached ? 'Park Watch Triggered' : 'Park Watch Active'}
                            </Box>
                            <Box
                              sx={{
                                fontSize: '0.68rem',
                                fontWeight: 600,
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
                              fontWeight: 700,
                              cursor: 'pointer',
                              flexShrink: 0,
                              transition: `background-color ${fast}ms ${ease}, box-shadow ${fast}ms ${ease}, transform ${fast}ms ${ease}`,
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
                      )}

                      {todayTrips.length > 0 && (
                        <ActivityRibbon
                          bare
                          segments={todayTrips}
                          totalTodayKm={rawDailyDist}
                          distUnit={distanceUnit}
                          distUnitStr={distUnitStr}
                          speedUnit={speedUnit}
                          speedUnitStr={speedUnitStr}
                          userTimezone={userTimezone}
                        />
                      )}
                    </CardContent>
                  )}

                  {/* Lower Stratosphere Split-Deck (Compact 3-Column Strip + 4-Pill Action Bar) */}
                  <Box
                    data-testid="statuscard-split-deck"
                    sx={{
                      background: tok.surface.cielDeck,
                      borderTop: `1px solid ${tok.surface.cielDeckBorder}`,
                      color: tok.text.onCielDeck,
                      px: 'clamp(12px, 4cqi, 18px)',
                      pt: 1.35,
                      pb: 'clamp(10px, 3cqi, 14px)',
                      borderBottomLeftRadius: 24,
                      borderBottomRightRadius: 24,
                    }}
                  >
                    {position && (
                      <Box
                        data-testid="instrument-well"
                        className={classes.coreGridTouch}
                        sx={{
                          display: 'grid',
                          gridTemplateColumns: 'repeat(3, minmax(0, 1fr))',
                          alignItems: 'stretch',
                        }}
                      >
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
                            borderRight: `1px solid ${tok.surface.cielDeckHairline}`,
                            '&::after': {
                              content: '""',
                              position: 'absolute',
                              inset: '-4px 0',
                            },
                            '&:active': { opacity: 0.78 },
                          }}
                        >
                          <Box
                            sx={{
                              fontSize: '0.64rem',
                              fontWeight: 600,
                              color: tok.text.onCielDeckMuted,
                              whiteSpace: 'nowrap',
                              overflow: 'hidden',
                              textOverflow: 'ellipsis',
                            }}
                          >
                            {isMoving ? 'Speed' : stateBadge.label}
                          </Box>
                          <Box
                            sx={{
                              fontSize: 'clamp(0.95rem, 4.3cqi, 1.12rem)',
                              fontWeight: 800,
                              lineHeight: 1.18,
                              mt: '2px',
                              fontVariantNumeric: 'tabular-nums',
                              letterSpacing: '-0.02em',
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
                              fontFamily: tok.font?.mono,
                              fontSize: '0.62rem',
                              fontWeight: 500,
                              color: tok.text.onCielDeckMuted,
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
                            borderRight: `1px solid ${tok.surface.cielDeckHairline}`,
                          }}
                        >
                          <Box
                            sx={{
                              fontSize: '0.64rem',
                              fontWeight: 600,
                              color: tok.text.onCielDeckMuted,
                              whiteSpace: 'nowrap',
                            }}
                          >
                            Battery
                          </Box>
                          <Box
                            sx={{
                              fontSize: 'clamp(0.95rem, 4.3cqi, 1.12rem)',
                              fontWeight: 800,
                              lineHeight: 1.18,
                              mt: '2px',
                              fontVariantNumeric: 'tabular-nums',
                              letterSpacing: '-0.02em',
                              whiteSpace: 'nowrap',
                            }}
                          >
                            {voltage != null ? `${voltage.toFixed(1)} V` : '—'}
                          </Box>
                          <Box
                            sx={{
                              fontFamily: tok.font?.mono,
                              fontSize: '0.62rem',
                              fontWeight: 500,
                              color: tok.text.onCielDeckMuted,
                              mt: '2px',
                              fontVariantNumeric: 'tabular-nums',
                              whiteSpace: 'nowrap',
                              overflow: 'hidden',
                              textOverflow: 'ellipsis',
                            }}
                          >
                            {voltage != null
                              ? `${voltageTone.tag}${estSoc != null && !ignition ? ` · ${estSoc}%` : ''}`
                              : 'No data'}
                          </Box>
                        </Box>

                        {/* Column 3: Ignition & Fuel Relay */}
                        <Box sx={{ pl: 'clamp(8px, 2.4cqi, 12px)', minWidth: 0 }}>
                          <Box
                            sx={{
                              fontSize: '0.64rem',
                              fontWeight: 600,
                              color: tok.text.onCielDeckMuted,
                              whiteSpace: 'nowrap',
                            }}
                          >
                            Engine
                          </Box>
                          <Box
                            sx={{
                              fontSize: 'clamp(0.95rem, 4.3cqi, 1.12rem)',
                              fontWeight: 800,
                              lineHeight: 1.18,
                              mt: '2px',
                              letterSpacing: '-0.02em',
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
                              fontFamily: tok.font?.mono,
                              fontSize: '0.62rem',
                              fontWeight: 600,
                              color: isFuelCut
                                ? tok.surface.cielDeckDangerText
                                : tok.text.onCielDeckSuccess,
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
                                backgroundColor: isFuelCut
                                  ? tok.crimson.solid
                                  : tok.surface.cielDeckSuccessDot,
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
                        style={{ marginTop: 8 }}
                      >
                        <div
                          ref={extraInnerRef}
                          className={cx(classes.instrumentGrid, classes.extraGridWrap)}
                          style={{ borderTop: `1px solid ${tok.surface.cielDeckHairline}` }}
                          data-testid="extra-configured-metrics"
                        >
                          {extraMetricKeys.map((key, idx) =>
                            renderInstrumentCell(key, idx, extraMetricKeys.length),
                          )}
                        </div>
                      </div>
                    )}

                    {/* Stratified Action Row (Trailing ⋮ button when thumb fills top-right) */}
                    <Box
                      className="no-drag"
                      sx={{
                        display: 'grid',
                        gridTemplateColumns: showVehicleThumb
                          ? 'repeat(4, minmax(0, 1fr)) clamp(32px, 9cqi, 36px)'
                          : 'repeat(4, minmax(0, 1fr))',
                        gap: '6px',
                        mt: position ? 1.25 : 0,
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
                          height: 'clamp(32px, 9cqi, 36px)',
                          px: 0.75,
                          borderRadius: '999px',
                          border: 'none',
                          background: tok.surface.cielDeckPillBg,
                          boxShadow: tok.shadow.cielDeckPill,
                          color: tok.text.onCielDeck,
                          fontFamily: 'inherit',
                          fontSize: 'clamp(0.68rem, 2.8cqi, 0.76rem)',
                          fontWeight: 700,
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
                            '&:hover:not(:disabled)': {
                              filter: 'brightness(1.08)',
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
                          height: 'clamp(32px, 9cqi, 36px)',
                          px: 0.75,
                          borderRadius: '999px',
                          border: 'none',
                          background: activeParkWatch
                            ? tok.amber.solid
                            : tok.surface.cielDeckPillBg,
                          boxShadow: activeParkWatch ? tok.shadow.button : tok.shadow.cielDeckPill,
                          color: activeParkWatch ? tok.amber.onSolid : tok.text.onCielDeck,
                          fontFamily: 'inherit',
                          fontSize: 'clamp(0.68rem, 2.8cqi, 0.76rem)',
                          fontWeight: 700,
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
                            '&:hover:not(:disabled)': {
                              filter: 'brightness(1.08)',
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
                          height: 'clamp(32px, 9cqi, 36px)',
                          px: 0.75,
                          borderRadius: '999px',
                          border: 'none',
                          background: isFuelCut ? tok.emerald.solid : tok.surface.cielDeckDangerBg,
                          boxShadow: isFuelCut ? tok.shadow.button : tok.shadow.cielDeckDanger,
                          color: isFuelCut ? tok.emerald.onSolid : tok.surface.cielDeckDangerText,
                          fontFamily: 'inherit',
                          fontSize: 'clamp(0.68rem, 2.8cqi, 0.76rem)',
                          fontWeight: 700,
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
                          height: 'clamp(32px, 9cqi, 36px)',
                          px: 1,
                          borderRadius: '999px',
                          textDecoration: 'none',
                          backgroundColor: tok.surface.cielDeckCta,
                          color: tok.text.onCielDeckCta,
                          boxShadow: tok.shadow.cielDeckCta,
                          fontFamily: 'inherit',
                          fontSize: 'clamp(0.7rem, 2.9cqi, 0.78rem)',
                          fontWeight: 800,
                          whiteSpace: 'nowrap',
                          cursor: position ? 'pointer' : 'default',
                          opacity: position ? 1 : 0.45,
                          transition: `transform ${fast}ms ${ease}, background-color ${fast}ms ${ease}`,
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
                              backgroundColor: tok.surface.cielDeckCtaHover,
                            },
                          },
                          '&:active': { transform: tok.press.button },
                        }}
                      >
                        <DirectionsRoundedIcon sx={{ fontSize: 15, flexShrink: 0 }} />
                        <span>Go</span>
                      </Box>

                      {showVehicleThumb && (
                        <IconButton
                          size="small"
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
                            position: 'relative',
                            width: 'clamp(32px, 9cqi, 36px)',
                            height: 'clamp(32px, 9cqi, 36px)',
                            p: 0,
                            borderRadius: '999px',
                            border: 'none',
                            background: anchorEl
                              ? tok.surface.cielDeckPillActive
                              : tok.surface.cielDeckPillBg,
                            boxShadow: anchorEl ? tok.shadow.cielDeckCta : tok.shadow.cielDeckPill,
                            color: anchorEl ? tok.text.onCielDeckPillActive : tok.text.onCielDeck,
                            transition: `transform ${fast}ms ${ease}, filter ${fast}ms ${ease}`,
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
                              '&:hover': { filter: 'brightness(1.08)' },
                            },
                            '&:active': { transform: tok.press.icon },
                          }}
                        >
                          {moreActionsIcon}
                        </IconButton>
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
        slotProps={{
          paper: {
            sx: {
              minWidth: 185,
              mt: -0.5,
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
      <Dialog
        open={confirmFuelModal}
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
