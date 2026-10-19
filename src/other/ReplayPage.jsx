import { useState, useEffect, useRef, useCallback } from 'react';
import { IconButton, Paper, Slider, Toolbar, Typography } from '@mui/material';
import { makeStyles } from 'tss-react/mui';
import TuneIcon from '@mui/icons-material/Tune';
import DownloadIcon from '@mui/icons-material/Download';
import PlayArrowRoundedIcon from '@mui/icons-material/PlayArrowRounded';
import PauseRoundedIcon from '@mui/icons-material/PauseRounded';
import SkipPreviousRoundedIcon from '@mui/icons-material/SkipPreviousRounded';
import SkipNextRoundedIcon from '@mui/icons-material/SkipNextRounded';
import Replay5RoundedIcon from '@mui/icons-material/Replay5Rounded';
import Forward5RoundedIcon from '@mui/icons-material/Forward5Rounded';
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
import BackIcon from '../common/components/BackIcon';
import fetchOrThrow from '../common/util/fetchOrThrow';
import MapOverlay from '../map/overlay/MapOverlay';

const BASE_INTERVAL_MS = 500;
const SEEK_SECONDS = 5;
const MAX_SPEED = 64;
const SPEED_PRESETS = [1, 1.5, 2, 4, 8, 16];

const useStyles = makeStyles()((theme) => {
  const isDark = theme.palette.mode === 'dark';
  const hairline = isDark ? 'rgba(148, 163, 184, 0.14)' : 'rgba(15, 23, 42, 0.09)';
  const wellBg = isDark ? '#161F2E' : '#F3F6FA';
  const accent = theme.palette.info.main;
  return {
    root: {
      height: '100%',
    },
    sidebar: {
      display: 'flex',
      flexDirection: 'column',
      position: 'fixed',
      zIndex: 3,
      left: 0,
      top: 0,
      margin: theme.spacing(1.5),
      width: theme.dimensions.drawerWidthDesktop,
      [theme.breakpoints.down('md')]: {
        width: '100%',
        margin: 0,
      },
    },
    title: {
      flexGrow: 1,
    },
    content: {
      display: 'flex',
      flexDirection: 'column',
      padding: theme.spacing(2),
      [theme.breakpoints.down('md')]: {
        margin: theme.spacing(1),
      },
      [theme.breakpoints.up('md')]: {
        marginTop: theme.spacing(1),
      },
    },
    deck: {
      display: 'flex',
      flexDirection: 'column',
      gap: theme.spacing(1.25),
    },
    deckHeader: {
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: theme.spacing(1),
      minWidth: 0,
    },
    deviceName: {
      fontWeight: 700,
      fontSize: '0.95rem',
      letterSpacing: '-0.01em',
      overflow: 'hidden',
      textOverflow: 'ellipsis',
      whiteSpace: 'nowrap',
      minWidth: 0,
    },
    counter: {
      flexShrink: 0,
      fontVariantNumeric: 'tabular-nums',
      fontWeight: 700,
      fontSize: '0.72rem',
      color: theme.palette.text.secondary,
      padding: '3px 9px',
      borderRadius: 999,
      backgroundColor: wellBg,
      border: `1px solid ${hairline}`,
    },
    well: {
      display: 'flex',
      alignItems: 'stretch',
      borderRadius: 16,
      backgroundColor: wellBg,
      border: `1px solid ${hairline}`,
      overflow: 'hidden',
    },
    wellDivider: {
      width: 1,
      flexShrink: 0,
      backgroundColor: hairline,
    },
    metric: {
      flex: 1,
      minWidth: 0,
      padding: theme.spacing(1, 1.5),
      display: 'flex',
      flexDirection: 'column',
      justifyContent: 'center',
      gap: 2,
    },
    metricLabel: {
      fontSize: '0.6rem',
      fontWeight: 600,
      letterSpacing: '0.05em',
      textTransform: 'uppercase',
      color: theme.palette.text.secondary,
    },
    metricRow: {
      display: 'flex',
      alignItems: 'baseline',
      gap: 4,
      minWidth: 0,
    },
    metricValue: {
      fontVariantNumeric: 'tabular-nums',
      fontSize: '1.35rem',
      fontWeight: 800,
      lineHeight: 1.1,
      letterSpacing: '-0.025em',
      color: theme.palette.text.primary,
    },
    metricUnit: {
      fontSize: '0.68rem',
      fontWeight: 600,
      color: theme.palette.text.secondary,
    },
    timeValue: {
      fontVariantNumeric: 'tabular-nums',
      fontSize: '1.1rem',
      fontWeight: 800,
      lineHeight: 1.15,
      letterSpacing: '-0.02em',
      color: theme.palette.text.primary,
      whiteSpace: 'nowrap',
    },
    slider: {
      width: '100%',
      padding: '8px 0 2px',
      color: accent,
    },
    transport: {
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: theme.spacing(0.5),
    },
    transportButton: {
      color: theme.palette.text.primary,
      borderRadius: 999,
      transition: 'transform 120ms ease, background-color 120ms ease',
      '&:active': {
        transform: 'scale(0.94)',
      },
    },
    playButton: {
      width: 52,
      height: 52,
      borderRadius: 999,
      backgroundColor: accent,
      color: isDark ? '#0B0F17' : '#FFFFFF',
      transition: 'transform 120ms ease, filter 120ms ease',
      '&:hover': {
        backgroundColor: accent,
        filter: 'brightness(1.08)',
      },
      '&:active': {
        transform: 'scale(0.94)',
      },
      '&.Mui-disabled': {
        backgroundColor: wellBg,
        color: theme.palette.text.disabled,
      },
    },
    speedBar: {
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 4,
      flexWrap: 'nowrap',
    },
    speedPill: {
      cursor: 'pointer',
      borderRadius: 999,
      padding: '5px 8px',
      lineHeight: 1,
      fontFamily: 'inherit',
      fontSize: '0.7rem',
      fontWeight: 700,
      fontVariantNumeric: 'tabular-nums',
      color: theme.palette.text.secondary,
      backgroundColor: 'transparent',
      border: `1px solid ${hairline}`,
      transition: 'transform 120ms ease, background-color 120ms ease, color 120ms ease',
      '&:hover': {
        backgroundColor: isDark ? 'rgba(148, 163, 184, 0.12)' : 'rgba(15, 23, 42, 0.05)',
      },
      '&:active': {
        transform: 'scale(0.94)',
      },
    },
    speedPillActive: {
      backgroundColor: accent,
      borderColor: accent,
      color: isDark ? '#0B0F17' : '#FFFFFF',
      '&:hover': {
        backgroundColor: accent,
      },
    },
    customWrap: {
      display: 'inline-flex',
      alignItems: 'center',
      gap: 2,
      padding: '4px 8px',
      borderRadius: 999,
      backgroundColor: wellBg,
      border: `1px solid ${hairline}`,
    },
    customInput: {
      width: 28,
      padding: 0,
      border: 'none',
      outline: 'none',
      background: 'transparent',
      fontFamily: 'inherit',
      fontSize: '0.72rem',
      fontWeight: 700,
      fontVariantNumeric: 'tabular-nums',
      textAlign: 'right',
      color: theme.palette.text.primary,
    },
    customSuffix: {
      fontSize: '0.7rem',
      fontWeight: 700,
      color: theme.palette.text.secondary,
    },
  };
});

