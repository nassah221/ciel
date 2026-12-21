import { Box, Switch, Typography } from '@mui/material';
import PowerSettingsNewRoundedIcon from '@mui/icons-material/PowerSettingsNewRounded';
import { DEFAULT_FUEL_SCHEDULE, FUEL_DAY_OPTIONS, HIT_44, SWITCH_44 } from './trackerCommandConfig';

const FuelScheduleCard = ({ tok, mode, styles, state }) => {
  const { fuelSchedule, fuelTone, fuelBannerText, updateFuelSchedule } = state;
  const { cardShell, raisedShell, tonalShell, wellBg, rule, ease, fast, pressTransition } = styles;

  return (
    <Box
      data-testid="fuel-schedule-card"
      sx={{
        p: 1.75,
        ...cardShell,
        boxShadow: fuelSchedule.enabled ? tok.shadow.cardSelected : tok.shadow.card,
        transition: `box-shadow ${fast}ms ${ease}`,
        display: 'flex',
        flexDirection: 'column',
        gap: 1.5,
      }}
    >
      <Box
        sx={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 1,
        }}
      >
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5, minWidth: 0 }}>
          <PowerSettingsNewRoundedIcon
            sx={{ fontSize: 17, color: tok.crimson.text, flexShrink: 0 }}
          />
          <Box sx={{ minWidth: 0 }}>
            <Typography sx={{ fontWeight: 800, fontSize: '0.82rem', lineHeight: 1.2 }}>
              Scheduled Fuel Cutoff
            </Typography>
          </Box>
        </Box>
        <Switch
          checked={Boolean(fuelSchedule.enabled)}
          onChange={(e) => updateFuelSchedule({ enabled: e.target.checked })}
          slotProps={{ input: { 'aria-label': 'Enable Scheduled Fuel Cutoff' } }}
          sx={SWITCH_44}
        />
      </Box>

      <Box
        inert={!fuelSchedule.enabled}
        sx={{
          display: 'grid',
          gridTemplateRows: fuelSchedule.enabled ? '1fr' : '0fr',
          opacity: fuelSchedule.enabled ? 1 : 0,
          marginTop: fuelSchedule.enabled ? 0 : '-12px',
          pointerEvents: fuelSchedule.enabled ? 'auto' : 'none',
          transition: fuelSchedule.enabled
            ? `grid-template-rows ${tok.motion.duration.slow}ms ${ease}, opacity ${tok.motion.duration.base}ms ${ease}, margin-top ${tok.motion.duration.slow}ms ${ease}`
            : `grid-template-rows ${tok.motion.duration.swap}ms ${ease}, opacity ${tok.motion.duration.exit}ms ${ease}, margin-top ${tok.motion.duration.swap}ms ${ease}`,
        }}
      >
        <Box sx={{ overflow: 'hidden', minHeight: 0 }}>
          <Box
            sx={{
              display: 'flex',
              flexDirection: 'column',
              gap: 1.5,
              pt: '2px',
              px: '2px',
              mx: '-2px',
            }}
          >
            <Box
              role="status"
              sx={{
                px: 1,
                py: 0.75,
                borderRadius: '8px',
                backgroundColor: fuelTone.soft,
                border: 'none',
                boxShadow: tok.shadow.badge,
              }}
            >
              <Typography
                sx={{
                  fontSize: '0.72rem',
                  fontWeight: 700,
                  color: fuelTone.text,
                  lineHeight: 1.35,
                }}
              >
                {fuelBannerText}
              </Typography>
            </Box>
            <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1.5 }}>
              <Box sx={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 1.5 }}>
                {[
                  {
                    key: 'cutTime',
                    eyebrow: 'Cut fuel at',
                    tone: tok.crimson,
                    fallback: '00:00',
                  },
                  {
                    key: 'restoreTime',
                    eyebrow: 'Restore fuel at',
                    tone: tok.emerald,
                    fallback: '06:00',
                  },
                ].map((well) => (
                  <Box
                    key={well.key}
                    sx={{
                      px: 1,
                      py: 1,
                      borderRadius: '8px',
                      backgroundColor: wellBg,
                      boxShadow: 'none',
                      transition: `box-shadow ${fast}ms ${ease}, background-color ${fast}ms ${ease}`,
                      '&:focus-within': {
                        backgroundColor: tok.surface.inputFocus,
                        boxShadow: `0 0 0 2px ${tok.focusRing}`,
                      },
                    }}
                  >
                    <Typography
                      sx={{
                        color: 'text.secondary',
                        fontSize: '0.68rem',
                        fontWeight: 600,
                        whiteSpace: 'nowrap',
                      }}
                    >
                      {well.eyebrow}
                    </Typography>
                    <Box
                      component="input"
                      type="time"
                      aria-label={well.eyebrow}
                      value={fuelSchedule[well.key] || well.fallback}
                      onChange={(e) =>
                        updateFuelSchedule({ [well.key]: e.target.value || well.fallback })
                      }
                      sx={{
                        appearance: 'none',
                        display: 'block',
                        width: '100%',
                        mt: 0.5,
                        p: 0,
                        fontFamily: 'inherit',
                        fontSize: '1.25rem',
                        fontWeight: 800,
                        fontVariantNumeric: 'tabular-nums',
                        background: 'transparent',
                        border: 'none',
                        outline: 'none',
                        color: 'text.primary',
                        colorScheme: mode,
                      }}
                    />
                  </Box>
                ))}
              </Box>

              <Box>
                <Typography sx={{ fontSize: '0.72rem', color: 'text.secondary', mb: 0.5 }}>
                  Active days
                </Typography>
                <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: 0.5 }}>
                  {FUEL_DAY_OPTIONS.map(({ d, label }) => {
                    const days = fuelSchedule.days || DEFAULT_FUEL_SCHEDULE.days;
                    const active = days.includes(d);
                    return (
                      <Box
                        key={d}
                        component="button"
                        type="button"
                        aria-pressed={active}
                        onClick={() =>
                          updateFuelSchedule({
                            days: active
                              ? days.filter((value) => value !== d)
                              : [...days, d].sort((a, b) => a - b),
                          })
                        }
                        sx={{
                          appearance: 'none',
                          cursor: 'pointer',
                          height: 36,
                          borderRadius: '8px',
                          color: active ? tok.accent.text : tok.text.secondary,
                          fontFamily: 'inherit',
                          fontSize: '0.72rem',
                          fontWeight: active ? 800 : 600,
                          transition: pressTransition,
                          '&:active:not(:disabled)': { transform: tok.press.button },
                          ...HIT_44,
                          ...(active ? tonalShell : raisedShell),
                        }}
                      >
                        {label}
                      </Box>
                    );
                  })}
                </Box>
              </Box>

              <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1 }}>
                <Box
                  sx={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 1,
                  }}
                >
                  <Box sx={{ minWidth: 0, flex: 1 }}>
                    <Typography sx={{ fontWeight: 700, fontSize: '0.78rem' }}>
                      Wait for Engine Off
                    </Typography>
                    <Typography
                      sx={{
                        fontSize: '0.72rem',
                        color: 'text.secondary',
                        mt: 0.5,
                        lineHeight: 1.3,
                      }}
                    >
                      Only cut fuel after the car parks
                    </Typography>
                  </Box>
                  <Switch
                    checked={fuelSchedule.waitForAccOff !== false}
                    onChange={(e) => updateFuelSchedule({ waitForAccOff: e.target.checked })}
                    slotProps={{
                      input: { 'aria-label': 'Wait for Engine Off before cutting fuel' },
                    }}
                    sx={SWITCH_44}
                  />
                </Box>
                <Typography
                  sx={{
                    fontSize: '0.66rem',
                    color: 'text.secondary',
                    pt: 1,
                    borderTop: rule,
                    lineHeight: 1.35,
                  }}
                >
                  Fuel only cuts below 20 km/h. Manual restore pauses the schedule until the next
                  window.
                </Typography>
              </Box>
            </Box>
          </Box>
        </Box>
      </Box>
    </Box>
  );
};

export default FuelScheduleCard;
