import dayjs from 'dayjs';
import { Box, CardContent, Collapse, useTheme } from '@mui/material';
import LockRoundedIcon from '@mui/icons-material/LockRounded';
import PowerOffRoundedIcon from '@mui/icons-material/PowerOffRounded';
import ShieldRoundedIcon from '@mui/icons-material/ShieldRounded';
import ActivityRibbon from '../ActivityRibbon';
import PositionValue from '../PositionValue';
import TelemetryNumber from '../TelemetryNumber';
import { distanceFromMeters } from '../../util/converter';
import { formatCourse } from '../../util/formatter';
import { CARDINAL_WORDS, getCompassCardinal } from './statusCardStyles';

/**
 * Lower deck of StatusCard: alert/guard banners, ActivityRibbon, recessed 3-column
 * instrument well, expandable extra configured telemetry metrics, and actions slot.
 */
const StatusCardDeck = ({
  device,
  position,
  darkMode,
  hasVehicleThumb,
  vehicleBrakeSrc,
  fogLampsOn,
  ignition,
  ignitionVal,
  isMoving,
  isFuelCut,
  isPowerCut,
  isBackupLow,
  powerState,
  voltage,
  voltageTone,
  batt,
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
  distanceUnit,
  speedUnit,
  topSpeedVal,
  todayDriveTimeStr,
  lastTripDistVal,
  activeSinceTime,
  stateBadge,
  todayTrips,
  userTimezone,
  activeParkWatch,
  parkWatchBreached,
  parkWatchRadiusLabel,
  busyParkWatch,
  onDisarmParkWatch,
  setStatusExpanded,
  statusExpanded,
  extraMetricKeys,
  hasExtraMetrics,
  extraWrapRef,
  extraContentMoverRef,
  extraInnerRef,
  actionsWrapRef,
  positionAttributes,
  actionsSlot,
  classes,
  cx,
}) => {
  const theme = useTheme();
  const tok = theme.tokens;
  const ease = tok.motion.easing;
  const fast = tok.motion.duration.fast;
  const base = tok.motion.duration.base;
  const attrs = position?.attributes || {};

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
              <div
                className={classes.cellSubLabel}
              >{`Top today: ${topSpeedVal} ${speedUnitStr}`}</div>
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

  return (
    <div style={{ position: 'relative', zIndex: 2, contain: 'layout style' }}>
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
                  backgroundColor: parkWatchBreached ? tok.crimson.soft : tok.emerald.soft,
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
                  onClick={onDisarmParkWatch}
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
                      todayTrips.length > 0 ? 'translate3d(0, 0, 0)' : 'translate3d(0, -4px, 0)',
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
                {isMoving ? `${speedVal} ${speedUnitStr}` : stateBadge.duration || 'Now'}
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
                  color: isPowerCut && isBackupLow ? tok.crimson.text : tok.text.onGlassSecondary,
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

        {position && hasExtraMetrics && (
          <div
            ref={extraWrapRef}
            className={classes.extraWrapOuter}
            style={{ contain: 'layout style' }}
          >
            <div ref={extraContentMoverRef} style={{ paddingTop: 8 }}>
              <div
                ref={extraInnerRef}
                className={cx(classes.instrumentGrid, classes.extraGridWrap)}
                style={{ borderTop: `${tok.lineWidth} solid ${tok.surface.glassDivider}` }}
                data-testid="extra-configured-metrics"
              >
                {extraMetricKeys.map((key, idx) =>
                  renderInstrumentCell(key, idx, extraMetricKeys.length),
                )}
              </div>
            </div>
          </div>
        )}

        <div ref={actionsWrapRef} style={{ position: 'relative', zIndex: 2 }}>
          {actionsSlot}
        </div>
      </Box>
    </div>
  );
};

export default StatusCardDeck;
