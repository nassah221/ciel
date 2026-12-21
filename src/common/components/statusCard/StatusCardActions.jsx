import { useState } from 'react';
import {
  Box,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogContentText,
  DialogTitle,
  Divider,
  Menu,
  MenuItem,
  useTheme,
} from '@mui/material';
import DirectionsRoundedIcon from '@mui/icons-material/DirectionsRounded';
import SettingsRemoteRoundedIcon from '@mui/icons-material/SettingsRemoteRounded';
import InfoRoundedIcon from '@mui/icons-material/InfoRounded';
import PlaceRoundedIcon from '@mui/icons-material/PlaceRounded';
import StraightenRoundedIcon from '@mui/icons-material/StraightenRounded';
import ShareRoundedIcon from '@mui/icons-material/ShareRounded';
import StreetviewRoundedIcon from '@mui/icons-material/StreetviewRounded';
import AddLocationAltRoundedIcon from '@mui/icons-material/AddLocationAltRounded';
import PushPinRoundedIcon from '@mui/icons-material/PushPinRounded';
import { useDispatch } from 'react-redux';
import { useNavigate } from 'react-router-dom';
import { messagesActions, uiActions } from '../../../store';
import { triggerHaptic } from '../../util/haptics';
import LiveShareSheet from '../LiveShareSheet';

/**
 * Action pill row, overflow menu, and 1-tap Fuel Cut / Restore confirmation dialog.
 */
