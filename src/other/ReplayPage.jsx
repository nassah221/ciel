import { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { IconButton, Slider, Tooltip } from '@mui/material';
import { makeStyles } from 'tss-react/mui';
import TuneRoundedIcon from '@mui/icons-material/TuneRounded';
import DownloadRoundedIcon from '@mui/icons-material/DownloadRounded';
import PlayArrowRoundedIcon from '@mui/icons-material/PlayArrowRounded';
import PauseRoundedIcon from '@mui/icons-material/PauseRounded';
import SkipPreviousRoundedIcon from '@mui/icons-material/SkipPreviousRounded';
import SkipNextRoundedIcon from '@mui/icons-material/SkipNextRounded';
import Replay5RoundedIcon from '@mui/icons-material/Replay5Rounded';
import Forward5RoundedIcon from '@mui/icons-material/Forward5Rounded';
import ArrowBackRoundedIcon from '@mui/icons-material/ArrowBackRounded';
import FastForwardRoundedIcon from '@mui/icons-material/FastForwardRounded';
import LocalParkingRoundedIcon from '@mui/icons-material/LocalParkingRounded';
import KeyboardArrowDownRoundedIcon from '@mui/icons-material/KeyboardArrowDownRounded';
import NearMeRoundedIcon from '@mui/icons-material/NearMeRounded';
import InfoOutlinedIcon from '@mui/icons-material/InfoOutlined';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useSelector } from 'react-redux';
import dayjs from 'dayjs';
import MapView, { map } from '../map/core/MapView';
import { toMapCoordinates } from '../map/core/mapUtil';
import MapRoutePath from '../map/MapRoutePath';
import MapRoutePoints from '../map/MapRoutePoints';
import MapPositionMarkers from '../map/MapPositionMarkers';
import { speedFromKnots, speedUnitString } from '../common/util/converter';
import { useAttributePreference } from '../common/util/preferences';
import ReportFilter from '../reports/components/ReportFilter';
import { useTranslation } from '../common/components/LocalizationProvider';
import { useCatchCallback } from '../reactHelper';
import MapCamera from '../map/MapCamera';
import MapGeofence from '../map/MapGeofence';
import AddressValue from '../common/components/AddressValue';
import fetchOrThrow from '../common/util/fetchOrThrow';
import MapOverlay from '../map/overlay/MapOverlay';

const BASE_INTERVAL_MS = 500;
const SEEK_SECONDS = 5;
const MAX_SPEED = 64;
const SPEED_PRESETS = [1, 1.5, 2, 3, 4, 8, 16];
const PARKED_MIN_MS = 5 * 60 * 1000; // 5 minutes threshold for Parked chapters

const COMPASS_DIRS = [
  { dir: 'N', arrow: '↑' },
  { dir: 'NE', arrow: '↗' },
  { dir: 'E', arrow: '→' },
  { dir: 'SE', arrow: '↘' },
  { dir: 'S', arrow: '↓' },
  { dir: 'SW', arrow: '↙' },
  { dir: 'W', arrow: '←' },
  { dir: 'NW', arrow: '↖' },
];

const getCompassCardinal = (deg) => {
  if (deg == null || Number.isNaN(Number(deg))) return COMPASS_DIRS[0];
  const idx = Math.round((((Number(deg) % 360) + 360) % 360) / 45) % 8;
  return COMPASS_DIRS[idx];
};

const isPositionAtRest = (pos) => {
  if (!pos) return false;
  const speedKmh = (pos.speed || 0) * 1.852;
  return speedKmh < 1.5;
};

const formatDurationShort = (ms) => {
  const totalMin = Math.max(1, Math.round(ms / 60000));
  if (totalMin < 60) return `${totalMin}m`;
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  return m > 0 ? `${h}h ${m}m` : `${h}h`;
};

