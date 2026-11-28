import {
  Snackbar,
  Slide,
  Box,
  Typography,
  IconButton,
  Button,
  Link,
  Dialog,
  DialogContent,
  DialogContentText,
  DialogActions,
  useTheme,
} from '@mui/material';
import CloseRounded from '@mui/icons-material/CloseRounded';
import CheckCircleRounded from '@mui/icons-material/CheckCircleRounded';
import ErrorOutlineRounded from '@mui/icons-material/ErrorOutlineRounded';
import WarningAmberRounded from '@mui/icons-material/WarningAmberRounded';
import SyncRounded from '@mui/icons-material/SyncRounded';
import InfoRounded from '@mui/icons-material/InfoRounded';
import PowerOffRounded from '@mui/icons-material/PowerOffRounded';
import PowerSettingsNewRounded from '@mui/icons-material/PowerSettingsNewRounded';
import VibrationRounded from '@mui/icons-material/VibrationRounded';
import BatteryAlertRounded from '@mui/icons-material/BatteryAlertRounded';
import SpeedRounded from '@mui/icons-material/SpeedRounded';
import LocalParkingRounded from '@mui/icons-material/LocalParkingRounded';
import LockRounded from '@mui/icons-material/LockRounded';
import LockOpenRounded from '@mui/icons-material/LockOpenRounded';
import NotificationsActiveRounded from '@mui/icons-material/NotificationsActiveRounded';
import PlaceRounded from '@mui/icons-material/PlaceRounded';
import ShieldRounded from '@mui/icons-material/ShieldRounded';
import { useEffect, useRef, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { usePrevious } from '../../reactHelper';
import { messagesActions } from '../../store';
import { useTranslation } from './LocalizationProvider';
import { snackBarDurationShortMs } from '../util/duration';
import { clearToastAction, invokeToastAction } from '../util/toastActions';

const toneFor = (tok, severity) => {
  switch (severity) {
    case 'error':
      return tok.crimson;
    case 'warning':
      return tok.amber;
    case 'success':
      return tok.emerald;
    default:
      return tok.accent;
  }
};

const renderEventIcon = (eventType, severity) => {
  const sx = { fontSize: 20 };
  switch (String(eventType || '').toLowerCase()) {
    case 'powercut':
      return <PowerOffRounded sx={sx} />;
    case 'vibration':
    case 'shock':
      return <VibrationRounded sx={sx} />;
    case 'lowbattery':
    case 'lowpower':
      return <BatteryAlertRounded sx={sx} />;
    case 'deviceoverspeed':
      return <SpeedRounded sx={sx} />;
    case 'ignitionon':
      return <PowerSettingsNewRounded sx={sx} />;
    case 'ignitionoff':
      return <LocalParkingRounded sx={sx} />;
    case 'fuelcut':
      return <LockRounded sx={sx} />;
    case 'fuelrestore':
      return <LockOpenRounded sx={sx} />;
    case 'geofenceenter':
    case 'geofenceexit':
      return <PlaceRounded sx={sx} />;
    case 'parkwatchexit':
      return <ShieldRounded sx={sx} />;
    case 'sos':
    case 'alarm':
    case 'commandresult':
      return <NotificationsActiveRounded sx={sx} />;
    default:
      break;
  }
  if (severity === 'warning') return <SpeedRounded sx={sx} />;
  if (severity === 'success') return <PowerSettingsNewRounded sx={sx} />;
  return <NotificationsActiveRounded sx={sx} />;
};

const renderToastIcon = (severity, message) => {
  const sx = { fontSize: 18 };
  if (severity === 'success') return <CheckCircleRounded sx={sx} />;
  if (severity === 'error') return <ErrorOutlineRounded sx={sx} />;
  if (severity === 'warning') return <WarningAmberRounded sx={sx} />;
  if (String(message || '').startsWith('Syncing')) return <SyncRounded sx={sx} />;
  return <InfoRounded sx={sx} />;
};

const CloseAction = ({ onClose }) => {
  const tok = useTheme().tokens;
  return (
    <IconButton
      size="small"
      aria-label="Dismiss"
      onClick={onClose}
      sx={{
        position: 'relative',
        width: 28,
        height: 28,
        borderRadius: '8px',
        color: tok.text.secondary,
        flexShrink: 0,
        '&::after': {
          content: '""',
          position: 'absolute',
          top: '50%',
          left: '50%',
          transform: 'translate(-50%, -50%)',
          width: 'max(100%, 44px)',
          height: 'max(100%, 44px)',
        },
        '@media (hover: hover) and (pointer: fine)': {
          '&:hover': {
            backgroundColor: tok.surface.hover,
            color: tok.text.primary,
          },
        },
        '&:active:not(:disabled)': { transform: tok.press.icon },
      }}
    >
      <CloseRounded sx={{ fontSize: 16 }} />
    </IconButton>
  );
};

const MessageHandler = () => {
  const theme = useTheme();
  const tok = theme.tokens;
  const dispatch = useDispatch();
  const t = useTranslation();

  const messages = useSelector((state) => state.messages.messages);
  const hasMessage = messages.length > 0;
  const currentMessage = messages[0];
  const cachedMessage = usePrevious(currentMessage);

  const activeMessage = hasMessage ? currentMessage : cachedMessage;
  const message =
    (typeof activeMessage === 'string' ? activeMessage : activeMessage?.message) ||
    t('errorGeneral');
  const severity = activeMessage?.severity || 'error';
  const tone = toneFor(tok, severity);
  const { duration = severity === 'error' ? null : snackBarDurationShortMs } = activeMessage || {};
  const multiline = message.includes('\n');
  const displayMessage = multiline
    ? message.split('\n')[0].replace(/^(?:(?:[\w$]+\.)*[\w$]+(?:Exception|Error)?:\s*)+/i, '')
    : message;

  const isEventCard = activeMessage?.variant === 'event' || Boolean(activeMessage?.badge);

  const [expanded, setExpanded] = useState(false);
  const swipeCardRef = useRef(null);
  const swipeExitedRef = useRef(false);
  const swipeRef = useRef({ active: false, touchId: null, startY: 0, lastY: 0, startTime: 0 });

  const handleClose = (_, reason) => {
    if (duration !== null && reason !== 'clickaway') {
      clearToastAction(activeMessage?.actionId);
      dispatch(messagesActions.pop());
    }
  };
  const dismiss = () => {
    clearToastAction(activeMessage?.actionId);
    dispatch(messagesActions.pop());
  };

  const swipeHandlers = {
    onTouchStart: (e) => {
      if (swipeRef.current.active || e.touches?.length !== 1) return;
      const touch = e.touches[0];
      swipeRef.current = {
        active: true,
        touchId: touch.identifier,
        startY: touch.clientY,
        lastY: touch.clientY,
        startTime: performance.now(),
      };
      if (swipeCardRef.current) {
        swipeCardRef.current.style.transition = 'none';
        swipeCardRef.current.style.willChange = 'transform, opacity';
      }
    },
    onTouchMove: (e) => {
      const st = swipeRef.current;
      if (!st.active || !swipeCardRef.current) return;
      const touch = Array.from(e.touches || []).find((item) => item.identifier === st.touchId);
      if (!touch) return;
      const dy = touch.clientY - st.startY;
      st.lastY = touch.clientY;
      const towardDismiss = isEventCard ? dy < 0 : dy > 0;
      const offsetY = towardDismiss ? dy : dy * 0.22;
      swipeCardRef.current.style.transform = `translateY(${offsetY.toFixed(1)}px)`;
    },
    onTouchEnd: (e) => {
      const st = swipeRef.current;
      if (!st.active) return;
      const touch = Array.from(e.changedTouches || []).find(
        (item) => item.identifier === st.touchId,
      );
      if (!touch) return;
      st.active = false;
      st.touchId = null;
      const dy = touch.clientY - st.startY;
      const dt = Math.max(1, performance.now() - st.startTime);
      const vy = dy / dt;
      const dismissed = isEventCard ? dy < -28 || vy < -0.11 : dy > 28 || vy > 0.11;
      if (dismissed) {
        const el = swipeCardRef.current;
        if (!el) {
          dismiss();
          return;
        }
        const direction = isEventCard ? -1 : 1;
        el.style.transition = `transform ${tok.motion.duration.dismiss}ms ${tok.motion.easing}, opacity ${tok.motion.duration.dismiss}ms ${tok.motion.easing}`;
        // Continue from the drag offset just written by onTouchMove — never reset to 0 first.
        el.style.transform = `translateY(${direction * 120}%)`;
        el.style.opacity = '0';
        let done = false;
        let fallback;
        let onEnd;
        const finish = () => {
          if (done) return;
          done = true;
          clearTimeout(fallback);
          el.removeEventListener('transitionend', onEnd);
          el.style.willChange = 'auto';
          swipeExitedRef.current = true;
          dismiss();
        };
        onEnd = (event) => {
          if (event.target === el && event.propertyName === 'transform') finish();
        };
        el.addEventListener('transitionend', onEnd);
        fallback = setTimeout(finish, tok.motion.duration.dismiss + 20);
        return;
      }
      if (swipeCardRef.current) {
        swipeCardRef.current.style.transition = `transform ${tok.motion.duration.swap}ms ${tok.motion.easing}`;
        swipeCardRef.current.style.transform = 'translateY(0px)';
        swipeCardRef.current.style.willChange = 'auto';
      }
    },
    onTouchCancel: () => {
      swipeRef.current.active = false;
      swipeRef.current.touchId = null;
      if (swipeCardRef.current) {
        swipeCardRef.current.style.transition = `transform ${tok.motion.duration.swap}ms ${tok.motion.easing}`;
        swipeCardRef.current.style.transform = 'translateY(0px)';
        swipeCardRef.current.style.willChange = 'auto';
      }
    },
  };

  useEffect(() => {
    swipeExitedRef.current = false;
    const el = swipeCardRef.current;
    if (el) {
      el.style.transition = '';
      el.style.transform = '';
      el.style.opacity = '';
      el.style.willChange = 'auto';
    }
  }, [activeMessage]);

  const detailsLink = multiline && (
    <>
      {' | '}
      <Link
        color="inherit"
        href="#"
        onClick={(event) => {
          event.preventDefault();
          setExpanded(true);
        }}
      >
        {t('sharedShowDetails')}
      </Link>
    </>
  );

  const iconElement = isEventCard
    ? renderEventIcon(activeMessage?.eventType, severity)
    : renderToastIcon(severity, message);

  return (
    <>
      {isEventCard ? (
        <Snackbar
          key={`${severity}:${message}`}
          open={hasMessage && !expanded}
          autoHideDuration={duration}
          onClose={handleClose}
          anchorOrigin={{ vertical: 'top', horizontal: 'center' }}
          slots={{ transition: Slide }}
          slotProps={{
            transition: {
              direction: 'down',
              timeout: {
                enter: tok.motion.duration.base,
                exit: swipeExitedRef.current ? 0 : tok.motion.duration.exit,
              },
              easing: tok.motion.easing,
            },
          }}
          sx={{
            top: {
              xs: 'calc(env(safe-area-inset-top, 0px) + 12px)',
              md: '16px',
            },
            bottom: 'auto !important',
          }}
        >
          <Box
            ref={swipeCardRef}
            {...swipeHandlers}
            data-testid="heads-up-alert-card"
            sx={{
              touchAction: 'pan-x',
              borderRadius: '16px',
              backgroundColor: tok.surface.deck,
              border: 'none',
              boxShadow: tok.shadow.modal,
              p: '12px 14px',
              display: 'flex',
              alignItems: 'center',
              gap: 1.5,
              minWidth: { xs: 'calc(100vw - 24px)', sm: 360 },
              maxWidth: 420,
            }}
          >
            <Box
              data-testid="notification-icon-well"
              sx={{
                width: 40,
                height: 40,
                borderRadius: '10px',
                backgroundColor: tone.soft,
                color: tone.text,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0,
              }}
            >
              {iconElement}
            </Box>
            <Box sx={{ flex: 1, minWidth: 0 }}>
              <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.85, flexWrap: 'wrap' }}>
                <Typography
                  sx={{
                    fontFamily: '"Plus Jakarta Sans", sans-serif',
                    fontSize: '0.82rem',
                    fontWeight: 800,
                    color: 'text.primary',
                  }}
                >
                  {activeMessage?.title || 'Vehicle'}
                </Typography>
                {activeMessage?.badge && (
                  <Box
                    sx={{
                      px: 0.85,
                      py: 0.2,
                      borderRadius: '6px',
                      backgroundColor: tone.soft,
                      color: tone.text,
                      border: 'none',
                      boxShadow: tok.shadow.badge,
                      fontSize: '0.66rem',
                      fontWeight: 800,
                      lineHeight: 1.3,
                    }}
                  >
                    {activeMessage.badge}
                  </Box>
                )}
                {activeMessage?.time && (
                  <Typography
                    sx={{
                      ml: 'auto',
                      fontSize: '0.7rem',
                      fontWeight: 600,
                      color: 'text.secondary',
                      fontVariantNumeric: 'tabular-nums',
                    }}
                  >
                    {activeMessage.time}
                  </Typography>
                )}
              </Box>
              <Typography
                sx={{
                  mt: 0.35,
                  fontSize: '0.75rem',
                  fontWeight: 500,
                  color: 'text.secondary',
                  whiteSpace: 'nowrap',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                }}
              >
                {activeMessage?.subtitle || displayMessage}
              </Typography>
            </Box>
            <CloseAction onClose={dismiss} />
          </Box>
        </Snackbar>
      ) : (
        <Snackbar
          key={`${severity}:${message}`}
          open={hasMessage && !expanded}
          autoHideDuration={duration}
          onClose={handleClose}
          anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }}
          slots={{ transition: Slide }}
          slotProps={{
            transition: {
              direction: 'up',
              timeout: {
                enter: tok.motion.duration.base,
                exit: swipeExitedRef.current ? 0 : tok.motion.duration.exit,
              },
              easing: tok.motion.easing,
            },
          }}
        >
          <Box
            ref={swipeCardRef}
            {...swipeHandlers}
            data-testid="action-toast-card"
            sx={{
              touchAction: 'pan-x',
              borderRadius: '12px',
              backgroundColor: tok.surface.deck,
              border: 'none',
              boxShadow: tok.shadow.card,
              p: '6px 10px 6px 6px',
              display: 'flex',
              alignItems: 'center',
              gap: 1.25,
              minWidth: 260,
              maxWidth: 420,
            }}
          >
            <Box
              data-testid="toast-icon-well"
              sx={{
                width: 32,
                height: 32,
                borderRadius: '8px',
                backgroundColor: tone.soft,
                color: tone.text,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0,
              }}
            >
              {iconElement}
            </Box>
            <Typography
              sx={{
                fontSize: '0.78rem',
                fontWeight: 700,
                color: 'text.primary',
                flex: 1,
                minWidth: 0,
              }}
            >
              {displayMessage}
              {detailsLink}
            </Typography>
            {activeMessage?.actionId && activeMessage?.actionLabel && (
              <Box
                component="button"
                type="button"
                data-testid="toast-action-btn"
                onClick={() => {
                  const id = activeMessage.actionId;
                  dispatch(messagesActions.pop());
                  invokeToastAction(id);
                }}
                sx={{
                  position: 'relative',
                  height: 28,
                  px: 1.25,
                  borderRadius: '999px',
                  border: 'none',
                  backgroundColor: tok.accent.soft,
                  color: tok.accent.text,
                  boxShadow: tok.shadow.badge,
                  fontFamily: 'inherit',
                  fontSize: '0.74rem',
                  fontWeight: 700,
                  cursor: 'pointer',
                  flexShrink: 0,
                  transition: `background-color ${tok.motion.duration.fast}ms ${tok.motion.easing}, transform ${tok.motion.duration.fast}ms ${tok.motion.easing}`,
                  '&::after': {
                    content: '""',
                    position: 'absolute',
                    left: 0,
                    right: 0,
                    top: '50%',
                    transform: 'translateY(-50%)',
                    height: 'max(100%, 44px)',
                  },
                  '@media (hover: hover) and (pointer: fine)': {
                    '&:hover': {
                      backgroundColor: tok.accent.softHover,
                    },
                  },
                  '&:active:not(:disabled)': { transform: tok.press.button },
                }}
              >
                {activeMessage.actionLabel}
              </Box>
            )}
            <CloseAction onClose={dismiss} />
          </Box>
        </Snackbar>
      )}
      <Dialog open={expanded} onClose={() => setExpanded(false)} maxWidth={false}>
        <DialogContent>
          <DialogContentText component="div">
            <Typography component="pre" variant="caption">
              {message}
            </Typography>
          </DialogContentText>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setExpanded(false)} autoFocus>
            {t('sharedHide')}
          </Button>
        </DialogActions>
      </Dialog>
    </>
  );
};

export default MessageHandler;