const StatusCardActions = ({
  deviceId,
  device,
  position,
  disableActions,
  deviceReadonly,
  readonly,
  limitCommands,
  shareDisabled,
  user,
  hasVehicleThumb,
  activeParkWatch,
  busyParkWatch,
  isMoving,
  isFuelCut,
  currentZone,
  handleArmParkWatch,
  handleDisarmParkWatch,
  confirmFuelModal,
  setConfirmFuelModal,
  sendingFuel,
  handleFuelToggle,
  anchorEl,
  setAnchorEl,
  menuOpenedAtRef,
  onOpenMenu,
  moreActionsIcon,
  t,
}) => {
  const theme = useTheme();
  const tok = theme.tokens;
  const ease = tok.motion.easing;
  const fast = tok.motion.duration.fast;
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const [shareSheetOpen, setShareSheetOpen] = useState(false);

  const handleSendPin = async () => {
    if (!position) return;
    const pinUrl = `https://www.google.com/maps/search/?api=1&query=${position.latitude}%2C${position.longitude}`;
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        triggerHaptic('confirm');
        await navigator.share({
          title: device?.name ? `${device.name} · Location Pin` : 'Location Pin',
          url: pinUrl,
        });
        return;
      } catch (err) {
        if (err?.name === 'AbortError') return;
      }
    }
    try {
      await navigator.clipboard?.writeText(pinUrl);
      triggerHaptic('confirm');
      dispatch(messagesActions.push({ message: 'Location pin copied', severity: 'success' }));
    } catch {
      dispatch(messagesActions.push({ message: 'Clipboard unavailable', severity: 'error' }));
    }
  };

  return (
    <>
      <Box
        className="no-drag"
        sx={{
          display: 'grid',
          gridTemplateColumns: hasVehicleThumb
            ? 'repeat(4, minmax(0, 1fr)) clamp(32px, 8.8cqi, 36px)'
            : 'repeat(4, minmax(0, 1fr))',
          gap: '6px',
          mt: position ? 1.1 : 0,
          touchAction: 'none',
        }}
      >
        <Box
          component="button"
          type="button"
          data-testid="split-replay-btn"
          disabled={disableActions || !position}
          onClick={() => navigate(`/replay?deviceId=${deviceId}`)}
          sx={{
            position: 'relative',
            height: 'clamp(34px, 9cqi, 36px)',
            px: 0.75,
            borderRadius: '12px',
            border: 'none',
            background: tok.surface.atmosphericPill,
            boxShadow: tok.shadow.atmosphericPill,
            color: tok.text.primary,
            fontFamily: 'inherit',
            fontSize: 'clamp(0.70rem, 2.85cqi, 0.76rem)',
            fontWeight: 600,
            whiteSpace: 'nowrap',
            cursor: 'pointer',
            transition: `transform ${fast}ms ${ease}, background-color ${fast}ms ${ease}, border-color ${fast}ms ${ease}, color ${fast}ms ${ease}`,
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
              '&:hover:not(:disabled)': {
                background: tok.surface.atmosphericPillHover,
              },
            },
            '&:active:not(:disabled)': { transform: tok.press.button },
            '&:disabled': { opacity: 0.62, cursor: 'default' },
          }}
        >
          Replay
        </Box>

        <Box
          component="button"
          type="button"
          data-testid={activeParkWatch ? 'split-watch-toggle' : 'arm-park-watch-btn'}
          disabled={
            busyParkWatch ||
            disableActions ||
            deviceReadonly ||
            readonly ||
            (!activeParkWatch && (isMoving || !position))
          }
          onClick={activeParkWatch ? handleDisarmParkWatch : handleArmParkWatch}
          sx={{
            position: 'relative',
            height: 'clamp(34px, 9cqi, 36px)',
            px: 0.75,
            borderRadius: '12px',
            border: activeParkWatch ? `1px solid ${tok.emerald.border}` : 'none',
            background: activeParkWatch ? tok.emerald.soft : tok.surface.atmosphericPill,
            boxShadow: activeParkWatch ? tok.shadow.badge : tok.shadow.atmosphericPill,
            color: activeParkWatch ? tok.emerald.text : tok.text.primary,
            fontFamily: 'inherit',
            fontSize: 'clamp(0.70rem, 2.85cqi, 0.76rem)',
            fontWeight: activeParkWatch ? 700 : 600,
            whiteSpace: 'nowrap',
            cursor: 'pointer',
            transition: `transform ${fast}ms ${ease}, background-color ${fast}ms ${ease}, border-color ${fast}ms ${ease}, color ${fast}ms ${ease}`,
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
              '&:hover:not(:disabled)': {
                background: activeParkWatch
                  ? tok.emerald.softHover
                  : tok.surface.atmosphericPillHover,
              },
            },
            '&:active:not(:disabled)': { transform: tok.press.button },
            '&:disabled': { opacity: 0.62, cursor: 'default' },
          }}
        >
          {activeParkWatch ? 'Armed' : 'Watch'}
        </Box>

        <Box
          component="button"
          type="button"
          disabled={disableActions || deviceReadonly || readonly || limitCommands}
          onClick={() => setConfirmFuelModal(true)}
          sx={{
            position: 'relative',
            height: 'clamp(34px, 9cqi, 36px)',
            px: 0.75,
            borderRadius: '12px',
            border: 'none',
            background: isFuelCut ? tok.emerald.solid : tok.surface.atmosphericDangerBg,
            boxShadow: isFuelCut ? tok.shadow.button : tok.shadow.atmosphericDanger,
            color: isFuelCut ? tok.emerald.onSolid : tok.crimson.text,
            fontFamily: 'inherit',
            fontSize: 'clamp(0.70rem, 2.85cqi, 0.76rem)',
            fontWeight: 600,
            whiteSpace: 'nowrap',
            cursor: 'pointer',
            transition: `transform ${fast}ms ${ease}, filter ${fast}ms ${ease}`,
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
              '&:hover:not(:disabled)': { filter: 'brightness(1.06)' },
            },
            '&:active:not(:disabled)': { transform: tok.press.button },
            '&:disabled': { opacity: 0.62, cursor: 'default' },
          }}
        >
          {isFuelCut ? 'Restore' : 'Cut Fuel'}
        </Box>

        <Box
          component="a"
          draggable={false}
          target={position ? '_blank' : undefined}
          rel={position ? 'noreferrer' : undefined}
          aria-label="Get directions to vehicle in Google Maps"
          aria-disabled={!position}
          onClick={(e) => {
            if (!position) e.preventDefault();
          }}
          href={
            position
              ? `https://www.google.com/maps/dir/?api=1&destination=${position.latitude}%2C${position.longitude}`
              : undefined
          }
          sx={{
            position: 'relative',
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: '4px',
            height: 'clamp(34px, 9cqi, 36px)',
            px: 1,
            borderRadius: '12px',
            textDecoration: 'none',
            background: tok.surface.atmosphericCta,
            color: tok.text.onAtmosphericCta,
            boxShadow: tok.shadow.atmosphericCta,
            fontFamily: 'inherit',
            fontSize: 'clamp(0.72rem, 2.9cqi, 0.78rem)',
            fontWeight: 650,
            whiteSpace: 'nowrap',
            cursor: position ? 'pointer' : 'default',
            opacity: position ? 1 : 0.45,
            transition: `transform ${fast}ms ${ease}, background-color ${fast}ms ${ease}, border-color ${fast}ms ${ease}, color ${fast}ms ${ease}`,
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
                background: tok.surface.atmosphericCtaHover,
              },
            },
            '&:active': { transform: tok.press.button },
          }}
        >
          <DirectionsRoundedIcon sx={{ fontSize: 15, flexShrink: 0 }} />
          <span>Go</span>
        </Box>

        {hasVehicleThumb && (
          <Box
            component="button"
            type="button"
            className="no-drag"
            aria-label="More vehicle actions"
            aria-haspopup="menu"
            aria-expanded={Boolean(anchorEl)}
            onClick={onOpenMenu}
            sx={{
              appearance: 'none',
              cursor: 'pointer',
              position: 'relative',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              width: 'clamp(34px, 9cqi, 36px)',
              height: 'clamp(34px, 9cqi, 36px)',
              p: 0,
              borderRadius: '12px',
              border: 'none',
              background: anchorEl
                ? tok.surface.atmosphericPillActive
                : tok.surface.atmosphericPill,
              boxShadow: tok.shadow.atmosphericPill,
              color: anchorEl ? tok.accent.onGlassText : tok.text.primary,
              transition: `transform ${fast}ms ${ease}, background-color ${fast}ms ${ease}, border-color ${fast}ms ${ease}, color ${fast}ms ${ease}`,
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
                  background: anchorEl
                    ? tok.surface.atmosphericPillActive
                    : tok.surface.atmosphericPillHover,
                },
              },
              '&:active': { transform: tok.press.icon },
            }}
          >
            {moreActionsIcon}
          </Box>
        )}
      </Box>

      <Menu
        anchorEl={anchorEl}
        open={Boolean(anchorEl)}
        onClose={() => setAnchorEl(null)}
        anchorOrigin={{ vertical: 'top', horizontal: 'right' }}
        transformOrigin={{ vertical: 'bottom', horizontal: 'right' }}
        transitionDuration={{ enter: 180, exit: 120 }}
        slotProps={{
          paper: {
            sx: {
              minWidth: 185,
              mt: -0.5,
              transformOrigin: 'bottom right !important',
            },
          },
        }}
      >
        {!shareDisabled && !user?.temporary && (
          <MenuItem
            data-testid="share-live-link-btn"
            onClick={() => {
              if (Date.now() - menuOpenedAtRef.current < 200) return;
              setAnchorEl(null);
              setShareSheetOpen(true);
            }}
          >
            <ShareRoundedIcon fontSize="small" sx={{ mr: 1.5 }} />
            Share live link
          </MenuItem>
        )}
        {position && (
          <MenuItem
            data-testid="send-pin-btn"
            onClick={() => {
              if (Date.now() - menuOpenedAtRef.current < 200) return;
              setAnchorEl(null);
              handleSendPin();
            }}
          >
            <PushPinRoundedIcon fontSize="small" sx={{ mr: 1.5 }} />
            Send pin
          </MenuItem>
        )}
        {position && (
          <MenuItem
            component="a"
            target="_blank"
            rel="noreferrer"
            onClick={() => setAnchorEl(null)}
            href={`https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=${position.latitude}%2C${position.longitude}&heading=${position.course}`}
          >
            <StreetviewRoundedIcon fontSize="small" sx={{ mr: 1.5 }} />
            {t('linkStreetView')}
          </MenuItem>
        )}
        <MenuItem
          onClick={() => {
            if (Date.now() - menuOpenedAtRef.current < 200) return;
            setAnchorEl(null);
            dispatch(uiActions.toggleRuler());
          }}
        >
          <StraightenRoundedIcon fontSize="small" sx={{ mr: 1.5 }} />
          Measure distance
        </MenuItem>
        {position && (
          <MenuItem
            data-testid="quick-zone-btn"
            onClick={() => {
              if (Date.now() - menuOpenedAtRef.current < 200) return;
              setAnchorEl(null);
              navigate(
                currentZone
                  ? `/geofences?id=${currentZone.id}`
                  : `/geofences?new=1&deviceId=${deviceId}`,
              );
            }}
          >
            {currentZone ? (
              <PlaceRoundedIcon fontSize="small" sx={{ mr: 1.5 }} />
            ) : (
              <AddLocationAltRoundedIcon fontSize="small" sx={{ mr: 1.5 }} />
            )}
            {currentZone ? 'Edit Zone' : 'Save Zone'}
          </MenuItem>
        )}
        {((!deviceReadonly && !limitCommands) || position) && <Divider sx={{ my: 0.5 }} />}
        {!deviceReadonly && !limitCommands && (
          <MenuItem
            onClick={() => {
              if (Date.now() - menuOpenedAtRef.current < 200) return;
              setAnchorEl(null);
              navigate(`/settings/device/${deviceId}/command`);
            }}
          >
            <SettingsRemoteRoundedIcon fontSize="small" sx={{ mr: 1.5 }} />
            Tracker control
          </MenuItem>
        )}
        {position && (
          <MenuItem
            onClick={() => {
              if (Date.now() - menuOpenedAtRef.current < 200) return;
              setAnchorEl(null);
              navigate(`/position/${position.id}`);
            }}
          >
            <InfoRoundedIcon fontSize="small" sx={{ mr: 1.5 }} />
            Diagnostics
          </MenuItem>
        )}
      </Menu>

      <LiveShareSheet
        open={shareSheetOpen}
        onClose={() => setShareSheetOpen(false)}
        deviceId={deviceId}
        device={device}
      />

      {confirmFuelModal && (
        <Dialog
          open
          onClose={() => !sendingFuel && setConfirmFuelModal(false)}
          maxWidth="xs"
          fullWidth
        >
          <DialogTitle sx={{ fontWeight: 700 }}>
            {isFuelCut ? 'Restore Fuel?' : 'Cut Fuel?'}
          </DialogTitle>
          <DialogContent>
            <DialogContentText>
              {isFuelCut
                ? `Immediately restores fuel supply to ${device?.name}.`
                : `Cuts fuel to ${device?.name} once speed drops below 20 km/h.`}
            </DialogContentText>
          </DialogContent>
          <DialogActions sx={{ px: 3, pb: 2.5 }}>
            <Button
              variant="outlined"
              disabled={sendingFuel}
              onClick={() => setConfirmFuelModal(false)}
              sx={{
                boxShadow: tok.shadow.button,
                '&:active:not(:disabled)': { transform: tok.press.button },
              }}
            >
              {t('sharedCancel')}
            </Button>
            <Button
              variant="contained"
              color={isFuelCut ? 'secondary' : 'error'}
              disabled={sendingFuel}
              onClick={handleFuelToggle}
              sx={
                isFuelCut
                  ? {
                      backgroundColor: tok.emerald.solid,
                      color: tok.emerald.onSolid,
                      boxShadow: tok.shadow.button,
                      '@media (hover: hover) and (pointer: fine)': {
                        '&:hover:not(:disabled)': {
                          backgroundColor: tok.emerald.fill,
                          filter: 'none',
                        },
                      },
                      '&:active:not(:disabled)': {
                        backgroundColor: tok.emerald.fill,
                        filter: 'none',
                        transform: tok.press.button,
                      },
                    }
                  : {
                      '&:active:not(:disabled)': { transform: tok.press.button },
                    }
              }
            >
              {sendingFuel ? 'Sending...' : isFuelCut ? 'Restore Fuel' : 'Cut Fuel'}
            </Button>
          </DialogActions>
        </Dialog>
      )}
    </>
  );
};

export default StatusCardActions;