const buildReplayChapters = (positions) => {
  if (!Array.isArray(positions) || positions.length < 2) {
    return { chapters: [], parkedChapters: [], sliderMarks: [] };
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

  const markSet = new Set();
  const sliderMarks = [];
  parkedChapters.forEach((park) => {
    if (!markSet.has(park.startIdx)) {
      markSet.add(park.startIdx);
      sliderMarks.push({ value: park.startIdx });
    }
    if (!markSet.has(park.resumeIdx)) {
      markSet.add(park.resumeIdx);
      sliderMarks.push({ value: park.resumeIdx });
    }
  });

  return { chapters, parkedChapters, sliderMarks };
};

const useStyles = makeStyles()((theme) => {
  const isDark = theme.palette.mode === 'dark';
  const surfaceBg = isDark ? '#111722' : '#FFFFFF';
  const wellBg = isDark ? '#171F2E' : '#F3F6FA';
  const hairline = isDark ? 'rgba(148, 163, 184, 0.14)' : 'rgba(15, 23, 42, 0.08)';
  const accent = isDark ? '#38BDF8' : '#0284C7';
  const emerald = isDark ? '#34D399' : '#059669';
  const amber = isDark ? '#FBBF24' : '#D97706';
  const crimson = isDark ? '#FB7185' : '#E11D48';

  return {
    root: {
      height: '100%',
      position: 'relative',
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
        left: 0,
        right: 0,
        bottom: `${theme.dimensions.bottomBarHeight}px`,
        width: '100%',
      },
    },
    dockCard: {
      pointerEvents: 'auto',
      containerType: 'inline-size',
      backgroundColor: surfaceBg,
      /* Derived directly from SinotrackStatusCard horizontal/vertical padding relations */
      padding: '8px clamp(14px, 4.2cqi, 18px) clamp(12px, 3.8cqi, 16px)',
      boxSizing: 'border-box',
      display: 'flex',
      flexDirection: 'column',
      gap: 6,
      touchAction: 'manipulation',
      [theme.breakpoints.up('md')]: {
        borderRadius: 24,
        border: `1px solid ${hairline}`,
        boxShadow: isDark
          ? '0 22px 48px -12px rgba(0, 0, 0, 0.76), 0 4px 14px -2px rgba(0, 0, 0, 0.45)'
          : '0 20px 42px -12px rgba(15, 23, 42, 0.18), 0 4px 12px -2px rgba(15, 23, 42, 0.08)',
      },
      [theme.breakpoints.down('md')]: {
        borderTopLeftRadius: 24,
        borderTopRightRadius: 24,
        borderBottomLeftRadius: 0,
        borderBottomRightRadius: 0,
        borderTop: `1px solid ${
          isDark ? 'rgba(148, 163, 184, 0.2)' : 'rgba(15, 23, 42, 0.09)'
        }`,
        boxShadow: isDark
          ? '0 -10px 28px -6px rgba(0, 0, 0, 0.58)'
          : '0 -8px 24px -6px rgba(15, 23, 42, 0.14)',
      },
    },
    sheetHandleWrap: {
      display: 'flex',
      justifyContent: 'center',
      paddingTop: 2,
      paddingBottom: 4,
      cursor: 'pointer',
    },
    sheetHandle: {
      width: 36,
      height: 4,
      borderRadius: 999,
      backgroundColor: isDark ? 'rgba(148, 163, 184, 0.36)' : 'rgba(15, 23, 42, 0.2)',
    },
    headerRow: {
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 8,
      minWidth: 0,
      width: '100%',
      boxSizing: 'border-box',
    },
    headerLeft: {
      display: 'flex',
      alignItems: 'center',
      gap: 8,
      minWidth: 0,
      flex: 1,
    },
    iconBtnSmall: {
      width: 30,
      height: 30,
      padding: 0,
      flexShrink: 0,
      borderRadius: 999,
      color: theme.palette.text.secondary,
      backgroundColor: wellBg,
      border: `1px solid ${hairline}`,
      transition: 'transform 120ms ease, color 120ms ease',
      '&:hover': {
        color: theme.palette.text.primary,
        backgroundColor: wellBg,
      },
      '&:active': {
        transform: 'scale(0.93)',
      },
    },
    iconBtnActive: {
      color: accent,
      borderColor: isDark ? 'rgba(56, 189, 248, 0.4)' : 'rgba(2, 132, 199, 0.35)',
      backgroundColor: isDark ? 'rgba(56, 189, 248, 0.14)' : 'rgba(2, 132, 199, 0.1)',
    },
    deviceTitleBtn: {
      cursor: 'pointer',
      display: 'inline-flex',
      alignItems: 'center',
      padding: 0,
      border: 'none',
      background: 'transparent',
      fontFamily: '"Plus Jakarta Sans", "Inter", system-ui, sans-serif',
      fontWeight: 800,
      fontSize: 'clamp(0.92rem, 4.1cqi, 1.05rem)',
      letterSpacing: '-0.02em',
      color: theme.palette.text.primary,
      whiteSpace: 'nowrap',
      flexShrink: 0,
    },
    stateBadgeDriving: {
      display: 'inline-flex',
      alignItems: 'baseline',
      gap: 3,
      padding: '3px 9px',
      borderRadius: 999,
      backgroundColor: isDark ? 'rgba(52, 211, 153, 0.14)' : 'rgba(5, 150, 105, 0.1)',
      border: `1px solid ${isDark ? 'rgba(52, 211, 153, 0.32)' : 'rgba(5, 150, 105, 0.25)'}`,
      flexShrink: 0,
    },
    stateBadgeParked: {
      display: 'inline-flex',
      alignItems: 'center',
      gap: 4,
      padding: '3px 9px',
      borderRadius: 999,
      backgroundColor: isDark ? 'rgba(251, 191, 36, 0.14)' : 'rgba(217, 119, 6, 0.1)',
      border: `1px solid ${isDark ? 'rgba(251, 191, 36, 0.35)' : 'rgba(217, 119, 6, 0.28)'}`,
      color: amber,
      fontSize: '0.7rem',
      fontWeight: 700,
      fontVariantNumeric: 'tabular-nums',
      flexShrink: 0,
    },
    stateBadgeRest: {
      display: 'inline-flex',
      alignItems: 'center',
      gap: 4,
      padding: '3px 9px',
      borderRadius: 999,
      backgroundColor: wellBg,
      border: `1px solid ${hairline}`,
      color: accent,
      fontSize: '0.7rem',
      fontWeight: 700,
      fontVariantNumeric: 'tabular-nums',
      flexShrink: 0,
    },
    speedValue: {
      fontVariantNumeric: 'tabular-nums',
      fontWeight: 800,
      fontSize: '0.76rem',
      color: emerald,
    },
    speedUnit: {
      fontSize: '0.6rem',
      fontWeight: 600,
      color: emerald,
      opacity: 0.85,
    },
    headerRight: {
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'flex-end',
      gap: 6,
      flexShrink: 0,
    },
    timestampText: {
      fontVariantNumeric: 'tabular-nums',
      fontSize: '0.72rem',
      fontWeight: 600,
      color: theme.palette.text.secondary,
      whiteSpace: 'nowrap',
    },
    /* Smooth Integrated Advanced Info Popup Drawer (unfolds inside the dock — zero overlap!) */
    infoDrawer: {
      display: 'grid',
      transition: 'grid-template-rows 220ms cubic-bezier(0.22, 1, 0.36, 1), opacity 180ms ease',
    },
    infoDrawerInner: {
      overflow: 'hidden',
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
      gap: 7,
      minWidth: 0,
    },
    addressDot: {
      width: 6,
      height: 6,
      borderRadius: '50%',
      backgroundColor: accent,
      flexShrink: 0,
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
    miniLinkPill: {
      cursor: 'pointer',
      display: 'inline-flex',
      alignItems: 'center',
      gap: 3,
      height: 28,
      padding: '0 9px',
      borderRadius: 999,
      border: `1px solid ${hairline}`,
      backgroundColor: wellBg,
      color: theme.palette.text.secondary,
      textDecoration: 'none',
      fontFamily: 'inherit',
      fontSize: '0.68rem',
      fontWeight: 700,
      flexShrink: 0,
      transition: 'transform 120ms ease, color 120ms ease',
      '&:hover': {
        color: theme.palette.text.primary,
      },
      '&:active': {
        transform: 'scale(0.94)',
      },
    },
    instrumentWell: {
      borderRadius: 16,
      backgroundColor: wellBg,
      border: `1px solid ${hairline}`,
      overflow: 'hidden',
      display: 'grid',
      gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
    },
    instrumentCell: {
      padding: 'clamp(7px, 2.8cqi, 12px) clamp(9px, 3.2cqi, 14px)',
      minWidth: 0,
      display: 'flex',
      flexDirection: 'column',
      justifyContent: 'center',
      gap: 2,
      borderRight: `1px solid ${hairline}`,
      borderBottom: `1px solid ${hairline}`,
      '&:nth-of-type(2n)': {
        borderRight: 'none',
      },
      '&:nth-last-of-type(-n+2)': {
        borderBottom: 'none',
      },
    },
    cellLabel: {
      fontSize: 'clamp(0.6rem, 2.65cqi, 0.68rem)',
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
      fontSize: 'clamp(0.88rem, 3.9cqi, 1rem)',
      fontWeight: 800,
      color: theme.palette.text.primary,
      whiteSpace: 'nowrap',
      overflow: 'hidden',
      textOverflow: 'ellipsis',
    },
    cellBadge: {
      fontSize: 'clamp(0.58rem, 2.5cqi, 0.66rem)',
      fontWeight: 700,
      fontVariantNumeric: 'tabular-nums',
      padding: '2px 7px',
      borderRadius: 999,
      flexShrink: 0,
      backgroundColor: isDark ? 'rgba(148, 163, 184, 0.12)' : 'rgba(15, 23, 42, 0.06)',
      color: theme.palette.text.secondary,
    },
    cellBadgeEmerald: {
      backgroundColor: isDark ? 'rgba(52, 211, 153, 0.14)' : 'rgba(5, 150, 105, 0.1)',
      color: emerald,
    },
    cellBadgeCyan: {
      backgroundColor: isDark ? 'rgba(56, 189, 248, 0.14)' : 'rgba(2, 132, 199, 0.1)',
      color: accent,
    },
    cellBadgeCrimson: {
      backgroundColor: isDark ? 'rgba(251, 113, 133, 0.16)' : 'rgba(225, 29, 72, 0.1)',
      color: crimson,
    },
    /* Color-Coded Segmented Chapter Seekbar */
    seekSection: {
      display: 'flex',
      flexDirection: 'column',
      gap: 2,
      paddingTop: 2,
    },
    scrubberRow: {
      display: 'flex',
      alignItems: 'center',
      gap: 10,
      padding: '0 2px',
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
      height: 6,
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
      transition: 'opacity 150ms ease',
    },
    chapterBookmarkTick: {
      position: 'absolute',
      left: 0,
      top: -3,
      width: 2.5,
      height: 12,
      borderRadius: 999,
      backgroundColor: amber,
    },
    slider: {
      flex: 1,
      zIndex: 2,
      padding: '8px 0 !important',
      color: accent,
      '& .MuiSlider-rail': {
        height: 6,
        borderRadius: 999,
        opacity: 0,
      },
      '& .MuiSlider-track': {
        height: 6,
        borderRadius: 999,
        border: 'none',
        backgroundColor: accent,
        opacity: 0.9,
      },
      '& .MuiSlider-mark': {
        display: 'none',
      },
      '& .MuiSlider-thumb': {
        width: 14,
        height: 14,
        backgroundColor: accent,
        border: `2px solid ${surfaceBg}`,
        boxShadow: '0 2px 6px rgba(0,0,0,0.4)',
        '&:before': {
          boxShadow: 'none',
        },
        '&:hover, &.Mui-focusVisible': {
          boxShadow: `0 0 0 5px ${isDark ? 'rgba(56, 189, 248, 0.22)' : 'rgba(2, 132, 199, 0.16)'}`,
        },
      },
    },
    counterText: {
      fontVariantNumeric: 'tabular-nums',
      fontSize: '0.68rem',
      fontWeight: 700,
      color: theme.palette.text.secondary,
      flexShrink: 0,
      minWidth: 38,
      textAlign: 'right',
    },
    chapterMetaStrip: {
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 8,
      padding: '0 2px',
      minHeight: 16,
    },
    chapterCurrentInfo: {
      display: 'inline-flex',
      alignItems: 'center',
      gap: 5,
      fontSize: '0.68rem',
      fontWeight: 600,
      fontVariantNumeric: 'tabular-nums',
      color: theme.palette.text.secondary,
      minWidth: 0,
      overflow: 'hidden',
      textOverflow: 'ellipsis',
      whiteSpace: 'nowrap',
    },
    chapterDot: {
      width: 6,
      height: 6,
      borderRadius: '50%',
      flexShrink: 0,
    },
    chapterNextJumpBtn: {
      cursor: 'pointer',
      display: 'inline-flex',
      alignItems: 'center',
      gap: 4,
      padding: '1px 7px',
      borderRadius: 999,
      border: 'none',
      backgroundColor: isDark ? 'rgba(251, 191, 36, 0.12)' : 'rgba(217, 119, 6, 0.1)',
      color: amber,
      fontFamily: 'inherit',
      fontSize: '0.66rem',
      fontWeight: 700,
      fontVariantNumeric: 'tabular-nums',
      flexShrink: 0,
      transition: 'transform 120ms ease, background-color 120ms ease',
      '&:hover': {
        backgroundColor: isDark ? 'rgba(251, 191, 36, 0.2)' : 'rgba(217, 119, 6, 0.16)',
      },
      '&:active': {
        transform: 'scale(0.95)',
      },
    },
    /* Generous top & bottom breathing room around the player controls */
    controlsRow: {
      display: 'grid',
      gridTemplateColumns: '1fr auto 1fr',
      alignItems: 'center',
      gap: 8,
      paddingTop: 8,
      paddingBottom: 4,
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
    autoSkipChip: {
      cursor: 'pointer',
      display: 'inline-flex',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 4,
      height: 30,
      minWidth: 58,
      padding: '0 9px',
      borderRadius: 999,
      flexShrink: 0,
      border: `1px solid ${hairline}`,
      backgroundColor: wellBg,
      color: theme.palette.text.secondary,
      fontFamily: 'inherit',
      fontSize: '0.68rem',
      fontWeight: 700,
      transition: 'transform 120ms ease, border-color 120ms ease, color 120ms ease',
      '&:active': {
        transform: 'scale(0.94)',
      },
    },
    autoSkipChipActive: {
      borderColor: isDark ? 'rgba(52, 211, 153, 0.4)' : 'rgba(5, 150, 105, 0.35)',
      backgroundColor: isDark ? 'rgba(52, 211, 153, 0.13)' : 'rgba(5, 150, 105, 0.09)',
      color: emerald,
    },
    parkingSignGlyph: {
      display: 'inline-flex',
      alignItems: 'center',
      justifyContent: 'center',
      width: 14,
      height: 14,
      borderRadius: 3.5,
      border: `1.4px solid ${amber}`,
      backgroundColor: isDark ? 'rgba(251, 191, 36, 0.16)' : 'rgba(217, 119, 6, 0.12)',
      color: amber,
      fontSize: '0.56rem',
      fontWeight: 900,
      lineHeight: 1,
      flexShrink: 0,
    },
    transportGroup: {
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 7,
    },
    circleControlBtn: {
      width: 34,
      height: 34,
      padding: 0,
      borderRadius: 999,
      color: theme.palette.text.primary,
      backgroundColor: wellBg,
      border: `1px solid ${hairline}`,
      transition: 'transform 120ms ease, background-color 120ms ease',
      '&:hover': {
        backgroundColor: isDark ? 'rgba(148, 163, 184, 0.14)' : 'rgba(15, 23, 42, 0.06)',
      },
      '&:active': {
        transform: 'scale(0.93)',
      },
      '&.Mui-disabled': {
        opacity: 0.35,
      },
    },
    playBtn: {
      width: 40,
      height: 40,
      padding: 0,
      borderRadius: 999,
      backgroundColor: accent,
      color: isDark ? '#0B0F17' : '#FFFFFF',
      transition: 'transform 120ms ease, filter 120ms ease',
      '&:hover': {
        backgroundColor: accent,
        filter: 'brightness(1.08)',
      },
      '&:active': {
        transform: 'scale(0.93)',
      },
    },
    speedTriggerBtn: {
      cursor: 'pointer',
      display: 'inline-flex',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 2,
      height: 30,
      minWidth: 58,
      padding: '0 9px',
      borderRadius: 999,
      border: `1px solid ${isDark ? 'rgba(56, 189, 248, 0.4)' : 'rgba(2, 132, 199, 0.35)'}`,
      backgroundColor: isDark ? 'rgba(56, 189, 248, 0.14)' : 'rgba(2, 132, 199, 0.1)',
      color: accent,
      fontFamily: 'inherit',
      fontSize: '0.72rem',
      fontWeight: 800,
      fontVariantNumeric: 'tabular-nums',
      flexShrink: 0,
      transition: 'transform 120ms ease',
      '&:active': {
        transform: 'scale(0.94)',
      },
    },
    speedChip: {
      cursor: 'pointer',
      height: 28,
      padding: '0 8px',
      borderRadius: 999,
      border: `1px solid ${hairline}`,
      backgroundColor: 'transparent',
      color: theme.palette.text.secondary,
      fontFamily: 'inherit',
      fontSize: '0.68rem',
      fontWeight: 700,
      fontVariantNumeric: 'tabular-nums',
      transition: 'transform 120ms ease, background-color 120ms ease, color 120ms ease',
      '&:hover': {
        color: theme.palette.text.primary,
      },
      '&:active': {
        transform: 'scale(0.94)',
      },
    },
    speedChipActive: {
      backgroundColor: isDark ? 'rgba(56, 189, 248, 0.16)' : 'rgba(2, 132, 199, 0.12)',
      borderColor: isDark ? 'rgba(56, 189, 248, 0.45)' : 'rgba(2, 132, 199, 0.4)',
      color: accent,
    },
    customSpeedBox: {
      display: 'inline-flex',
      alignItems: 'center',
      height: 28,
      padding: '0 7px',
      borderRadius: 999,
      backgroundColor: wellBg,
      border: `1px solid ${hairline}`,
      gap: 1,
    },
    customSpeedInput: {
      width: 24,
      border: 'none',
      outline: 'none',
      background: 'transparent',
      padding: 0,
      fontFamily: 'inherit',
      fontSize: '0.68rem',
      fontWeight: 700,
      fontVariantNumeric: 'tabular-nums',
      textAlign: 'right',
      color: theme.palette.text.primary,
    },
    customSpeedSuffix: {
      fontSize: '0.64rem',
      fontWeight: 700,
      color: theme.palette.text.secondary,
    },
    speedExpandDrawer: {
      display: 'grid',
      transition: 'grid-template-rows 200ms cubic-bezier(0.22, 1, 0.36, 1), opacity 160ms ease',
    },
    speedExpandInner: {
      overflow: 'hidden',
      minHeight: 0,
    },
    speedDrawerRow: {
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 4,
      paddingTop: 6,
    },
    filterCollapse: {
      display: 'grid',
      transition: 'grid-template-rows 220ms cubic-bezier(0.22, 1, 0.36, 1), opacity 180ms ease',
    },
    filterInner: {
      overflow: 'hidden',
      minHeight: 0,
    },
  };
});

const ReplayPage = () => {
  const t = useTranslation();
  const { classes, cx, theme } = useStyles();
  const isDark = theme.palette.mode === 'dark';
  const navigate = useNavigate();
  const timerRef = useRef();

  const [searchParams, setSearchParams] = useSearchParams();

  const defaultDeviceId = useSelector((state) => state.devices.selectedId);

  const [positions, setPositions] = useState([]);
  const [index, setIndex] = useState(0);
  const [selectedDeviceId, setSelectedDeviceId] = useState(
    Number(searchParams.get('deviceId')) || defaultDeviceId,
  );
  // Default mode: minimal replay dock (showCard = false). Advanced info popup unfolds on demand.
  const [showCard, setShowCard] = useState(false);
  const from = searchParams.get('from');
  const to = searchParams.get('to');
  const [playing, setPlaying] = useState(false);
  const [loading, setLoading] = useState(false);
  const [filterOpen, setFilterOpen] = useState(false);
  const [speed, setSpeed] = useState(1);
  const [customSpeed, setCustomSpeed] = useState('1');
  const [speedDrawerOpen, setSpeedDrawerOpen] = useState(false);
  const [skipParked, setSkipParked] = useState(true);

  const speedUnit = useAttributePreference('speedUnit');

  const loaded = Boolean(from && to && !loading && positions.length);

  // Auto-populate Today's range if user navigated to /replay?deviceId=X without from/to
  useEffect(() => {
    if (!from && !to && (searchParams.get('deviceId') || defaultDeviceId)) {
      const devId = searchParams.get('deviceId') || defaultDeviceId;
      const next = new URLSearchParams(searchParams);
      next.set('deviceId', String(devId));
      next.set('from', dayjs().startOf('day').toISOString());
      next.set('to', dayjs().endOf('day').toISOString());
      setSearchParams(next, { replace: true });
    }
  }, [from, to, searchParams, defaultDeviceId, setSearchParams]);

  const deviceName = useSelector((state) => {
    if (selectedDeviceId) {
      const device = state.devices.items[selectedDeviceId];
      if (device) {
        return device.name;
      }
    }
    return null;
  });

  const { chapters, parkedChapters } = useMemo(
    () => buildReplayChapters(positions),
    [positions],
  );

  useEffect(() => {
    if (!from && !to) {
      setPositions([]);
    }
  }, [from, to]);

  useEffect(() => {
    if (playing && positions.length > 0) {
      const interval = Math.max(40, Math.round(BASE_INTERVAL_MS / speed));
      const stepPerTick = Math.max(1, Math.round(speed / 10));
      timerRef.current = setInterval(() => {
        setIndex((prev) => {
          if (skipParked && parkedChapters.length > 0) {
            const park = parkedChapters.find((c) => prev >= c.startIdx && prev < c.endIdx);
            if (park) {
              if (prev === park.startIdx && park.endIdx - park.startIdx > 1) {
                return park.endIdx;
              }
              return park.resumeIdx;
            }
          }
          return Math.min(prev + stepPerTick, positions.length - 1);
        });
      }, interval);
    } else {
      clearInterval(timerRef.current);
    }

    return () => clearInterval(timerRef.current);
  }, [playing, speed, positions, skipParked, parkedChapters]);

  useEffect(() => {
    if (index >= positions.length - 1) {
      clearInterval(timerRef.current);
      setPlaying(false);
    }
  }, [index, positions]);

  const onPointClick = useCallback((_, newIndex) => {
    setIndex(newIndex);
  }, []);

  const onMarkerClick = useCallback((positionId) => {
    if (positionId) {
      setShowCard((prev) => !prev);
    }
  }, []);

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
      showCard ? 230 : 0,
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

  const currentChapter = activeChapterIdx >= 0 ? chapters[activeChapterIdx] : null;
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
    ? speedFromKnots(currentPosition.speed || 0, speedUnit).toFixed(1)
    : '0.0';
  const speedUnitStr = speedUnitString(speedUnit, t);
  const compass = getCompassCardinal(currentPosition?.course);
  const rawPower =
    currentPosition?.attributes?.power ??
    (currentPosition?.attributes?.io7 != null
      ? Number(currentPosition.attributes.io7) / 10
      : null);
  const voltage = rawPower != null && Number.isFinite(Number(rawPower)) ? Number(rawPower) : null;
  const ignition = Boolean(currentPosition?.attributes?.ignition);
  const rawStatus = currentPosition?.attributes?.status;
  const isFuelCut =
    rawStatus != null &&
    !Number.isNaN(Number(rawStatus)) &&
    (Number(rawStatus) & 0x08000000) === 0;
  const satCount = currentPosition?.attributes?.sat ?? currentPosition?.attributes?.io5 ?? null;

  const seekBy = useCallback(
    (direction) => {
      setIndex((prev) => {
        if (direction > 0 && skipParked) {
          const park = parkedChapters.find((c) => prev >= c.startIdx && prev < c.resumeIdx);
          if (park) {
            return park.resumeIdx;
          }
        }
        const target = prev + direction * seekFrames;
        return Math.min(Math.max(target, 0), positions.length - 1);
      });
    },
    [seekFrames, positions.length, skipParked, parkedChapters],
  );

  const togglePlay = useCallback(() => {
    if (!playing && index >= positions.length - 1) {
      setIndex(0);
      setPlaying(true);
    } else {
      setPlaying((prev) => !prev);
    }
  }, [playing, index, positions.length]);

  const applySpeed = useCallback((value) => {
    setCustomSpeed(value);
    const parsed = parseFloat(value);
    if (Number.isFinite(parsed) && parsed > 0) {
      setSpeed(Math.min(parsed, MAX_SPEED));
    }
  }, []);

  const selectSpeed = useCallback((value) => {
    setSpeed(value);
    setCustomSpeed(String(value));
  }, []);

  useEffect(() => {
    if (!loaded) {
      return undefined;
    }
    const onKeyDown = (event) => {
      const target = event.target;
      if (
        target?.tagName === 'INPUT' ||
        target?.tagName === 'TEXTAREA' ||
        target?.isContentEditable
      ) {
        return;
      }
      if (event.code === 'ArrowLeft') {
        event.preventDefault();
        seekBy(-1);
      } else if (event.code === 'ArrowRight') {
        event.preventDefault();
        seekBy(1);
      } else if (event.code === 'Space') {
        event.preventDefault();
        togglePlay();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [loaded, seekBy, togglePlay]);

  const onShow = useCatchCallback(
    async ({ deviceIds, from: queryFrom, to: queryTo }) => {
      const deviceId = deviceIds.find(() => true) || selectedDeviceId || defaultDeviceId;
      if (!deviceId) return;
      setLoading(true);
      setSelectedDeviceId(deviceId);
      const query = new URLSearchParams({ deviceId, from: queryFrom, to: queryTo });
      try {
        const response = await fetchOrThrow(`/api/positions?${query.toString()}`);
        setIndex(0);
        const data = await response.json();
        setPositions(data);
        if (!data.length) {
          setFilterOpen(true);
          throw Error(t('sharedNoData'));
        }
        setFilterOpen(false);
      } finally {
        setLoading(false);
      }
    },
    [t, selectedDeviceId, defaultDeviceId],
  );

  const handleDownload = () => {
    const query = new URLSearchParams({ deviceId: selectedDeviceId, from, to });
    window.location.assign(`/api/positions/kml?${query.toString()}`);
  };

  // Whole-dock vertical swipe to expand/collapse Advanced Info Popup
  const dragRef = useRef({ active: false, startY: 0 });
  const onPointerDown = (e) => {
    if (e.target.closest('button, input, a, .MuiSlider-root')) return;
    const y = e.touches ? e.touches[0].clientY : e.clientY;
    dragRef.current = { active: true, startY: y };
  };
  const onPointerUp = (e) => {
    if (!dragRef.current.active) return;
    dragRef.current.active = false;
    const y = e.changedTouches ? e.changedTouches[0].clientY : e.clientY;
    const dy = y - dragRef.current.startY;
    if (dy < -18) setShowCard(true);
    else if (dy > 18) setShowCard(false);
  };

  return (
    <div className={classes.root}>
      <MapView>
        <MapOverlay />
        <MapGeofence />
        <MapRoutePath positions={positions} />
        <MapRoutePoints positions={positions} onClick={onPointClick} />
        {clampedIndex < positions.length && (
          <MapPositionMarkers
            positions={[positions[clampedIndex]]}
            onMarkerClick={onMarkerClick}
          />
        )}
        <MapCamera positions={positions} />
      </MapView>

      <div className={classes.bottomDockWrap}>
        <div
          className={classes.dockCard}
          data-testid="replay-controls"
          onTouchStart={onPointerDown}
          onTouchEnd={onPointerUp}
          onMouseDown={onPointerDown}
          onMouseUp={onPointerUp}
        >
          {loaded && !filterOpen && (
            <div
              className={classes.sheetHandleWrap}
              onClick={() => setShowCard((s) => !s)}
              title="Tap or drag to toggle advanced info popup"
            >
              <div className={classes.sheetHandle} />
            </div>
          )}

          {/* Row 1: Header (No caret; speed/parked badge shown ONLY in collapsed mode) */}
          <div className={classes.headerRow}>
            <div className={classes.headerLeft}>
              <IconButton
                className={classes.iconBtnSmall}
                onClick={() => navigate(-1)}
                size="small"
              >
                <ArrowBackRoundedIcon sx={{ fontSize: 15 }} />
              </IconButton>
              <button
                type="button"
                data-testid="replay-info-toggle"
                className={classes.deviceTitleBtn}
                onClick={() => loaded && setShowCard((s) => !s)}
                title="Toggle advanced telemetry popup"
              >
                <span>{deviceName || t('reportReplay')}</span>
              </button>
              {loaded && currentPosition && !showCard && (
                <>
                  {activeParkedChapter ? (
                    <span className={classes.stateBadgeParked} data-testid="replay-parked-badge">
                      <LocalParkingRoundedIcon sx={{ fontSize: 11 }} />
                      <span>{`Parked · ${formatDurationShort(activeParkedChapter.durationMs)}`}</span>
                    </span>
                  ) : isCurrentlyAtRest ? (
                    <span className={classes.stateBadgeRest} data-testid="replay-parked-badge">
                      <LocalParkingRoundedIcon sx={{ fontSize: 11 }} />
                      <span>Parked</span>
                    </span>
                  ) : (
                    <span className={classes.stateBadgeDriving} data-testid="replay-speed-badge">
                      <span className={classes.speedValue}>{speedNumeric}</span>
                      <span className={classes.speedUnit}>{speedUnitStr}</span>
                    </span>
                  )}
                </>
              )}
            </div>

            <div className={classes.headerRight}>
              {loaded && currentPosition && !showCard && (
                <span className={classes.timestampText}>
                  {dayjs(currentPosition.fixTime).format('h:mm:ss A')}
                </span>
              )}
              {loaded && currentPosition && showCard && (
                <>
                  <button
                    type="button"
                    className={classes.miniLinkPill}
                    onClick={() => navigate(`/position/${currentPosition.id}`)}
                  >
                    <InfoOutlinedIcon sx={{ fontSize: 12 }} />
                    <span>Details</span>
                  </button>
                  <a
                    className={classes.miniLinkPill}
                    target="_blank"
                    rel="noreferrer"
                    href={`https://www.google.com/maps/dir/?api=1&destination=${currentPosition.latitude}%2C${currentPosition.longitude}`}
                  >
                    <NearMeRoundedIcon sx={{ fontSize: 12 }} />
                    <span>Maps</span>
                  </a>
                </>
              )}
              {loaded && (
                <Tooltip title="Download KML">
                  <IconButton
                    className={classes.iconBtnSmall}
                    onClick={handleDownload}
                    size="small"
                  >
                    <DownloadRoundedIcon sx={{ fontSize: 15 }} />
                  </IconButton>
                </Tooltip>
              )}
              <Tooltip title="Filter Range">
                <IconButton
                  className={cx(classes.iconBtnSmall, filterOpen && classes.iconBtnActive)}
                  onClick={() => setFilterOpen((open) => !open)}
                  size="small"
                >
                  <TuneRoundedIcon sx={{ fontSize: 15 }} />
                </IconButton>
              </Tooltip>
            </div>
          </div>

          {loaded && !filterOpen && (
            <>
              {/* Integrated Non-Overlapping Advanced Info Popup */}
              <div
                className={classes.infoDrawer}
                data-testid="replay-info-drawer"
                style={{
                  gridTemplateRows: showCard ? '1fr' : '0fr',
                  opacity: showCard ? 1 : 0,
                }}
              >
                <div className={classes.infoDrawerInner}>
                  {currentPosition && (
                    <div className={classes.infoDrawerContent}>
                      <div className={classes.addressLine}>
                        <span className={classes.addressDot} />
                        <div className={classes.addressText}>
                          <AddressValue
                            latitude={currentPosition.latitude}
                            longitude={currentPosition.longitude}
                            originalAddress={currentPosition.address}
                          />
                        </div>
                      </div>

                      <div className={classes.instrumentWell} data-testid="replay-instrument-well">
                        <div className={classes.instrumentCell}>
                          <div className={classes.cellLabel}>Speed & Heading</div>
                          <div className={classes.cellValueRow}>
                            <span className={classes.cellPrimary}>
                              {`${speedNumeric} ${speedUnitStr}`}
                            </span>
                            <span className={classes.cellBadge}>
                              {isCurrentlyAtRest
                                ? 'Stationary'
                                : `${compass.arrow} ${compass.dir}`}
                            </span>
                          </div>
                        </div>

                        <div className={classes.instrumentCell}>
                          <div className={classes.cellLabel}>Car Battery</div>
                          <div className={classes.cellValueRow}>
                            <span className={classes.cellPrimary}>
                              {voltage != null ? `${voltage.toFixed(1)} V` : '—'}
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
                          <div className={classes.cellLabel}>Ignition & Relay</div>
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
                          <div className={classes.cellLabel}>Timestamp & Link</div>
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

              {/* Row 2: Color-Coded Segmented Chapter Seekbar + Inline Chapter Context */}
              <div className={classes.seekSection}>
                <div className={classes.scrubberRow}>
                  <div className={classes.segmentedTrackWrap} data-testid="replay-segmented-seekbar">
                    <div className={classes.chapterSegmentsBar}>
                      {(chapters.length > 0
                        ? chapters
                        : [{ type: 'drive', startIdx: 0, endIdx: Math.max(1, positions.length - 1) }]
                      ).map((ch) => {
                        const span = Math.max(1, ch.endIdx - ch.startIdx + 1);
                        const isParked = ch.type === 'parked';
                        return (
                          <div
                            key={`${ch.type}-${ch.startIdx}`}
                            className={classes.chapterSegment}
                            style={{
                              flexGrow: span,
                              backgroundColor: isParked
                                ? isDark
                                  ? 'rgba(251, 191, 36, 0.78)'
                                  : 'rgba(217, 119, 6, 0.72)'
                                : isDark
                                  ? 'rgba(56, 189, 248, 0.28)'
                                  : 'rgba(2, 132, 199, 0.22)',
                            }}
                          >
                            {isParked && <span className={classes.chapterBookmarkTick} />}
                          </div>
                        );
                      })}
                    </div>
                    <Slider
                      className={classes.slider}
                      max={positions.length - 1}
                      step={1}
                      value={clampedIndex}
                      onChange={(_, value) => setIndex(value)}
                    />
                  </div>
                  <span className={classes.counterText}>
                    {`${clampedIndex + 1}/${positions.length}`}
                  </span>
                </div>

                {chapters.length > 1 && currentChapter && (
                  <div className={classes.chapterMetaStrip} data-testid="replay-chapter-meta">
                    <span className={classes.chapterCurrentInfo}>
                      <span
                        className={classes.chapterDot}
                        style={{
                          backgroundColor:
                            currentChapter.type === 'parked' ? '#FBBF24' : '#38BDF8',
                        }}
                      />
                      <span>
                        {currentChapter.type === 'parked'
                          ? `Parked ${formatDurationShort(currentChapter.durationMs)} (${dayjs(
                              currentChapter.startTime,
                            ).format('h:mm A')} – ${dayjs(currentChapter.endTime).format(
                              'h:mm A',
                            )})`
                          : `Drive · ${dayjs(currentChapter.startTime).format('h:mm A')}`}
                      </span>
                    </span>

                    {nextChapter && (
                      <button
                        type="button"
                        data-testid="replay-next-chapter"
                        className={classes.chapterNextJumpBtn}
                        onClick={() => setIndex(nextChapter.startIdx)}
                      >
                        <span>
                          {nextChapter.type === 'parked'
                            ? `Next: Parked ${formatDurationShort(nextChapter.durationMs)}`
                            : `Next: Drive ${dayjs(nextChapter.startTime).format('h:mm A')}`}
                        </span>
                        <FastForwardRoundedIcon sx={{ fontSize: 11 }} />
                      </button>
                    )}
                  </div>
                )}
              </div>

              {/* Row 3: Balanced Bottom Transport Row (Left: Skip Park | Center: Uniform Circular Controls | Right: Speed) */}
              <div className={classes.controlsRow}>
                <div className={classes.controlsLeftSlot}>
                  <button
                    type="button"
                    data-testid="replay-autoskip-toggle"
                    className={cx(
                      classes.autoSkipChip,
                      skipParked && classes.autoSkipChipActive,
                    )}
                    onClick={() => setSkipParked((s) => !s)}
                    title="Automatically fast-forward parked stretches longer than 5 minutes"
                  >
                    <span>Skip</span>
                    <span className={classes.parkingSignGlyph} aria-hidden="true">
                      P
                    </span>
                  </button>
                </div>

                <div className={classes.transportGroup} data-testid="replay-transport-group">
                  <IconButton
                    className={classes.circleControlBtn}
                    data-testid="replay-seek-back-5s"
                    onClick={() => seekBy(-1)}
                    disabled={clampedIndex <= 0}
                    title="Rewind 5s"
                  >
                    <Replay5RoundedIcon sx={{ fontSize: 18 }} />
                  </IconButton>
                  <IconButton
                    className={classes.circleControlBtn}
                    data-testid="replay-prev-chapter-btn"
                    onClick={stepPrevChapterOrPoint}
                    disabled={clampedIndex <= 0}
                    title="Previous chapter / point"
                  >
                    <SkipPreviousRoundedIcon sx={{ fontSize: 18 }} />
                  </IconButton>
                  <IconButton
                    className={classes.playBtn}
                    data-testid="replay-play-btn"
                    onClick={togglePlay}
                    title={playing ? 'Pause' : 'Play'}
                  >
                    {playing ? (
                      <PauseRoundedIcon sx={{ fontSize: 22 }} />
                    ) : (
                      <PlayArrowRoundedIcon sx={{ fontSize: 22 }} />
                    )}
                  </IconButton>
                  <IconButton
                    className={classes.circleControlBtn}
                    data-testid="replay-next-chapter-btn"
                    onClick={stepNextChapterOrPoint}
                    disabled={atEnd}
                    title="Next chapter / point"
                  >
                    <SkipNextRoundedIcon sx={{ fontSize: 18 }} />
                  </IconButton>
                  <IconButton
                    className={classes.circleControlBtn}
                    data-testid="replay-seek-fwd-5s"
                    onClick={() => seekBy(1)}
                    disabled={atEnd}
                    title="Forward 5s"
                  >
                    <Forward5RoundedIcon sx={{ fontSize: 18 }} />
                  </IconButton>
                </div>

                <div className={classes.controlsRightSlot}>
                  <button
                    type="button"
                    data-testid="replay-speed-trigger"
                    className={classes.speedTriggerBtn}
                    onClick={() => setSpeedDrawerOpen((o) => !o)}
                  >
                    <span>{`${speed}x`}</span>
                    <KeyboardArrowDownRoundedIcon
                      sx={{
                        fontSize: 14,
                        transition: 'transform 180ms ease',
                        transform: speedDrawerOpen ? 'rotate(180deg)' : 'rotate(0deg)',
                      }}
                    />
                  </button>
                </div>
              </div>

              {/* Smoothly Expandable Speed Presets (1x, 1.5x, 2x, 3x, 4x, 8x, 16x) + Custom Nx Input */}
              <div
                className={classes.speedExpandDrawer}
                data-testid="replay-speed-selector"
                style={{
                  gridTemplateRows: speedDrawerOpen ? '1fr' : '0fr',
                  opacity: speedDrawerOpen ? 1 : 0,
                }}
              >
                <div className={classes.speedExpandInner}>
                  <div className={classes.speedDrawerRow}>
                    {SPEED_PRESETS.map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        className={cx(
                          classes.speedChip,
                          speed === preset && classes.speedChipActive,
                        )}
                        onClick={() => selectSpeed(preset)}
                      >
                        {`${preset}x`}
                      </button>
                    ))}
                    <label className={classes.customSpeedBox}>
                      <input
                        className={classes.customSpeedInput}
                        type="text"
                        inputMode="decimal"
                        aria-label="Custom playback speed"
                        value={customSpeed}
                        onChange={(event) => applySpeed(event.target.value)}
                        onBlur={() => setCustomSpeed(String(speed))}
                      />
                      <span className={classes.customSpeedSuffix}>x</span>
                    </label>
                  </div>
                </div>
              </div>
            </>
          )}

          {/* Expandable Filter Panel when !loaded or filterOpen */}
          <div
            className={classes.filterCollapse}
            style={{
              gridTemplateRows: !loaded || filterOpen ? '1fr' : '0fr',
              opacity: !loaded || filterOpen ? 1 : 0,
            }}
          >
            <div className={classes.filterInner}>
              <div style={{ paddingTop: 6 }}>
                <ReportFilter onShow={onShow} deviceType="single" loading={loading} />
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default ReplayPage;
