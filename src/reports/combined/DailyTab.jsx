import { Box, Typography } from '@mui/material';
import BarChartRoundedIcon from '@mui/icons-material/BarChartRounded';
import ShowChartRoundedIcon from '@mui/icons-material/ShowChartRounded';
import SpeedRoundedIcon from '@mui/icons-material/SpeedRounded';
import dayjs from 'dayjs';
import { distanceFromMeters, speedFromKnots } from '../../common/util/converter';
import { formatDurationMs } from '../../common/util/duration';
import { triggerHaptic } from '../../common/util/haptics';
import { formatKm } from './reportHelpers';

const DailyTab = ({ tok, styles, tabBodySx, report }) => {
  const {
    distanceUnit,
    speedUnit,
    distUnitStr,
    spdUnitStr,
    revealDataset,
    trips,
    dailyRows,
    trafficSnapshot,
    telemetryChartData,
    commitDateRange,
    selectTab,
  } = report;

  const { cardBase, hairline } = styles;

  return (
    <Box
      className="card-stack"
      sx={{
        animation: revealDataset
          ? `sectionReveal ${tok.motion.duration.base}ms ${tok.motion.easing} both`
          : 'none',
        ...tabBodySx,
      }}
    >
      {trafficSnapshot && (
        <Box
          data-testid="daily-traffic-pace-card"
          sx={{
            p: 1.75,
            borderRadius: '16px',
            ...cardBase,
          }}
        >
          <Box
            sx={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 1,
              mb: 1.25,
            }}
          >
            <Box sx={{ display: 'inline-flex', alignItems: 'baseline', gap: 0.75, minWidth: 0 }}>
              <SpeedRoundedIcon
                sx={{ fontSize: 17, color: tok.accent.text, alignSelf: 'center', flexShrink: 0 }}
              />
              <Typography
                sx={{
                  fontSize: '0.82rem',
                  fontWeight: 800,
                }}
              >
                Driving Speeds
              </Typography>
              <Box
                component="span"
                sx={{
                  fontSize: '0.66rem',
                  fontWeight: 600,
                  color: tok.text.secondary,
                }}
              >
                % of drive time
              </Box>
            </Box>
            <Typography
              data-testid="daily-traffic-avg"
              sx={{
                fontSize: '0.72rem',
                fontWeight: 700,
                color: tok.text.secondary,
                fontVariantNumeric: 'tabular-nums',
                whiteSpace: 'nowrap',
              }}
            >
              {`Avg ${trafficSnapshot.movingAvgSpeed} ${spdUnitStr}`}
            </Typography>
          </Box>

          {/* 3-Segment Traffic Pace Bar */}
          <Box
            data-testid="daily-traffic-bar"
            sx={{
              width: '100%',
              height: 10,
              borderRadius: '999px',
              backgroundColor: tok.surface.well,
              overflow: 'hidden',
              display: 'flex',
              gap: '2px',
            }}
          >
            {trafficSnapshot.slowPct > 0 && (
              <Box
                sx={{
                  width: `${trafficSnapshot.slowPct}%`,
                  height: '100%',
                  backgroundColor: tok.amber.solid,
                }}
              />
            )}
            {trafficSnapshot.cityPct > 0 && (
              <Box
                sx={{
                  width: `${trafficSnapshot.cityPct}%`,
                  height: '100%',
                  backgroundColor: tok.accent.solid,
                }}
              />
            )}
            {trafficSnapshot.openPct > 0 && (
              <Box
                sx={{
                  width: `${trafficSnapshot.openPct}%`,
                  height: '100%',
                  backgroundColor: tok.emerald.solid,
                }}
              />
            )}
          </Box>

          {/* Pace Legend */}
          <Box
            sx={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              flexWrap: 'wrap',
              gap: 1,
              mt: 1,
            }}
          >
            {[
              {
                label: trafficSnapshot.slowLabel,
                pct: trafficSnapshot.slowPct,
                color: tok.amber.solid,
              },
              {
                label: trafficSnapshot.cityLabel,
                pct: trafficSnapshot.cityPct,
                color: tok.accent.solid,
              },
              {
                label: trafficSnapshot.openLabel,
                pct: trafficSnapshot.openPct,
                color: tok.emerald.solid,
              },
            ].map((item) => (
              <Box
                key={item.label}
                sx={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 0.6,
                  fontSize: '0.7rem',
                  fontWeight: 700,
                  color: tok.text.secondary,
                  fontVariantNumeric: 'tabular-nums',
                  whiteSpace: 'nowrap',
                }}
              >
                <Box
                  component="span"
                  sx={{
                    width: 7,
                    height: 7,
                    borderRadius: '50%',
                    backgroundColor: item.color,
                    flexShrink: 0,
                  }}
                />
                <span>{`${item.label} · ${item.pct}%`}</span>
              </Box>
            ))}
          </Box>

          {/* 2-Cell Recessed Well: Peak Day & Longest Trip */}
          {(trafficSnapshot.peakDay || trafficSnapshot.longestTrip) && (
            <Box
              data-testid="daily-traffic-well"
              sx={{
                mt: 1.35,
                display: 'grid',
                gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
                borderRadius: '12px',
                backgroundColor: tok.surface.well,
                overflow: 'hidden',
              }}
            >
              <Box
                sx={{
                  px: 1.35,
                  py: 0.95,
                  borderRight: `${tok.lineWidth} solid ${tok.hairline}`,
                  minWidth: 0,
                }}
              >
                <Typography
                  sx={{
                    fontSize: '0.62rem',
                    fontWeight: 700,
                    letterSpacing: '0.04em',
                    textTransform: 'uppercase',
                    color: tok.text.secondary,
                  }}
                >
                  Peak Day
                </Typography>
                <Typography
                  noWrap
                  sx={{
                    mt: 0.15,
                    fontFamily: '"Geist", -apple-system, BlinkMacSystemFont, sans-serif',
                    fontSize: '0.92rem',
                    fontWeight: 800,
                    letterSpacing: '-0.02em',
                    fontVariantNumeric: 'tabular-nums',
                  }}
                >
                  {trafficSnapshot.peakDay?.value || '—'}
                </Typography>
                <Typography
                  noWrap
                  sx={{
                    fontSize: '0.68rem',
                    fontWeight: 600,
                    color: tok.text.secondary,
                  }}
                >
                  {trafficSnapshot.peakDay?.label || 'No data'}
                </Typography>
              </Box>

              <Box sx={{ px: 1.35, py: 0.95, minWidth: 0 }}>
                <Typography
                  sx={{
                    fontSize: '0.62rem',
                    fontWeight: 700,
                    letterSpacing: '0.04em',
                    textTransform: 'uppercase',
                    color: tok.text.secondary,
                  }}
                >
                  Longest Trip
                </Typography>
                <Typography
                  noWrap
                  sx={{
                    mt: 0.15,
                    fontFamily: '"Geist", -apple-system, BlinkMacSystemFont, sans-serif',
                    fontSize: '0.92rem',
                    fontWeight: 800,
                    letterSpacing: '-0.02em',
                    fontVariantNumeric: 'tabular-nums',
                  }}
                >
                  {trafficSnapshot.longestTrip?.value || '—'}
                </Typography>
                <Typography
                  noWrap
                  sx={{
                    fontSize: '0.68rem',
                    fontWeight: 600,
                    color: tok.text.secondary,
                    fontVariantNumeric: 'tabular-nums',
                  }}
                >
                  {trafficSnapshot.longestTrip?.label || 'No trips'}
                </Typography>
              </Box>
            </Box>
          )}
        </Box>
      )}

      {dailyRows.length > 0 && (
        <Box
          sx={{
            p: 1.75,
            borderRadius: '16px',
            ...cardBase,
          }}
        >
          <Box
            sx={{
              display: 'flex',
              alignItems: 'center',
              gap: 1,
              mb: 1.5,
            }}
          >
            <BarChartRoundedIcon sx={{ fontSize: 17, color: tok.accent.text }} />
            <Typography
              sx={{
                fontSize: '0.82rem',
                fontWeight: 800,
                fontVariantNumeric: 'tabular-nums',
              }}
            >
              Daily Distance
            </Typography>
            <Box
              component="span"
              sx={{
                fontSize: '0.66rem',
                fontWeight: 600,
                color: 'text.secondary',
                fontVariantNumeric: 'tabular-nums',
              }}
            >
              {distUnitStr}
            </Box>
          </Box>
          <Box
            sx={{
              display: 'grid',
              gridTemplateColumns: `repeat(${Math.min(14, dailyRows.length)}, minmax(0, 1fr))`,
              alignItems: 'end',
              gap: 0.5,
              height: 108,
              pt: 2,
            }}
          >
            {[...dailyRows]
              .slice(0, 14)
              .reverse()
              .map((row, i, arr) => {
                const peakKm = Math.max(
                  0,
                  ...arr.map((r) => distanceFromMeters(r.distance || 0, distanceUnit)),
                );
                const val = distanceFromMeters(row.distance || 0, distanceUnit);
                const maxVal = Math.max(1, peakKm);
                const pct = val > 0 ? Math.max(4, Math.round((val / maxVal) * 100)) : 0;
                const isToday = dayjs(row.startTime).isSame(dayjs(), 'day');
                const showLabel = val > 0 && (isToday || val === peakKm);
                const dayName = dayjs(row.startTime).format('ddd, MMM D');
                return (
                  <Box
                    key={row.startTime || i}
                    component="button"
                    type="button"
                    aria-label={`${dayName}: ${formatKm(val)} ${distUnitStr}`}
                    onClick={() => {
                      triggerHaptic('selection');
                      commitDateRange(row.startTime, row.startTime);
                      selectTab('trips');
                    }}
                    sx={{
                      appearance: 'none',
                      border: 'none',
                      background: 'transparent',
                      p: 0,
                      borderRadius: '10px',
                      fontFamily: 'inherit',
                      color: 'inherit',
                      cursor: 'pointer',
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'center',
                      justifyContent: 'flex-end',
                      height: '100%',
                      gap: 0.5,
                      transition: `background-color ${tok.motion.duration.fast}ms ${tok.motion.easing}`,
                      '@media (hover: hover) and (pointer: fine)': {
                        '&:hover': { backgroundColor: tok.control.fillHover },
                      },
                      '&:focus-visible': {
                        outline: `2px solid ${tok.focusRing}`,
                        outlineOffset: '2px',
                      },
                    }}
                  >
                    <Typography
                      sx={{
                        fontSize: '0.66rem',
                        fontWeight: 700,
                        color: isToday ? tok.accent.text : 'text.secondary',
                        fontVariantNumeric: 'tabular-nums',
                        lineHeight: 1.4,
                        visibility: showLabel ? 'visible' : 'hidden',
                      }}
                    >
                      {showLabel ? formatKm(val) : '\u00a0'}
                    </Typography>
                    <Box
                      sx={{
                        width: '100%',
                        maxWidth: 28,
                        height: `${pct}%`,
                        borderRadius: '6px',
                        backgroundColor: isToday ? tok.accent.fill : tok.neutral.fill,
                        transformOrigin: 'bottom',
                        animation: revealDataset
                          ? `barGrowUp ${tok.motion.duration.modal}ms ${tok.motion.easing} both`
                          : 'none',
                        animationDelay: revealDataset ? `${Math.min(i, 8) * 25}ms` : '0ms',
                      }}
                    />
                    <Typography
                      sx={{
                        fontSize: '0.66rem',
                        fontWeight: isToday ? 800 : 600,
                        color: isToday ? 'text.primary' : 'text.secondary',
                      }}
                    >
                      {isToday ? 'Today' : dayjs(row.startTime).format('ddd')}
                    </Typography>
                  </Box>
                );
              })}
          </Box>
        </Box>
      )}

      {/* Speed & Car Battery Voltage Telemetry Curve */}
      {telemetryChartData && (
        <Box
          sx={{
            p: 1.75,
            borderRadius: '16px',
            ...cardBase,
          }}
        >
          <Box
            sx={{
              display: 'flex',
              alignItems: 'center',
              gap: 1,
              mb: 1,
            }}
          >
            <ShowChartRoundedIcon sx={{ fontSize: 17, color: tok.accent.text }} />
            <Typography
              sx={{
                fontSize: '0.82rem',
                fontWeight: 800,
                fontVariantNumeric: 'tabular-nums',
              }}
            >
              Telemetry History
            </Typography>
          </Box>

          <svg viewBox="0 0 340 82" style={{ width: '100%', height: 92, overflow: 'visible' }}>
            <line x1="0" y1="74" x2="340" y2="74" stroke={hairline} strokeWidth="1" />
            <polyline
              fill="none"
              stroke={tok.accent.text}
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              points={telemetryChartData.speedPoints}
            />
            {telemetryChartData.voltPoints && (
              <polyline
                fill="none"
                stroke={tok.emerald.text}
                strokeWidth="1.75"
                strokeDasharray="4 3"
                strokeLinecap="round"
                strokeLinejoin="round"
                points={telemetryChartData.voltPoints}
              />
            )}
          </svg>

          <Box
            sx={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              flexWrap: 'wrap',
              gap: 1,
              mt: 0.5,
            }}
          >
            <Box
              sx={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 0.5,
                fontSize: '0.7rem',
                fontWeight: 700,
                color: tok.accent.text,
                fontVariantNumeric: 'tabular-nums',
              }}
            >
              <svg width="16" height="8" aria-hidden="true">
                <line
                  x1="0"
                  y1="4"
                  x2="16"
                  y2="4"
                  stroke={tok.accent.text}
                  strokeWidth="2"
                  strokeLinecap="round"
                />
              </svg>
              <span>
                Speed (peak {telemetryChartData.maxSpd} {spdUnitStr})
              </span>
            </Box>
            {telemetryChartData.minVolt && (
              <Box
                sx={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 0.5,
                  fontSize: '0.7rem',
                  fontWeight: 700,
                  color: tok.emerald.text,
                  fontVariantNumeric: 'tabular-nums',
                }}
              >
                <svg width="16" height="8" aria-hidden="true">
                  <line
                    x1="0"
                    y1="4"
                    x2="16"
                    y2="4"
                    stroke={tok.emerald.text}
                    strokeWidth="1.75"
                    strokeDasharray="4 3"
                    strokeLinecap="round"
                  />
                </svg>
                <span>
                  Battery ({telemetryChartData.minVolt} V – {telemetryChartData.maxVolt} V)
                </span>
              </Box>
            )}
          </Box>
        </Box>
      )}

      {/* Day-by-Day Breakdown Cards */}
      {dailyRows.length === 0 ? (
        <Box
          sx={{
            p: 2,
            borderRadius: '16px',
            ...cardBase,
            textAlign: 'center',
          }}
        >
          <Typography sx={{ fontWeight: 700, fontSize: '0.9rem' }}>
            No daily summary rows for this period
          </Typography>
        </Box>
      ) : (
        dailyRows.map((row, idx) => {
          const distVal = formatKm(distanceFromMeters(row.distance || 0, distanceUnit));
          const dayTripsMaxKnots = trips
            .filter((tr) => dayjs(tr.startTime).isSame(dayjs(row.startTime), 'day'))
            .reduce((mx, tr) => Math.max(mx, tr.maxSpeed || 0), 0);
          const maxSpd = Math.round(
            speedFromKnots(Math.max(row.maxSpeed || 0, dayTripsMaxKnots), speedUnit),
          );
          const avgSpd = Math.round(speedFromKnots(row.averageSpeed || 0, speedUnit));
          const isToday = dayjs(row.startTime).isSame(dayjs(), 'day');
          return (
            <Box
              key={`${row.startTime}-${idx}`}
              sx={{
                p: '12px 14px',
                borderRadius: '16px',
                ...cardBase,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 1,
              }}
            >
              <Box>
                <Typography
                  sx={{
                    fontWeight: 800,
                    fontSize: '0.84rem',
                    fontVariantNumeric: 'tabular-nums',
                  }}
                >
                  {isToday
                    ? `Today · ${dayjs(row.startTime).format('MMM D')}`
                    : dayjs(row.startTime).format('ddd · MMM D, YYYY')}
                </Typography>
                <Typography
                  sx={{
                    fontSize: '0.7rem',
                    color: 'text.secondary',
                    mt: 0.5,
                    fontVariantNumeric: 'tabular-nums',
                  }}
                >
                  {formatDurationMs(row.engineHours)} drive time · Avg {avgSpd} {spdUnitStr} · Top{' '}
                  {maxSpd} {spdUnitStr}
                </Typography>
              </Box>
              <Typography
                sx={{
                  fontWeight: 800,
                  fontSize: '1.08rem',
                  color: isToday ? tok.accent.text : 'text.primary',
                  fontVariantNumeric: 'tabular-nums',
                  flexShrink: 0,
                }}
              >
                {distVal} {distUnitStr}
              </Typography>
            </Box>
          );
        })
      )}
    </Box>
  );
};

export default DailyTab;
