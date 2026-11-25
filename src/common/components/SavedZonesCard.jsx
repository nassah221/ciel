import { useMemo, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { useNavigate } from 'react-router-dom';
import { Box, Typography, useTheme } from '@mui/material';
import AddRoundedIcon from '@mui/icons-material/AddRounded';
import PlaceRoundedIcon from '@mui/icons-material/PlaceRounded';

import { messagesActions } from '../../store';
import { useRestriction } from '../util/permissions';
import {
  disarmParkWatch,
  formatRadiusLabel,
  isParkWatch,
  isPositionInsideGeofence,
  parseCircleArea,
} from '../util/geofenceTypes';

/** WCAG 2.5.5 — 44x44 hit area via a transparent pseudo-element (keeps 30px pills). */
const HIT_44 = {
  position: 'relative',
  '&::after': {
    content: '""',
    position: 'absolute',
    top: '50%',
    left: '50%',
    width: 'max(100%, 44px)',
    height: 44,
    transform: 'translate(-50%, -50%)',
  },
};

const SavedZonesCard = () => {
  const theme = useTheme();
  const tok = theme.tokens;
  const dispatch = useDispatch();
  const navigate = useNavigate();

  const readonly = useRestriction('readonly');
  const geofences = useSelector((state) => state.geofences.items);
  const devices = useSelector((state) => state.devices.items);
  const positions = useSelector((state) => state.session.positions);
  const selectedId = useSelector((state) => state.devices.selectedId);

  const defaultDeviceId = selectedId ?? Object.keys(devices)[0] ?? null;
  const [busyWatchId, setBusyWatchId] = useState(null);
  const rule = `${tok.lineWidth} solid ${tok.hairline}`;
  const fast = tok.motion.duration.fast;
  const ease = tok.motion.easing;
  const pressTransition = `transform ${fast}ms ${ease}, background-color ${fast}ms ${ease}, color ${fast}ms ${ease}, opacity ${fast}ms ${ease}, filter ${fast}ms ${ease}`;

  const { parkWatches, savedZones } = useMemo(() => {
    const all = Object.values(geofences || {});
    return {
      parkWatches: all.filter(isParkWatch),
      savedZones: all
        .filter((item) => !isParkWatch(item))
        .sort((a, b) => String(a.name).localeCompare(String(b.name))),
    };
  }, [geofences]);

  const insideNamesFor = (zone) =>
    Object.values(devices || {})
      .filter((device) => {
        const position = positions?.[device.id];
        return position && isPositionInsideGeofence(zone, position.latitude, position.longitude);
      })
      .map((device) => device.name);

  const handleDisarm = async (watch) => {
    if (busyWatchId != null) return;
    setBusyWatchId(watch.id);
    try {
      await disarmParkWatch({ geofenceId: watch.id, dispatch });
      dispatch(messagesActions.push({ message: 'Park Watch disarmed', severity: 'success' }));
    } catch (error) {
      dispatch(
        messagesActions.push({
          message: error?.message || 'Failed to disarm Park Watch',
          severity: 'error',
        }),
      );
    } finally {
      setBusyWatchId(null);
    }
  };

  const pillSx = {
    appearance: 'none',
    cursor: 'pointer',
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    height: 30,
    px: 1.5,
    borderRadius: '999px',
    border: 'none',
    backgroundColor: tok.control.fill,
    color: tok.text.primary,
    boxShadow: tok.shadow.button,
    fontFamily: 'inherit',
    fontSize: '0.72rem',
    fontWeight: 700,
    transition: pressTransition,
    '&:active:not(:disabled)': { transform: tok.press.button },
    '&:disabled': { opacity: 0.55, cursor: 'default' },
    '@media (hover: hover) and (pointer: fine)': {
      '&:hover:not(:disabled)': { backgroundColor: tok.control.fillHover },
    },
    ...HIT_44,
  };

  const empty = parkWatches.length === 0 && savedZones.length === 0;

  return (
    <Box className="card-stack" data-testid="saved-zones-section">
      <Box
        sx={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 1,
          px: 1.75,
        }}
      >
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
          <PlaceRoundedIcon sx={{ fontSize: 17, color: tok.accent.text }} />
          <Typography sx={{ fontWeight: 800, fontSize: '0.82rem' }}>Saved Zones</Typography>
        </Box>

        {!readonly && (
          <Box
            component="button"
            type="button"
            data-testid="add-zone-btn"
            onClick={() =>
              navigate(
                defaultDeviceId
                  ? `/geofences?new=1&deviceId=${defaultDeviceId}`
                  : '/geofences?new=1',
              )
            }
            sx={{
              appearance: 'none',
              cursor: 'pointer',
              position: 'relative',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 0.5,
              height: 36,
              px: 1.5,
              borderRadius: '999px',
              border: 'none',
              backgroundColor: tok.accent.solid,
              color: tok.accent.onSolid,
              boxShadow: tok.shadow.primary,
              fontFamily: 'inherit',
              fontSize: '0.75rem',
              fontWeight: 800,
              transition: pressTransition,
              '@media (hover: hover) and (pointer: fine)': {
                '&:hover': { filter: 'brightness(1.06)' },
              },
              '&:active': { transform: tok.press.button },
              ...HIT_44,
            }}
          >
            <AddRoundedIcon sx={{ fontSize: 16 }} />
            <span>Add Zone</span>
          </Box>
        )}
      </Box>

      <Box
        sx={{
          backgroundColor: tok.surface.deck,
          borderRadius: '16px',
          border: 'none',
          boxShadow: tok.shadow.card,
          overflow: 'hidden',
        }}
      >
        {empty && (
          <Box
            sx={{
              px: 1.75,
              py: 2,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 1.5,
            }}
          >
            <Typography sx={{ fontSize: '0.76rem', color: 'text.secondary', lineHeight: 1.4 }}>
              No saved zones yet. Add Home, Work, or School for arrival and departure alerts.
            </Typography>
          </Box>
        )}

        {parkWatches.map((watch, index) => {
          const device = devices?.[watch.attributes?.deviceId];
          const radius = parseCircleArea(watch.area)?.radius || 100;
          return (
            <Box
              key={`park-${watch.id}`}
              sx={{
                display: 'grid',
                gridTemplateColumns: 'minmax(0, 1fr) auto',
                alignItems: 'center',
                gap: 1.5,
                px: 1.75,
                py: 1.15,
                borderTop: index > 0 ? rule : 'none',
              }}
            >
              <Box sx={{ minWidth: 0 }}>
                <Box sx={{ display: 'flex', alignItems: 'center', gap: '6px', minWidth: 0 }}>
                  <Box
                    sx={{
                      width: 8,
                      height: 8,
                      borderRadius: '999px',
                      flexShrink: 0,
                      backgroundColor: tok.amber.solid,
                    }}
                  />
                  <Typography
                    sx={{
                      fontWeight: 700,
                      fontSize: '0.8rem',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    Park Watch
                  </Typography>
                </Box>
                <Typography
                  sx={{
                    fontSize: '0.72rem',
                    color: 'text.secondary',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap',
                  }}
                >
                  {`${formatRadiusLabel(radius)} · ${device?.name || 'Active guard'}`}
                </Typography>
              </Box>
              {!readonly && (
                <Box
                  component="button"
                  type="button"
                  disabled={busyWatchId === watch.id}
                  onClick={() => handleDisarm(watch)}
                  sx={pillSx}
                >
                  {busyWatchId === watch.id ? 'Disarming…' : 'Disarm'}
                </Box>
              )}
            </Box>
          );
        })}

        {savedZones.map((zone, index) => {
          const circle = parseCircleArea(zone.area);
          const insideNames = insideNamesFor(zone);
          const offset = parkWatches.length + index;
          return (
            <Box
              key={`zone-${zone.id}`}
              sx={{
                display: 'grid',
                gridTemplateColumns: 'minmax(0, 1fr) auto',
                alignItems: 'center',
                gap: 1.5,
                px: 1.75,
                py: 1.15,
                borderTop: offset > 0 ? rule : 'none',
              }}
            >
              <Box sx={{ minWidth: 0 }}>
                <Box sx={{ display: 'flex', alignItems: 'center', gap: '6px', minWidth: 0 }}>
                  <Box
                    sx={{
                      width: 8,
                      height: 8,
                      borderRadius: '999px',
                      flexShrink: 0,
                      backgroundColor:
                        insideNames.length > 0 ? tok.emerald.solid : tok.accent.solid,
                    }}
                  />
                  <Typography
                    sx={{
                      fontWeight: 700,
                      fontSize: '0.8rem',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {zone.name}
                  </Typography>
                </Box>
                <Typography
                  sx={{
                    fontSize: '0.72rem',
                    color: 'text.secondary',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap',
                  }}
                >
                  {`${circle ? formatRadiusLabel(circle.radius) : 'Custom boundary'} · ${
                    insideNames.length > 0 ? `${insideNames.join(', ')} inside` : 'Outside zone'
                  }`}
                </Typography>
              </Box>
              <Box
                component="button"
                type="button"
                onClick={() => navigate(`/geofences?id=${zone.id}`)}
                sx={pillSx}
              >
                Edit
              </Box>
            </Box>
          );
        })}
      </Box>
    </Box>
  );
};

export default SavedZonesCard;
