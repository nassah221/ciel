import { useState, useEffect, useLayoutEffect, useRef, useCallback, useMemo } from 'react';
import { IconButton, Slider, Tooltip, CircularProgress } from '@mui/material';
import { makeStyles } from 'tss-react/mui';
import DownloadRoundedIcon from '@mui/icons-material/DownloadRounded';
import PlayArrowRoundedIcon from '@mui/icons-material/PlayArrowRounded';
import PauseRoundedIcon from '@mui/icons-material/PauseRounded';
import SkipPreviousRoundedIcon from '@mui/icons-material/SkipPreviousRounded';
import SkipNextRoundedIcon from '@mui/icons-material/SkipNextRounded';
import Replay5RoundedIcon from '@mui/icons-material/Replay5Rounded';
import Forward5RoundedIcon from '@mui/icons-material/Forward5Rounded';
import ArrowBackRoundedIcon from '@mui/icons-material/ArrowBackRounded';
import FastForwardRoundedIcon from '@mui/icons-material/FastForwardRounded';
import ChevronLeftRoundedIcon from '@mui/icons-material/ChevronLeftRounded';
import ChevronRightRoundedIcon from '@mui/icons-material/ChevronRightRounded';
import NearMeRoundedIcon from '@mui/icons-material/NearMeRounded';
import InfoRoundedIcon from '@mui/icons-material/InfoRounded';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useSelector } from 'react-redux';
import dayjs from 'dayjs';
import MapView, { map } from '../map/core/MapView';
import { toMapCoordinates } from '../map/core/mapUtil';
import MapRoutePath from '../map/MapRoutePath';
import MapRoutePoints from '../map/MapRoutePoints';
import MapPositionMarkers from '../map/MapPositionMarkers';
import MapMarkers from '../map/MapMarkers';
import { speedFromKnots, speedUnitString } from '../common/util/converter';
import { useAttributePreference } from '../common/util/preferences';
import { useTranslation } from '../common/components/LocalizationProvider';
import { useCatchCallback } from '../reactHelper';
import MapCamera from '../map/MapCamera';
import MapGeofence from '../map/MapGeofence';
import AddressValue from '../common/components/AddressValue';
import M3DatePickerModal from '../common/components/M3DatePickerModal';
import TelemetryNumber from '../common/components/TelemetryNumber';
import ReplaySpeedProfile from './ReplaySpeedProfile';
import fetchOrThrow from '../common/util/fetchOrThrow';
import MapOverlay from '../map/overlay/MapOverlay';
import { animateSpring, project, rubberband } from '../common/util/fluidPhysics';
import { triggerHaptic } from '../common/util/haptics';

const BASE_INTERVAL_MS = 500;
const SEEK_SECONDS = 5;
const SPEED_CYCLE = [1, 2, 4, 8];
const PARKED_MIN_MS = 5 * 60 * 1000; // 5 minutes threshold for Parked chapters

const COMPASS_DIRS = [
  { code: 'N', word: 'North', arrow: '↑' },
  { code: 'NE', word: 'North-East', arrow: '↗' },
  { code: 'E', word: 'East', arrow: '→' },
  { code: 'SE', word: 'South-East', arrow: '↘' },
  { code: 'S', word: 'South', arrow: '↓' },
  { code: 'SW', word: 'South-West', arrow: '↙' },
  { code: 'W', word: 'West', arrow: '←' },
  { code: 'NW', word: 'North-West', arrow: '↖' },
];

const getCompassCardinal = (deg) => {
  if (deg == null || Number.isNaN(Number(deg))) return COMPASS_DIRS[0];
  const idx = Math.round((((Number(deg) % 360) + 360) % 360) / 45) % 8;
  return COMPASS_DIRS[idx];
};

const isPositionAtRest = (pos) => {
  if (!pos) return false;
  // While ACC (ignition) is ON, the vehicle is in an active driving trip even if stopped in traffic
  if (pos.attributes?.ignition === true) return false;
  const speedKmh = (pos.speed || 0) * 1.852;
  return pos.attributes?.ignition === false || speedKmh < 1.5;
};

const formatDurationShort = (ms) => {
  const totalMin = Math.max(1, Math.round(ms / 60000));
  if (totalMin < 60) return `${totalMin}m`;
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  return m > 0 ? `${h}h ${m}m` : `${h}h`;
};

const formatReplayDateLabel = (isoFrom) => {
  const d = isoFrom ? dayjs(isoFrom) : dayjs();
  if (!d.isValid()) return 'Today';
  const today = dayjs().startOf('day');
  const target = d.startOf('day');
  const diffDays = today.diff(target, 'day');
  if (diffDays === 0) return `Today · ${d.format('MMM D')}`;
  if (diffDays === 1) return `Yesterday · ${d.format('MMM D')}`;
  return d.format('ddd, MMM D');
};

const buildReplayChapters = (positions) => {
  if (!Array.isArray(positions) || positions.length < 2) {
    return { chapters: [], parkedChapters: [] };
  }

  const parkedChapters = [];
  let i = 0;
  while (i < positions.length) {
    if (!isPositionAtRest(positions[i])) {
      i += 1;
      continue;
    }
    const startIdx = i;
    while (i + 1 < positions.length && isPositionAtRest(positions[i + 1])) {
      i += 1;
    }
    const endIdx = i;
    const startMs = new Date(positions[startIdx].fixTime).getTime();
    const endMs = new Date(positions[endIdx].fixTime).getTime();
    const durationMs = endMs - startMs;

    if (durationMs >= PARKED_MIN_MS && endIdx > startIdx) {
      parkedChapters.push({
        type: 'parked',
        startIdx,
        endIdx,
        resumeIdx: Math.min(endIdx + 1, positions.length - 1),
        startTime: positions[startIdx].fixTime,
        endTime: positions[endIdx].fixTime,
        durationMs,
      });
    }
    i += 1;
  }

  const chapters = [];
  let cursor = 0;
  parkedChapters.forEach((park) => {
    if (park.startIdx > cursor) {
      const driveStart = cursor;
      const driveEnd = park.startIdx - 1;
      const durationMs =
        new Date(positions[driveEnd].fixTime).getTime() -
        new Date(positions[driveStart].fixTime).getTime();
      chapters.push({
        type: 'drive',
        startIdx: driveStart,
        endIdx: driveEnd,
        startTime: positions[driveStart].fixTime,
        endTime: positions[driveEnd].fixTime,
        durationMs: Math.max(0, durationMs),
      });
    }
    chapters.push(park);
    cursor = park.endIdx + 1;
  });

  if (cursor < positions.length) {
    const driveStart = cursor;
    const driveEnd = positions.length - 1;
    const durationMs =
      new Date(positions[driveEnd].fixTime).getTime() -
      new Date(positions[driveStart].fixTime).getTime();
    chapters.push({
      type: 'drive',
      startIdx: driveStart,
      endIdx: driveEnd,
      startTime: positions[driveStart].fixTime,
      endTime: positions[driveEnd].fixTime,
      durationMs: Math.max(0, durationMs),
    });
  }

  return { chapters, parkedChapters };
};

