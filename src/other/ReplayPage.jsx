import { useState, useEffect, useRef, useCallback } from 'react';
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
const SPEED_PRESETS = [1, 1.5, 2, 4, 8, 16];

const useStyles = makeStyles()((theme) => {
  const isDark = theme.palette.mode === 'dark';
  const surfaceBg = isDark ? 'rgba(17, 23, 34, 0.96)' : 'rgba(255, 255, 255, 0.96)';
  const wellBg = isDark ? '#171F2E' : '#F3F6FA';
  const hairline = isDark ? 'rgba(148, 163, 184, 0.14)' : 'rgba(15, 23, 42, 0.08)';
  const accent = isDark ? '#38BDF8' : '#0284C7';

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
        ? '0 -8px 32px rgba(2, 6, 23, 0.6)'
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
      gap: 8,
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
      width: 30,
      height: 30,
      padding: 0,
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
      fontSize: '0.88rem',
      letterSpacing: '-0.01em',
      color: theme.palette.text.primary,
      whiteSpace: 'nowrap',
      overflow: 'hidden',
      textOverflow: 'ellipsis',
    },
    telemetryInline: {
      display: 'inline-flex',
      alignItems: 'baseline',
      gap: 3,
      padding: '2px 8px',
      borderRadius: 999,
      backgroundColor: wellBg,
      flexShrink: 0,
    },
    speedValue: {
      fontVariantNumeric: 'tabular-nums',
      fontWeight: 800,
      fontSize: '0.82rem',
      color: accent,
    },
    speedUnit: {
      fontSize: '0.64rem',
      fontWeight: 600,
      color: theme.palette.text.secondary,
    },
    headerRight: {
      display: 'flex',
      alignItems: 'center',
      gap: 6,
      flexShrink: 0,
    },
    timestampText: {
      fontVariantNumeric: 'tabular-nums',
      fontSize: '0.74rem',
      fontWeight: 600,
      color: theme.palette.text.secondary,
      whiteSpace: 'nowrap',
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
      minWidth: 44,
      textAlign: 'right',
    },
    controlsRow: {
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 6,
    },
    transportGroup: {
      display: 'flex',
      alignItems: 'center',
      gap: 4,
    },
    seekBtn: {
      width: 36,
      height: 36,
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
      width: 32,
      height: 32,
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
      width: 40,
      height: 36,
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
    speedRightGroup: {
      display: 'flex',
      alignItems: 'center',
      gap: 4,
      minWidth: 0,
    },
    speedChip: {
      cursor: 'pointer',
      height: 30,
      padding: '0 8px',
      borderRadius: 999,
      border: `1px solid ${hairline}`,
      backgroundColor: 'transparent',
      color: theme.palette.text.secondary,
      fontFamily: 'inherit',
      fontSize: '0.7rem',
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
      height: 30,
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
      fontSize: '0.7rem',
      fontWeight: 700,
      fontVariantNumeric: 'tabular-nums',
      textAlign: 'right',
      color: theme.palette.text.primary,
    },
    customSpeedSuffix: {
      fontSize: '0.66rem',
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

  const onMarkerClick = useCallback((positionId) => {
    setShowCard(!!positionId);
  }, []);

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
          {/* Row 1: Compact Context + Inline Telemetry + Filter/Download */}
          <div className={classes.headerRow}>
            <div className={classes.headerLeft}>
              <IconButton
                className={classes.iconBtnSmall}
                onClick={() => navigate(-1)}
                size="small"
              >
                <ArrowBackRoundedIcon sx={{ fontSize: 16 }} />
              </IconButton>
              <Typography className={classes.deviceName}>
                {deviceName || t('reportReplay')}
              </Typography>
              {loaded && currentPosition && (
                <span className={classes.telemetryInline}>
                  <span className={classes.speedValue}>
                    {speedFromKnots(currentPosition.speed || 0, speedUnit).toFixed(1)}
                  </span>
                  <span className={classes.speedUnit}>{speedUnitString(speedUnit, t)}</span>
                </span>
              )}
            </div>

            <div className={classes.headerRight}>
              {loaded && currentPosition && (
                <span className={classes.timestampText}>
                  {dayjs(currentPosition.fixTime).format('MMM D · h:mm:ss A')}
                </span>
              )}
              {loaded && (
                <Tooltip title="Download KML">
                  <IconButton
                    className={classes.iconBtnSmall}
                    onClick={handleDownload}
                    size="small"
                  >
                    <DownloadRoundedIcon sx={{ fontSize: 16 }} />
                  </IconButton>
                </Tooltip>
              )}
              <Tooltip title="Filter Range">
                <IconButton
                  className={classes.iconBtnSmall}
                  onClick={() => setFilterOpen((open) => !open)}
                  size="small"
                >
                  <TuneRoundedIcon sx={{ fontSize: 16 }} />
                </IconButton>
              </Tooltip>
            </div>
          </div>

          {loaded && !filterOpen && (
            <>
              {/* Row 2: Thin Continuous Progress Scrubber + Point Counter */}
              <div className={classes.scrubberRow}>
                <Slider
                  className={classes.slider}
                  max={positions.length - 1}
                  step={1}
                  value={clampedIndex}
                  onChange={(_, value) => setIndex(value)}
                />
                <span className={classes.counterText}>
                  {`${clampedIndex + 1}/${positions.length}`}
                </span>
              </div>

              {/* Row 3: Minimal Transport Controls + Inline Speed Pill Selector */}
              <div className={classes.controlsRow}>
                <div className={classes.transportGroup}>
                  <IconButton
                    className={classes.seekBtn}
                    data-testid="replay-seek-back-5s"
                    onClick={() => seekBy(-1)}
                    disabled={clampedIndex <= 0}
                    title="Rewind 5s"
                  >
                    <Replay5RoundedIcon sx={{ fontSize: 19 }} />
                  </IconButton>
                  <IconButton
                    className={classes.stepBtn}
                    onClick={() => setIndex((prev) => Math.max(prev - 1, 0))}
                    disabled={clampedIndex <= 0}
                    title="Previous point"
                  >
                    <SkipPreviousRoundedIcon sx={{ fontSize: 19 }} />
                  </IconButton>
                  <IconButton
                    className={classes.playBtn}
                    onClick={togglePlay}
                    title={playing ? 'Pause' : 'Play'}
                  >
                    {playing ? (
                      <PauseRoundedIcon sx={{ fontSize: 21 }} />
                    ) : (
                      <PlayArrowRoundedIcon sx={{ fontSize: 21 }} />
                    )}
                  </IconButton>
                  <IconButton
                    className={classes.stepBtn}
                    onClick={() => setIndex((prev) => Math.min(prev + 1, positions.length - 1))}
                    disabled={atEnd}
                    title="Next point"
                  >
                    <SkipNextRoundedIcon sx={{ fontSize: 19 }} />
                  </IconButton>
                  <IconButton
                    className={classes.seekBtn}
                    data-testid="replay-seek-fwd-5s"
                    onClick={() => seekBy(1)}
                    disabled={atEnd}
                    title="Forward 5s"
                  >
                    <Forward5RoundedIcon sx={{ fontSize: 19 }} />
                  </IconButton>
                </div>

                {/* Quick Speed Strip (1x, 1.5x, 2x, 4x + More/Nx toggle) */}
                <div className={classes.speedRightGroup} data-testid="replay-speed-selector">
                  {[1, 1.5, 2, 4].map((preset) => (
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
                  <button
                    type="button"
                    className={cx(
                      classes.speedChip,
                      (speed > 4 || !SPEED_PRESETS.slice(0, 4).includes(speed)) &&
                        classes.speedChipActive,
                    )}
                    onClick={() => setSpeedDrawerOpen((o) => !o)}
                    title="More speeds & custom Nx"
                  >
                    {speed > 4 || ![1, 1.5, 2, 4].includes(speed) ? `${speed}x` : 'Nx'}
                  </button>
                </div>
              </div>

              {/* Smoothly Expandable High-Speed / Custom Nx Drawer */}
              <div
                className={classes.speedExpandDrawer}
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
