import { NOTIFICATION_ITEMS } from '../../util/alarmRules';

export { NOTIFICATION_ITEMS };

export const PASSWORD_KEY = 'tracker_password';
export const KNOTS_PER_KMH = 1.852;

/**
 * WCAG 2.5.5 / Material — 44x44 minimum touch target.
 *
 * The visual box of these controls is intentionally dense, so the *hit* area is
 * grown with a transparent pseudo-element instead of padding the button (which
 * would change the layout). The pseudo-element is centred on the control, so a
 * control only needs to be 44px wide in one axis to be compliant.
 */
export const HIT_44 = {
  position: 'relative',
  '&::after': {
    content: '""',
    position: 'absolute',
    top: '50%',
    left: '50%',
    width: 'max(100%, 44px)',
    height: 44,
    transform: 'translate(-50%, -50%)',
  },
};

/** 44px tall input (MUI small inputs are 40px). */
export const NO_NATIVE_SPINNER = {
  '& input[type=number]::-webkit-outer-spin-button, & input[type=number]::-webkit-inner-spin-button':
    { WebkitAppearance: 'none', margin: 0 },
  '& input[type=number]': { MozAppearance: 'textfield' },
};

export const INPUT_44 = {
  ...NO_NATIVE_SPINNER,
  '& .MuiInputBase-root': { minHeight: 44 },
  '& .MuiInputBase-input': { height: 44, boxSizing: 'border-box' },
};

export const CONCENTRIC_INPUT = {
  ...NO_NATIVE_SPINNER,
  '& .MuiInputBase-root': { minHeight: 28, height: 28, borderRadius: '8px' },
  '& .MuiInputBase-input': { height: 28, boxSizing: 'border-box' },
};

/** WCAG 2.5.5 — the switch track is 24px tall, so grow the hit area only. */
export const SWITCH_44 = {
  '&.MuiSwitch-root': {
    position: 'relative',
    overflow: 'visible',
    '&::after': {
      content: '""',
      position: 'absolute',
      top: '50%',
      left: '50%',
      width: 'max(100%, 44px)',
      height: 44,
      transform: 'translate(-50%, -50%)',
    },
  },
};

/**
 * Scheduled Fuel Cutoff — server-side auto-immobilizer.
 */
export const DEFAULT_FUEL_SCHEDULE = {
  enabled: false,
  cutTime: '00:00',
  restoreTime: '06:00',
  days: [0, 1, 2, 3, 4, 5, 6],
  waitForAccOff: true,
};

export const FUEL_DAY_OPTIONS = [
  { d: 1, label: 'Mon' },
  { d: 2, label: 'Tue' },
  { d: 3, label: 'Wed' },
  { d: 4, label: 'Thu' },
  { d: 5, label: 'Fri' },
  { d: 6, label: 'Sat' },
  { d: 0, label: 'Sun' },
];

/** "00:00" → "12:00 AM" (tracker timezone; the plan is timezone-local). */
export const formatTime12h = (hhmm) => {
  const [hRaw, mRaw] = String(hhmm || '').split(':');
  const h = Number(hRaw);
  const m = Number(mRaw);
  if (!Number.isFinite(h) || !Number.isFinite(m)) return String(hhmm || '');
  return `${h % 12 === 0 ? 12 : h % 12}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`;
};

export const SPEED_PRESETS = [
  { label: 'Off', kmh: 0 },
  { label: '60 km/h', kmh: 60 },
  { label: '80 km/h', kmh: 80 },
  { label: '100 km/h', kmh: 100 },
  { label: '120 km/h', kmh: 120 },
];

export const TIMEZONE_OPTIONS = [
  {
    code: 'E00',
    rconfVal: 'E0.0',
    match: 'E0',
    label: 'UTC +00:00 — Standard UTC',
  },
  { code: 'E01', rconfVal: 'E1.0', match: 'E1', label: 'UTC +01:00 — Central Europe / WAT' },
  { code: 'E02', rconfVal: 'E2.0', match: 'E2', label: 'UTC +02:00 — Eastern Europe / Cairo' },
  { code: 'E03', rconfVal: 'E3.0', match: 'E3', label: 'UTC +03:00 — Riyadh / Doha / Moscow' },
  { code: 'E04', rconfVal: 'E4.0', match: 'E4', label: 'UTC +04:00 — Dubai / Gulf' },
  { code: 'E05', rconfVal: 'E5.0', match: 'E5', label: 'UTC +05:00 — Pakistan (PKT) / Tashkent' },
  { code: 'E06', rconfVal: 'E6.0', match: 'E6', label: 'UTC +06:00 — Bangladesh / Almaty' },
  { code: 'E07', rconfVal: 'E7.0', match: 'E7', label: 'UTC +07:00 — Bangkok / Jakarta' },
  { code: 'E08', rconfVal: 'E8.0', match: 'E8', label: 'UTC +08:00 — Singapore / Beijing' },
  { code: 'E09', rconfVal: 'E9.0', match: 'E9', label: 'UTC +09:00 — Tokyo / Seoul' },
  { code: 'E10', rconfVal: 'E10.0', match: 'E10', label: 'UTC +10:00 — Sydney' },
  { code: 'W05', rconfVal: 'W5.0', match: 'W5', label: 'UTC -05:00 — US Eastern' },
  { code: 'W08', rconfVal: 'W8.0', match: 'W8', label: 'UTC -08:00 — US Pacific' },
];

