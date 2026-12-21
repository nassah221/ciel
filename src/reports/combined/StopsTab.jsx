import { Box, Typography } from '@mui/material';
import PlaceRoundedIcon from '@mui/icons-material/PlaceRounded';
import AddressValue from '../../common/components/AddressValue';
import { formatDurationMs } from '../../common/util/duration';
import { formatDateTimeShort, formatTimeOnly } from './reportHelpers';

const StopsTab = ({ tok, styles, tabBodySx, report, renderInlineMapSubcontainer }) => {
  const { revealDataset, stops, openMapKey, toggleCardMap } = report;
  const { cardBase, selectableCard } = styles;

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
      {stops.length === 0 ? (
        <Box
          sx={{
            p: 2,
            borderRadius: '16px',
            ...cardBase,
            textAlign: 'center',
          }}
        >
          <Typography sx={{ fontWeight: 700, fontSize: '0.9rem' }}>
            No parking stops recorded in this period
          </Typography>
        </Box>
      ) : (
        stops.map((stop, idx) => {
          const cardKey = `stop-${stop.startTime}-${idx}`;
          const isSel = openMapKey === cardKey;
          return (
            <Box
              key={cardKey}
              onClick={() => toggleCardMap(cardKey, { pin: stop })}
              sx={{
                p: '12px 14px',
                borderRadius: '16px',
                ...selectableCard(isSel),
                display: 'flex',
                flexDirection: 'column',
                gap: 0.5,
              }}
            >
              <Box
                sx={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 1,
                }}
              >
                <Typography
                  sx={{
                    fontWeight: 800,
                    fontSize: '0.82rem',
                    fontVariantNumeric: 'tabular-nums',
                    minWidth: 0,
                    whiteSpace: 'normal',
                  }}
                >
                  {formatDateTimeShort(stop.startTime)} → {formatTimeOnly(stop.endTime)}
                </Typography>
                <Typography
                  component="span"
                  sx={{
                    fontFamily: '"Geist", -apple-system, BlinkMacSystemFont, sans-serif',
                    fontWeight: 800,
                    fontSize: '0.82rem',
                    color: 'text.primary',
                    fontVariantNumeric: 'tabular-nums',
                    whiteSpace: 'nowrap',
                    flexShrink: 0,
                  }}
                >
                  {formatDurationMs(stop.duration)}
                </Typography>
              </Box>

              <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5, minWidth: 0 }}>
                <PlaceRoundedIcon sx={{ fontSize: 16, color: 'text.secondary', flexShrink: 0 }} />
                <Typography
                  sx={{
                    fontSize: '0.78rem',
                    fontWeight: 600,
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap',
                  }}
                  title={stop.address || ''}
                >
                  <AddressValue
                    latitude={stop.latitude}
                    longitude={stop.longitude}
                    originalAddress={stop.address}
                  />
                </Typography>
              </Box>
              {renderInlineMapSubcontainer(cardKey)}
            </Box>
          );
        })
      )}
    </Box>
  );
};

export default StopsTab;
