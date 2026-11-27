import { useDispatch, useSelector } from 'react-redux';
import { useNavigate } from 'react-router-dom';
import { Drawer, Box, IconButton, List, ListItemButton, Typography, useTheme } from '@mui/material';
import DeleteOutlineRounded from '@mui/icons-material/DeleteOutlineRounded';
import NotificationsNoneRounded from '@mui/icons-material/NotificationsNoneRounded';
import PowerSettingsNewRounded from '@mui/icons-material/PowerSettingsNewRounded';
import LocalParkingRounded from '@mui/icons-material/LocalParkingRounded';
import SpeedRounded from '@mui/icons-material/SpeedRounded';
import NotificationsActiveRounded from '@mui/icons-material/NotificationsActiveRounded';
import SettingsRounded from '@mui/icons-material/SettingsRounded';
import CloseRounded from '@mui/icons-material/CloseRounded';
import PlaceRounded from '@mui/icons-material/PlaceRounded';
import ShieldRounded from '@mui/icons-material/ShieldRounded';
import { formatNotificationTitle, formatTime } from '../common/util/formatter';
import { isParkWatch } from '../common/util/geofenceTypes';
import { useTranslation } from '../common/components/LocalizationProvider';
import { eventsActions } from '../store';

// RCONF readbacks are protocol noise — they surface as a single plain label.
const isConfigReadback = (event) => {
  const result = String(event.attributes?.result || '');
  return event.type === 'commandResult' && (result.includes('ID:') || result.includes('MODE:'));
};

const renderEventIcon = (event, geofences) => {
  const sx = { fontSize: 18 };
  if (isConfigReadback(event)) return <SettingsRounded sx={sx} />;
  switch (event.type) {
    case 'ignitionOn':
      return <PowerSettingsNewRounded sx={sx} />;
    case 'ignitionOff':
      return <LocalParkingRounded sx={sx} />;
    case 'deviceOverspeed':
      return <SpeedRounded sx={sx} />;
    case 'geofenceEnter':
      return <PlaceRounded sx={sx} />;
    case 'geofenceExit':
      return isParkWatch(geofences?.[event.geofenceId]) ? (
        <ShieldRounded sx={sx} />
      ) : (
        <PlaceRounded sx={sx} />
      );
    case 'alarm':
      return <NotificationsActiveRounded sx={sx} />;
    default:
      return <NotificationsNoneRounded sx={sx} />;
  }
};

