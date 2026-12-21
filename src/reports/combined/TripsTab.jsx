import { Box, Typography } from '@mui/material';
import ReplayRoundedIcon from '@mui/icons-material/ReplayRounded';
import AddressValue from '../../common/components/AddressValue';
import { distanceFromMeters, speedFromKnots } from '../../common/util/converter';
import { formatDurationMs } from '../../common/util/duration';
import {
  TripMetricCell,
  formatDateTimeShort,
  formatKm,
  formatTimeOnly,
  hitArea,
} from './reportHelpers';

const TripsTab = ({ tok, styles, tabBodySx, report, renderInlineMapSubcontainer }) => {
  const {
    navigate,
    activeDeviceId,
    positionsByDevice,
    distanceUnit,
    speedUnit,
    distUnitStr,
    spdUnitStr,
    revealDataset,
    trips,
    routePositions,
    fuelCostPerKm,
    openMapKey,
    toggleCardMap,
  } = report;

  const { cardBase, divider, selectableCard } = styles;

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
      {trips.length === 0 ? (
        <Box
          sx={{
            p: 2,
            borderRadius: '16px',
            ...cardBase,
            textAlign: 'center',
          }}
        >
          <Typography sx={{ fontWeight: 700, fontSize: '0.9rem' }}>
            No trips recorded in this period
          </Typography>
        </Box>
      ) : (
        trips.map((trip, idx) => {
          const cardKey = `trip-${trip.startTime}-${idx}`;
          const isSel = openMapKey === cardKey;
          const distKm = formatKm(distanceFromMeters(trip.distance || 0, distanceUnit));
          const tripCostPkr =
            fuelCostPerKm > 0 && (trip.distance || 0) > 200
              ? Math.round(((trip.distance || 0) / 1000) * fuelCostPerKm)
              : null;
          const avgSpd = Math.round(speedFromKnots(trip.averageSpeed || 0, speedUnit));
          const maxSpd = Math.round(speedFromKnots(trip.maxSpeed || 0, speedUnit));
          const firstRoutePos = routePositions[0];
          const lastRoutePos =
            routePositions[routePositions.length - 1] || positionsByDevice?.[activeDeviceId];
          const startLat = trip.startLat ?? firstRoutePos?.latitude;
          const startLon = trip.startLon ?? firstRoutePos?.longitude;
          const startAddr = trip.startAddress || firstRoutePos?.address;
          const endLat = trip.endLat ?? lastRoutePos?.latitude;
          const endLon = trip.endLon ?? lastRoutePos?.longitude;
          const endAddr = trip.endAddress || lastRoutePos?.address;
          return (
            <Box
              key={cardKey}
              onClick={() => toggleCardMap(cardKey, { trip })}
              sx={{
                p: '12px 14px',
                borderRadius: '16px',
                ...selectableCard(isSel),
                display: 'flex',
                flexDirection: 'column',
                gap: 1,
              }}
            >
              <Box
                component="button"
                type="button"
                aria-expanded={isSel}
                onClick={(e) => {
                  e.stopPropagation();
                  toggleCardMap(cardKey, { trip });
                }}
                sx={{
                  appearance: 'none',
                  background: 'transparent',
                  border: 'none',
                  p: 0,
                  m: 0,
                  width: '100%',
                  borderRadius: '8px',
                  cursor: 'pointer',
                  fontFamily: 'inherit',
                  color: 'inherit',
                  textAlign: 'left',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 1,
                  '&:focus-visible': {
                    outline: `2px solid ${tok.focusRing}`,
                    outlineOffset: '2px',
                  },
                }}
              >
                <Typography
                  sx={{
                    fontWeight: 600,
                    fontSize: '0.78rem',
                    color: tok.text.secondary,
                    fontVariantNumeric: 'tabular-nums',
                    minWidth: 0,
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap',
                  }}
                >
                  {formatDateTimeShort(trip.startTime)} → {formatTimeOnly(trip.endTime)}
                </Typography>
                <Box
                  component="span"
                  sx={{
                    display: 'inline-flex',
                    alignItems: 'baseline',
                    gap: '5px',
                    whiteSpace: 'nowrap',
                    flexShrink: 0,
                    fontVariantNumeric: 'tabular-nums',
                  }}
                >
                  <Typography
                    component="span"
                    sx={{
                      fontFamily: '"Geist", -apple-system, BlinkMacSystemFont, sans-serif',
                      fontWeight: 800,
                      fontSize: '0.86rem',
                      color: 'text.primary',
                    }}
                  >
                    {distKm} {distUnitStr}
                  </Typography>
                  {tripCostPkr != null && (
                    <Typography
                      component="span"
                      data-testid="trip-fuel-cost"
                      sx={{
                        fontSize: '0.72rem',
                        fontWeight: 600,
                        color: tok.text.secondary,
                      }}
                    >
                      {`· ~Rs. ${tripCostPkr.toLocaleString()}`}
                    </Typography>
                  )}
                </Box>
              </Box>

              {/* Start -> End Flight-Itinerary Route Timeline */}
              <Box
                sx={{
                  display: 'grid',
                  gridTemplateColumns: '14px minmax(0, 1fr)',
                  columnGap: '8px',
                  alignItems: 'stretch',
                }}
              >
                <Box
                  sx={{
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    py: '5px',
                  }}
                >
                  <Box
                    sx={{
                      width: 8,
                      height: 8,
                      borderRadius: '50%',
                      backgroundColor: tok.emerald.solid,
                      flexShrink: 0,
                    }}
                  />
                  <Box
                    sx={{
                      width: 0,
                      flex: 1,
                      my: '3px',
                      borderLeft: `1.5px dashed ${tok.hairlineStrong}`,
                    }}
                  />
                  <Box
                    sx={{
                      width: 8,
                      height: 8,
                      borderRadius: '50%',
                      backgroundColor: tok.accent.solid,
                      flexShrink: 0,
                    }}
                  />
                </Box>
                <Box sx={{ display: 'flex', flexDirection: 'column', gap: 0.75, minWidth: 0 }}>
                  <Typography
                    sx={{
                      fontSize: '0.78rem',
                      fontWeight: 600,
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      whiteSpace: 'nowrap',
                    }}
                    title={startAddr || ''}
                  >
                    <AddressValue
                      latitude={startLat}
                      longitude={startLon}
                      originalAddress={startAddr}
                    />
                  </Typography>
                  <Typography
                    sx={{
                      fontSize: '0.78rem',
                      fontWeight: 600,
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      whiteSpace: 'nowrap',
                    }}
                    title={endAddr || ''}
                  >
                    <AddressValue latitude={endLat} longitude={endLon} originalAddress={endAddr} />
                  </Typography>
                </Box>
              </Box>

              {renderInlineMapSubcontainer(cardKey)}

              <Box
                sx={{
                  display: 'grid',
                  gridTemplateColumns: 'minmax(0, 1fr) auto',
                  alignItems: 'center',
                  columnGap: '10px',
                  mt: 0.5,
                  pt: 1.1,
                  borderTop: divider,
                }}
              >
                <Box
                  data-testid="trip-metric-well"
                  sx={{
                    minWidth: 0,
                    display: 'grid',
                    gridTemplateColumns: 'repeat(3, minmax(0, 1fr))',
                  }}
                >
                  <TripMetricCell
                    first
                    label="Time"
                    value={formatDurationMs(trip.duration)}
                    divider={divider}
                  />
                  <TripMetricCell label="Avg" value={avgSpd} unit={spdUnitStr} divider={divider} />
                  <TripMetricCell label="Top" value={maxSpd} unit={spdUnitStr} />
                </Box>

                <Box
                  component="button"
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    navigate(
                      `/replay?deviceId=${activeDeviceId}&from=${encodeURIComponent(
                        trip.startTime,
                      )}&to=${encodeURIComponent(trip.endTime)}`,
                    );
                  }}
                  sx={{
                    appearance: 'none',
                    cursor: 'pointer',
                    position: 'relative',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 0.5,
                    height: 34,
                    px: '14px',
                    borderRadius: '999px',
                    border: 'none',
                    backgroundColor: tok.accent.solid,
                    color: tok.accent.onSolid,
                    boxShadow: tok.shadow.primary,
                    fontFamily: 'inherit',
                    fontSize: '0.7rem',
                    fontWeight: 700,
                    flexShrink: 0,
                    transition: `transform ${tok.motion.duration.fast}ms ${tok.motion.easing}, filter ${tok.motion.duration.fast}ms ${tok.motion.easing}`,
                    '@media (hover: hover) and (pointer: fine)': {
                      '&:hover': { filter: 'brightness(1.06)' },
                    },
                    '&:active': { transform: tok.press.button },
                    ...hitArea,
                  }}
                  title="Replay this trip"
                >
                  <ReplayRoundedIcon sx={{ fontSize: 16 }} />
                  <span>Replay</span>
                </Box>
              </Box>
            </Box>
          );
        })
      )}
    </Box>
  );
};

export default TripsTab;
