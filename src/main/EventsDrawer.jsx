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
import { formatNotificationTitle, formatTime } from '../common/util/formatter';
import { useTranslation } from '../common/components/LocalizationProvider';
import { eventsActions } from '../store';

// RCONF readbacks are protocol noise — they surface as a single plain label.
const isConfigReadback = (event) => {
  const result = String(event.attributes?.result || '');
  return event.type === 'commandResult' && (result.includes('ID:') || result.includes('MODE:'));
};

const renderEventIcon = (event) => {
  const sx = { fontSize: 17 };
  if (isConfigReadback(event)) return <SettingsRounded sx={sx} />;
  switch (event.type) {
    case 'ignitionOn':
      return <PowerSettingsNewRounded sx={sx} />;
    case 'ignitionOff':
      return <LocalParkingRounded sx={sx} />;
    case 'deviceOverspeed':
      return <SpeedRounded sx={sx} />;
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

  const formatType = (event) => {
    if (isConfigReadback(event)) {
      return 'Settings Synced';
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
      PaperProps={{
        sx: { backgroundColor: tok.surface.page, width: theme.dimensions.eventsDrawerWidth },
      }}
    >
      <Box
        sx={{
          display: 'flex',
          alignItems: 'center',
          gap: 1,
          px: 2,
          py: 1.5,
          borderBottom: `1px solid ${tok.hairline}`,
        }}
      >
        <Typography
          sx={{
            flexGrow: 1,
            fontFamily: '"Plus Jakarta Sans", sans-serif',
            fontSize: '0.95rem',
            fontWeight: 800,
          }}
        >
          {t('reportEvents')}
        </Typography>
        <IconButton
          size="small"
          onClick={() => dispatch(eventsActions.deleteAll())}
          sx={{ width: 32, height: 32, borderRadius: '10px', color: tok.crimson.text }}
        >
          <DeleteOutlineRounded sx={{ fontSize: 18 }} />
        </IconButton>
      </Box>
      <List sx={{ px: 1.5, py: 1.5 }} disablePadding>
        {events.map((event) => (
          <ListItemButton
            key={event.id}
            onClick={() => navigate(`/event/${event.id}`)}
            disabled={!event.id}
            sx={{
              gap: 1.25,
              p: '10px 12px',
              mb: 1,
              borderRadius: '12px',
              backgroundColor: tok.surface.deck,
              border: `1px solid ${tok.hairline}`,
              alignItems: 'center',
              '&.Mui-disabled': { opacity: 0.6 },
            }}
          >
            <Box
              sx={{
                width: 32,
                height: 32,
                borderRadius: '8px',
                backgroundColor: tok.surface.well,
                color: tok.accent.text,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0,
              }}
            >
              {renderEventIcon(event)}
            </Box>
            <Box sx={{ flex: 1, minWidth: 0 }}>
              <Typography
                sx={{
                  fontSize: '0.78rem',
                  fontWeight: 700,
                  color: 'text.primary',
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
                  color: 'text.secondary',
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
              sx={{ width: 28, height: 28, borderRadius: '8px', color: 'text.secondary' }}
            >
              <DeleteOutlineRounded sx={{ fontSize: 16 }} />
            </IconButton>
          </ListItemButton>
        ))}
      </List>
    </Drawer>
  );
};

export default EventsDrawer;
