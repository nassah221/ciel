import { useEffect, useRef } from 'react';
import { Box, Typography, useTheme } from '@mui/material';
import { prepareColorSwatchIcon } from '../../map/core/mapUtil';
import {
  getVehicleColorTheme,
  MARKER_PALETTE,
  VEHICLE_COLOR_THEMES,
} from '../../map/core/preloadImages';

const SWATCH_SIZE = 34;

const SpecularSwatchCanvas = ({ parkedHex, drivingHex }) => {
  const canvasRef = useRef(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const imageData = prepareColorSwatchIcon(parkedHex, drivingHex, SWATCH_SIZE);
    canvas.width = imageData.width;
    canvas.height = imageData.height;
    canvas.getContext('2d').putImageData(imageData, 0, 0);
  }, [parkedHex, drivingHex]);

  return (
    <canvas
      ref={canvasRef}
      style={{ width: SWATCH_SIZE, height: SWATCH_SIZE, display: 'block', pointerEvents: 'none' }}
    />
  );
};

const VehicleColorPicker = ({ value, onChange }) => {
  const tok = useTheme().tokens;
  const activeTheme = getVehicleColorTheme(value || 'auto');
  const parkedMeta = MARKER_PALETTE[activeTheme.parked];
  const drivingMeta = MARKER_PALETTE[activeTheme.driving];

  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 0.75 }}>
      <Box
        role="radiogroup"
        aria-label="Vehicle pointer color"
        sx={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          py: 0.5,
        }}
      >
        {VEHICLE_COLOR_THEMES.map((option) => {
          const selected = activeTheme.id === option.id;
          const pMeta = MARKER_PALETTE[option.parked];
          const dMeta = MARKER_PALETTE[option.driving];
          const ariaLabel = `${option.label}: ${pMeta.label} parked, ${dMeta.label} driving`;
          return (
            <Box
              key={option.id}
              component="button"
              type="button"
              role="radio"
              aria-checked={selected}
              aria-label={ariaLabel}
              title={ariaLabel}
              onClick={() => onChange(option.id)}
              sx={{
                position: 'relative',
                appearance: 'none',
                cursor: 'pointer',
                width: 38,
                height: 38,
                p: 0,
                border: 'none',
                borderRadius: '50%',
                backgroundColor: 'transparent',
                display: 'grid',
                placeItems: 'center',
                boxShadow: selected ? `0 0 0 2.5px ${tok.accent.solid}` : 'none',
                transition: `box-shadow ${tok.motion.duration.fast}ms ${tok.motion.easing}, transform ${tok.motion.duration.fast}ms ${tok.motion.easing}`,
                '@media (hover: hover) and (pointer: fine)': {
                  '&:hover': { transform: 'scale(1.06)' },
                },
                '&:active': { transform: tok.press.icon },
                '&::after': {
                  content: '""',
                  position: 'absolute',
                  inset: -4,
                },
              }}
            >
              <SpecularSwatchCanvas parkedHex={pMeta.fill} drivingHex={dMeta.fill} />
            </Box>
          );
        })}
      </Box>
      <Typography
        variant="caption"
        sx={{
          fontSize: '0.7rem',
          fontWeight: 600,
          color: 'text.secondary',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
        }}
      >
        <span>{`Parked: ${parkedMeta.label}`}</span>
        <span>{`Driving: ${drivingMeta.label}`}</span>
      </Typography>
    </Box>
  );
};

export default VehicleColorPicker;
