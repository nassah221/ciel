import { useState } from 'react';
import { Box, Menu, MenuItem, useTheme } from '@mui/material';
import ExpandMoreRoundedIcon from '@mui/icons-material/ExpandMoreRounded';
import { mapIconKey, mapIcons } from '../../map/core/preloadImages';

/**
 * The app's single vehicle selector — one compact control on every screen that
 * needs to choose a vehicle (Reports, Tracker Control). Pill rows clipped their
 * last name at 390px; a menu shows every vehicle in full.
 *
 * M3: tonal selection fill + accent border, 36px control-shell height, one icon set.
 */
const VehicleSelect = ({ devices = [], value, onChange, label = 'Select vehicle' }) => {
  const theme = useTheme();
  const { tokens: tok } = theme;
  const isDark = theme.palette.mode === 'dark';
  const [anchorEl, setAnchorEl] = useState(null);

  const active = devices.find((device) => Number(device.id) === Number(value)) || devices[0];

  return (
    <>
      <Box
        component="button"
        type="button"
        aria-label={label}
        aria-haspopup="listbox"
        aria-expanded={!!anchorEl}
        onClick={(event) => setAnchorEl(event.currentTarget)}
        sx={{
          position: 'relative',
          '&::after': {
            content: '""',
            position: 'absolute',
            top: '50%',
            left: '50%',
            transform: 'translate(-50%, -50%)',
            width: 'max(100%, 44px)',
            height: 'max(100%, 44px)',
          },
          appearance: 'none',
          cursor: 'pointer',
          display: 'inline-flex',
          alignItems: 'center',
          gap: '4px',
          height: 36,
          px: '10px',
          borderRadius: '999px',
          border: 'none',
          backgroundColor: tok.accent.soft,
          color: tok.accent.text,
          boxShadow: tok.shadow.badge,
          '--omp-btn-rest-bg': tok.accent.soft,
          outline: 'none',
          fontFamily: 'inherit',
          fontSize: '0.72rem',
          fontWeight: 800,
          maxWidth: '46%',
          minWidth: 0,
          whiteSpace: 'nowrap',
          flexShrink: 0,
          transition: `transform ${tok.motion.duration.fast}ms ${tok.motion.easing}, background-color ${tok.motion.duration.fast}ms ${tok.motion.easing}, box-shadow ${tok.motion.duration.fast}ms ${tok.motion.easing}`,
          '@media (hover: hover)': {
            '&:hover': { backgroundColor: tok.accent.softHover },
          },
          '&:active': { transform: tok.press.button },
        }}
      >
        <img
          src={mapIcons[mapIconKey(active?.category)]}
          alt=""
          style={{
            width: 15,
            height: 15,
            flexShrink: 0,
            filter: isDark ? 'brightness(0) invert(1)' : 'none',
          }}
        />
        <Box
          component="span"
          sx={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', minWidth: 0 }}
        >
          {active?.name}
        </Box>
        <ExpandMoreRoundedIcon
          sx={{
            fontSize: 14,
            flexShrink: 0,
            /* Tactile menu-trigger rule: the chevron flips with the menu. */
            transform: anchorEl ? 'rotate(180deg)' : 'rotate(0deg)',
            transition: `transform ${tok.motion.duration.fast}ms ${tok.motion.easing}`,
          }}
        />
      </Box>

      <Menu
        open={!!anchorEl}
        anchorEl={anchorEl}
        onClose={() => setAnchorEl(null)}
        slotProps={{
          paper: {
            sx: {
              mt: 1,
              minWidth: 200,
              borderRadius: '16px',
              border: 'none',
              boxShadow: tok.shadow.menu,
              backgroundColor: tok.surface.deck,
              backgroundImage: 'none',
            },
          },
        }}
      >
        {devices.map((device) => {
          const selected = Number(device.id) === Number(active?.id);
          return (
            <MenuItem
              key={device.id}
              selected={selected}
              onClick={() => {
                onChange?.(device.id);
                setAnchorEl(null);
              }}
              sx={{
                gap: '8px',
                mx: '6px',
                my: '2px',
                borderRadius: '10px',
                fontSize: '0.8rem',
                fontWeight: selected ? 700 : 600,
              }}
            >
              <img
                src={mapIcons[mapIconKey(device.category)]}
                alt=""
                style={{
                  width: 15,
                  height: 15,
                  filter: isDark ? 'brightness(0) invert(1)' : 'none',
                }}
              />
              <span>{device.name}</span>
            </MenuItem>
          );
        })}
      </Menu>
    </>
  );
};

export default VehicleSelect;
