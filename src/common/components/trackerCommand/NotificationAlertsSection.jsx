import { Box, CircularProgress, Switch, TextField, Typography } from '@mui/material';
import NotificationsActiveRoundedIcon from '@mui/icons-material/NotificationsActiveRounded';
import SpeedRoundedIcon from '@mui/icons-material/SpeedRounded';
import { triggerHaptic } from '../../util/haptics';
import { CONCENTRIC_INPUT, HIT_44, SPEED_PRESETS, SWITCH_44 } from './trackerCommandConfig';

const NotificationAlertsSection = ({ tok, styles, state }) => {
  const {
    profile,
    config,
    visibleNotificationItems,
    isNotificationEnabled,
    busyKey,
    toggleNotification,
    testNotifications,
    currentSpeedKmh,
    speedKmh,
    setSpeedKmh,
    savingSpeed,
    saveSpeedLimit,
  } = state;

  const { cardShell, raisedShell, tonalShell, primaryShell, shell36, pressTransition, rule } =
    styles;

  return (
    <Box className="card-stack">
      <Box
        sx={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 1,
          px: 1.75,
        }}
      >
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
          <NotificationsActiveRoundedIcon sx={{ fontSize: 17, color: tok.accent.text }} />
          <Typography sx={{ fontWeight: 800, fontSize: '0.82rem' }}>
            App Push Notifications
          </Typography>
        </Box>

        <Box
          component="button"
          type="button"
          onClick={testNotifications}
          sx={{
            appearance: 'none',
            cursor: 'pointer',
            display: 'inline-flex',
            alignItems: 'center',
            gap: 0.5,
            height: 36,
            px: 1.5,
            borderRadius: '999px',
            color: 'text.primary',
            fontFamily: 'inherit',
            fontSize: '0.75rem',
            fontWeight: 700,
            transition: pressTransition,
            '&:active': { transform: tok.press.button },
            ...HIT_44,
            ...raisedShell,
          }}
        >
          <NotificationsActiveRoundedIcon sx={{ fontSize: 16 }} />
          <span>Test Push</span>
        </Box>
      </Box>

      {/* Push Notification Toggles in Unified Tonal Container */}
      <Box
        sx={{
          ...cardShell,
          overflow: 'hidden',
        }}
      >
        {visibleNotificationItems.map((item, index) => {
          const ruleOn = isNotificationEnabled(item);
          const hwState =
            profile.supportsRconf && item.rconfRequirement
              ? String(config?.[item.rconfRequirement] || '').toUpperCase()
              : null;
          const hwOff = hwState === 'OFF';
          const effectiveOn = ruleOn && !hwOff;
          return (
            <Box
              key={item.key}
              sx={{
                display: 'grid',
                gridTemplateColumns: 'minmax(0, 1fr) auto',
                alignItems: 'center',
                gap: 1.5,
                px: 1.75,
                py: 1,
                borderTop: index > 0 ? rule : 'none',
              }}
            >
              <Box sx={{ minWidth: 0 }}>
                <Box sx={{ display: 'flex', alignItems: 'center', gap: '6px', minWidth: 0 }}>
                  <Typography
                    sx={{
                      fontWeight: 700,
                      fontSize: '0.8rem',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {item.label}
                  </Typography>
                  {hwOff && (
                    <Box
                      sx={{
                        flexShrink: 0,
                        px: '6px',
                        py: '1px',
                        borderRadius: '999px',
                        border: 'none',
                        backgroundColor: tok.amber.soft,
                        boxShadow: tok.shadow.badge,
                        color: tok.amber.text,
                        fontSize: '0.66rem',
                        fontWeight: 700,
                        lineHeight: 1.4,
                        whiteSpace: 'nowrap',
                      }}
                    >
                      Disabled
                    </Box>
                  )}
                </Box>
                <Typography
                  sx={{
                    fontSize: '0.72rem',
                    color: 'text.secondary',
                    mt: 0.5,
                    lineHeight: 1.3,
                  }}
                >
                  {hwOff ? 'Enable in Tracker Control' : item.desc}
                </Typography>
              </Box>

              {busyKey === item.key ? (
                <Box
                  sx={{
                    width: 46,
                    height: 26,
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    flexShrink: 0,
                  }}
                >
                  <CircularProgress size={18} />
                </Box>
              ) : (
                <Switch
                  disabled={hwOff}
                  checked={effectiveOn}
                  onChange={(e) => {
                    triggerHaptic('selection');
                    toggleNotification(item, e.target.checked);
                  }}
                  slotProps={{ input: { 'aria-label': item.label } }}
                  sx={SWITCH_44}
                />
              )}
            </Box>
          );
        })}
      </Box>

      {/* Speed Limit (km/h) Card */}
      <Box
        sx={{
          p: 1.75,
          ...cardShell,
          display: 'flex',
          flexDirection: 'column',
          gap: 1,
        }}
      >
        <Box
          sx={{
            display: 'flex',
            alignItems: 'center',
            gap: 0.5,
            flexWrap: 'wrap',
            rowGap: 0.5,
          }}
        >
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
            <SpeedRoundedIcon sx={{ fontSize: 17, color: tok.accent.text }} />
            <Typography sx={{ fontWeight: 800, fontSize: '0.82rem' }}>Speed Limit Alert</Typography>
          </Box>
          {currentSpeedKmh > 0 && (
            <Box
              sx={{
                px: 1,
                py: '1px',
                borderRadius: 999,
                fontSize: '0.66rem',
                fontWeight: 700,
                fontVariantNumeric: 'tabular-nums',
                border: 'none',
                backgroundColor: tok.accent.soft,
                boxShadow: tok.shadow.badge,
                color: tok.accent.text,
              }}
            >
              {`Active: ${currentSpeedKmh} km/h`}
            </Box>
          )}
        </Box>

        <Box
          sx={{
            display: 'grid',
            gridTemplateColumns: 'repeat(3, minmax(0, 1fr))',
            gap: '6px',
            width: '100%',
          }}
        >
          {SPEED_PRESETS.map((preset) => {
            const active = currentSpeedKmh === preset.kmh;
            return (
              <Box
                key={preset.label}
                component="button"
                type="button"
                disabled={savingSpeed}
                onClick={() => {
                  triggerHaptic('selection');
                  saveSpeedLimit(preset.kmh);
                }}
                sx={{
                  appearance: 'none',
                  cursor: 'pointer',
                  height: 36,
                  px: '8px',
                  borderRadius: '999px',
                  whiteSpace: 'nowrap',
                  minWidth: 0,
                  color: active ? tok.accent.text : tok.text.primary,
                  fontFamily: 'inherit',
                  fontSize: '0.75rem',
                  fontWeight: active ? 800 : 600,
                  fontVariantNumeric: 'tabular-nums',
                  transition: pressTransition,
                  '&:active:not(:disabled)': { transform: tok.press.button },
                  ...HIT_44,
                  ...(active ? tonalShell : raisedShell),
                }}
              >
                {preset.label}
              </Box>
            );
          })}
        </Box>

        <Box sx={shell36}>
          <TextField
            size="small"
            type="number"
            placeholder="Custom km/h (e.g. 90)"
            value={speedKmh}
            onChange={(e) => setSpeedKmh(e.target.value)}
            slotProps={{ htmlInput: { min: 0, 'aria-label': 'Custom speed limit in km/h' } }}
            sx={{ flex: 1, ...CONCENTRIC_INPUT }}
          />
          <Box
            component="button"
            type="button"
            disabled={savingSpeed}
            onClick={() => saveSpeedLimit(speedKmh || 0)}
            sx={{
              appearance: 'none',
              cursor: 'pointer',
              height: 28,
              px: 1.5,
              borderRadius: '8px',
              fontFamily: 'inherit',
              fontSize: '0.75rem',
              fontWeight: 800,
              flexShrink: 0,
              transition: pressTransition,
              ...HIT_44,
              ...primaryShell,
            }}
          >
            {savingSpeed ? 'Saving…' : 'Apply'}
          </Box>
        </Box>
      </Box>
    </Box>
  );
};

export default NotificationAlertsSection;
