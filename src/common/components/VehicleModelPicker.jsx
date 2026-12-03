import { Box, Typography, useTheme } from '@mui/material';
import DirectionsCarRoundedIcon from '@mui/icons-material/DirectionsCarRounded';

import { VEHICLE_PRESETS, getVehicleImageSrc } from '../util/vehicleModels';

const VehicleModelPicker = ({ value = 'auto', resolvedPresetId = null, onChange }) => {
  const theme = useTheme();
  const tok = theme.tokens;
  const darkMode = theme.palette.mode === 'dark';
  const ease = tok.motion.easing;
  const fast = tok.motion.duration.fast;

  const activeId = value && value !== 'auto' ? value : resolvedPresetId || 'none';

  const cardSx = (selected) => ({
    position: 'relative',
    appearance: 'none',
    border: 'none',
    margin: 0,
    p: 1.25,
    borderRadius: '12px',
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 0.75,
    minHeight: 112,
    cursor: 'pointer',
    textAlign: 'center',
    fontFamily: 'inherit',
    backgroundColor: selected ? tok.accent.soft : tok.control.fill,
    boxShadow: selected ? tok.shadow.cardSelected : tok.shadow.button,
    transition: `background-color ${fast}ms ${ease}, box-shadow ${fast}ms ${ease}, transform ${fast}ms ${ease}`,
    '@media (hover: hover) and (pointer: fine)': {
      '&:hover': {
        backgroundColor: selected ? tok.accent.softHover : tok.control.fillHover,
      },
    },
    '&:active': {
      transform: tok.press.button,
    },
  });

  return (
    <Box
      data-testid="vehicle-model-picker"
      sx={{
        display: 'grid',
        gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
        gap: 1.25,
      }}
    >
      {VEHICLE_PRESETS.map((preset) => {
        const selected = activeId === preset.id;
        return (
          <Box
            key={preset.id}
            component="button"
            type="button"
            data-testid={`vehicle-option-${preset.id}`}
            aria-pressed={selected}
            onClick={() => onChange(preset.id)}
            sx={cardSx(selected)}
          >
            <Box
              sx={{
                width: '100%',
                height: 62,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Box
                component="img"
                src={getVehicleImageSrc(preset, darkMode)}
                alt={`${preset.make} ${preset.model}`}
                draggable={false}
                sx={{
                  maxWidth: '92%',
                  maxHeight: '100%',
                  objectFit: 'contain',
                  pointerEvents: 'none',
                  userSelect: 'none',
                }}
              />
            </Box>
            <Box sx={{ width: '100%', minWidth: 0 }}>
              <Box
                sx={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '5px',
                  minWidth: 0,
                }}
              >
                <Box
                  component="span"
                  aria-hidden="true"
                  sx={{
                    width: 8,
                    height: 8,
                    borderRadius: '50%',
                    backgroundColor: preset.swatch,
                    boxShadow: tok.shadow.control,
                    flexShrink: 0,
                  }}
                />
                <Typography
                  sx={{
                    fontSize: '0.74rem',
                    fontWeight: selected ? 800 : 700,
                    color: selected ? tok.accent.text : tok.text.primary,
                    whiteSpace: 'nowrap',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                  }}
                >
                  {preset.shortLabel}
                </Typography>
              </Box>
              <Typography
                sx={{
                  fontSize: '0.66rem',
                  fontWeight: 600,
                  color: tok.text.secondary,
                  fontVariantNumeric: 'tabular-nums',
                  mt: '2px',
                }}
              >
                {`${preset.year} · ${preset.tankLiters} L`}
              </Typography>
            </Box>
          </Box>
        );
      })}

      <Box
        component="button"
        type="button"
        data-testid="vehicle-option-none"
        aria-pressed={activeId === 'none'}
        onClick={() => onChange('none')}
        sx={cardSx(activeId === 'none')}
      >
        <Box
          sx={{
            width: 44,
            height: 44,
            borderRadius: '14px',
            backgroundColor: tok.surface.well,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            color: activeId === 'none' ? tok.accent.text : tok.text.secondary,
            mt: 1,
          }}
        >
          <DirectionsCarRoundedIcon sx={{ fontSize: 22 }} />
        </Box>
        <Box sx={{ width: '100%' }}>
          <Typography
            sx={{
              fontSize: '0.74rem',
              fontWeight: activeId === 'none' ? 800 : 700,
              color: activeId === 'none' ? tok.accent.text : tok.text.primary,
            }}
          >
            Default Icon
          </Typography>
          <Typography
            sx={{
              fontSize: '0.66rem',
              fontWeight: 600,
              color: tok.text.secondary,
              mt: '2px',
            }}
          >
            Minimal fallback
          </Typography>
        </Box>
      </Box>
    </Box>
  );
};

export default VehicleModelPicker;
