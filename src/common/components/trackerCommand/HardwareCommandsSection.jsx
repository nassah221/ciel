import {
  Box,
  CircularProgress,
  MenuItem,
  Select,
  Switch,
  TextField,
  Typography,
} from '@mui/material';
import SyncRoundedIcon from '@mui/icons-material/SyncRounded';
import SendRoundedIcon from '@mui/icons-material/SendRounded';
import SettingsRemoteRoundedIcon from '@mui/icons-material/SettingsRemoteRounded';
import RestartAltRoundedIcon from '@mui/icons-material/RestartAltRounded';
import CellTowerRoundedIcon from '@mui/icons-material/CellTowerRounded';
import PhoneForwardedRoundedIcon from '@mui/icons-material/PhoneForwardedRounded';
import SensorsRoundedIcon from '@mui/icons-material/SensorsRounded';
import TimerRoundedIcon from '@mui/icons-material/TimerRounded';
import PublicRoundedIcon from '@mui/icons-material/PublicRounded';
import TerminalRoundedIcon from '@mui/icons-material/TerminalRounded';
import { formatAgeShort } from '../../util/formatter';
import { triggerHaptic } from '../../util/haptics';
import FuelScheduleCard from './FuelScheduleCard';
import {
  CONCENTRIC_INPUT,
  HARDWARE_SWITCH_ITEMS,
  HIT_44,
  INPUT_44,
  SWITCH_44,
  TIMEZONE_OPTIONS,
} from './trackerCommandConfig';