const useStyles = makeStyles()((theme) => {
  const tok = theme.tokens;
  const surfaceBg = tok.surface.deck;
  const wellBg = tok.surface.well;
  const hairline = tok.hairline;
  const accent = tok.accent.text;
  const emerald = tok.emerald.text;
  const crimson = tok.crimson.text;
  /* One easing curve + two durations for the whole dock (docs §2). */
  const easing = tok.motion.easing;
  const durFast = tok.motion.duration.fast;
  const durBase = tok.motion.duration.base;

  return {
    root: {
      height: '100%',
      position: 'relative',
      /* Fix top-right MapLibre controls on ReplayPage (no top search bar on this route) */
      '& .maplibregl-ctrl-top-right': {
        top: '12px !important',
        right: '10px !important',
      },
    },
    bottomDockWrap: {
      position: 'fixed',
      zIndex: 5,
      pointerEvents: 'none',
      [theme.breakpoints.up('md')]: {
        left: '50%',
        transform: 'translateX(-50%)',
        bottom: theme.spacing(2),
        width: 'clamp(380px, 34vw, 440px)',
        maxWidth: '94vw',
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
    dockCard: {
      pointerEvents: 'auto',
      containerType: 'inline-size',
      backgroundColor: tok.surface.sheetGlass,
      backgroundImage: tok.surface.glassSheen,
      backdropFilter: tok.glass.sheetFilter,
      WebkitBackdropFilter: tok.glass.sheetFilter,
      '@media (prefers-reduced-transparency: reduce)': {
        backgroundColor: surfaceBg,
        backgroundImage: 'none',
        backdropFilter: 'none',
        WebkitBackdropFilter: 'none',
      },
      '@media (prefers-contrast: more)': {
        backgroundColor: surfaceBg,
        backgroundImage: 'none',
        backdropFilter: 'none',
        WebkitBackdropFilter: 'none',
        border: tok.glass.contrastBorder,
      },
      borderRadius: 24,
      boxShadow: tok.shadow.glassSheet,
      padding: '8px clamp(14px, 4.2cqi, 18px) 16px',
      boxSizing: 'border-box',
      display: 'flex',
      flexDirection: 'column',
      gap: 8,
      touchAction: 'none',
      userSelect: 'none',
      '& .MuiSlider-root': {
        touchAction: 'pan-x',
      },
      border: 'none',
      transition: `transform ${durBase}ms ${easing}, opacity ${durBase}ms ${easing}`,
      '@starting-style': {
        opacity: 0,
        transform: 'translateY(16px)',
      },
    },
    dockCardExpanded: {
      boxShadow: tok.shadow.glassSheet,
    },
    sheetHandleWrap: {
      position: 'relative',
      appearance: 'none',
      border: 'none',
      background: 'transparent',
      width: '100%',
      display: 'flex',
      justifyContent: 'center',
      padding: '4px 0',
      cursor: 'grab',
      '&:active': {
        cursor: 'grabbing',
      },
      '&::after': {
        content: '""',
        position: 'absolute',
        top: '50%',
        left: 0,
        right: 0,
        height: 44,
        transform: 'translateY(-50%)',
      },
      '&:active > div': {
        transform: tok.press.icon,
      },
    },
    sheetHandle: {
      width: 36,
      height: 4,
      borderRadius: 999,
      backgroundColor: tok.surface.handle,
      transition: `transform ${durFast}ms ${easing}`,
    },
    headerRow: {
      display: 'flex',
      flexWrap: 'wrap',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: '6px 8px',
      minWidth: 0,
      width: '100%',
      boxSizing: 'border-box',
      /* Keep the header controls above the hit padding of the rows below. */
      position: 'relative',
      zIndex: 1,
    },
    headerLeft: {
      display: 'flex',
      alignItems: 'center',
      gap: 4,
      minWidth: 0,
      flex: '1 1 115px',
    },
    iconBtnSmall: {
      width: 32,
      height: 32,
      padding: 0,
      flexShrink: 0,
      borderRadius: 999,
      color: theme.palette.text.secondary,
      '--omp-btn-rest-bg': tok.control.fill,
      backgroundColor: tok.control.fill,
      border: 'none',
      boxShadow: tok.shadow.button,
      position: 'relative',
      transition: `transform ${durFast}ms ${easing}, color ${durFast}ms ${easing}`,
      /* WCAG 2.5.5 — keep the 36px visual circle, extend the *hit* area to 44x44. */
      '&::after': {
        content: '""',
        position: 'absolute',
        top: '50%',
        left: '50%',
        width: 44,
        height: 44,
        transform: 'translate(-50%, -50%)',
      },
      '@media (hover: hover) and (pointer: fine)': {
        '&:hover': {
          color: theme.palette.text.primary,
          backgroundColor: wellBg,
        },
      },
      '&:active:not(:disabled)': {
        transform: tok.press.icon,
      },
    },
    deviceTitleBtn: {
      cursor: 'pointer',
      position: 'relative',
      display: 'inline-flex',
      alignItems: 'center',
      padding: 0,
      margin: 0,
      minHeight: 32,
      border: 'none',
      background: 'transparent',
      fontFamily: '"Geist", -apple-system, BlinkMacSystemFont, sans-serif',
      fontWeight: 800,
      fontSize: 'clamp(0.92rem, 4.1cqi, 1.05rem)',
      lineHeight: 1.2,
      letterSpacing: '-0.02em',
      color: theme.palette.text.primary,
      textAlign: 'left',
      minWidth: 0,
      flex: 1,
      '&::after': {
        content: '""',
        position: 'absolute',
        left: 0,
        right: 0,
        top: '50%',
        transform: 'translateY(-50%)',
        height: 44,
      },
      transition: `transform ${durFast}ms ${easing}, opacity ${durFast}ms ${easing}`,
      '@media (hover: hover) and (pointer: fine)': {
        '&:hover': {
          opacity: 0.78,
        },
      },
      '&:active:not(:disabled)': {
        transform: tok.press.card,
      },
    },
    headerRight: {
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'flex-end',
      gap: 8,
      flexShrink: 0,
      marginLeft: 'auto',
    },
    /* Discoverable 1-Tap Date Stepper + Native Date Picker [ ‹ | Today · Oct 19 | › ] */
    dateStepperWrap: {
      display: 'inline-flex',
      alignItems: 'center',
      height: 32,
      borderRadius: 999,
      backgroundColor: tok.control.fill,
      border: 'none',
      boxShadow: tok.shadow.button,
      flexShrink: 0,
      position: 'relative',
      /* No overflow clipping: the arrow hit areas extend past the segment box. */
      '& > button:first-of-type': {
        borderTopLeftRadius: 999,
        borderBottomLeftRadius: 999,
      },
      '& > button:last-of-type': {
        borderTopRightRadius: 999,
        borderBottomRightRadius: 999,
      },
    },
    dateStepArrowBtn: {
      cursor: 'pointer',
      display: 'inline-flex',
      alignItems: 'center',
      justifyContent: 'center',
      width: 28,
      height: '100%',
      padding: 0,
      border: 'none',
      background: 'transparent',
      color: theme.palette.text.secondary,
      position: 'relative',
      flexShrink: 0,
      transition: `transform ${durFast}ms ${easing}, color ${durFast}ms ${easing}, background-color ${durFast}ms ${easing}`,
      /* WCAG 2.5.5 — 44px wide segment, hit area extended to 44px tall. */
      '&::after': {
        content: '""',
        position: 'absolute',
        top: '50%',
        left: '50%',
        width: 44,
        height: 44,
        transform: 'translate(-50%, -50%)',
      },
      '@media (hover: hover) and (pointer: fine)': {
        '&:hover:not(:disabled)': {
          color: theme.palette.text.primary,
          backgroundColor: tok.neutral.soft,
        },
      },
      '&:active:not(:disabled)': {
        transform: tok.press.icon,
      },
      '&:disabled': {
        opacity: 0.3,
        cursor: 'default',
      },
    },
    dateCenterBtn: {
      cursor: 'pointer',
      display: 'inline-flex',
      alignItems: 'center',
      justifyContent: 'center',
      height: '100%',
      maxWidth: 132,
      padding: '0 8px',
      border: 'none',
      borderLeft: `${tok.lineWidth} solid ${hairline}`,
      borderRight: `${tok.lineWidth} solid ${hairline}`,
      background: 'transparent',
      color: theme.palette.text.primary,
      fontFamily: 'inherit',
      fontSize: '0.72rem',
      fontWeight: 700,
      fontVariantNumeric: 'tabular-nums',
      whiteSpace: 'nowrap',
      minWidth: 0,
      position: 'relative',
      userSelect: 'none',
      transition: `background-color ${durFast}ms ${easing}, transform ${durFast}ms ${easing}`,
      /* WCAG 2.5.5 — 104px wide label, hit area extended to 44px tall. */
      '&::after': {
        content: '""',
        position: 'absolute',
        top: '50%',
        left: '50%',
        width: 'max(100%, 44px)',
        height: 44,
        transform: 'translate(-50%, -50%)',
      },
      '@media (hover: hover) and (pointer: fine)': {
        '&:hover': {
          backgroundColor: tok.neutral.soft,
        },
      },
      '&:active:not(:disabled)': {
        transform: tok.press.button,
      },
    },
    dateCenterLabel: {
      overflow: 'hidden',
      textOverflow: 'ellipsis',
      whiteSpace: 'nowrap',
      minWidth: 0,
    },
    deviceTitleLabel: {
      display: '-webkit-box',
      WebkitLineClamp: 2,
      WebkitBoxOrient: 'vertical',
      overflow: 'hidden',
      overflowWrap: 'anywhere',
      minWidth: 0,
    },
    /* Clean, Less-Dense Telemetry + Chapter Row (Unboxed status on left, Next: Drive pill on right) */
    telemetryStrip: {
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 8,
      minWidth: 0,
      padding: 0,
    },
    telemetryLeft: {
      display: 'flex',
      alignItems: 'center',
      gap: 6,
      minWidth: 0,
      flex: 1,
      overflow: 'hidden',
    },
    statusDot: {
      width: 7,
      height: 7,
      borderRadius: '50%',
      flexShrink: 0,
    },
    stateTextPrimary: {
      fontVariantNumeric: 'tabular-nums',
      fontSize: '0.78rem',
      fontWeight: 700,
      color: theme.palette.text.primary,
      whiteSpace: 'nowrap',
      overflow: 'hidden',
      textOverflow: 'ellipsis',
      minWidth: 0,
    },
    stateSeparator: {
      fontSize: '0.72rem',
      color: theme.palette.text.secondary,
      opacity: 0.6,
      flexShrink: 0,
    },
    timestampText: {
      fontVariantNumeric: 'tabular-nums',
      fontSize: '0.74rem',
      fontWeight: 600,
      color: theme.palette.text.secondary,
      whiteSpace: 'nowrap',
      flexShrink: 0,
    },
    chapterNextJumpBtn: {
      cursor: 'pointer',
      display: 'inline-flex',
      alignItems: 'center',
      gap: 4,
      maxWidth: '56%',
      minWidth: 0,
      height: 28,
      padding: '0 8px',
      borderRadius: 999,
      border: 'none',
      backgroundColor: tok.accent.soft,
      color: accent,
      boxShadow: tok.shadow.badge,
      '--omp-btn-rest-bg': tok.accent.soft,
      fontFamily: 'inherit',
      fontSize: '0.7rem',
      fontWeight: 700,
      fontVariantNumeric: 'tabular-nums',
      whiteSpace: 'nowrap',
      flexShrink: 0,
      position: 'relative',
      transition: `transform ${durFast}ms ${easing}, background-color ${durFast}ms ${easing}`,
      /* WCAG 2.5.5 — the pill is 28px tall; grow the hit area upwards (by its own
         height) so it never covers the seekbar track or the date stepper. */
      '&::after': {
        content: '""',
        position: 'absolute',
        bottom: '100%',
        left: 0,
        right: 0,
        height: '100%',
      },
      '@media (hover: hover) and (pointer: fine)': {
        '&:hover': {
          backgroundColor: tok.accent.softHover,
        },
      },
      '&:active:not(:disabled)': {
        transform: tok.press.button,
      },
    },
    /* Smooth Integrated Advanced Info Popup Drawer */
    infoDrawer: {
      overflow: 'hidden',
      height: 0,
      opacity: 0,
    },
    infoDrawerInner: {
      minHeight: 0,
    },
    infoDrawerContent: {
      display: 'flex',
      flexDirection: 'column',
      gap: 8,
      paddingTop: 4,
      paddingBottom: 4,
    },
    addressLine: {
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 8,
      minWidth: 0,
    },
    addressLeft: {
      display: 'flex',
      alignItems: 'center',
      gap: 8,
      minWidth: 0,
      flex: 1,
    },
    addressText: {
      fontSize: 'clamp(0.76rem, 3.3cqi, 0.84rem)',
      fontWeight: 600,
      color: theme.palette.text.primary,
      overflow: 'hidden',
      textOverflow: 'ellipsis',
      whiteSpace: 'nowrap',
      minWidth: 0,
      flex: 1,
    },
    miniLinkGroup: {
      display: 'flex',
      alignItems: 'center',
      gap: 4,
      flexShrink: 0,
    },
    miniLinkPill: {
      cursor: 'pointer',
      display: 'inline-flex',
      alignItems: 'center',
      gap: 4,
      height: 24,
      padding: '0 8px',
      borderRadius: 999,
      border: `1px solid ${hairline}`,
      backgroundColor: wellBg,
      color: theme.palette.text.secondary,
      textDecoration: 'none',
      fontFamily: 'inherit',
      fontSize: '0.7rem',
      fontWeight: 700,
      flexShrink: 0,
      position: 'relative',
      transition: `transform ${durFast}ms ${easing}, color ${durFast}ms ${easing}`,
      /* WCAG 2.5.5 — the pill is 24px tall; the hit area grows downwards so it
         never covers the header row above it. */
      '&::after': {
        content: '""',
        position: 'absolute',
        top: '100%',
        left: 0,
        right: 0,
        height: 44,
      },
      '@media (hover: hover) and (pointer: fine)': {
        '&:hover': {
          color: theme.palette.text.primary,
        },
      },
      '&:active:not(:disabled)': {
        transform: tok.press.button,
      },
    },
    instrumentWell: {
      /* Law 1 — nested well tier (8px). A well sinks: recessed fill, no border. */
      borderRadius: 8,
      backgroundColor: tok.surface.well,
      border: 'none',
      overflow: 'hidden',
      display: 'grid',
      gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
    },
    instrumentCell: {
      padding: 'clamp(7px, 2.8cqi, 12px) clamp(7px, 3cqi, 14px)',
      minWidth: 0,
      display: 'flex',
      flexDirection: 'column',
      justifyContent: 'center',
      gap: 2,
      borderRight: `${tok.lineWidth} solid ${hairline}`,
      borderBottom: `${tok.lineWidth} solid ${hairline}`,
      '&:nth-of-type(2n)': {
        borderRight: 'none',
      },
      '&:nth-last-of-type(-n+2)': {
        borderBottom: 'none',
      },
    },
    cellLabel: {
      fontSize: 'clamp(0.66rem, 2.65cqi, 0.68rem)',
      fontWeight: 600,
      color: theme.palette.text.secondary,
      lineHeight: 1.15,
    },
    cellValueRow: {
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 4,
      minWidth: 0,
    },
    cellPrimary: {
      fontVariantNumeric: 'tabular-nums',
      fontSize: 'clamp(0.76rem, 3.8cqi, 1rem)',
      fontWeight: 800,
      color: theme.palette.text.primary,
      whiteSpace: 'nowrap',
      overflow: 'hidden',
      textOverflow: 'ellipsis',
      minWidth: 0,
    },
    cellBadge: {
      fontSize: 'clamp(0.62rem, 2.4cqi, 0.66rem)',
      fontWeight: 700,
      fontVariantNumeric: 'tabular-nums',
      padding: '3px clamp(5px, 2cqi, 8px)',
      borderRadius: 999,
      whiteSpace: 'nowrap',
      flexShrink: 0,
      backgroundColor: tok.neutral.soft,
      color: theme.palette.text.secondary,
    },
    cellBadgeEmerald: {
      backgroundColor: tok.emerald.soft,
      color: emerald,
    },
    cellBadgeCyan: {
      backgroundColor: tok.accent.soft,
      color: accent,
    },
    cellBadgeCrimson: {
      backgroundColor: tok.crimson.soft,
      color: crimson,
    },
    /* Full-Width Color-Coded Segmented Chapter Seekbar */
    scrubberRow: {
      display: 'flex',
      alignItems: 'center',
      padding: '0 4px',
    },
    segmentedTrackWrap: {
      position: 'relative',
      flex: 1,
      display: 'flex',
      alignItems: 'center',
      height: 22,
    },
    chapterSegmentsBar: {
      position: 'absolute',
      left: 0,
      right: 0,
      top: '50%',
      transform: 'translateY(-50%)',
      height: 5,
      display: 'flex',
      alignItems: 'center',
      gap: 2,
      pointerEvents: 'none',
      zIndex: 1,
    },
    chapterSegment: {
      position: 'relative',
      height: '100%',
      borderRadius: 999,
      overflow: 'hidden',
      transformOrigin: 'center center',
      transition: `transform ${durBase}ms ${easing}, background-color ${durFast}ms ${easing}`,
    },
    chapterSegmentFill: {
      height: '100%',
      width: '100%',
      /* Stadium cap; the parent segment clips it to its own radius. */
      borderRadius: 999,
      transformOrigin: 'left center',
      transition: `transform ${durFast}ms ${easing}, background-color ${durFast}ms ${easing}`,
    },
    slider: {
      flex: 1,
      zIndex: 2,
      padding: '8px 0 !important',
      color: accent,
      '& .MuiSlider-rail': {
        height: 5,
        borderRadius: 999,
        opacity: 0,
      },
      '& .MuiSlider-track': {
        height: 5,
        borderRadius: 999,
        border: 'none',
        opacity: 0,
      },
      '& .MuiSlider-mark': {
        display: 'none',
      },
      '& .MuiSlider-thumb': {
        width: 15,
        height: 15,
        border: `2px solid ${surfaceBg}`,
        /* The 2px surface-coloured ring is the thumb's separation from the
           coloured track — no extra drop shadow (no hardcoded rgba). */
        boxShadow: 'none',
        transition: `background-color ${durFast}ms ${easing}`,
        '&:before': {
          boxShadow: 'none',
        },
      },
    },
    /* Bottom Transport Row — Non-Tappable Counter Pill on Left | M3 Stadium Play Pill | 1x Cycle Pill on Right */
    controlsRow: {
      display: 'grid',
      gridTemplateColumns: 'auto 1fr auto',
      alignItems: 'center',
      gap: 6,
      paddingTop: 4,
      paddingBottom: 2,
      minWidth: 0,
      '@container (max-width: 345px)': {
        gap: 4,
      },
    },
    controlsLeftSlot: {
      display: 'flex',
      alignItems: 'center',
      justifySelf: 'start',
      minWidth: 0,
    },
    controlsRightSlot: {
      display: 'flex',
      alignItems: 'center',
      justifySelf: 'end',
      minWidth: 0,
    },
    counterPill: {
      display: 'inline-flex',
      alignItems: 'center',
      justifyContent: 'center',
      height: 34,
      padding: '0 8px',
      borderRadius: 999,
      flexShrink: 0,
      border: 'none',
      backgroundColor: tok.surface.well,
      color: theme.palette.text.secondary,
      fontSize: '0.7rem',
      fontWeight: 700,
      fontVariantNumeric: 'tabular-nums',
      whiteSpace: 'nowrap',
      userSelect: 'none',
      '@container (max-width: 345px)': {
        height: 30,
        padding: '0 6px',
        fontSize: '0.64rem',
      },
    },
    transportGroup: {
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 5,
      minWidth: 0,
      '@container (max-width: 365px)': {
        gap: 3,
      },
      '@container (max-width: 345px)': {
        gap: 2,
      },
    },
    circleControlBtn: {
      width: 34,
      height: 34,
      '@container (max-width: 365px)': {
        width: 31,
        height: 31,
      },
      '@container (max-width: 345px)': {
        width: 28,
        height: 28,
      },
      padding: 0,
      borderRadius: 999,
      color: theme.palette.text.primary,
      '--omp-btn-rest-bg': tok.control.fill,
      backgroundColor: tok.control.fill,
      border: 'none',
      boxShadow: tok.shadow.button,
      position: 'relative',
      transition: `transform ${durFast}ms ${easing}, background-color ${durFast}ms ${easing}`,
      /* WCAG 2.5.5 — keep the 34px circle, extend the *hit* area to 44x44. */
      '&::after': {
        content: '""',
        position: 'absolute',
        top: '50%',
        left: '50%',
        width: 44,
        height: 44,
        transform: 'translate(-50%, -50%)',
      },
      '@media (hover: hover) and (pointer: fine)': {
        '&:hover': {
          backgroundColor: tok.control.fillHover,
        },
      },
      '&:active:not(:disabled)': {
        transform: tok.press.icon,
      },
      '&.Mui-disabled': {
        opacity: 0.35,
        boxShadow: 'none',
      },
    },
    /* Material 3 Expressive Stadium Pill Play/Pause Button (56x36px) */
    playBtn: {
      width: 56,
      height: 36,
      '@container (max-width: 365px)': {
        width: 48,
        height: 34,
      },
      '@container (max-width: 345px)': {
        width: 42,
        height: 32,
      },
      padding: 0,
      borderRadius: 999,
      '--omp-btn-rest-bg': tok.accent.solid,
      backgroundColor: tok.accent.solid,
      color: tok.accent.onSolid,
      border: 'none',
      boxShadow: tok.shadow.primary,
      position: 'relative',
      transition: `transform ${durFast}ms ${easing}, filter ${durFast}ms ${easing}`,
      /* WCAG 2.5.5 — already 56px wide, hit area extended to 44px tall. */
      '&::after': {
        content: '""',
        position: 'absolute',
        top: '50%',
        left: '50%',
        width: 'max(100%, 44px)',
        height: 44,
        transform: 'translate(-50%, -50%)',
      },
      '@media (hover: hover) and (pointer: fine)': {
        '&:hover:not(:disabled)': {
          backgroundColor: tok.accent.solid,
          filter: 'brightness(1.06)',
        },
      },
      '&:focus': {
        backgroundColor: tok.accent.solid,
      },
      '&:active:not(:disabled)': {
        backgroundColor: tok.accent.solid,
        transform: tok.press.button,
      },
    },
    speedCycleBtn: {
      cursor: 'pointer',
      display: 'inline-flex',
      alignItems: 'center',
      justifyContent: 'center',
      height: 34,
      minWidth: 38,
      padding: '0 8px',
      '@container (max-width: 345px)': {
        height: 30,
        minWidth: 32,
        padding: '0 7px',
        fontSize: '0.7rem',
      },
      borderRadius: 999,
      border: 'none',
      backgroundColor: tok.accent.soft,
      color: accent,
      boxShadow: tok.shadow.badge,
      '--omp-btn-rest-bg': tok.accent.soft,
      fontFamily: 'inherit',
      fontSize: '0.76rem',
      fontWeight: 800,
      fontVariantNumeric: 'tabular-nums',
      flexShrink: 0,
      position: 'relative',
      transition: `transform ${durFast}ms ${easing}, background-color ${durFast}ms ${easing}`,
      /* WCAG 2.5.5 — 58px wide pill, hit area extended to 44px tall. */
      '&::after': {
        content: '""',
        position: 'absolute',
        top: '50%',
        left: '50%',
        width: 'max(100%, 44px)',
        height: 44,
        transform: 'translate(-50%, -50%)',
      },
      '@media (hover: hover) and (pointer: fine)': {
        '&:hover': {
          backgroundColor: tok.accent.softHover,
        },
      },
      '&:active:not(:disabled)': {
        transform: tok.press.button,
      },
    },
    emptyDayBox: {
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 8,
      padding: '12px',
      /* Law 1 — nested well tier (8px) inside the 16px dock card. */
      borderRadius: 8,
      backgroundColor: wellBg,
      border: `1px solid ${hairline}`,
      color: theme.palette.text.secondary,
      fontSize: '0.75rem',
      fontWeight: 600,
    },
  };
});

const ReplayPage = () => {
  const t = useTranslation();
  const { classes, cx, theme } = useStyles();
  const tok = theme.tokens;
  const navigate = useNavigate();
  const timerRef = useRef();

  const [searchParams, setSearchParams] = useSearchParams();

  const defaultDeviceId = useSelector((state) => state.devices.selectedId);
  const devices = useSelector((state) => state.devices.items);

  const [positions, setPositions] = useState([]);
  const [index, setIndex] = useState(0);
  const firstAvailableDeviceId = useMemo(() => {
    const fromParam = Number(searchParams.get('deviceId'));
    if (fromParam) return fromParam;
    if (defaultDeviceId) return defaultDeviceId;
    const keys = Object.keys(devices || {});
    return keys.length > 0 ? Number(keys[0]) : null;
  }, [searchParams, defaultDeviceId, devices]);

  const [selectedDeviceId, setSelectedDeviceId] = useState(firstAvailableDeviceId);
  const [showCard, setShowCard] = useState(false);
  const [dateModalOpen, setDateModalOpen] = useState(false);
  const from = searchParams.get('from');
  const to = searchParams.get('to');
  const [playing, setPlaying] = useState(false);
  const [isScrubbing, setIsScrubbing] = useState(false);
  const [loading, setLoading] = useState(false);
  const [speed, setSpeed] = useState(1);

  const speedUnit = useAttributePreference('speedUnit', 'kmh');

  const loaded = Boolean(from && to && !loading && positions.length > 0);

  useEffect(() => {
    if (!selectedDeviceId && firstAvailableDeviceId) {
      setSelectedDeviceId(firstAvailableDeviceId);
    }
  }, [selectedDeviceId, firstAvailableDeviceId]);

  // Auto-populate Today's range if user navigated to /replay without from/to
  useEffect(() => {
    if (!from && !to && firstAvailableDeviceId) {
      const next = new URLSearchParams(searchParams);
      next.set('deviceId', String(firstAvailableDeviceId));
      next.set('from', dayjs().startOf('day').toISOString());
      next.set('to', dayjs().endOf('day').toISOString());
      setSearchParams(next, { replace: true });
    }
  }, [from, to, firstAvailableDeviceId, searchParams, setSearchParams]);

  const fetchReplayPositions = useCatchCallback(async (devId, queryFrom, queryTo) => {
    if (!devId || !queryFrom || !queryTo) return;
    setLoading(true);
    setPlaying(false);
    try {
      const query = new URLSearchParams({ deviceId: devId, from: queryFrom, to: queryTo });
      const response = await fetchOrThrow(`api/positions?${query.toString()}`);
      const data = await response.json();
      setIndex(0);
      setPositions(Array.isArray(data) ? data : []);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const devId =
      Number(searchParams.get('deviceId')) || selectedDeviceId || firstAvailableDeviceId;
    if (devId && from && to) {
      setSelectedDeviceId(devId);
      fetchReplayPositions(devId, from, to);
    }
  }, [searchParams, from, to, selectedDeviceId, firstAvailableDeviceId, fetchReplayPositions]);

  const stepDay = useCallback(
    (deltaDays) => {
      const base = from ? dayjs(from) : dayjs();
      const target = base.add(deltaDays, 'day');
      if (target.startOf('day').isAfter(dayjs().startOf('day'))) return;
      const devId = selectedDeviceId || firstAvailableDeviceId;
      const next = new URLSearchParams(searchParams);
      if (devId) next.set('deviceId', String(devId));
      next.set('from', target.startOf('day').toISOString());
      next.set('to', target.endOf('day').toISOString());
      setSearchParams(next, { replace: true });
    },
    [from, selectedDeviceId, firstAvailableDeviceId, searchParams, setSearchParams],
  );

  const selectDateString = useCallback(
    (yyyyMmDd) => {
      if (!yyyyMmDd) return;
      const target = dayjs(yyyyMmDd);
      if (!target.isValid()) return;
      const devId = selectedDeviceId || firstAvailableDeviceId;
      const next = new URLSearchParams(searchParams);
      if (devId) next.set('deviceId', String(devId));
      next.set('from', target.startOf('day').toISOString());
      next.set('to', target.endOf('day').toISOString());
      setSearchParams(next, { replace: true });
    },
    [selectedDeviceId, firstAvailableDeviceId, searchParams, setSearchParams],
  );

  const isTodaySelected = useMemo(() => {
    if (!from) return true;
    return dayjs(from).isSame(dayjs(), 'day');
  }, [from]);

  const deviceName = useSelector((state) => {
    if (selectedDeviceId) {
      const device = state.devices.items[selectedDeviceId];
      if (device) {
        return device.name;
      }
    }
    return null;
  });

  const { chapters, parkedChapters } = useMemo(() => buildReplayChapters(positions), [positions]);

  useEffect(() => {
    if (playing && positions.length > 0) {
      const interval = Math.max(40, Math.round(BASE_INTERVAL_MS / speed));
      const stepPerTick = Math.max(1, Math.round(speed / 10));
      timerRef.current = setInterval(() => {
        setIndex((prev) => Math.min(prev + stepPerTick, positions.length - 1));
      }, interval);
    } else {
      clearInterval(timerRef.current);
    }

    return () => clearInterval(timerRef.current);
  }, [playing, speed, positions]);

  useEffect(() => {
    if (index >= positions.length - 1) {
      clearInterval(timerRef.current);
      setPlaying(false);
    }
  }, [index, positions]);

  const onPointClick = useCallback((_, newIndex) => {
    setIndex(newIndex);
  }, []);

  const dockCardRef = useRef(null);
  const infoWrapRef = useRef(null);
  const infoInnerRef = useRef(null);
  const showCardRef = useRef(showCard);
  showCardRef.current = showCard;
  const cancelSpringRef = useRef(null);
  const moveRafRef = useRef(0);
  const pendingPointRef = useRef({ x: 0, y: 0 });
  const suppressClickUntilRef = useRef(0);
  const mouseSwipeCleanupRef = useRef(null);
  const dragRef = useRef({
    active: false,
    locked: false,
    touchId: null,
    interruptedSpring: false,
    startX: 0,
    startY: 0,
    lastY: 0,
    samples: [],
    fullH: 0,
    startH: 0,
    startTranslateY: 0,
  });

  const readDockTranslateY = () => {
    const tf = dockCardRef.current?.style.transform;
    if (!tf) return 0;
    const match3d = tf.match(/translate3d\([^,]+,\s*([-\d.]+)px/);
    if (match3d) return Number(match3d[1]) || 0;
    const matchY = tf.match(/translateY\(([-\d.]+)px\)/);
    return matchY ? Number(matchY[1]) || 0 : 0;
  };

  const cancelActiveSpring = useCallback(() => {
    if (!cancelSpringRef.current) return false;
    cancelSpringRef.current();
    cancelSpringRef.current = null;
    return true;
  }, []);

  const animateDockSpring = useCallback(
    (nextOpen, velocityPxPerSec = 0) => {
      cancelActiveSpring();
      const fullH = infoInnerRef.current?.offsetHeight ?? 0;
      const curH = infoWrapRef.current?.offsetHeight ?? 0;
      const curTranslateY = readDockTranslateY();
      const from = curH - curTranslateY;
      const to = nextOpen ? fullH : 0;

      const finalize = () => {
        if (dragRef.current.locked) return;
        if (infoWrapRef.current) {
          infoWrapRef.current.style.height = nextOpen ? 'auto' : '0px';
          infoWrapRef.current.style.opacity = nextOpen ? '1' : '0';
          infoWrapRef.current.style.pointerEvents = nextOpen ? 'auto' : 'none';
        }
        if (dockCardRef.current) {
          dockCardRef.current.style.transition = '';
          dockCardRef.current.style.transform = '';
          dockCardRef.current.style.willChange = 'auto';
        }
      };

      if (Math.abs(to - from) < 0.5 && Math.abs(velocityPxPerSec) < 10) {
        finalize();
        return;
      }

      if (dockCardRef.current) {
        dockCardRef.current.style.transition = 'none';
        dockCardRef.current.style.willChange = 'transform';
      }

      let settled = false;
      const cancel = animateSpring({
        from,
        to,
        velocity: -velocityPxPerSec,
        dampingRatio: Math.abs(velocityPxPerSec) > 40 ? 0.85 : 0.94,
        response: 0.22,
        precision: 0.5,
        velocityPrecision: 8,
        onUpdate: (x) => {
          if (x < 0) {
            if (infoWrapRef.current) {
              infoWrapRef.current.style.height = '0px';
              infoWrapRef.current.style.opacity = '0';
            }
            if (dockCardRef.current) {
              dockCardRef.current.style.transform = `translate3d(0, ${(-x).toFixed(2)}px, 0)`;
            }
          } else {
            if (dockCardRef.current) {
              dockCardRef.current.style.transform = 'translate3d(0, 0px, 0)';
            }
            if (infoWrapRef.current) {
              infoWrapRef.current.style.height = `${x.toFixed(2)}px`;
              infoWrapRef.current.style.opacity =
                fullH > 0
                  ? `${Math.min(1, x / Math.max(1, fullH * 0.65)).toFixed(3)}`
                  : nextOpen
                    ? '1'
                    : '0';
            }
          }
        },
        onComplete: () => {
          settled = true;
          cancelSpringRef.current = null;
          finalize();
        },
      });
      if (!settled) {
        cancelSpringRef.current = cancel;
      }
    },
    [cancelActiveSpring],
  );

  const setInfoDrawerOpen = useCallback(
    (nextOrFn) => {
      const next =
        typeof nextOrFn === 'function' ? nextOrFn(showCardRef.current) : Boolean(nextOrFn);
      if (next !== showCardRef.current) {
        triggerHaptic('snap');
      }
      setShowCard(next);
      animateDockSpring(next, 0);
    },
    [animateDockSpring],
  );

  useLayoutEffect(() => {
    if (!loaded || !infoWrapRef.current || dragRef.current.active || cancelSpringRef.current) {
      return;
    }
    infoWrapRef.current.style.height = showCardRef.current ? 'auto' : '0px';
    infoWrapRef.current.style.opacity = showCardRef.current ? '1' : '0';
    infoWrapRef.current.style.pointerEvents = showCardRef.current ? 'auto' : 'none';
  }, [loaded]);

  const onMarkerClick = useCallback(
    (positionId) => {
      if (positionId) {
        setInfoDrawerOpen((prev) => !prev);
      }
    },
    [setInfoDrawerOpen],
  );

  const clampedIndex = Math.min(Math.max(index, 0), Math.max(positions.length - 1, 0));
  const currentPosition = positions[clampedIndex];
  const atEnd = index >= positions.length - 1;
  const seekFrames = Math.max(1, Math.round(((SEEK_SECONDS * 1000) / BASE_INTERVAL_MS) * speed));

  useEffect(() => {
    if (!currentPosition || !map) return undefined;
    const timer = setTimeout(
      () => {
        try {
          const coords = toMapCoordinates(currentPosition.longitude, currentPosition.latitude);
          const pt = map.project(coords);
          const dockEl = document.querySelector('[data-testid="replay-controls"]');
          const dockTop = dockEl ? dockEl.getBoundingClientRect().top : window.innerHeight - 180;
          if (pt.y > dockTop - 48 || pt.y < 48 || pt.x < 32 || pt.x > window.innerWidth - 32) {
            const bottomReserved = window.innerHeight - dockTop + 56;
            map.easeTo({
              center: coords,
              offset: [0, -Math.round(bottomReserved * 0.42)],
              duration: 260,
            });
          }
        } catch {
          // map not ready yet
        }
      },
      showCard ? 200 : 0,
    );
    return () => clearTimeout(timer);
  }, [currentPosition, showCard]);

  const activeParkedChapter = useMemo(
    () => parkedChapters.find((c) => clampedIndex >= c.startIdx && clampedIndex <= c.endIdx),
    [parkedChapters, clampedIndex],
  );

  const activeChapterIdx = useMemo(
    () => chapters.findIndex((c) => clampedIndex >= c.startIdx && clampedIndex <= c.endIdx),
    [chapters, clampedIndex],
  );

  const nextChapter =
    activeChapterIdx >= 0 && activeChapterIdx + 1 < chapters.length
      ? chapters[activeChapterIdx + 1]
      : null;

  const stepPrevChapterOrPoint = useCallback(() => {
    if (chapters.length > 1 && activeChapterIdx >= 0) {
      const cur = chapters[activeChapterIdx];
      if (clampedIndex > cur.startIdx + 2) {
        setIndex(cur.startIdx);
        return;
      }
      if (activeChapterIdx > 0) {
        setIndex(chapters[activeChapterIdx - 1].startIdx);
        return;
      }
    }
    setIndex((prev) => Math.max(prev - 1, 0));
  }, [chapters, activeChapterIdx, clampedIndex]);

  const stepNextChapterOrPoint = useCallback(() => {
    if (nextChapter) {
      setIndex(nextChapter.startIdx);
      return;
    }
    setIndex((prev) => Math.min(prev + 1, positions.length - 1));
  }, [nextChapter, positions.length]);

  const isCurrentlyAtRest = Boolean(activeParkedChapter || isPositionAtRest(currentPosition));

  const speedNumeric = currentPosition
    ? String(Math.round(speedFromKnots(currentPosition.speed || 0, speedUnit)))
    : '0';
  const speedUnitStr = speedUnitString(speedUnit, t);
  const compass = getCompassCardinal(currentPosition?.course);
  const rawPower =
    currentPosition?.attributes?.power ??
    (currentPosition?.attributes?.io7 != null ? Number(currentPosition.attributes.io7) / 10 : null);
  const voltage = rawPower != null && Number.isFinite(Number(rawPower)) ? Number(rawPower) : null;
  const ignition = Boolean(currentPosition?.attributes?.ignition);
  const rawStatus = currentPosition?.attributes?.status;
  const isFuelCut =
    rawStatus != null && !Number.isNaN(Number(rawStatus)) && (Number(rawStatus) & 0x08000000) === 0;
  const satCount = currentPosition?.attributes?.sat ?? currentPosition?.attributes?.io5 ?? null;

  const seekBy = useCallback(
    (direction) => {
      setIndex((prev) => {
        const target = prev + direction * seekFrames;
        return Math.min(Math.max(target, 0), positions.length - 1);
      });
    },
    [seekFrames, positions.length],
  );

  const togglePlay = useCallback(() => {
    if (!playing && index >= positions.length - 1) {
      setIndex(0);
      setPlaying(true);
    } else {
      setPlaying((prev) => !prev);
    }
  }, [playing, index, positions.length]);

  const cycleSpeed = useCallback(() => {
    setSpeed((prev) => {
      const idx = SPEED_CYCLE.indexOf(prev);
      return SPEED_CYCLE[(idx + 1) % SPEED_CYCLE.length];
    });
  }, []);

  /* Shneiderman rule 2 — keyboard accelerators for the transport row. Live only
     once positions are loaded and while no dialog/field owns the keyboard. */
  useEffect(() => {
    if (!loaded || dateModalOpen) {
      return undefined;
    }
    const onKeyDown = (event) => {
      const tag = event.target?.tagName;
      if (
        tag === 'INPUT' ||
        tag === 'TEXTAREA' ||
        tag === 'SELECT' ||
        event.target?.isContentEditable ||
        event.metaKey ||
        event.ctrlKey ||
        event.altKey
      ) {
        return;
      }
      if (event.code === 'Space') {
        event.preventDefault();
        togglePlay();
      } else if (event.code === 'ArrowLeft') {
        event.preventDefault();
        setIndex((prev) => Math.max(prev - 1, 0));
      } else if (event.code === 'ArrowRight') {
        event.preventDefault();
        setIndex((prev) => Math.min(prev + 1, positions.length - 1));
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [loaded, dateModalOpen, positions.length, togglePlay]);

  const handleDownload = () => {
    const query = new URLSearchParams({ deviceId: selectedDeviceId, from, to });
    window.location.assign(`api/positions/kml?${query.toString()}`);
  };

  // Whole-dock 1:1 vertical drag with rubber-band, momentum projection & interruptible spring
  const isDragExcluded = (target) =>
    Boolean(target?.closest?.('.MuiSlider-root, input, textarea, select, [data-no-drag]'));

  const beginDockDrag = (clientX, clientY, target, touchId = null) => {
    if (!loaded || dragRef.current.active || isDragExcluded(target)) return false;
    const interruptedSpring = cancelActiveSpring();
    const fullH = infoInnerRef.current?.offsetHeight ?? 0;
    const startH = infoWrapRef.current?.offsetHeight ?? 0;
    const startTranslateY = readDockTranslateY();
    if (interruptedSpring && infoWrapRef.current) {
      infoWrapRef.current.style.height = `${startH}px`;
    }
    dragRef.current = {
      active: true,
      locked: false,
      touchId,
      interruptedSpring,
      startX: clientX,
      startY: clientY,
      lastY: clientY,
      samples: [{ y: clientY, t: performance.now() }],
      fullH,
      startH,
      startTranslateY,
    };
    return true;
  };

  const updateDockDrag = (clientX, clientY) => {
    const st = dragRef.current;
    if (!st.active) return;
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
      if (Math.abs(dy) < 6) return;
      st.locked = true;
      if (dockCardRef.current) {
        dockCardRef.current.style.transition = 'none';
        dockCardRef.current.style.willChange = 'transform';
      }
    }

    st.lastY = clientY;
    const rawH = st.startH - st.startTranslateY - dy;
    if (rawH < 0) {
      if (infoWrapRef.current) {
        infoWrapRef.current.style.height = '0px';
        infoWrapRef.current.style.opacity = '0';
      }
      if (dockCardRef.current) {
        const pullDown = rubberband(-rawH, 160, 0.48);
        dockCardRef.current.style.transform = `translate3d(0, ${pullDown.toFixed(2)}px, 0)`;
      }
    } else if (rawH > st.fullH) {
      if (dockCardRef.current) {
        dockCardRef.current.style.transform = 'translate3d(0, 0px, 0)';
      }
      if (infoWrapRef.current) {
        const overshootH = st.fullH + rubberband(rawH - st.fullH, 180, 0.5);
        infoWrapRef.current.style.height = `${overshootH.toFixed(2)}px`;
        infoWrapRef.current.style.opacity = '1';
      }
    } else {
      if (dockCardRef.current) {
        dockCardRef.current.style.transform = 'translate3d(0, 0px, 0)';
      }
      if (infoWrapRef.current) {
        infoWrapRef.current.style.height = `${rawH.toFixed(2)}px`;
        infoWrapRef.current.style.opacity =
          st.fullH > 0 ? `${Math.min(1, rawH / Math.max(1, st.fullH * 0.65)).toFixed(3)}` : '0';
      }
    }
  };

  const flushDockMove = () => {
    moveRafRef.current = 0;
    const { x, y } = pendingPointRef.current;
    updateDockDrag(x, y);
  };

  const scheduleDockMove = (clientX, clientY) => {
    pendingPointRef.current = { x: clientX, y: clientY };
    if (!moveRafRef.current) moveRafRef.current = requestAnimationFrame(flushDockMove);
  };

  const stopScheduledMove = (flush = false) => {
    if (moveRafRef.current) {
      cancelAnimationFrame(moveRafRef.current);
      moveRafRef.current = 0;
      if (flush) {
        const { x, y } = pendingPointRef.current;
        updateDockDrag(x, y);
      }
    }
  };

  const finishDockDrag = (endY) => {
    const st = dragRef.current;
    if (!st.active) return;
    st.active = false;
    st.touchId = null;
    const wasLocked = st.locked;
    const interruptedSpring = st.interruptedSpring;
    st.locked = false;
    st.interruptedSpring = false;

    if (!wasLocked) {
      if (interruptedSpring) {
        animateDockSpring(showCardRef.current, 0);
      }
      return;
    }

    suppressClickUntilRef.current = performance.now() + 260;

    const finalY = endY ?? st.lastY;
    const now = performance.now();
    const dy = finalY - st.startY;
    st.samples.push({ y: finalY, t: now });
    const windowSamples = st.samples.filter((s) => now - s.t <= 100);
    const anchor = windowSamples.length ? windowSamples[0] : { y: finalY, t: now };
    const vyPxPerSec = (finalY - anchor.y) / Math.max(0.012, (now - anchor.t) / 1000);
    const liveH = Math.max(0, Math.min(st.fullH, st.startH - st.startTranslateY - dy));
    const projectedH = liveH + project(-vyPxPerSec, 0.996);

    const nextShowCard = showCardRef.current
      ? !(dy > 16 || vyPxPerSec > 130 || projectedH < st.fullH * 0.65)
      : dy < -16 || vyPxPerSec < -130 || projectedH > st.fullH * 0.28;

    if (nextShowCard !== showCardRef.current) {
      triggerHaptic('snap');
    }
    setShowCard(nextShowCard);
    animateDockSpring(nextShowCard, vyPxPerSec);
  };

  const handleDockTouchStart = (e) => {
    if (dragRef.current.active || e.touches?.length !== 1) return;
    const touch = e.touches[0];
    beginDockDrag(touch.clientX, touch.clientY, e.target, touch.identifier);
  };

  const handleDockTouchMove = (e) => {
    const st = dragRef.current;
    if (!st.active || st.touchId == null) return;
    const touch = Array.from(e.touches || []).find((item) => item.identifier === st.touchId);
    if (touch) scheduleDockMove(touch.clientX, touch.clientY);
  };

  const handleDockTouchEnd = (e) => {
    const st = dragRef.current;
    if (!st.active) return;
    stopScheduledMove(true);
    const touch = Array.from(e.changedTouches || []).find((item) => item.identifier === st.touchId);
    finishDockDrag(touch ? touch.clientY : st.lastY);
  };

  const handleDockCancel = () => {
    stopScheduledMove(false);
    const st = dragRef.current;
    if (!st.active) return;
    const wasLocked = st.locked;
    const interruptedSpring = st.interruptedSpring;
    st.active = false;
    st.touchId = null;
    st.locked = false;
    st.interruptedSpring = false;
    st.samples = [];
    if (wasLocked || interruptedSpring) {
      animateDockSpring(showCardRef.current, 0);
    }
  };

  const handleDockMouseDown = (e) => {
    if (e.button !== 0 || dragRef.current.active) return;
    mouseSwipeCleanupRef.current?.();
    if (!beginDockDrag(e.clientX, e.clientY, e.target, null)) return;
    const onMove = (ev) => scheduleDockMove(ev.clientX, ev.clientY);
    const onUp = (ev) => {
      stopScheduledMove(true);
      cleanup();
      finishDockDrag(ev.clientY);
    };
    const cleanup = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
      mouseSwipeCleanupRef.current = null;
    };
    mouseSwipeCleanupRef.current = cleanup;
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  const handleDockClickCapture = (e) => {
    if (performance.now() < suppressClickUntilRef.current) {
      e.stopPropagation();
      e.preventDefault();
    }
  };

  useEffect(() => {
    const el = dockCardRef.current;
    if (!el) return undefined;
    const onTouchMove = (e) => {
      if (dragRef.current.locked) {
        e.preventDefault();
      }
    };
    el.addEventListener('touchmove', onTouchMove, { passive: false });
    return () => el.removeEventListener('touchmove', onTouchMove);
  }, []);

  const cancelDragRef = useRef(null);
  cancelDragRef.current = handleDockCancel;
  useEffect(() => {
    const onCancel = () => cancelDragRef.current?.();
    window.addEventListener('blur', onCancel);
    return () => {
      window.removeEventListener('blur', onCancel);
      mouseSwipeCleanupRef.current?.();
      cancelActiveSpring();
      cancelAnimationFrame(moveRafRef.current);
      moveRafRef.current = 0;
    };
  }, [cancelActiveSpring]);

  return (
    <div className={classes.root}>
      <MapView>
        <MapOverlay />
        <MapGeofence />
        <MapRoutePath positions={positions} />
        <MapRoutePoints positions={positions} onClick={onPointClick} />
        {positions.length >= 2 && (
          <MapMarkers
            markers={[
              {
                latitude: positions[0].latitude,
                longitude: positions[0].longitude,
                image: 'start-success',
              },
              {
                latitude: positions[positions.length - 1].latitude,
                longitude: positions[positions.length - 1].longitude,
                image: 'finish-error',
              },
            ]}
          />
        )}
        {clampedIndex < positions.length && (
          <MapPositionMarkers
            positions={[positions[clampedIndex]]}
            smoothDeviceId={selectedDeviceId}
            smooth={{
              mode: 'replay',
              index: clampedIndex,
              durationMs: Math.max(40, Math.round(BASE_INTERVAL_MS / speed)),
              paused: !playing,
              isScrubbing,
            }}
            onMarkerClick={onMarkerClick}
            showStatus
          />
        )}
        <MapCamera positions={positions} />
      </MapView>

      <div className={classes.bottomDockWrap}>
        <div
          ref={dockCardRef}
          className={cx(classes.dockCard, showCard && classes.dockCardExpanded)}
          data-testid="replay-controls"
          onTouchStart={handleDockTouchStart}
          onTouchMove={handleDockTouchMove}
          onTouchEnd={handleDockTouchEnd}
          onTouchCancel={handleDockCancel}
          onMouseDown={handleDockMouseDown}
          onClickCapture={handleDockClickCapture}
        >
          {loaded && (
            <button
              type="button"
              data-testid="replay-sheet-handle"
              aria-expanded={showCard}
              aria-label={showCard ? 'Collapse replay details' : 'Expand replay details'}
              className={classes.sheetHandleWrap}
              onClick={() => setInfoDrawerOpen((s) => !s)}
            >
              <div className={classes.sheetHandle} />
            </button>
          )}

          {/* Row 1: Vehicle Title + [ ‹ | Today · Oct 19 | › ] Direct Day/Date Picker + Download */}
          <div className={classes.headerRow}>
            <div className={classes.headerLeft}>
              <IconButton
                className={classes.iconBtnSmall}
                onClick={() => navigate(-1)}
                size="small"
                aria-label="Go back"
              >
                <ArrowBackRoundedIcon sx={{ fontSize: 16 }} />
              </IconButton>
              <button
                type="button"
                data-testid="replay-info-toggle"
                className={classes.deviceTitleBtn}
                aria-expanded={Boolean(showCard)}
                onClick={() => loaded && setInfoDrawerOpen((s) => !s)}
                title={deviceName || t('reportReplay')}
              >
                <span dir="auto" className={classes.deviceTitleLabel}>
                  {deviceName || t('reportReplay')}
                </span>
              </button>
            </div>

            <div className={classes.headerRight}>
              <div className={classes.dateStepperWrap} data-testid="replay-date-stepper">
                <button
                  type="button"
                  data-testid="replay-prev-day"
                  className={classes.dateStepArrowBtn}
                  onClick={() => stepDay(-1)}
                  title="Previous day"
                  aria-label="Previous day"
                >
                  <ChevronLeftRoundedIcon sx={{ fontSize: 20 }} />
                </button>
                <button
                  type="button"
                  data-testid="replay-date-picker-toggle"
                  className={classes.dateCenterBtn}
                  onClick={() => setDateModalOpen(true)}
                  title="Select date"
                >
                  <span className={classes.dateCenterLabel}>{formatReplayDateLabel(from)}</span>
                </button>
                <button
                  type="button"
                  data-testid="replay-next-day"
                  className={classes.dateStepArrowBtn}
                  onClick={() => stepDay(1)}
                  disabled={isTodaySelected}
                  title="Next day"
                  aria-label="Next day"
                >
                  <ChevronRightRoundedIcon sx={{ fontSize: 20 }} />
                </button>
              </div>

              {loaded && (
                <Tooltip title="Download KML">
                  <IconButton
                    className={classes.iconBtnSmall}
                    onClick={handleDownload}
                    size="small"
                    aria-label="Download KML"
                  >
                    <DownloadRoundedIcon sx={{ fontSize: 16 }} />
                  </IconButton>
                </Tooltip>
              )}
            </div>
          </div>

          {loading && (
            <div className={classes.emptyDayBox}>
              <span>{'Loading replay…'}</span>
              <CircularProgress size={16} />
            </div>
          )}

          {!loading && !loaded && (
            <div className={classes.emptyDayBox} data-testid="replay-empty-day">
              <span>{`No recorded trips on ${formatReplayDateLabel(from)}.`}</span>
              <button
                type="button"
                className={classes.chapterNextJumpBtn}
                onClick={() => stepDay(-1)}
              >
                <span
                  style={{
                    minWidth: 0,
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap',
                  }}
                >
                  Try previous day
                </span>
              </button>
            </div>
          )}

          {loaded && (
            <>
              {/* Integrated Non-Overlapping Advanced Info Popup */}
              <div
                ref={infoWrapRef}
                className={classes.infoDrawer}
                data-testid="replay-info-drawer"
                style={{ pointerEvents: showCard ? 'auto' : 'none' }}
              >
                <div ref={infoInnerRef} className={classes.infoDrawerInner} inert={!showCard}>
                  {currentPosition && (
                    <div className={classes.infoDrawerContent}>
                      <div className={classes.addressLine}>
                        <div className={classes.addressLeft}>
                          <div
                            className={classes.addressText}
                            title={currentPosition.address || ''}
                          >
                            <AddressValue
                              latitude={currentPosition.latitude}
                              longitude={currentPosition.longitude}
                              originalAddress={currentPosition.address}
                            />
                          </div>
                        </div>
                        <div className={classes.miniLinkGroup}>
                          <button
                            type="button"
                            className={classes.miniLinkPill}
                            onClick={() => navigate(`/position/${currentPosition.id}`)}
                          >
                            <InfoRoundedIcon sx={{ fontSize: 14 }} />
                            <span>Details</span>
                          </button>
                          <a
                            className={classes.miniLinkPill}
                            target="_blank"
                            rel="noreferrer"
                            href={`https://www.google.com/maps/dir/?api=1&destination=${currentPosition.latitude}%2C${currentPosition.longitude}`}
                          >
                            <NearMeRoundedIcon sx={{ fontSize: 14 }} />
                            <span>Maps</span>
                          </a>
                        </div>
                      </div>

                      <div className={classes.instrumentWell} data-testid="replay-instrument-well">
                        <div className={classes.instrumentCell}>
                          <div className={classes.cellLabel}>Speed</div>
                          <div className={classes.cellValueRow}>
                            <span className={classes.cellPrimary}>
                              {isCurrentlyAtRest ? (
                                'Stationary'
                              ) : (
                                <>
                                  <TelemetryNumber
                                    value={speedNumeric}
                                    animated={!isScrubbing && !(playing && speed >= 4)}
                                  />{' '}
                                  {speedUnitStr}
                                </>
                              )}
                            </span>
                            {!isCurrentlyAtRest && (
                              <span
                                className={classes.cellBadge}
                                title={`Heading ${compass.word} (${Math.round(currentPosition?.course || 0)}°)`}
                                aria-label={`Heading ${compass.word}, ${Math.round(currentPosition?.course || 0)} degrees`}
                              >
                                {`${compass.arrow} ${compass.code}`}
                              </span>
                            )}
                          </div>
                        </div>

                        <div className={classes.instrumentCell}>
                          <div className={classes.cellLabel}>Car Battery</div>
                          <div className={classes.cellValueRow}>
                            <span className={classes.cellPrimary}>
                              {voltage != null ? (
                                <>
                                  <TelemetryNumber
                                    value={voltage}
                                    format={{ minimumFractionDigits: 1, maximumFractionDigits: 1 }}
                                    animated={!isScrubbing && !(playing && speed >= 4)}
                                  />{' '}
                                  V
                                </>
                              ) : (
                                '—'
                              )}
                            </span>
                            {voltage != null && (
                              <span
                                className={cx(
                                  classes.cellBadge,
                                  voltage >= 13.4
                                    ? classes.cellBadgeEmerald
                                    : voltage >= 12.2
                                      ? classes.cellBadgeCyan
                                      : classes.cellBadgeCrimson,
                                )}
                              >
                                {voltage >= 13.4 ? 'Charging' : voltage >= 12.2 ? 'Healthy' : 'Low'}
                              </span>
                            )}
                          </div>
                        </div>

                        <div className={classes.instrumentCell}>
                          <div className={classes.cellLabel}>Ignition</div>
                          <div className={classes.cellValueRow}>
                            <span className={classes.cellPrimary}>
                              {ignition ? 'ACC On' : 'ACC Off'}
                            </span>
                            <span
                              className={cx(
                                classes.cellBadge,
                                isFuelCut ? classes.cellBadgeCrimson : classes.cellBadgeEmerald,
                              )}
                            >
                              {isFuelCut ? 'Fuel Cut' : 'Relay OK'}
                            </span>
                          </div>
                        </div>

                        <div className={classes.instrumentCell}>
                          <div className={classes.cellLabel}>Timestamp</div>
                          <div className={classes.cellValueRow}>
                            <span className={classes.cellPrimary}>
                              {dayjs(currentPosition.fixTime).format('h:mm:ss A')}
                            </span>
                            {satCount != null && (
                              <span className={classes.cellBadge}>{`${satCount} sat`}</span>
                            )}
                          </div>
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              </div>

              {/* Row 2: Clean, Less-Dense Telemetry Row (Unboxed status + quiet time on left; Next: Drive skip button on right) */}
              {currentPosition && (
                <div className={classes.telemetryStrip} data-testid="replay-telemetry-strip">
                  <div className={classes.telemetryLeft}>
                    <span
                      className={classes.statusDot}
                      style={{
                        backgroundColor: activeParkedChapter
                          ? tok.amber.fill
                          : isCurrentlyAtRest
                            ? tok.accent.solid
                            : tok.emerald.fill,
                      }}
                    />
                    {!showCard && (
                      <>
                        <span className={classes.stateTextPrimary} data-testid="replay-state-text">
                          {activeParkedChapter
                            ? `Parked · ${formatDurationShort(activeParkedChapter.durationMs)}`
                            : isCurrentlyAtRest
                              ? 'Parked'
                              : `${speedNumeric} ${speedUnitStr}`}
                        </span>
                        <span className={classes.stateSeparator}>·</span>
                      </>
                    )}
                    <span className={classes.timestampText} data-testid="replay-timestamp">
                      {dayjs(currentPosition.fixTime).format('h:mm A')}
                    </span>
                  </div>

                  {nextChapter && (
                    <button
                      type="button"
                      data-testid="replay-next-chapter"
                      className={classes.chapterNextJumpBtn}
                      onClick={() => setIndex(nextChapter.startIdx)}
                    >
                      <span
                        style={{
                          minWidth: 0,
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          whiteSpace: 'nowrap',
                        }}
                      >
                        {nextChapter.type === 'parked'
                          ? `Next: Parked ${formatDurationShort(nextChapter.durationMs)}`
                          : `Next: Drive ${dayjs(nextChapter.startTime).format('h:mm A')}`}
                      </span>
                      <FastForwardRoundedIcon sx={{ fontSize: 16, flexShrink: 0 }} />
                    </button>
                  )}
                </div>
              )}

              {/* Row 3: Shared-Axis Speed Profile + Color-Coded Segmented Chapter Seekbar */}
              {positions.length > 2 && (
                <ReplaySpeedProfile
                  positions={positions}
                  parkedChapters={parkedChapters}
                  index={clampedIndex}
                  onScrubStart={() => {
                    setPlaying(false);
                    setIsScrubbing(true);
                  }}
                  onScrubChange={(nextIdx) => {
                    setIsScrubbing(true);
                    setIndex(nextIdx);
                  }}
                  onScrubEnd={() => setIsScrubbing(false)}
                  speedUnit={speedUnit}
                  speedUnitStr={speedUnitStr}
                />
              )}

              <div className={classes.scrubberRow}>
                <div className={classes.segmentedTrackWrap} data-testid="replay-segmented-seekbar">
                  <div className={classes.chapterSegmentsBar}>
                    {(() => {
                      // One shared [0, totalMax] axis: the Slider places index i at
                      // i / totalMax, so the segments must be laid out on exactly
                      // that scale — adjacent chapters meeting at the midpoint
                      // between them — or the fill ends beside the thumb instead
                      // of under it.
                      const totalMax = Math.max(1, positions.length - 1);
                      const chaptersList =
                        chapters.length > 0
                          ? chapters
                          : [{ type: 'drive', startIdx: 0, endIdx: totalMax }];
                      return chaptersList.map((ch, k) => {
                        const segStart = k === 0 ? 0 : ch.startIdx;
                        const segEnd =
                          k === chaptersList.length - 1 ? totalMax : chaptersList[k + 1].startIdx;
                        const span = Math.max(0.001, segEnd - segStart);
                        const isParked = ch.type === 'parked';
                        const isActive = clampedIndex >= ch.startIdx && clampedIndex <= ch.endIdx;
                        const fillPct =
                          clampedIndex <= segStart
                            ? 0
                            : clampedIndex >= segEnd
                              ? 100
                              : ((clampedIndex - segStart) / span) * 100;
                        const baseColor = isParked ? tok.amber.border : tok.accent.border;
                        const fillColor = isParked ? tok.amber.fill : tok.accent.solid;
                        return (
                          <div
                            key={`${ch.type}-${ch.startIdx}`}
                            data-testid={`replay-chapter-seg-${ch.type}`}
                            data-active={isActive ? 'true' : 'false'}
                            className={classes.chapterSegment}
                            style={{
                              flexGrow: span,
                              backgroundColor: baseColor,
                              willChange: isActive ? 'transform' : 'auto',
                              transform: isActive ? 'scaleY(1.4)' : 'scaleY(1)',
                            }}
                          >
                            <div
                              className={classes.chapterSegmentFill}
                              style={{
                                transform: `scaleX(${fillPct / 100})`,
                                backgroundColor: fillColor,
                                transition: isScrubbing || playing ? 'none' : undefined,
                              }}
                            />
                          </div>
                        );
                      });
                    })()}
                  </div>
                  <Slider
                    className={classes.slider}
                    max={positions.length - 1}
                    step={1}
                    value={clampedIndex}
                    onMouseDown={() => setIsScrubbing(true)}
                    onTouchStart={() => setIsScrubbing(true)}
                    onChange={(_, value) => {
                      setIsScrubbing(true);
                      setIndex(value);
                    }}
                    onChangeCommitted={() => setIsScrubbing(false)}
                    sx={{
                      '& .MuiSlider-thumb': {
                        backgroundColor: activeParkedChapter ? tok.amber.fill : tok.accent.solid,
                        '@media (hover: hover) and (pointer: fine)': {
                          '&:hover': {
                            boxShadow: `0 0 0 5px ${tok.neutral.soft}`,
                          },
                        },
                        '&.Mui-focusVisible': {
                          boxShadow: `0 0 0 5px ${tok.neutral.soft}`,
                        },
                      },
                    }}
                  />
                </div>
              </div>

              {/* Row 4: Bottom Transport Row — Non-Tappable Counter Pill | M3 Stadium Pill Play | 1-Tap Cycle Speed */}
              <div className={classes.controlsRow}>
                <div className={classes.controlsLeftSlot}>
                  <span className={classes.counterPill} data-testid="replay-counter-pill">
                    {`${clampedIndex + 1}/${positions.length}`}
                  </span>
                </div>

                <div className={classes.transportGroup} data-testid="replay-transport-group">
                  <IconButton
                    className={classes.circleControlBtn}
                    data-testid="replay-seek-back-5s"
                    onClick={() => seekBy(-1)}
                    disabled={clampedIndex <= 0}
                    title="Rewind 5s"
                    aria-label="Rewind 5 seconds"
                  >
                    <Replay5RoundedIcon sx={{ fontSize: 20 }} />
                  </IconButton>
                  <IconButton
                    className={classes.circleControlBtn}
                    sx={{ ml: 0.25 }}
                    data-testid="replay-prev-chapter-btn"
                    onClick={stepPrevChapterOrPoint}
                    disabled={clampedIndex <= 0}
                    title="Previous chapter / point"
                    aria-label="Previous chapter or point"
                  >
                    <SkipPreviousRoundedIcon sx={{ fontSize: 20 }} />
                  </IconButton>
                  <IconButton
                    className={classes.playBtn}
                    data-testid="replay-play-btn"
                    onClick={togglePlay}
                    aria-pressed={playing}
                    title={playing ? 'Pause' : 'Play'}
                    aria-label={playing ? 'Pause replay' : 'Play replay'}
                  >
                    {playing ? (
                      <PauseRoundedIcon sx={{ fontSize: 24, color: tok.accent.onSolid }} />
                    ) : (
                      <PlayArrowRoundedIcon sx={{ fontSize: 24, color: tok.accent.onSolid }} />
                    )}
                  </IconButton>
                  <IconButton
                    className={classes.circleControlBtn}
                    data-testid="replay-next-chapter-btn"
                    onClick={stepNextChapterOrPoint}
                    disabled={atEnd}
                    title="Next chapter / point"
                    aria-label="Next chapter or point"
                  >
                    <SkipNextRoundedIcon sx={{ fontSize: 20 }} />
                  </IconButton>
                  <IconButton
                    className={classes.circleControlBtn}
                    sx={{ ml: 0.25 }}
                    data-testid="replay-seek-fwd-5s"
                    onClick={() => seekBy(1)}
                    disabled={atEnd}
                    title="Forward 5s"
                    aria-label="Forward 5 seconds"
                  >
                    <Forward5RoundedIcon sx={{ fontSize: 20 }} />
                  </IconButton>
                </div>

                <div className={classes.controlsRightSlot}>
                  <button
                    type="button"
                    data-testid="replay-speed-cycle"
                    className={classes.speedCycleBtn}
                    onClick={cycleSpeed}
                    title="Playback speed"
                    aria-label={`Playback speed ${speed}x. Tap to cycle playback speed`}
                  >
                    <span>{`${speed}x`}</span>
                  </button>
                </div>
              </div>
            </>
          )}
        </div>
      </div>
      <M3DatePickerModal
        open={dateModalOpen}
        value={from}
        maxDate={dayjs().format('YYYY-MM-DD')}
        onClose={() => setDateModalOpen(false)}
        onSelect={selectDateString}
      />
    </div>
  );
};

export default ReplayPage;
