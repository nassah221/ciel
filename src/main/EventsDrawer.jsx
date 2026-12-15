import { useEffect, useMemo, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { useNavigate } from 'react-router-dom';
import dayjs from 'dayjs';
import {
  Drawer,
  Box,
  CircularProgress,
  IconButton,
  List,
  ListItemButton,
  Typography,
  useTheme,
} from '@mui/material';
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
import { formatNotificationTitle } from '../common/util/formatter';
import { isParkWatch } from '../common/util/geofenceTypes';
import { triggerHaptic } from '../common/util/haptics';
import { useTranslation } from '../common/components/LocalizationProvider';
import { eventsActions } from '../store';

const NOISE_TYPES = new Set(['deviceMoving', 'deviceStopped']);
const MAX_DRAWER_EVENTS = 40;
const HISTORY_DAYS = 7;

// RCONF readbacks are protocol noise — they surface as a single plain label.
const isConfigReadback = (event) => {
  const result = String(event.attributes?.result || '');
  return event.type === 'commandResult' && (result.includes('ID:') || result.includes('MODE:'));
};

const formatRelativeEventTime = (iso) => {
  if (!iso) return '';
  const d = dayjs(iso);
  if (d.isSame(dayjs(), 'day')) return `Today · ${d.format('h:mm A')}`;
  if (d.isSame(dayjs().subtract(1, 'day'), 'day')) return `Yesterday · ${d.format('h:mm A')}`;
  return d.format('MMM D · h:mm A');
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

const eventToneColor = (event, geofences, tok) => {
  if (event.type === 'alarm') return tok.crimson.text;
  if (event.type === 'geofenceExit') {
    return isParkWatch(geofences?.[event.geofenceId]) ? tok.crimson.text : tok.amber.text;
  }
  if (event.type === 'deviceOverspeed') return tok.amber.text;
  if (event.type === 'ignitionOn' || event.type === 'geofenceEnter') return tok.emerald.text;
  return tok.accent.onGlassText;
};

const EventsDrawer = ({ open, onClose }) => {
  const theme = useTheme();
  const tok = theme.tokens;
  const navigate = useNavigate();
  const dispatch = useDispatch();
  const t = useTranslation();

  const devices = useSelector((state) => state.devices.items);
  const liveEvents = useSelector((state) => state.events.items);
  const geofences = useSelector((state) => state.geofences.items);

  const [historyEvents, setHistoryEvents] = useState([]);
  const [loadingHistory, setLoadingHistory] = useState(false);
  const [fetchError, setFetchError] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);
  const [dismissedIds, setDismissedIds] = useState(() => new Set());
  const [clearedBeforeMs, setClearedBeforeMs] = useState(0);

  const deviceIdList = useMemo(() => Object.keys(devices || {}), [devices]);

  useEffect(() => {
    if (!open || deviceIdList.length === 0) return undefined;
    const controller = new AbortController();
    setLoadingHistory(true);
    setFetchError(false);

    const to = new Date().toISOString();
    const from = new Date(Date.now() - HISTORY_DAYS * 86400000).toISOString();
    const params = new URLSearchParams({ from, to });
    deviceIdList.forEach((id) => params.append('deviceId', id));

    fetch(`api/reports/events?${params.toString()}`, {
      headers: { Accept: 'application/json' },
      signal: controller.signal,
    })
      .then((res) => {
        if (!res.ok) throw new Error(`Events request failed: ${res.status}`);
        return res.json();
      })
      .then((rows) => {
        if (!controller.signal.aborted) {
          setHistoryEvents(Array.isArray(rows) ? rows : []);
        }
      })
      .catch((err) => {
        if (!controller.signal.aborted && err?.name !== 'AbortError') {
          setFetchError(true);
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoadingHistory(false);
      });

    return () => {
      controller.abort();
    };
  }, [open, deviceIdList, reloadKey]);

  const visibleEvents = useMemo(() => {
    const byId = new Map();
    [...liveEvents, ...historyEvents].forEach((ev) => {
      if (!ev || ev.id == null) return;
      if (NOISE_TYPES.has(ev.type)) return;
      if (ev.type === 'geofenceEnter' && isParkWatch(geofences[ev.geofenceId])) return;
      if (dismissedIds.has(ev.id)) return;
      if (clearedBeforeMs > 0 && new Date(ev.eventTime).getTime() <= clearedBeforeMs) return;
      if (!byId.has(ev.id)) {
        byId.set(ev.id, ev);
      }
    });
    return Array.from(byId.values())
      .sort((a, b) => new Date(b.eventTime).getTime() - new Date(a.eventTime).getTime())
      .slice(0, MAX_DRAWER_EVENTS);
  }, [liveEvents, historyEvents, geofences, dismissedIds, clearedBeforeMs]);

  const formatType = (event) => {
    if (isConfigReadback(event)) {
      return 'Settings Synced';
    }
    if (event.type === 'ignitionOn') return 'Engine Started';
    if (event.type === 'ignitionOff') return 'Vehicle Parked';
    if (event.type === 'geofenceEnter') {
      const gf = geofences[event.geofenceId];
      return gf?.name ? `Entered ${gf.name}` : 'Zone Entered';
    }
    if (event.type === 'geofenceExit') {
      const gf = geofences[event.geofenceId];
      if (isParkWatch(gf)) return 'Park Watch Triggered';
      return gf?.name ? `Left ${gf.name}` : 'Zone Exited';
    }
    if (event.type === 'alarm') {
      const alarmKey = event.attributes?.alarm;
      if (alarmKey === 'powerCut' || alarmKey === 'powerOff') return 'Battery Unplugged';
      if (alarmKey === 'vibration' || alarmKey === 'tampering' || alarmKey === 'shock') {
        return 'Shock Alarm';
      }
      if (alarmKey === 'door') return 'Door Opened';
      if (alarmKey === 'movement' || alarmKey === 'tow') return 'Movement Alert';
      if (alarmKey === 'sos') return 'SOS Emergency';
      if (alarmKey === 'accident') return 'Collision Alert';
      if (alarmKey === 'gpsAntennaCut') return 'GPS Antenna Tamper';
      if (alarmKey === 'removing') return 'Tamper Alarm';
    }
    return formatNotificationTitle(t, {
      type: event.type,
      attributes: {
        alarms: event.attributes?.alarm,
      },
    });
  };

  const handleClearAll = () => {
    triggerHaptic('selection');
    dispatch(eventsActions.deleteAll());
    setClearedBeforeMs(Date.now());
  };

  const handleDismissOne = (event) => {
    triggerHaptic('selection');
    dispatch(eventsActions.delete(event));
    setDismissedIds((prev) => {
      const next = new Set(prev);
      next.add(event.id);
      return next;
    });
  };

  return (
    <Drawer
      anchor="right"
      open={open}
      onClose={onClose}
      transitionDuration={{ enter: tok.motion.duration.modal, exit: tok.motion.duration.fast }}
      slotProps={{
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
            backgroundImage: tok.surface.glassSheen,
            backdropFilter: tok.glass.sheetFilter,
            WebkitBackdropFilter: tok.glass.sheetFilter,
            '@media (prefers-reduced-transparency: reduce)': {
              backgroundColor: tok.surface.deck,
              backgroundImage: 'none',
              backdropFilter: 'none',
              WebkitBackdropFilter: 'none',
            },
            '@media (prefers-contrast: more)': {
              backgroundColor: tok.surface.deck,
              backgroundImage: 'none',
              backdropFilter: 'none',
              WebkitBackdropFilter: 'none',
              border: tok.glass.contrastBorder,
            },
            boxShadow: tok.shadow.glassSheet,
            border: 'none',
            overflow: 'hidden',
            display: 'flex',
            flexDirection: 'column',
          },
        },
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
            fontFamily: '"Geist", -apple-system, BlinkMacSystemFont, sans-serif',
            fontSize: '0.82rem',
            fontWeight: 800,
          }}
        >
          {t('reportEvents')}
        </Typography>
        {visibleEvents.length > 0 && (
          <IconButton
            size="small"
            aria-label="Clear all events"
            onClick={handleClearAll}
            sx={{
              width: 32,
              height: 32,
              position: 'relative',
              overflow: 'visible',
              borderRadius: '8px',
              color: tok.crimson.text,
              '&::after': { content: '""', position: 'absolute', inset: '-6px' },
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
            position: 'relative',
            overflow: 'visible',
            borderRadius: '8px',
            color: tok.text.secondary,
            '&::after': { content: '""', position: 'absolute', inset: '-6px' },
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
          {loadingHistory ? (
            <CircularProgress size={22} sx={{ color: tok.accent.text }} />
          ) : fetchError ? (
            <>
              <Box
                sx={{
                  width: 40,
                  height: 40,
                  borderRadius: '10px',
                  backgroundColor: tok.crimson.soft,
                  color: tok.crimson.text,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <NotificationsNoneRounded sx={{ fontSize: 20 }} />
              </Box>
              <Typography
                sx={{
                  fontFamily: '"Geist", -apple-system, BlinkMacSystemFont, sans-serif',
                  fontSize: '0.82rem',
                  fontWeight: 800,
                  color: 'text.primary',
                }}
              >
                Couldn&apos;t load recent events
              </Typography>
              <Box
                component="button"
                type="button"
                onClick={() => {
                  triggerHaptic('selection');
                  setReloadKey((key) => key + 1);
                }}
                sx={{
                  appearance: 'none',
                  cursor: 'pointer',
                  minHeight: 44,
                  px: 2,
                  borderRadius: '999px',
                  border: 'none',
                  backgroundColor: tok.control.fill,
                  boxShadow: tok.shadow.button,
                  color: 'text.primary',
                  fontFamily: 'inherit',
                  fontSize: '0.76rem',
                  fontWeight: 700,
                  transition: `transform ${tok.motion.duration.fast}ms ${tok.motion.easing}, background-color ${tok.motion.duration.fast}ms ${tok.motion.easing}`,
                  '&:active': { transform: tok.press.button },
                  '@media (hover: hover) and (pointer: fine)': {
                    '&:hover': { backgroundColor: tok.control.fillHover },
                  },
                }}
              >
                Retry
              </Box>
            </>
          ) : (
            <>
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
                  fontFamily: '"Geist", -apple-system, BlinkMacSystemFont, sans-serif',
                  fontSize: '0.82rem',
                  fontWeight: 800,
                  color: 'text.primary',
                }}
              >
                No events in last 7 days
              </Typography>
            </>
          )}
        </Box>
      ) : (
        <>
          {fetchError && (
            <Box
              sx={{
                display: 'flex',
                alignItems: 'center',
                gap: 1,
                mx: 2,
                mt: 1.5,
                px: 1.5,
                py: 1,
                borderRadius: '12px',
                backgroundColor: tok.crimson.soft,
                boxShadow: tok.shadow.badge,
              }}
            >
              <Typography
                sx={{ flex: 1, fontSize: '0.72rem', fontWeight: 700, color: tok.crimson.text }}
              >
                Couldn&apos;t refresh recent events
              </Typography>
              <Box
                component="button"
                type="button"
                onClick={() => {
                  triggerHaptic('selection');
                  setReloadKey((key) => key + 1);
                }}
                sx={{
                  appearance: 'none',
                  cursor: 'pointer',
                  minHeight: 44,
                  px: 1.5,
                  borderRadius: '999px',
                  border: 'none',
                  backgroundColor: tok.control.fill,
                  boxShadow: tok.shadow.button,
                  color: 'text.primary',
                  fontFamily: 'inherit',
                  fontSize: '0.72rem',
                  fontWeight: 700,
                  flexShrink: 0,
                }}
              >
                Retry
              </Box>
            </Box>
          )}
          <List sx={{ px: 2, py: 1.5, overflowY: 'auto', flex: 1 }} disablePadding>
            {visibleEvents.map((event) => (
              <ListItemButton
                key={event.id}
                onClick={() => {
                  onClose();
                  navigate(`/event/${event.id}`);
                }}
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
                  overflow: 'visible',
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
                    color: eventToneColor(event, geofences, tok),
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
                    {formatRelativeEventTime(event.eventTime)}
                  </Typography>
                </Box>
                <IconButton
                  size="small"
                  aria-label={t('sharedRemove')}
                  onClick={(e) => {
                    e.stopPropagation();
                    handleDismissOne(event);
                  }}
                  sx={{
                    width: 28,
                    height: 28,
                    position: 'relative',
                    overflow: 'visible',
                    borderRadius: '8px',
                    color: tok.text.onGlassSecondary,
                    '&::after': { content: '""', position: 'absolute', inset: '-8px' },
                    '&:active': { transform: tok.press.icon },
                  }}
                >
                  <DeleteOutlineRounded sx={{ fontSize: 16 }} />
                </IconButton>
              </ListItemButton>
            ))}
          </List>
        </>
      )}
    </Drawer>
  );
};

export default EventsDrawer;