const EventsDrawer = ({ open, onClose }) => {
  const theme = useTheme();
  const tok = theme.tokens;
  const navigate = useNavigate();
  const dispatch = useDispatch();
  const t = useTranslation();

  const devices = useSelector((state) => state.devices.items);
  const events = useSelector((state) => state.events.items);
  const geofences = useSelector((state) => state.geofences.items);

  const visibleEvents = events.filter(
    (ev) => !(ev.type === 'geofenceEnter' && isParkWatch(geofences[ev.geofenceId])),
  );

  const formatType = (event) => {
    if (isConfigReadback(event)) {
      return 'Settings Synced';
    }
    if (event.type === 'geofenceEnter') {
      const gf = geofences[event.geofenceId];
      return gf?.name ? `Entered ${gf.name}` : 'Zone Entered';
    }
    if (event.type === 'geofenceExit') {
      const gf = geofences[event.geofenceId];
      if (isParkWatch(gf)) return 'Park Watch Triggered';
      return gf?.name ? `Left ${gf.name}` : 'Zone Exited';
    }
    return formatNotificationTitle(t, {
      type: event.type,
      attributes: {
        alarms: event.attributes.alarm,
      },
    });
  };

  return (
    <Drawer
      anchor="right"
      open={open}
      onClose={onClose}
      // 240ms in = tok.motion.duration.modal, 150ms out = tok.motion.duration.fast.
      // Slide's default easing is theme.transitions.easing.easeOut/sharp, both
      // repointed at tokens.motion.easing in src/common/theme/index.js.
      transitionDuration={{ enter: tok.motion.duration.modal, exit: tok.motion.duration.fast }}
      slotProps={{
        // The scrim keeps its token opacity fade; the 2px backdrop-filter is what
        // forces a WebGL re-blur of the MapLibre canvas on every open frame.
        backdrop: {
          sx: { backdropFilter: 'none' },
        },
        paper: {
          sx: {
            top: 12,
            right: 12,
            bottom: theme.dimensions.floatingNavBottomCss,
            height: 'auto',
            width: `min(${theme.dimensions.eventsDrawerWidth}, calc(100vw - 24px))`,
            borderRadius: '24px',
            backgroundColor: tok.surface.sheetGlass,
            backgroundImage: 'none',
            backdropFilter: tok.glass.sheetFilter,
            WebkitBackdropFilter: tok.glass.sheetFilter,
            '@media (prefers-reduced-transparency: reduce)': {
              backgroundColor: tok.surface.deck,
              backdropFilter: 'none',
              WebkitBackdropFilter: 'none',
            },
            '@media (prefers-contrast: more)': {
              backgroundColor: tok.surface.deck,
              backdropFilter: 'none',
              WebkitBackdropFilter: 'none',
              border: tok.glass.contrastBorder,
            },
            boxShadow: tok.shadow.glassSheet,
            border: 'none',
            overflow: 'hidden',
          },
        },
        // Promote only for the duration of the slide, then release the layer.
        transition: {
          onEnter: (node) => {
            node.style.willChange = 'transform';
          },
          onEntered: (node) => {
            node.style.willChange = 'auto';
          },
          onExit: (node) => {
            node.style.willChange = 'transform';
          },
          onExited: (node) => {
            node.style.willChange = 'auto';
          },
        },
      }}
    >
      <Box
        sx={{
          display: 'flex',
          alignItems: 'center',
          gap: 1,
          px: 2,
          py: 1.5,
          borderBottom: `${tok.lineWidth} solid ${tok.surface.glassDivider}`,
          flexShrink: 0,
        }}
      >
        <Typography
          sx={{
            flexGrow: 1,
            fontFamily: '"Plus Jakarta Sans", "Inter", sans-serif',
            fontSize: '0.82rem',
            fontWeight: 800,
          }}
        >
          {t('reportEvents')}
        </Typography>
        {events.length > 0 && (
          <IconButton
            size="small"
            aria-label="Clear all events"
            onClick={() => dispatch(eventsActions.deleteAll())}
            sx={{
              width: 32,
              height: 32,
              borderRadius: '8px',
              color: tok.crimson.text,
              '&:active': { transform: tok.press.icon },
            }}
          >
            <DeleteOutlineRounded sx={{ fontSize: 18 }} />
          </IconButton>
        )}
        <IconButton
          size="small"
          aria-label="Close events"
          onClick={onClose}
          sx={{
            width: 32,
            height: 32,
            mr: '-11px',
            borderRadius: '8px',
            color: tok.text.secondary,
            '&:active': { transform: tok.press.icon },
          }}
        >
          <CloseRounded sx={{ fontSize: 18 }} />
        </IconButton>
      </Box>
      {visibleEvents.length === 0 ? (
        <Box
          sx={{
            flexGrow: 1,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 1,
            px: 3,
            pb: '32px',
            textAlign: 'center',
          }}
        >
          <Box
            sx={{
              width: 40,
              height: 40,
              borderRadius: '10px',
              backgroundColor: tok.surface.well,
              color: tok.neutral.text,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <NotificationsNoneRounded sx={{ fontSize: 20 }} />
          </Box>
          <Typography
            sx={{
              fontFamily: '"Plus Jakarta Sans", "Inter", sans-serif',
              fontSize: '0.82rem',
              fontWeight: 800,
              color: 'text.primary',
            }}
          >
            No events yet
          </Typography>
        </Box>
      ) : (
        <List sx={{ px: 2, py: 1.5 }} disablePadding>
          {visibleEvents.map((event) => (
            <ListItemButton
              key={event.id}
              onClick={() => navigate(`/event/${event.id}`)}
              disabled={!event.id}
              sx={{
                gap: 1.25,
                p: '12px',
                mb: 1,
                borderRadius: '12px',
                backgroundColor: tok.surface.glassControl,
                border: 'none',
                boxShadow: tok.shadow.glassControl,
                alignItems: 'center',
                transition: `transform ${tok.motion.duration.fast}ms ${tok.motion.easing}, background-color ${tok.motion.duration.fast}ms ${tok.motion.easing}`,
                '@media (hover: hover) and (pointer: fine)': {
                  '&:hover': {
                    backgroundColor: tok.surface.glassControlHover,
                  },
                },
                '&:active': { transform: tok.press.card },
                '&.Mui-disabled': { opacity: 0.6, boxShadow: 'none' },
                '&:last-of-type': { mb: 0 },
              }}
            >
              <Box
                sx={{
                  width: 32,
                  height: 32,
                  borderRadius: '8px',
                  backgroundColor: tok.surface.glassWell,
                  boxShadow: tok.shadow.glassWell,
                  color: tok.accent.onGlassText,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexShrink: 0,
                }}
              >
                {renderEventIcon(event, geofences)}
              </Box>
              <Box sx={{ flex: 1, minWidth: 0 }}>
                <Typography
                  sx={{
                    fontSize: '0.78rem',
                    fontWeight: 700,
                    color: tok.text.primary,
                    whiteSpace: 'nowrap',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                  }}
                >
                  {`${devices[event.deviceId]?.name || 'Vehicle'} · ${formatType(event)}`}
                </Typography>
                <Typography
                  sx={{
                    fontSize: '0.68rem',
                    fontWeight: 600,
                    color: tok.text.onGlassSecondary,
                    fontVariantNumeric: 'tabular-nums',
                  }}
                >
                  {formatTime(event.eventTime, 'seconds')}
                </Typography>
              </Box>
              <IconButton
                size="small"
                aria-label={t('sharedRemove')}
                onClick={(e) => {
                  e.stopPropagation();
                  dispatch(eventsActions.delete(event));
                }}
                sx={{
                  width: 28,
                  height: 28,
                  borderRadius: '8px',
                  color: tok.text.onGlassSecondary,
                  '&:active': { transform: tok.press.icon },
                }}
              >
                <DeleteOutlineRounded sx={{ fontSize: 16 }} />
              </IconButton>
            </ListItemButton>
          ))}
        </List>
      )}
    </Drawer>
  );
};

export default EventsDrawer;