const ReplayPage = () => {
  const t = useTranslation();
  const { classes, cx } = useStyles();
  const navigate = useNavigate();
  const timerRef = useRef();

  const [searchParams] = useSearchParams();

  const defaultDeviceId = useSelector((state) => state.devices.selectedId);

  const [positions, setPositions] = useState([]);
  const [index, setIndex] = useState(0);
  const [selectedDeviceId, setSelectedDeviceId] = useState(defaultDeviceId);
  const [showCard, setShowCard] = useState(false);
  const from = searchParams.get('from');
  const to = searchParams.get('to');
  const [playing, setPlaying] = useState(false);
  const [loading, setLoading] = useState(false);
  const [filterOpen, setFilterOpen] = useState(false);
  const [speed, setSpeed] = useState(1);
  const [customSpeed, setCustomSpeed] = useState('1');

  const speedUnit = useAttributePreference('speedUnit');

  const loaded = Boolean(from && to && !loading && positions.length);

  const deviceName = useSelector((state) => {
    if (selectedDeviceId) {
      const device = state.devices.items[selectedDeviceId];
      if (device) {
        return device.name;
      }
    }
    return null;
  });

  useEffect(() => {
    if (!from && !to) {
      setPositions([]);
    }
  }, [from, to, setPositions]);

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

  const onPointClick = useCallback(
    (_, newIndex) => {
      setIndex(newIndex);
    },
    [setIndex],
  );

  const onMarkerClick = useCallback(
    (positionId) => {
      setShowCard(!!positionId);
    },
    [setShowCard],
  );

  const clampedIndex = Math.min(Math.max(index, 0), Math.max(positions.length - 1, 0));
  const currentPosition = positions[clampedIndex];
  const atEnd = index >= positions.length - 1;
  const seekFrames = Math.max(1, Math.round(((SEEK_SECONDS * 1000) / BASE_INTERVAL_MS) * speed));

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
    async ({ deviceIds, from, to }) => {
      const deviceId = deviceIds.find(() => true);
      setLoading(true);
      setSelectedDeviceId(deviceId);
      const query = new URLSearchParams({ deviceId, from, to });
      try {
        const response = await fetchOrThrow(`/api/positions?${query.toString()}`);
        setIndex(0);
        const positions = await response.json();
        setPositions(positions);
        if (!positions.length) {
          throw Error(t('sharedNoData'));
        }
        setFilterOpen(false);
      } finally {
        setLoading(false);
      }
    },
    [t],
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
      <div className={classes.sidebar}>
        <Paper elevation={3} square>
          <Toolbar>
            <IconButton edge="start" sx={{ mr: 2 }} onClick={() => navigate(-1)}>
              <BackIcon />
            </IconButton>
            <Typography variant="h6" className={classes.title}>
              {t('reportReplay')}
            </Typography>
            {loaded && (
              <>
                <IconButton onClick={handleDownload}>
                  <DownloadIcon />
                </IconButton>
                <IconButton edge="end" onClick={() => setFilterOpen((open) => !open)}>
                  <TuneIcon />
                </IconButton>
              </>
            )}
          </Toolbar>
        </Paper>
        <Paper className={classes.content} square>
          {loaded && !filterOpen && (
            <div className={classes.deck} data-testid="replay-controls">
              <div className={classes.deckHeader}>
                <Typography className={classes.deviceName}>{deviceName}</Typography>
                <span className={classes.counter}>{`${index + 1} / ${positions.length}`}</span>
              </div>
              <div className={classes.well}>
                <div className={classes.metric}>
                  <div className={classes.metricLabel}>Speed</div>
                  <div className={classes.metricRow}>
                    <span className={classes.metricValue}>
                      {speedFromKnots(currentPosition.speed || 0, speedUnit).toFixed(1)}
                    </span>
                    <span className={classes.metricUnit}>{speedUnitString(speedUnit, t)}</span>
                  </div>
                </div>
                <div className={classes.wellDivider} />
                <div className={classes.metric}>
                  <div className={classes.metricLabel}>
                    {`Time · ${dayjs(currentPosition.fixTime).format('MMM D')}`}
                  </div>
                  <div className={classes.metricRow}>
                    <span className={classes.timeValue}>
                      {dayjs(currentPosition.fixTime).format('h:mm:ss A')}
                    </span>
                  </div>
                </div>
              </div>
              <Slider
                className={classes.slider}
                max={positions.length - 1}
                step={1}
                marks={positions.map((_, markIndex) => ({ value: markIndex }))}
                value={index}
                onChange={(_, value) => setIndex(value)}
              />
              <div className={classes.transport}>
                <IconButton
                  className={classes.transportButton}
                  data-testid="replay-seek-back-5s"
                  onClick={() => seekBy(-1)}
                  disabled={index <= 0}
                >
                  <Replay5RoundedIcon />
                </IconButton>
                <IconButton
                  className={classes.transportButton}
                  onClick={() => setIndex((prev) => Math.max(prev - 1, 0))}
                  disabled={index <= 0}
                >
                  <SkipPreviousRoundedIcon />
                </IconButton>
                <IconButton className={classes.playButton} onClick={togglePlay}>
                  {playing ? <PauseRoundedIcon /> : <PlayArrowRoundedIcon />}
                </IconButton>
                <IconButton
                  className={classes.transportButton}
                  onClick={() => setIndex((prev) => Math.min(prev + 1, positions.length - 1))}
                  disabled={atEnd}
                >
                  <SkipNextRoundedIcon />
                </IconButton>
                <IconButton
                  className={classes.transportButton}
                  data-testid="replay-seek-fwd-5s"
                  onClick={() => seekBy(1)}
                  disabled={atEnd}
                >
                  <Forward5RoundedIcon />
                </IconButton>
              </div>
              <div className={classes.speedBar} data-testid="replay-speed-selector">
                {SPEED_PRESETS.map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    className={cx(classes.speedPill, speed === preset && classes.speedPillActive)}
                    onClick={() => selectSpeed(preset)}
                  >
                    {`${preset}x`}
                  </button>
                ))}
                <label className={classes.customWrap}>
                  <input
                    className={classes.customInput}
                    type="text"
                    inputMode="decimal"
                    aria-label="Custom playback speed"
                    value={customSpeed}
                    onChange={(event) => applySpeed(event.target.value)}
                    onBlur={() => setCustomSpeed(String(speed))}
                  />
                  <span className={classes.customSuffix}>x</span>
                </label>
              </div>
            </div>
          )}
          <div style={{ display: loaded && !filterOpen ? 'none' : 'block' }}>
            <ReportFilter onShow={onShow} deviceType="single" loading={loading} />
          </div>
        </Paper>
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