const HardwareCommandsSection = ({ tok, mode, styles, state }) => {
  const {
    profile,
    isMicodus,
    config,
    lastSyncedAt,
    reading,
    hasSyncedSensors,
    busyHwKey,
    password,
    setPassword,
    phones,
    setPhones,
    rawCmd,
    setRawCmd,
    time1,
    setTime1,
    time2,
    setTime2,
    activeTime1Num,
    activeTime2Num,
    activeTz,
    doorOpen,
    isArmed,
    setArmedOverride,
    busyArm,
    setBusyArm,
    sosPhone,
    setSosPhone,
    savingSos,
    setSavingSos,
    setRestartConfirmOpen,
    readConfig,
    handleToggleHardwareSwitch,
    bindPhone,
    clearPhone,
    handleSetTimer,
    sendRaw,
    sendTypedCommand,
    updateOptimisticConfig,
    fetchLatestRconfFromEvents,
  } = state;

  const {
    cardShell,
    raisedShell,
    tonalShell,
    primaryShell,
    shell36,
    pressTransition,
    rule,
    ease,
    fast,
  } = styles;

  return (
    <Box className="card-stack">
      {/* Top Sync Bar (ST-906L RCONF only) */}
      {!isMicodus && (
        <Box
          sx={{
            px: 1.75,
            py: 1.5,
            ...cardShell,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 1.5,
          }}
        >
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5, minWidth: 0, flex: 1 }}>
            <SettingsRemoteRoundedIcon
              sx={{ fontSize: 17, color: tok.accent.text, flexShrink: 0 }}
            />
            <Box
              sx={{
                display: 'flex',
                alignItems: 'center',
                gap: 0.5,
                flexWrap: 'wrap',
                minWidth: 0,
              }}
            >
              <Typography sx={{ fontWeight: 800, fontSize: '0.82rem', lineHeight: 1.2 }}>
                Sync from Tracker
              </Typography>
              <Box
                sx={{
                  borderRadius: 999,
                  px: 1,
                  py: '1px',
                  border: 'none',
                  boxShadow: tok.shadow.badge,
                  fontSize: '0.66rem',
                  fontWeight: 700,
                  fontVariantNumeric: 'tabular-nums',
                  backgroundColor: lastSyncedAt ? tok.accent.soft : tok.neutral.soft,
                  color: lastSyncedAt ? tok.accent.text : 'text.secondary',
                }}
              >
                {lastSyncedAt ? `Synced ${formatAgeShort(lastSyncedAt)}` : 'Not synced'}
              </Box>
            </Box>
          </Box>

          <Box
            component="button"
            type="button"
            disabled={reading}
            onClick={readConfig}
            sx={{
              appearance: 'none',
              cursor: 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              gap: 0.5,
              height: 36,
              px: 1.5,
              borderRadius: 999,
              color: tok.accent.text,
              fontFamily: 'inherit',
              fontSize: '0.75rem',
              fontWeight: 800,
              flexShrink: 0,
              transition: pressTransition,
              '&:active:not(:disabled)': { transform: tok.press.button },
              '&:disabled': { opacity: 0.6 },
              ...HIT_44,
              ...tonalShell,
            }}
          >
            <Box
              sx={{
                width: 16,
                height: 16,
                display: 'inline-grid',
                placeItems: 'center',
                flexShrink: 0,
              }}
            >
              <SyncRoundedIcon
                sx={{
                  gridArea: '1 / 1',
                  fontSize: 16,
                  opacity: reading ? 0 : 1,
                  transform: reading ? 'scale(0.9)' : 'scale(1)',
                  transition: `opacity ${fast}ms ${ease}, transform ${fast}ms ${ease}`,
                }}
              />
              <CircularProgress
                size={16}
                sx={{
                  gridArea: '1 / 1',
                  color: tok.accent.text,
                  opacity: reading ? 1 : 0,
                  transform: reading ? 'scale(1)' : 'scale(0.9)',
                  transition: `opacity ${fast}ms ${ease}, transform ${fast}ms ${ease}`,
                }}
              />
            </Box>
            <span>{reading ? 'Syncing…' : 'Sync'}</span>
          </Box>
        </Box>
      )}

      {/* 0. Scheduled Fuel Cutoff (Auto-Immobilizer — plan read by the server engine) */}
      <FuelScheduleCard tok={tok} mode={mode} styles={styles} state={state} />

      {/* 1. Hardware Sensor & SIM Alert Switches (ST-906L RCONF) */}
      {!isMicodus && (
        <>
          <Box
            sx={{
              p: 1.75,
              ...cardShell,
              display: 'flex',
              flexDirection: 'column',
              gap: 1,
            }}
          >
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
              <SensorsRoundedIcon sx={{ fontSize: 17, color: tok.accent.text }} />
              <Box sx={{ display: 'flex', alignItems: 'center', gap: '6px', minWidth: 0 }}>
                <Typography sx={{ fontWeight: 800, fontSize: '0.82rem' }}>
                  Hardware Sensors
                </Typography>
                {!hasSyncedSensors && (
                  <Box
                    component="span"
                    sx={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      px: 1,
                      py: '1px',
                      borderRadius: 999,
                      fontSize: '0.66rem',
                      fontWeight: 700,
                      backgroundColor: tok.amber.soft,
                      border: 'none',
                      boxShadow: tok.shadow.badge,
                      color: tok.amber.text,
                    }}
                  >
                    Unsynced
                  </Box>
                )}
              </Box>
            </Box>

            {HARDWARE_SWITCH_ITEMS.map((hw, idx) => {
              const rawVal = String(config?.[hw.rconfKey] || '').toUpperCase();
              const isOn = rawVal === 'ON';
              return (
                <Box
                  key={hw.rconfKey}
                  sx={{
                    display: 'grid',
                    gridTemplateColumns: 'minmax(0, 1fr) auto',
                    alignItems: 'center',
                    gap: 1.5,
                    pt: idx > 0 ? 1 : 0,
                    borderTop: idx > 0 ? rule : 'none',
                  }}
                >
                  <Box sx={{ minWidth: 0, flex: 1 }}>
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
                        {hw.label}
                      </Typography>
                    </Box>
                    <Typography
                      sx={{
                        fontSize: '0.72rem',
                        color: 'text.secondary',
                        mt: 0.5,
                        lineHeight: 1.3,
                      }}
                    >
                      {hw.desc}
                    </Typography>
                  </Box>

                  <Box
                    aria-busy={busyHwKey === hw.rconfKey || undefined}
                    sx={{
                      position: 'relative',
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      flexShrink: 0,
                      minWidth: 46,
                      minHeight: 26,
                    }}
                  >
                    <Switch
                      checked={isOn}
                      disabled={busyHwKey === hw.rconfKey}
                      onChange={(e) => handleToggleHardwareSwitch(hw, e.target.checked)}
                      slotProps={{ input: { 'aria-label': hw.label } }}
                      sx={{
                        ...SWITCH_44,
                        opacity: busyHwKey === hw.rconfKey ? 0.45 : 1,
                        transition: `opacity ${fast}ms ${ease}`,
                      }}
                    />
                    <CircularProgress
                      size={18}
                      sx={{
                        position: 'absolute',
                        top: '50%',
                        left: '50%',
                        mt: '-9px',
                        ml: '-9px',
                        color: tok.accent.text,
                        opacity: busyHwKey === hw.rconfKey ? 1 : 0,
                        pointerEvents: 'none',
                        transition: `opacity ${fast}ms ${ease}`,
                      }}
                    />
                  </Box>
                </Box>
              );
            })}
            <Typography
              sx={{
                fontSize: '0.66rem',
                color: 'text.secondary',
                pt: 1,
                borderTop: rule,
                lineHeight: 1.35,
              }}
            >
              Ignition SMS and Call use SIM balance.
            </Typography>
          </Box>

          {/* 2. Upload Cadence (TIME1 Driving & TIME2 Parked — Hydrated from RCONF) */}
          <Box
            sx={{
              p: 1.75,
              ...cardShell,
              display: 'flex',
              flexDirection: 'column',
              gap: 1.5,
            }}
          >
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
              <TimerRoundedIcon sx={{ fontSize: 17, color: tok.accent.text }} />
              <Box>
                <Typography sx={{ fontWeight: 800, fontSize: '0.82rem' }}>
                  Update Interval
                </Typography>
              </Box>
            </Box>

            {/* TIME1: Driving */}
            <Box sx={{ display: 'flex', flexDirection: 'column', gap: 0.5 }}>
              <Box
                sx={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 0.5,
                  flexWrap: 'wrap',
                  rowGap: 0.5,
                }}
              >
                <Typography sx={{ fontSize: '0.75rem', fontWeight: 700 }}>
                  Driving Interval
                </Typography>
                {activeTime1Num ? null : (
                  <Typography
                    sx={{ fontSize: '0.66rem', fontWeight: 700, color: 'text.secondary' }}
                  >
                    Not synced
                  </Typography>
                )}
              </Box>

              <Box sx={{ display: 'flex', gap: 0.5, alignItems: 'flex-start' }}>
                <Box
                  sx={{
                    display: 'flex',
                    gap: 0.5,
                    rowGap: 1,
                    flexWrap: 'wrap',
                    flex: '1 1 auto',
                    minWidth: 0,
                  }}
                >
                  {[10, 20, 30, 60, 120].map((sec) => {
                    const active = activeTime1Num === sec;
                    return (
                      <Box
                        key={sec}
                        component="button"
                        type="button"
                        onClick={() => {
                          triggerHaptic('selection');
                          handleSetTimer(1, sec);
                        }}
                        sx={{
                          appearance: 'none',
                          cursor: 'pointer',
                          height: 36,
                          px: 1.5,
                          borderRadius: 999,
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
                        {sec} s
                      </Box>
                    );
                  })}
                </Box>
                <Box
                  sx={{
                    ...shell36,
                    flexShrink: 0,
                  }}
                >
                  <TextField
                    size="small"
                    type="number"
                    value={time1}
                    onChange={(e) => setTime1(e.target.value)}
                    slotProps={{
                      htmlInput: {
                        min: 5,
                        'aria-label': 'Custom driving interval in seconds',
                        style: {
                          width: 68,
                          padding: '0 8px',
                          fontSize: '0.75rem',
                          fontVariantNumeric: 'tabular-nums',
                        },
                      },
                    }}
                    sx={{ ...CONCENTRIC_INPUT, minWidth: 68 }}
                  />
                  <Box
                    component="button"
                    type="button"
                    disabled={
                      !Number(time1) || Number(time1) < 5 || Number(time1) === activeTime1Num
                    }
                    onClick={() => handleSetTimer(1, time1)}
                    sx={{
                      appearance: 'none',
                      cursor: 'pointer',
                      height: 28,
                      px: 1.5,
                      borderRadius: '8px',
                      color: 'text.primary',
                      fontFamily: 'inherit',
                      fontSize: '0.75rem',
                      fontWeight: 700,
                      flexShrink: 0,
                      transition: pressTransition,
                      '&:active:not(:disabled)': { transform: tok.press.button },
                      '&:disabled': { opacity: 0.45, cursor: 'default', boxShadow: 'none' },
                      ...HIT_44,
                      ...raisedShell,
                    }}
                  >
                    Set
                  </Box>
                </Box>
              </Box>
            </Box>

            {/* TIME2: Parked */}
            <Box
              sx={{
                display: 'flex',
                flexDirection: 'column',
                gap: 0.5,
                pt: 1,
                borderTop: rule,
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
                <Typography sx={{ fontSize: '0.75rem', fontWeight: 700 }}>
                  Parked Interval
                </Typography>
                {activeTime2Num ? null : (
                  <Typography
                    sx={{ fontSize: '0.66rem', fontWeight: 700, color: 'text.secondary' }}
                  >
                    Not synced
                  </Typography>
                )}
              </Box>

              <Box sx={{ display: 'flex', gap: 0.5, alignItems: 'flex-start' }}>
                <Box
                  sx={{
                    display: 'flex',
                    gap: 0.5,
                    rowGap: 1,
                    flexWrap: 'wrap',
                    flex: '1 1 auto',
                    minWidth: 0,
                  }}
                >
                  {[
                    { sec: 30, label: '30 s' },
                    { sec: 60, label: '60 s' },
                    { sec: 120, label: '120 s' },
                    { sec: 300, label: '300 s' },
                    { sec: 600, label: '600 s' },
                  ].map((preset) => {
                    const active = activeTime2Num === preset.sec;
                    return (
                      <Box
                        key={preset.sec}
                        component="button"
                        type="button"
                        onClick={() => {
                          triggerHaptic('selection');
                          handleSetTimer(2, preset.sec);
                        }}
                        sx={{
                          appearance: 'none',
                          cursor: 'pointer',
                          height: 36,
                          px: 1.5,
                          borderRadius: 999,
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
                <Box
                  sx={{
                    ...shell36,
                    flexShrink: 0,
                  }}
                >
                  <TextField
                    size="small"
                    type="number"
                    value={time2}
                    onChange={(e) => setTime2(e.target.value)}
                    slotProps={{
                      htmlInput: {
                        min: 10,
                        'aria-label': 'Custom parked interval in seconds',
                        style: {
                          width: 68,
                          padding: '0 8px',
                          fontSize: '0.75rem',
                          fontVariantNumeric: 'tabular-nums',
                        },
                      },
                    }}
                    sx={{ ...CONCENTRIC_INPUT, minWidth: 68 }}
                  />
                  <Box
                    component="button"
                    type="button"
                    disabled={
                      !Number(time2) || Number(time2) < 10 || Number(time2) === activeTime2Num
                    }
                    onClick={() => handleSetTimer(2, time2)}
                    sx={{
                      appearance: 'none',
                      cursor: 'pointer',
                      height: 28,
                      px: 1.5,
                      borderRadius: '8px',
                      color: 'text.primary',
                      fontFamily: 'inherit',
                      fontSize: '0.75rem',
                      fontWeight: 700,
                      flexShrink: 0,
                      transition: pressTransition,
                      '&:active:not(:disabled)': { transform: tok.press.button },
                      '&:disabled': { opacity: 0.45, cursor: 'default', boxShadow: 'none' },
                      ...HIT_44,
                      ...raisedShell,
                    }}
                  >
                    Set
                  </Box>
                </Box>
              </Box>
            </Box>
          </Box>

          {/* 3. Authorized Admin & SOS Numbers (U1, U2, U3 — Hydrated from RCONF & Sent As-Is) */}
          <Box
            sx={{
              p: 1.75,
              ...cardShell,
              display: 'flex',
              flexDirection: 'column',
              gap: 1,
            }}
          >
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
              <PhoneForwardedRoundedIcon sx={{ fontSize: 17, color: tok.accent.text }} />
              <Box>
                <Typography sx={{ fontWeight: 800, fontSize: '0.82rem' }}>
                  Authorized Numbers
                </Typography>
              </Box>
            </Box>

            {[
              { slot: 1, title: 'Primary Admin' },
              { slot: 2, title: 'Secondary Admin' },
              { slot: 3, title: 'SOS Alert Number' },
            ].map(({ slot, title }, idx) => {
              const slotInput = String(phones[slot] || '')
                .trim()
                .replace(/[\s-]/g, '');
              const boundNum = String(config?.[`U${slot}`] || '')
                .trim()
                .replace(/[\s-]/g, '');
              const saveDisabled = !slotInput || slotInput === boundNum;
              const clearDisabled = !boundNum && !slotInput;
              return (
                <Box
                  key={slot}
                  sx={{
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 0.5,
                    pt: idx > 0 ? 1 : 0,
                    borderTop: idx > 0 ? rule : 'none',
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
                    <Typography sx={{ fontSize: '0.75rem', fontWeight: 700 }}>{title}</Typography>
                  </Box>

                  <Box sx={{ ...shell36 }}>
                    <TextField
                      size="small"
                      placeholder="Phone number"
                      value={phones[slot]}
                      onChange={(e) => setPhones((prev) => ({ ...prev, [slot]: e.target.value }))}
                      slotProps={{
                        htmlInput: {
                          'aria-label': `${title} phone number`,
                          type: 'tel',
                          inputMode: 'tel',
                          autoComplete: 'tel',
                          style: {
                            fontVariantNumeric: 'tabular-nums',
                            fontSize: '0.78rem',
                            fontWeight: 600,
                          },
                        },
                      }}
                      sx={{ flex: 1, ...CONCENTRIC_INPUT }}
                    />
                    <Box
                      component="button"
                      type="button"
                      disabled={saveDisabled}
                      onClick={() => bindPhone(slot)}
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
                      Save
                    </Box>
                    <Box
                      component="button"
                      type="button"
                      disabled={clearDisabled}
                      onClick={() => clearPhone(slot)}
                      sx={{
                        appearance: 'none',
                        cursor: 'pointer',
                        height: 28,
                        px: 1.5,
                        borderRadius: '8px',
                        border: 'none',
                        backgroundColor: tok.crimson.soft,
                        color: tok.crimson.text,
                        boxShadow: tok.shadow.badge,
                        fontFamily: 'inherit',
                        fontSize: '0.75rem',
                        fontWeight: 700,
                        flexShrink: 0,
                        transition: pressTransition,
                        '@media (hover: hover) and (pointer: fine)': {
                          '&:hover:not(:disabled)': { backgroundColor: tok.crimson.softHover },
                        },
                        '&:active:not(:disabled)': { transform: tok.press.button },
                        '&:disabled': { opacity: 0.45, cursor: 'default', boxShadow: 'none' },
                        ...HIT_44,
                      }}
                    >
                      Clear
                    </Box>
                  </Box>
                </Box>
              );
            })}
          </Box>

          {/* 4. Standalone Card: Tracker Timezone (Dropdown Selector) */}
          <Box
            sx={{
              p: 1.75,
              ...cardShell,
              display: 'flex',
              flexDirection: 'column',
              gap: 1,
            }}
          >
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
              <PublicRoundedIcon sx={{ fontSize: 17, color: tok.accent.text, flexShrink: 0 }} />
              <Box sx={{ minWidth: 0 }}>
                <Box
                  sx={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 0.5,
                    flexWrap: 'wrap',
                    rowGap: 0.5,
                  }}
                >
                  <Typography sx={{ fontWeight: 800, fontSize: '0.82rem' }}>
                    Tracker Timezone
                  </Typography>
                  <Box
                    sx={{
                      px: 1,
                      py: '1px',
                      borderRadius: 999,
                      border: 'none',
                      boxShadow: tok.shadow.badge,
                      fontSize: '0.66rem',
                      fontWeight: 700,
                      fontVariantNumeric: 'tabular-nums',
                      backgroundColor: activeTz ? tok.accent.soft : tok.neutral.soft,
                      color: activeTz ? tok.accent.text : 'text.secondary',
                    }}
                  >
                    {activeTz ? `Current: ${activeTz}` : 'Not synced'}
                  </Box>
                </Box>
              </Box>
            </Box>

            <Select
              size="small"
              fullWidth
              aria-label="Tracker timezone"
              value={
                TIMEZONE_OPTIONS.find((tz) => activeTz.toUpperCase().startsWith(tz.match))?.code ||
                'E00'
              }
              onChange={async (e) => {
                const picked = TIMEZONE_OPTIONS.find((tz) => tz.code === e.target.value);
                if (!picked) return;
                const ok = await sendRaw(`896${password}${picked.code}`, 'Timezone updated');
                if (ok) {
                  updateOptimisticConfig({ 'TIME ZONE': picked.rconfVal });
                  setTimeout(() => sendRaw('RCONF', 'Verify timezone', { silent: true }), 2500);
                  setTimeout(() => fetchLatestRconfFromEvents(), 6000);
                }
              }}
              sx={{
                fontSize: '0.78rem',
                fontWeight: 600,
                '& .MuiSelect-select.MuiInputBase-input': {
                  boxSizing: 'border-box',
                  height: 44,
                  minHeight: 44,
                  py: 0,
                  lineHeight: '44px',
                  paddingRight: '34px',
                  whiteSpace: 'nowrap',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                },
              }}
            >
              {TIMEZONE_OPTIONS.map((tz) => (
                <MenuItem key={tz.code} value={tz.code} sx={{ fontSize: '0.78rem' }}>
                  {tz.label}
                </MenuItem>
              ))}
            </Select>
          </Box>

          {/* 5. Standalone Card: System, Network Mode & Tracker Password */}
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
                justifyContent: 'space-between',
                gap: 1,
              }}
            >
              <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5, minWidth: 0, flex: 1 }}>
                <CellTowerRoundedIcon
                  sx={{ fontSize: 17, color: tok.accent.text, flexShrink: 0 }}
                />
                <Box sx={{ minWidth: 0 }}>
                  <Typography noWrap sx={{ fontWeight: 800, fontSize: '0.82rem' }}>
                    Tracker System
                  </Typography>
                </Box>
              </Box>

              <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5, flexShrink: 0 }}>
                <Typography sx={{ fontSize: '0.72rem', color: 'text.secondary', fontWeight: 600 }}>
                  PIN:
                </Typography>
                <TextField
                  size="small"
                  value={password}
                  onChange={(e) => setPassword(e.target.value.replace(/[^0-9]/g, '').slice(0, 4))}
                  slotProps={{
                    htmlInput: {
                      maxLength: 4,
                      inputMode: 'numeric',
                      'aria-label': 'Tracker 4-digit password',
                      style: {
                        width: 58,
                        padding: '5px 8px',
                        fontVariantNumeric: 'tabular-nums',
                        fontWeight: 700,
                      },
                    },
                  }}
                  sx={{ ...INPUT_44 }}
                />
              </Box>
            </Box>

            <Box
              sx={{
                display: 'grid',
                gridTemplateColumns: '1fr 1fr',
                gap: 1,
              }}
            >
              <Box
                component="button"
                type="button"
                onClick={async () => {
                  const ok = await sendRaw(`710${password}`, 'GPRS mode enabled');
                  if (ok) updateOptimisticConfig({ MODE: 'GPRS' });
                }}
                sx={{
                  appearance: 'none',
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 0.5,
                  height: 44,
                  px: 1.5,
                  borderRadius: 999,
                  color: 'text.primary',
                  fontFamily: 'inherit',
                  fontSize: '0.75rem',
                  fontWeight: 700,
                  transition: pressTransition,
                  '&:active:not(:disabled)': { transform: tok.press.button },
                  ...raisedShell,
                }}
              >
                <CellTowerRoundedIcon sx={{ fontSize: 16 }} />
                <span>Cellular Data Mode</span>
              </Box>

              <Box
                component="button"
                type="button"
                onClick={() => setRestartConfirmOpen(true)}
                sx={{
                  appearance: 'none',
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 0.5,
                  height: 44,
                  px: 1.5,
                  borderRadius: 999,
                  border: 'none',
                  backgroundColor: tok.amber.soft,
                  boxShadow: tok.shadow.badge,
                  color: tok.amber.text,
                  fontFamily: 'inherit',
                  fontSize: '0.75rem',
                  fontWeight: 700,
                  transition: pressTransition,
                  '@media (hover: hover) and (pointer: fine)': {
                    '&:hover': { backgroundColor: tok.amber.softHover },
                  },
                  '&:active:not(:disabled)': { transform: tok.press.button },
                }}
              >
                <RestartAltRoundedIcon sx={{ fontSize: 16 }} />
                <span>Reboot Tracker</span>
              </Box>
            </Box>
          </Box>

          {/* 6. Standalone Card: Custom Raw Command */}
          <Box
            sx={{
              p: 1.75,
              ...cardShell,
              display: 'flex',
              flexDirection: 'column',
              gap: 1,
            }}
          >
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
              <TerminalRoundedIcon sx={{ fontSize: 17, color: tok.accent.text }} />
              <Box>
                <Typography sx={{ fontWeight: 800, fontSize: '0.82rem' }}>
                  Custom Command
                </Typography>
              </Box>
            </Box>

            <Box sx={shell36}>
              <TextField
                size="small"
                placeholder="e.g. CXZT# or 6690000"
                value={rawCmd}
                onChange={(e) => setRawCmd(e.target.value)}
                slotProps={{ htmlInput: { 'aria-label': 'Custom raw tracker command' } }}
                sx={{ flex: 1, ...CONCENTRIC_INPUT }}
              />
              <Box
                component="button"
                type="button"
                disabled={!rawCmd.trim()}
                onClick={async () => {
                  const ok = await sendRaw(rawCmd.trim(), 'Custom command sent');
                  if (ok) setRawCmd('');
                }}
                sx={{
                  appearance: 'none',
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 0.5,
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
                <SendRoundedIcon sx={{ fontSize: 16 }} />
                <span>Send</span>
              </Box>
            </Box>
          </Box>
        </>
      )}

      {/* MiCODUS (JT808) Hardware Controls */}
      {isMicodus && (
        <>
          <Box
            sx={{
              p: 1.75,
              ...cardShell,
              display: 'flex',
              flexDirection: 'column',
              gap: 1,
            }}
          >
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
              <SensorsRoundedIcon sx={{ fontSize: 17, color: tok.accent.text }} />
              <Typography sx={{ fontWeight: 800, fontSize: '0.82rem' }}>
                Security &amp; Sensors
              </Typography>
            </Box>

            <Box
              sx={{
                display: 'grid',
                gridTemplateColumns: 'minmax(0, 1fr) auto',
                alignItems: 'center',
                gap: 1.5,
              }}
            >
              <Box sx={{ minWidth: 0 }}>
                <Typography sx={{ fontWeight: 700, fontSize: '0.8rem' }}>Defense Mode</Typography>
                <Typography
                  sx={{
                    fontSize: '0.72rem',
                    color: 'text.secondary',
                    mt: 0.5,
                    lineHeight: 1.3,
                  }}
                >
                  Arms door and vibration alarms when parked
                </Typography>
              </Box>
              <Box
                aria-busy={busyArm || undefined}
                sx={{
                  position: 'relative',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexShrink: 0,
                  minWidth: 46,
                  minHeight: 26,
                }}
              >
                <Switch
                  checked={isArmed}
                  disabled={busyArm}
                  onChange={async (e) => {
                    const nextOn = e.target.checked;
                    triggerHaptic('selection');
                    setBusyArm(true);
                    const ok = await sendTypedCommand(
                      nextOn ? 'alarmArm' : 'alarmDisarm',
                      nextOn ? 'Defense mode armed' : 'Defense mode disarmed',
                    );
                    if (ok) setArmedOverride(nextOn);
                    setBusyArm(false);
                  }}
                  slotProps={{ input: { 'aria-label': 'Defense Mode' } }}
                  sx={{
                    ...SWITCH_44,
                    opacity: busyArm ? 0.45 : 1,
                    transition: `opacity ${fast}ms ${ease}`,
                  }}
                />
                <CircularProgress
                  size={18}
                  sx={{
                    position: 'absolute',
                    top: '50%',
                    left: '50%',
                    mt: '-9px',
                    ml: '-9px',
                    color: tok.accent.text,
                    opacity: busyArm ? 1 : 0,
                    pointerEvents: 'none',
                    transition: `opacity ${fast}ms ${ease}`,
                  }}
                />
              </Box>
            </Box>

            <Box
              sx={{
                display: 'grid',
                gridTemplateColumns: 'minmax(0, 1fr) auto',
                alignItems: 'center',
                gap: 1.5,
                pt: 1,
                borderTop: rule,
              }}
            >
              <Box sx={{ minWidth: 0 }}>
                <Typography sx={{ fontWeight: 700, fontSize: '0.8rem' }}>Door Sensor</Typography>
                <Typography
                  sx={{
                    fontSize: '0.72rem',
                    color: 'text.secondary',
                    mt: 0.5,
                    lineHeight: 1.3,
                  }}
                >
                  Live state reported by vehicle door trigger
                </Typography>
              </Box>
              <Box
                sx={{
                  px: 1,
                  py: '1px',
                  borderRadius: 999,
                  border: 'none',
                  boxShadow: tok.shadow.badge,
                  fontSize: '0.66rem',
                  fontWeight: 700,
                  backgroundColor:
                    doorOpen === true
                      ? tok.amber.soft
                      : doorOpen === false
                        ? tok.emerald.soft
                        : tok.neutral.soft,
                  color:
                    doorOpen === true
                      ? tok.amber.text
                      : doorOpen === false
                        ? tok.emerald.text
                        : 'text.secondary',
                }}
              >
                {doorOpen === true ? 'Open' : doorOpen === false ? 'Closed' : 'Unknown'}
              </Box>
            </Box>
          </Box>

          {profile.supportsSos && (
            <Box
              sx={{
                p: 1.75,
                ...cardShell,
                display: 'flex',
                flexDirection: 'column',
                gap: 1,
              }}
            >
              <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
                <PhoneForwardedRoundedIcon sx={{ fontSize: 17, color: tok.accent.text }} />
                <Typography sx={{ fontWeight: 800, fontSize: '0.82rem' }}>SOS Number</Typography>
              </Box>
              <Box sx={shell36}>
                <TextField
                  size="small"
                  type="tel"
                  placeholder="e.g. 03001234567"
                  value={sosPhone}
                  onChange={(e) => setSosPhone(e.target.value)}
                  slotProps={{ htmlInput: { 'aria-label': 'SOS phone number' } }}
                  sx={{ flex: 1, ...CONCENTRIC_INPUT }}
                />
                <Box
                  component="button"
                  type="button"
                  disabled={savingSos || !sosPhone.trim()}
                  onClick={async () => {
                    setSavingSos(true);
                    const ok = await sendTypedCommand('sosNumber', 'SOS number saved', {
                      phone: sosPhone.trim(),
                    });
                    if (ok) setSosPhone('');
                    setSavingSos(false);
                  }}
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
                  {savingSos ? 'Saving…' : 'Save'}
                </Box>
              </Box>
            </Box>
          )}

          <Box
            sx={{
              p: 1.75,
              ...cardShell,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 1,
            }}
          >
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5, minWidth: 0 }}>
              <CellTowerRoundedIcon sx={{ fontSize: 17, color: tok.accent.text, flexShrink: 0 }} />
              <Typography noWrap sx={{ fontWeight: 800, fontSize: '0.82rem' }}>
                Tracker System
              </Typography>
            </Box>
            <Box
              component="button"
              type="button"
              onClick={() => setRestartConfirmOpen(true)}
              sx={{
                appearance: 'none',
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 0.5,
                height: 36,
                px: 1.5,
                borderRadius: 999,
                border: 'none',
                backgroundColor: tok.amber.soft,
                boxShadow: tok.shadow.badge,
                color: tok.amber.text,
                fontFamily: 'inherit',
                fontSize: '0.75rem',
                fontWeight: 700,
                flexShrink: 0,
                transition: pressTransition,
                '@media (hover: hover) and (pointer: fine)': {
                  '&:hover': { backgroundColor: tok.amber.softHover },
                },
                '&:active:not(:disabled)': { transform: tok.press.button },
                ...HIT_44,
              }}
            >
              <RestartAltRoundedIcon sx={{ fontSize: 16 }} />
              <span>Reboot Tracker</span>
            </Box>
          </Box>

          <Box
            sx={{
              p: 1.75,
              ...cardShell,
              display: 'flex',
              flexDirection: 'column',
              gap: 1,
            }}
          >
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
              <TerminalRoundedIcon sx={{ fontSize: 17, color: tok.accent.text }} />
              <Typography sx={{ fontWeight: 800, fontSize: '0.82rem' }}>Custom Command</Typography>
            </Box>
            <Box sx={shell36}>
              <TextField
                size="small"
                placeholder="e.g. STATUS# or hex"
                value={rawCmd}
                onChange={(e) => setRawCmd(e.target.value)}
                slotProps={{ htmlInput: { 'aria-label': 'Custom raw tracker command' } }}
                sx={{ flex: 1, ...CONCENTRIC_INPUT }}
              />
              <Box
                component="button"
                type="button"
                disabled={!rawCmd.trim()}
                onClick={async () => {
                  const ok = await sendRaw(rawCmd.trim(), 'Custom command sent');
                  if (ok) setRawCmd('');
                }}
                sx={{
                  appearance: 'none',
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 0.5,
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
                <SendRoundedIcon sx={{ fontSize: 16 }} />
                <span>Send</span>
              </Box>
            </Box>
          </Box>
        </>
      )}
    </Box>
  );
};

export default HardwareCommandsSection;
