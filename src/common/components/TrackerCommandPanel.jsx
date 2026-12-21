import {
  Box,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogContentText,
  DialogTitle,
  IconButton,
  Typography,
  useTheme,
} from '@mui/material';
import CloseRoundedIcon from '@mui/icons-material/CloseRounded';
import VehicleSelect from './VehicleSelect';
import { triggerHaptic } from '../util/haptics';
import { glassSurfaceSx } from '../theme/glassSurface';
import { HIT_44, buildCommandPanelStyles } from './trackerCommand/trackerCommandConfig';
import { useTrackerCommands } from './trackerCommand/useTrackerCommands';
import NotificationAlertsSection from './trackerCommand/NotificationAlertsSection';
import HardwareCommandsSection from './trackerCommand/HardwareCommandsSection';

export { parseConfigResult } from './trackerCommand/trackerCommandConfig';

const TrackerCommandPanel = ({
  deviceId: propDeviceId,
  initialSection = 'all',
  onCommandSent,
  onClose,
}) => {
  const theme = useTheme();
  const tok = theme.tokens;
  const mode = theme.palette.mode;
  const styles = buildCommandPanelStyles(tok, mode);
  const state = useTrackerCommands({ propDeviceId, onCommandSent, tok });

  const showSectionA = initialSection === 'all' || initialSection === 'notifications';
  const showSectionB = initialSection === 'all' || initialSection === 'commands';

  return (
    <Box
      data-testid="tracker-command-panel"
      className="card-stack"
      sx={{
        gap: 'var(--card-gap, 12px)',
      }}
    >
      {/* Vehicle Selector — shared component, one control style app-wide */}
      {state.showChips && (
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, minWidth: 0 }}>
          <VehicleSelect
            devices={state.deviceList}
            value={state.activeDeviceId}
            onChange={(deviceId) => state.setPickedId(deviceId)}
          />
          {onClose && (
            <IconButton
              size="small"
              onClick={onClose}
              aria-label="Close tracker controls"
              sx={{
                ml: 'auto',
                width: 36,
                height: 36,
                borderRadius: '12px',
                '--omp-btn-rest-bg': tok.control.fill,
                color: 'text.secondary',
                ...styles.raisedShell,
                transition: styles.pressTransition,
                '&:active': { transform: tok.press.icon },
              }}
            >
              <CloseRoundedIcon sx={{ fontSize: 20 }} />
            </IconButton>
          )}
        </Box>
      )}

      {!state.showChips && onClose && (
        <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <Typography sx={{ fontWeight: 800, fontSize: '0.82rem' }}>
            {state.device?.name || 'Vehicle'} Controls
          </Typography>
          <IconButton
            size="small"
            onClick={onClose}
            aria-label="Close tracker controls"
            sx={{ width: 44, height: 44 }}
          >
            <CloseRoundedIcon sx={{ fontSize: 20 }} />
          </IconButton>
        </Box>
      )}

      {showSectionA && state.activeDeviceId != null && (
        <NotificationAlertsSection tok={tok} styles={styles} state={state} />
      )}

      {showSectionB && state.activeDeviceId != null && (
        <HardwareCommandsSection tok={tok} mode={mode} styles={styles} state={state} />
      )}

      {showSectionA && initialSection === 'notifications' && state.loadingRules && (
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
          <CircularProgress size={14} />
          <Typography sx={{ fontSize: '0.72rem', color: 'text.secondary' }}>
            Loading notification rules…
          </Typography>
        </Box>
      )}

      <Dialog
        open={state.restartConfirmOpen}
        onClose={() => state.setRestartConfirmOpen(false)}
        slotProps={{
          paper: {
            sx: {
              borderRadius: '24px',
              ...glassSurfaceSx(tok, 'sheet', { sheen: false }),
            },
          },
        }}
      >
        <DialogTitle
          sx={{
            fontFamily: '"Geist", -apple-system, BlinkMacSystemFont, sans-serif',
            fontSize: '0.95rem',
            fontWeight: 800,
            color: tok.text.primary,
          }}
        >
          Restart tracker?
        </DialogTitle>
        <DialogContent>
          <DialogContentText sx={{ fontSize: '0.82rem', color: tok.text.secondary }}>
            The tracker will reboot and go offline for about 30 seconds while reconnecting.
          </DialogContentText>
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2.5, pt: 0.5, gap: 1 }}>
          <Box
            component="button"
            type="button"
            onClick={() => state.setRestartConfirmOpen(false)}
            sx={{
              appearance: 'none',
              cursor: 'pointer',
              height: 34,
              px: 1.5,
              borderRadius: '999px',
              fontFamily: 'inherit',
              fontSize: '0.76rem',
              fontWeight: 700,
              transition: styles.pressTransition,
              ...HIT_44,
              ...styles.raisedShell,
            }}
          >
            Cancel
          </Box>
          <Box
            component="button"
            type="button"
            onClick={() => {
              triggerHaptic('confirm');
              state.setRestartConfirmOpen(false);
              if (state.isMicodus) {
                state.sendTypedCommand('rebootDevice', 'Rebooting tracker...');
              } else {
                state.sendRaw('RESTART', 'Rebooting tracker...');
              }
            }}
            sx={{
              appearance: 'none',
              cursor: 'pointer',
              height: 34,
              px: 1.5,
              borderRadius: '999px',
              border: 'none',
              backgroundColor: tok.amber.soft,
              boxShadow: tok.shadow.badge,
              color: tok.amber.text,
              fontFamily: 'inherit',
              fontSize: '0.76rem',
              fontWeight: 700,
              transition: styles.pressTransition,
              '@media (hover: hover) and (pointer: fine)': {
                '&:hover': { backgroundColor: tok.amber.softHover },
              },
              '&:active': { transform: tok.press.button },
            }}
          >
            Restart
          </Box>
        </DialogActions>
      </Dialog>
    </Box>
  );
};

export default TrackerCommandPanel;
