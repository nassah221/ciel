import {
  Box,
  Typography,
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
import SystemUpdateAltRounded from '@mui/icons-material/SystemUpdateAltRounded';
import { useEffect, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { Toaster, toast } from 'sonner';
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
    case 'poweroff':
      return <PowerOffRounded sx={sx} />;
    case 'vibration':
    case 'tampering':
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

const renderToastIcon = (severity, message, iconHint) => {
  const sx = { fontSize: 14 };
  if (iconHint === 'update') return <SystemUpdateAltRounded sx={sx} />;
  if (severity === 'success') return <CheckCircleRounded sx={sx} />;
  if (severity === 'error') return <ErrorOutlineRounded sx={sx} />;
  if (severity === 'warning') return <WarningAmberRounded sx={sx} />;
  if (String(message || '').startsWith('Syncing')) return <SyncRounded sx={sx} />;
  return <InfoRounded sx={sx} />;
};

const CloseAction = ({ onClose }) => {
  const tok = useTheme().tokens;
  return (
    <Box
      component="button"
      type="button"
      aria-label="Dismiss"
      onClick={onClose}
      sx={{
        position: 'relative',
        appearance: 'none',
        border: 'none',
        backgroundColor: 'transparent',
        p: 0,
        m: 0,
        width: 24,
        height: 24,
        borderRadius: '50%',
        color: tok.text.secondary,
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        cursor: 'pointer',
        flexShrink: 0,
        transition: `background-color ${tok.motion.duration.fast}ms ${tok.motion.easing}, color ${tok.motion.duration.fast}ms ${tok.motion.easing}, transform ${tok.motion.duration.fast}ms ${tok.motion.easing}`,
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
            backgroundColor: tok.surface.hoverSoft,
            color: tok.text.primary,
          },
        },
        '&:active:not(:disabled)': { transform: tok.press.icon },
      }}
    >
      <CloseRounded sx={{ fontSize: 14 }} />
    </Box>
  );
};

const HeadsUpAlertCard = ({ item, displayMessage, onDismiss }) => {
  const tok = useTheme().tokens;
  const severity = item.severity || 'info';
  const tone = toneFor(tok, severity);
  const iconElement = renderEventIcon(item.eventType, severity);

  return (
    <Box
      data-testid="heads-up-alert-card"
      sx={{
        borderRadius: '20px',
        mx: 'auto',
        backgroundColor: tok.surface.sheetGlass,
        backgroundImage: tok.surface.glassSheen,
        backdropFilter: tok.glass.chromeFilter,
        WebkitBackdropFilter: tok.glass.chromeFilter,
        border: 'none',
        boxShadow: tok.shadow.glassSheet,
        p: '10px 12px',
        display: 'flex',
        alignItems: 'center',
        gap: 1.25,
        width: { xs: 'calc(100vw - 24px)', sm: 380 },
        maxWidth: 420,
        '@media (prefers-reduced-transparency: reduce)': {
          backgroundColor: tok.surface.deck,
          backgroundImage: 'none',
          backdropFilter: 'none',
          WebkitBackdropFilter: 'none',
          boxShadow: tok.shadow.modal,
        },
        '@media (prefers-contrast: more)': {
          backgroundColor: tok.surface.deck,
          backgroundImage: 'none',
          backdropFilter: 'none',
          WebkitBackdropFilter: 'none',
          border: tok.glass.contrastBorder,
        },
      }}
    >
      <Box
        data-testid="notification-icon-well"
        sx={{
          width: 36,
          height: 36,
          borderRadius: '50%',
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
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75, flexWrap: 'wrap' }}>
          <Typography
            sx={{
              fontFamily: tok.font?.sans,
              fontSize: '0.82rem',
              fontWeight: 800,
              letterSpacing: '-0.015em',
              color: 'text.primary',
            }}
          >
            {item.title || 'Vehicle'}
          </Typography>
          {item.badge && (
            <Box
              sx={{
                px: 0.9,
                py: 0.2,
                borderRadius: '999px',
                backgroundColor: tone.soft,
                color: tone.text,
                border: 'none',
                boxShadow: tok.shadow.badge,
                fontSize: '0.66rem',
                fontWeight: 700,
                lineHeight: 1.3,
              }}
            >
              {item.badge}
            </Box>
          )}
          {item.time && (
            <Typography
              sx={{
                ml: 'auto',
                fontSize: '0.68rem',
                fontWeight: 600,
                color: 'text.secondary',
                fontVariantNumeric: 'tabular-nums',
              }}
            >
              {item.time}
            </Typography>
          )}
        </Box>
        <Typography
          sx={{
            mt: 0.25,
            fontSize: '0.75rem',
            fontWeight: 500,
            color: 'text.secondary',
            whiteSpace: 'nowrap',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
          }}
        >
          {item.subtitle || displayMessage}
        </Typography>
      </Box>
      <CloseAction onClose={onDismiss} />
    </Box>
  );
};

