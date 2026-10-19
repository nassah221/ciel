import { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { IconButton, Slider, Typography, Tooltip } from '@mui/material';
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
import DirectionsCarRoundedIcon from '@mui/icons-material/DirectionsCarRounded';
import KeyboardArrowDownRoundedIcon from '@mui/icons-material/KeyboardArrowDownRounded';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useSelector } from 'react-redux';
import dayjs from 'dayjs';
import MapView from '../map/core/MapView';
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
import StatusCard from '../common/components/StatusCard';
import MapScale from '../map/MapScale';
import fetchOrThrow from '../common/util/fetchOrThrow';
import MapOverlay from '../map/overlay/MapOverlay';

const BASE_INTERVAL_MS = 500;
const SEEK_SECONDS = 5;
const MAX_SPEED = 64;
const SPEED_PRESETS = [1, 1.5, 2, 3, 4, 8, 16];
const PARKED_MIN_MS = 5 * 60 * 1000; // 5 minutes threshold for Parked chapters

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
  const surfaceBg = isDark ? 'rgba(17, 23, 34, 0.96)' : 'rgba(255, 255, 255, 0.96)';
  const wellBg = isDark ? '#171F2E' : '#F3F6FA';
  const hairline = isDark ? 'rgba(148, 163, 184, 0.14)' : 'rgba(15, 23, 42, 0.08)';
  const accent = isDark ? '#38BDF8' : '#0284C7';
  const emerald = isDark ? '#34D399' : '#059669';
  const amber = isDark ? '#FBBF24' : '#D97706';

  return {
    root: {
      height: '100%',
      position: 'relative',
    },
    bottomDockWrap: {
      position: 'fixed',
      zIndex: 4,
      left: '50%',
      transform: 'translateX(-50%)',
      bottom: `calc(56px + env(safe-area-inset-bottom, 0px))`,
      width: '100%',
      maxWidth: 460,
      padding: '0 8px 8px',
      boxSizing: 'border-box',
      pointerEvents: 'none',
      [theme.breakpoints.down('sm')]: {
        maxWidth: '100%',
        padding: 0,
      },
    },
    dockCard: {
      pointerEvents: 'auto',
      backgroundColor: surfaceBg,
      backdropFilter: 'blur(16px)',
      borderRadius: 22,
      border: `1px solid ${hairline}`,
      boxShadow: isDark
        ? '0 -8px 32px rgba(2, 6, 23, 0.65)'
        : '0 -8px 28px rgba(15, 23, 42, 0.12)',
      padding: '10px 14px 12px',
      display: 'flex',
      flexDirection: 'column',
      gap: 6,
      [theme.breakpoints.down('sm')]: {
        borderRadius: '22px 22px 0 0',
        borderBottom: 'none',
      },
    },
    headerRow: {
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 6,
      minWidth: 0,
    },
    headerLeft: {
      display: 'flex',
      alignItems: 'center',
      gap: 6,
      minWidth: 0,
      flex: 1,
    },
    iconBtnSmall: {
      width: 28,
      height: 28,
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
    deviceName: {
      fontWeight: 700,
      fontSize: '0.86rem',
      letterSpacing: '-0.01em',
      color: theme.palette.text.primary,
      whiteSpace: 'nowrap',
      flexShrink: 0,
    },
    stateBadgeDriving: {
      display: 'inline-flex',
      alignItems: 'baseline',
      gap: 3,
      padding: '2px 8px',
      borderRadius: 999,
      backgroundColor: isDark ? 'rgba(52, 211, 153, 0.14)' : 'rgba(5, 150, 105, 0.1)',
      border: `1px solid ${isDark ? 'rgba(52, 211, 153, 0.32)' : 'rgba(5, 150, 105, 0.25)'}`,
      flexShrink: 0,
    },
    stateBadgeParked: {
      display: 'inline-flex',
      alignItems: 'center',
      gap: 4,
      padding: '2px 8px',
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
      padding: '2px 8px',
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
      fontSize: '0.78rem',
      color: emerald,
    },
    speedUnit: {
      fontSize: '0.62rem',
      fontWeight: 600,
      color: emerald,
      opacity: 0.85,
    },
    headerRight: {
      display: 'flex',
      alignItems: 'center',
      gap: 5,
      flexShrink: 0,
    },
    timestampText: {
      fontVariantNumeric: 'tabular-nums',
      fontSize: '0.72rem',
      fontWeight: 600,
      color: theme.palette.text.secondary,
      whiteSpace: 'nowrap',
    },
    parkedWindowBanner: {
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 8,
      padding: '4px 10px',
      borderRadius: 10,
      backgroundColor: isDark ? 'rgba(251, 191, 36, 0.1)' : 'rgba(217, 119, 6, 0.08)',
      border: `1px solid ${isDark ? 'rgba(251, 191, 36, 0.28)' : 'rgba(217, 119, 6, 0.22)'}`,
    },
    parkedWindowText: {
      fontSize: '0.7rem',
      fontWeight: 600,
      fontVariantNumeric: 'tabular-nums',
      color: amber,
      minWidth: 0,
      overflow: 'hidden',
      textOverflow: 'ellipsis',
      whiteSpace: 'nowrap',
    },
    skipNowBtn: {
      cursor: 'pointer',
      display: 'inline-flex',
      alignItems: 'center',
      gap: 3,
      padding: '2px 8px',
      borderRadius: 999,
      border: 'none',
      backgroundColor: amber,
      color: '#0B0F17',
      fontFamily: 'inherit',
      fontSize: '0.68rem',
      fontWeight: 800,
      flexShrink: 0,
      transition: 'transform 120ms ease',
      '&:active': {
        transform: 'scale(0.94)',
      },
    },
    scrubberRow: {
      display: 'flex',
      alignItems: 'center',
      gap: 10,
      padding: '0 2px',
    },
    slider: {
      flex: 1,
      padding: '6px 0 !important',
      color: accent,
      '& .MuiSlider-rail': {
        height: 4,
        borderRadius: 999,
        opacity: 1,
        backgroundColor: isDark ? 'rgba(148, 163, 184, 0.2)' : 'rgba(15, 23, 42, 0.12)',
      },
      '& .MuiSlider-track': {
        height: 4,
        borderRadius: 999,
        border: 'none',
      },
      '& .MuiSlider-mark': {
        width: 6,
        height: 6,
        borderRadius: 999,
        backgroundColor: amber,
        opacity: 0.95,
        transform: 'translate(-3px, -50%)',
      },
      '& .MuiSlider-markActive': {
        backgroundColor: amber,
        opacity: 1,
      },
      '& .MuiSlider-thumb': {
        width: 14,
        height: 14,
        boxShadow: '0 2px 6px rgba(0,0,0,0.35)',
        '&:before': {
          boxShadow: 'none',
        },
        '&:hover, &.Mui-focusVisible': {
          boxShadow: `0 0 0 5px ${isDark ? 'rgba(56, 189, 248, 0.2)' : 'rgba(2, 132, 199, 0.16)'}`,
        },
      },
    },
    counterText: {
      fontVariantNumeric: 'tabular-nums',
      fontSize: '0.68rem',
      fontWeight: 700,
      color: theme.palette.text.secondary,
      flexShrink: 0,
      minWidth: 42,
      textAlign: 'right',
    },
    chapterRow: {
      display: 'flex',
      alignItems: 'center',
      gap: 5,
      overflowX: 'auto',
      overflowY: 'hidden',
      touchAction: 'pan-x',
      overscrollBehaviorX: 'contain',
      scrollbarWidth: 'none',
      '&::-webkit-scrollbar': {
        display: 'none',
      },
    },
    chapterChip: {
      cursor: 'pointer',
      display: 'inline-flex',
      alignItems: 'center',
      gap: 4,
      height: 24,
      padding: '0 8px',
      borderRadius: 999,
      flexShrink: 0,
      border: `1px solid ${hairline}`,
      backgroundColor: wellBg,
      color: theme.palette.text.secondary,
      fontFamily: 'inherit',
      fontSize: '0.66rem',
      fontWeight: 700,
      fontVariantNumeric: 'tabular-nums',
      transition: 'transform 120ms ease, border-color 120ms ease, color 120ms ease',
      '&:active': {
        transform: 'scale(0.94)',
      },
    },
    chapterChipParked: {
      color: amber,
      borderColor: isDark ? 'rgba(251, 191, 36, 0.28)' : 'rgba(217, 119, 6, 0.24)',
      backgroundColor: isDark ? 'rgba(251, 191, 36, 0.08)' : 'rgba(217, 119, 6, 0.06)',
    },
    chapterChipActive: {
      borderColor: accent,
      color: accent,
      backgroundColor: isDark ? 'rgba(56, 189, 248, 0.14)' : 'rgba(2, 132, 199, 0.1)',
    },
    autoSkipChip: {
      cursor: 'pointer',
      display: 'inline-flex',
      alignItems: 'center',
      gap: 3,
      height: 24,
      padding: '0 8px',
      borderRadius: 999,
      flexShrink: 0,
      border: `1px solid ${hairline}`,
      backgroundColor: 'transparent',
      color: theme.palette.text.secondary,
      fontFamily: 'inherit',
      fontSize: '0.65rem',
      fontWeight: 700,
      transition: 'transform 120ms ease',
      '&:active': {
        transform: 'scale(0.94)',
      },
    },
    autoSkipChipActive: {
      borderColor: isDark ? 'rgba(52, 211, 153, 0.4)' : 'rgba(5, 150, 105, 0.35)',
      backgroundColor: isDark ? 'rgba(52, 211, 153, 0.12)' : 'rgba(5, 150, 105, 0.08)',
      color: emerald,
    },
    controlsRow: {
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 8,
    },
    transportGroup: {
      display: 'flex',
      alignItems: 'center',
      gap: 4,
    },
    seekBtn: {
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
    stepBtn: {
      width: 30,
      height: 30,
      padding: 0,
      borderRadius: 999,
      color: theme.palette.text.secondary,
      transition: 'transform 120ms ease, color 120ms ease',
      '&:hover': {
        color: theme.palette.text.primary,
      },
      '&:active': {
        transform: 'scale(0.93)',
      },
      '&.Mui-disabled': {
        opacity: 0.3,
      },
    },
    playBtn: {
      width: 42,
      height: 34,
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
      gap: 3,
      height: 32,
      padding: '0 10px',
      borderRadius: 999,
      border: `1px solid ${isDark ? 'rgba(56, 189, 248, 0.4)' : 'rgba(2, 132, 199, 0.35)'}`,
      backgroundColor: isDark ? 'rgba(56, 189, 248, 0.14)' : 'rgba(2, 132, 199, 0.1)',
      color: accent,
      fontFamily: 'inherit',
      fontSize: '0.74rem',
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
      paddingTop: 4,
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
  const { classes, cx } = useStyles();
  const navigate = useNavigate();
  const timerRef = useRef();

  const [searchParams, setSearchParams] = useSearchParams();

  const defaultDeviceId = useSelector((state) => state.devices.selectedId);

  const [positions, setPositions] = useState([]);
  const [index, setIndex] = useState(0);
  const [selectedDeviceId, setSelectedDeviceId] = useState(
    Number(searchParams.get('deviceId')) || defaultDeviceId,
  );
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

  const { chapters, parkedChapters, sliderMarks } = useMemo(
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
              // Show the start of the parked chapter for 1 tick, then jump straight to resumeIdx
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
    setShowCard(!!positionId);
  }, []);

  const clampedIndex = Math.min(Math.max(index, 0), Math.max(positions.length - 1, 0));
  const currentPosition = positions[clampedIndex];
  const atEnd = index >= positions.length - 1;
  const seekFrames = Math.max(1, Math.round(((SEEK_SECONDS * 1000) / BASE_INTERVAL_MS) * speed));

  const activeParkedChapter = useMemo(
    () => parkedChapters.find((c) => clampedIndex >= c.startIdx && clampedIndex <= c.endIdx),
    [parkedChapters, clampedIndex],
  );

  const isCurrentlyAtRest = Boolean(activeParkedChapter || isPositionAtRest(currentPosition));

  const seekBy = useCallback(
    (direction) => {
      setIndex((prev) => {
        // If seeking forward while inside a >=5m parked chapter, jump straight to the end of the park!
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

  return (
    <div className={classes.root}>
      <MapView>
        <MapOverlay />
        <MapGeofence />
        <MapRoutePath positions={positions} />
        <MapRoutePoints positions={positions} onClick={onPointClick} showSpeedControl />
        {clampedIndex < positions.length && (
          <MapPositionMarkers
            positions={[positions[clampedIndex]]}
            onMarkerClick={onMarkerClick}
            titleField="fixTime"
          />
        )}
      </MapView>
      <MapScale />
      <MapCamera positions={positions} />

      <div className={classes.bottomDockWrap}>
        <div className={classes.dockCard} data-testid="replay-controls">
          {/* Row 1: Vehicle + Clear Driving / Parked State Badge + Timestamp + Actions */}
          <div className={classes.headerRow}>
            <div className={classes.headerLeft}>
              <IconButton
                className={classes.iconBtnSmall}
                onClick={() => navigate(-1)}
                size="small"
              >
                <ArrowBackRoundedIcon sx={{ fontSize: 15 }} />
              </IconButton>
              <Typography className={classes.deviceName}>
                {deviceName || t('reportReplay')}
              </Typography>
              {loaded && currentPosition && (
                <>
                  {activeParkedChapter ? (
                    <span className={classes.stateBadgeParked} data-testid="replay-parked-badge">
                      <LocalParkingRoundedIcon sx={{ fontSize: 12 }} />
                      <span>{`Parked · ${formatDurationShort(activeParkedChapter.durationMs)}`}</span>
                    </span>
                  ) : isCurrentlyAtRest ? (
                    <span className={classes.stateBadgeRest} data-testid="replay-parked-badge">
                      <LocalParkingRoundedIcon sx={{ fontSize: 12 }} />
                      <span>Parked</span>
                    </span>
                  ) : (
                    <span className={classes.stateBadgeDriving}>
                      <span className={classes.speedValue}>
                        {speedFromKnots(currentPosition.speed || 0, speedUnit).toFixed(1)}
                      </span>
                      <span className={classes.speedUnit}>{speedUnitString(speedUnit, t)}</span>
                    </span>
                  )}
                </>
              )}
            </div>

            <div className={classes.headerRight}>
              {loaded && currentPosition && (
                <span className={classes.timestampText}>
                  {dayjs(currentPosition.fixTime).format('h:mm:ss A')}
                </span>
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
                  className={classes.iconBtnSmall}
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
              {/* Active Parked Window Callout with 1-tap Skip to Resume */}
              {activeParkedChapter && (
                <div className={classes.parkedWindowBanner} data-testid="replay-parked-banner">
                  <span className={classes.parkedWindowText}>
                    {`Parked ${dayjs(activeParkedChapter.startTime).format('h:mm A')} – ${dayjs(
                      activeParkedChapter.endTime,
                    ).format('h:mm A')} (${formatDurationShort(activeParkedChapter.durationMs)})`}
                  </span>
                  {activeParkedChapter.resumeIdx > clampedIndex && (
                    <button
                      type="button"
                      className={classes.skipNowBtn}
                      data-testid="replay-skip-parked-now"
                      onClick={() => setIndex(activeParkedChapter.resumeIdx)}
                    >
                      <span>Skip Park</span>
                      <FastForwardRoundedIcon sx={{ fontSize: 13 }} />
                    </button>
                  )}
                </div>
              )}

              {/* Row 2: Scrubber with Chapter Anchor Marks + Point Counter */}
              <div className={classes.scrubberRow}>
                <Slider
                  className={classes.slider}
                  max={positions.length - 1}
                  step={1}
                  marks={sliderMarks}
                  value={clampedIndex}
                  onChange={(_, value) => setIndex(value)}
                />
                <span className={classes.counterText}>
                  {`${clampedIndex + 1}/${positions.length}`}
                </span>
              </div>

              {/* Row 2b: Chapter Anchor Strip + Smart Auto-Skip Parked (>5m) Toggle */}
              {parkedChapters.length > 0 && (
                <div className={classes.chapterRow} data-testid="replay-chapters">
                  <button
                    type="button"
                    data-testid="replay-autoskip-toggle"
                    className={cx(
                      classes.autoSkipChip,
                      skipParked && classes.autoSkipChipActive,
                    )}
                    onClick={() => setSkipParked((s) => !s)}
                  >
                    <FastForwardRoundedIcon sx={{ fontSize: 12 }} />
                    <span>{`Skip >5m Park: ${skipParked ? 'ON' : 'OFF'}`}</span>
                  </button>
                  {chapters.map((ch) => {
                    const isActive = clampedIndex >= ch.startIdx && clampedIndex <= ch.endIdx;
                    const isParked = ch.type === 'parked';
                    return (
                      <button
                        key={`${ch.type}-${ch.startIdx}`}
                        type="button"
                        className={cx(
                          classes.chapterChip,
                          isParked && classes.chapterChipParked,
                          isActive && classes.chapterChipActive,
                        )}
                        onClick={() => setIndex(ch.startIdx)}
                      >
                        {isParked ? (
                          <LocalParkingRoundedIcon sx={{ fontSize: 11 }} />
                        ) : (
                          <DirectionsCarRoundedIcon sx={{ fontSize: 11 }} />
                        )}
                        <span>
                          {isParked
                            ? `Parked ${formatDurationShort(ch.durationMs)} · ${dayjs(
                                ch.startTime,
                              ).format('h:mm A')}`
                            : `Drive · ${dayjs(ch.startTime).format('h:mm A')}`}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}

              {/* Row 3: Minimal Bottom Transport + Single Speed Pill */}
              <div className={classes.controlsRow}>
                <div className={classes.transportGroup}>
                  <IconButton
                    className={classes.seekBtn}
                    data-testid="replay-seek-back-5s"
                    onClick={() => seekBy(-1)}
                    disabled={clampedIndex <= 0}
                    title="Rewind 5s"
                  >
                    <Replay5RoundedIcon sx={{ fontSize: 18 }} />
                  </IconButton>
                  <IconButton
                    className={classes.stepBtn}
                    onClick={() => setIndex((prev) => Math.max(prev - 1, 0))}
                    disabled={clampedIndex <= 0}
                    title="Previous point"
                  >
                    <SkipPreviousRoundedIcon sx={{ fontSize: 18 }} />
                  </IconButton>
                  <IconButton
                    className={classes.playBtn}
                    onClick={togglePlay}
                    title={playing ? 'Pause' : 'Play'}
                  >
                    {playing ? (
                      <PauseRoundedIcon sx={{ fontSize: 20 }} />
                    ) : (
                      <PlayArrowRoundedIcon sx={{ fontSize: 20 }} />
                    )}
                  </IconButton>
                  <IconButton
                    className={classes.stepBtn}
                    onClick={() => setIndex((prev) => Math.min(prev + 1, positions.length - 1))}
                    disabled={atEnd}
                    title="Next point"
                  >
                    <SkipNextRoundedIcon sx={{ fontSize: 18 }} />
                  </IconButton>
                  <IconButton
                    className={classes.seekBtn}
                    data-testid="replay-seek-fwd-5s"
                    onClick={() => seekBy(1)}
                    disabled={atEnd}
                    title="Forward 5s"
                  >
                    <Forward5RoundedIcon sx={{ fontSize: 18 }} />
                  </IconButton>
                </div>

                {/* Single Minimal Speed Trigger Pill (Unfolds Preset & Nx Bar on Tap) */}
                <button
                  type="button"
                  data-testid="replay-speed-trigger"
                  className={classes.speedTriggerBtn}
                  onClick={() => setSpeedDrawerOpen((o) => !o)}
                >
                  <span>{`${speed}x`}</span>
                  <KeyboardArrowDownRoundedIcon
                    sx={{
                      fontSize: 15,
                      transition: 'transform 180ms ease',
                      transform: speedDrawerOpen ? 'rotate(180deg)' : 'rotate(0deg)',
                    }}
                  />
                </button>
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

      {showCard && clampedIndex < positions.length && (
        <StatusCard
          deviceId={selectedDeviceId}
          position={positions[clampedIndex]}
          onClose={() => setShowCard(false)}
          disableActions
        />
      )}
    </div>
  );
};

export default ReplayPage;