export const CONFIG_KEYS = [
  'MODE',
  'ID',
  'PW',
  'TIME1',
  'TIME2',
  'POWER ALARM',
  'ACCSMS',
  'ACCCALL',
  'SLEEP',
  'SHAKE ALARM',
  'GEO FENCE',
  'OVER SPEED',
  'VOICE',
  'U1',
  'U2',
  'U3',
  'TIME ZONE',
];

export const parseConfigResult = (text) => {
  if (!text || typeof text !== 'string') return null;
  if (!/MODE\s*[:=]|ID\s*[:=]/i.test(text)) return null;
  const found = {};
  CONFIG_KEYS.forEach((key) => {
    const pattern = new RegExp(
      `(?:^|[,;\\s])${key.replace(/ /g, '\\s*')}\\s*[:=]\\s*([^,;\\n#]+)`,
      'i',
    );
    const match = text.match(pattern);
    if (match) {
      found[key] = match[1].trim();
    }
  });
  return Object.keys(found).length > 0 ? found : null;
};

export const HARDWARE_SWITCH_ITEMS = [
  {
    rconfKey: 'POWER ALARM',
    label: 'Battery Cut',
    desc: 'Detects when car battery is unplugged',
    onCmd: (pw) => `011${pw}`,
    offCmd: (pw) => `010${pw}`,
    codeHint: '011 / 010',
  },
  {
    rconfKey: 'SHAKE ALARM',
    label: 'Shock Sensor',
    desc: 'Detects impacts while parked',
    onCmd: (pw) => `181${pw}T10`,
    offCmd: (pw) => `180${pw}`,
    codeHint: '181T10 / 180',
  },
  {
    rconfKey: 'GEO FENCE',
    label: 'Park Geofence',
    desc: 'Alerts if moved while parked',
    onCmd: (pw) => `211${pw}`,
    offCmd: (pw) => `210${pw}`,
    codeHint: '211 / 210',
  },
  {
    rconfKey: 'SLEEP',
    label: 'Parked Sleep',
    desc: 'Pauses GPS after 5 minutes parked',
    onCmd: (pw) => `SLEEP${pw} 5`,
    offCmd: (pw) => `SLEEP${pw} 0`,
    codeHint: 'SLEEP 5 / 0',
  },
  {
    rconfKey: 'ACCSMS',
    label: 'Ignition SMS',
    desc: 'Texts primary number when engine starts',
    onCmd: (pw) => `886${pw}`,
    offCmd: (pw) => `887${pw}`,
    codeHint: '886 / 887',
  },
  {
    rconfKey: 'ACCCALL',
    label: 'Ignition Call',
    desc: 'Calls primary number when engine starts',
    onCmd: (pw) => `888${pw}`,
    offCmd: (pw) => `889${pw}`,
    codeHint: '888 / 889',
  },
];

export const buildCommandPanelStyles = (tok, mode) => {
  const ease = tok.motion?.easing || 'cubic-bezier(0.22, 1, 0.36, 1)';
  const fast = tok.motion?.duration?.fast || 150;
  return {
    wellBg: tok.surface.well,
    rule: `${tok.lineWidth} solid ${tok.hairline}`,
    ease,
    fast,
    pressTransition: `transform ${fast}ms ${ease}, background-color ${fast}ms ${ease}, border-color ${fast}ms ${ease}, color ${fast}ms ${ease}, opacity ${fast}ms ${ease}, filter ${fast}ms ${ease}`,
    cardShell: {
      borderRadius: '16px',
      backgroundColor: tok.surface.deck,
      border: 'none',
      boxShadow: tok.shadow.card,
    },
    raisedShell: {
      border: 'none',
      backgroundColor: tok.control.fill,
      boxShadow: tok.shadow.button,
      '@media (hover: hover) and (pointer: fine)': {
        '&:hover:not(:disabled)': { backgroundColor: tok.control.fillHover },
      },
    },
    tonalShell: {
      border: 'none',
      backgroundColor: tok.accent.soft,
      color: tok.accent.text,
      boxShadow: tok.shadow.badge,
      '@media (hover: hover) and (pointer: fine)': {
        '&:hover:not(:disabled)': { backgroundColor: tok.accent.softHover },
      },
    },
    primaryShell: {
      border: 'none',
      backgroundColor: tok.accent.solid,
      color: tok.accent.onSolid,
      boxShadow: tok.shadow.primary,
      '@media (hover: hover) and (pointer: fine)': {
        '&:hover:not(:disabled)': { filter: 'brightness(1.06)' },
      },
      '&:active:not(:disabled)': { transform: tok.press.button },
      '&:disabled': {
        cursor: 'default',
        boxShadow: 'none',
        ...(mode === 'dark'
          ? {
              backgroundColor: tok.control.disabledBg,
              color: tok.control.disabledText,
              opacity: 1,
            }
          : { opacity: 0.55 }),
      },
    },
    shell36: {
      display: 'flex',
      alignItems: 'center',
      gap: '4px',
      p: '3px',
      boxSizing: 'border-box',
      height: 36,
      borderRadius: '12px',
      border: 'none',
      backgroundColor: tok.surface.well,
      boxShadow: 'none',
      transition: `box-shadow ${fast}ms ${ease}`,
      '&:focus-within': { boxShadow: `0 0 0 2px ${tok.focusRing}` },
      '& .MuiInputBase-root.Mui-focused': { boxShadow: 'none' },
    },
  };
};