const ActionToastCard = ({
  item,
  displayMessage,
  multiline,
  fullMessage,
  showDetailsLabel,
  onShowDetails,
  onDismiss,
}) => {
  const tok = useTheme().tokens;
  const severity = item.severity || 'error';
  const tone = toneFor(tok, severity);
  const iconElement = renderToastIcon(severity, fullMessage, item.iconHint);

  return (
    <Box
      data-testid="action-toast-card"
      sx={{
        borderRadius: '999px',
        mx: 'auto',
        backgroundColor: tok.surface.navGlass,
        backgroundImage: tok.surface.glassSheen,
        backdropFilter: tok.glass.chromeFilter,
        WebkitBackdropFilter: tok.glass.chromeFilter,
        border: 'none',
        boxShadow: tok.shadow.floatingNav,
        p: '6px 8px 6px 6px',
        display: 'inline-flex',
        alignItems: 'center',
        gap: 1,
        width: 'fit-content',
        maxWidth: { xs: 'calc(100vw - 24px)', sm: 400 },
        '@media (prefers-reduced-transparency: reduce)': {
          backgroundColor: tok.surface.deck,
          backgroundImage: 'none',
          backdropFilter: 'none',
          WebkitBackdropFilter: 'none',
          boxShadow: tok.shadow.modal,
        },
        '@media (prefers-contrast: more)': {
          backgroundColor: tok.surface.deck,
          backgroundImage: 'none',
          backdropFilter: 'none',
          WebkitBackdropFilter: 'none',
          border: tok.glass.contrastBorder,
        },
      }}
    >
      <Box
        data-testid="toast-icon-well"
        sx={{
          width: 24,
          height: 24,
          borderRadius: '50%',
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
          letterSpacing: '-0.01em',
          color: 'text.primary',
          minWidth: 0,
        }}
      >
        {displayMessage}
        {multiline && (
          <>
            {' | '}
            <Link
              color="inherit"
              href="#"
              onClick={(event) => {
                event.preventDefault();
                onShowDetails(fullMessage);
              }}
            >
              {showDetailsLabel}
            </Link>
          </>
        )}
      </Typography>
      {item.actionId && item.actionLabel && (
        <Box
          component="button"
          type="button"
          data-testid="toast-action-btn"
          onClick={() => {
            const actionId = item.actionId;
            invokeToastAction(actionId);
            onDismiss();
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
          {item.actionLabel}
        </Box>
      )}
      <CloseAction onClose={onDismiss} />
    </Box>
  );
};

const MessageHandler = () => {
  const theme = useTheme();
  const dispatch = useDispatch();
  const t = useTranslation();

  const messages = useSelector((state) => state.messages.messages);
  const [detailsMessage, setDetailsMessage] = useState(null);

  useEffect(() => {
    if (!messages.length) return;
    const batch = messages;
    dispatch(messagesActions.clear());

    batch.forEach((raw) => {
      const item = typeof raw === 'string' ? { message: raw } : raw || {};
      const fullMessage = item.message || t('errorGeneral');
      const severity = item.severity || 'error';
      const multiline = fullMessage.includes('\n');
      const displayMessage = multiline
        ? fullMessage
            .split('\n')[0]
            .replace(/^(?:(?:[\w$]+\.)*[\w$]+(?:Exception|Error)?:\s*)+/i, '')
        : fullMessage;
      const isEventCard = item.variant === 'event' || Boolean(item.badge);
      const rawDuration =
        item.duration !== undefined
          ? item.duration
          : severity === 'error'
            ? null
            : snackBarDurationShortMs;
      const duration = rawDuration === null ? Infinity : rawDuration;

      const handleCleanup = () => {
        clearToastAction(item.actionId);
      };

      toast.custom(
        (toastId) => {
          const dismiss = () => {
            clearToastAction(item.actionId);
            toast.dismiss(toastId);
          };
          if (isEventCard) {
            return (
              <HeadsUpAlertCard item={item} displayMessage={displayMessage} onDismiss={dismiss} />
            );
          }
          return (
            <ActionToastCard
              item={item}
              displayMessage={displayMessage}
              multiline={multiline}
              fullMessage={fullMessage}
              showDetailsLabel={t('sharedShowDetails')}
              onShowDetails={(msg) => {
                toast.dismiss(toastId);
                setDetailsMessage(msg);
              }}
              onDismiss={dismiss}
            />
          );
        },
        {
          id: item.id,
          toasterId: 'notifications',
          duration,
          onDismiss: handleCleanup,
          onAutoClose: handleCleanup,
        },
      );
    });
  }, [messages, dispatch, t]);

  return (
    <>
      <Toaster
        id="notifications"
        containerAriaLabel="Notifications"
        position="top-center"
        theme={theme.palette.mode}
        visibleToasts={3}
        gap={8}
        swipeDirections={['top', 'left', 'right']}
        offset={{ top: '14px' }}
        mobileOffset={{
          top: 'calc(var(--safe-top, 0px) + 12px)',
          left: '12px',
          right: '12px',
        }}
        toastOptions={{
          unstyled: true,
          style: { width: '100%', display: 'flex', justifyContent: 'center' },
        }}
        style={{ zIndex: theme.zIndex.snackbar + 50 }}
      />
      <Dialog
        open={Boolean(detailsMessage)}
        onClose={() => setDetailsMessage(null)}
        maxWidth={false}
      >
        <DialogContent>
          <DialogContentText component="div">
            <Typography component="pre" variant="caption">
              {detailsMessage}
            </Typography>
          </DialogContentText>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setDetailsMessage(null)} autoFocus>
            {t('sharedHide')}
          </Button>
        </DialogActions>
      </Dialog>
    </>
  );
};

export default MessageHandler;
