import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import {
  Box,
  Typography,
  Switch,
  Select,
  MenuItem,
  TextField,
  IconButton,
  CircularProgress,
  useTheme,
} from '@mui/material';
import CloseRoundedIcon from '@mui/icons-material/CloseRounded';
import VehicleSelect from './VehicleSelect';
import NotificationsActiveRoundedIcon from '@mui/icons-material/NotificationsActiveRounded';
import SpeedRoundedIcon from '@mui/icons-material/SpeedRounded';
import SyncRoundedIcon from '@mui/icons-material/SyncRounded';
import SendRoundedIcon from '@mui/icons-material/SendRounded';
import SettingsRemoteRoundedIcon from '@mui/icons-material/SettingsRemoteRounded';
import RestartAltRoundedIcon from '@mui/icons-material/RestartAltRounded';
import CellTowerRoundedIcon from '@mui/icons-material/CellTowerRounded';
import PhoneForwardedRoundedIcon from '@mui/icons-material/PhoneForwardedRounded';
import SensorsRoundedIcon from '@mui/icons-material/SensorsRounded';
import TimerRoundedIcon from '@mui/icons-material/TimerRounded';
import PublicRoundedIcon from '@mui/icons-material/PublicRounded';
import PowerSettingsNewRoundedIcon from '@mui/icons-material/PowerSettingsNewRounded';
import TerminalRoundedIcon from '@mui/icons-material/TerminalRounded';

import fetchOrThrow from '../util/fetchOrThrow';
import { formatAgeShort } from '../util/formatter';
import { devicesActions, messagesActions } from '../../store';
import { recordDispatchedCommand } from '../util/commandAuditLog';
import {
  ensureNativePushTokenSynced,
  playNotificationChime,
  triggerOsNotification,
} from './NativeInterface';

const PASSWORD_KEY = 'sinotrack_tracker_password';
const KNOTS_PER_KMH = 1.852;

/**
 * WCAG 2.5.5 / Material — 44x44 minimum touch target.
 *
 * The visual box of these controls is intentionally dense, so the *hit* area is
 * grown with a transparent pseudo-element instead of padding the button (which
 * would change the layout). The pseudo-element is centred on the control, so a
 * control only needs to be 44px wide in one axis to be compliant.
 */
const HIT_44 = {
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
/* Native steppers are UA-styled and never sit right in a 28px tonal well; the
   preset pills cover stepping and ArrowUp/Down still work on type="number". */
const NO_NATIVE_SPINNER = {
  '& input[type=number]::-webkit-outer-spin-button, & input[type=number]::-webkit-inner-spin-button':
    { WebkitAppearance: 'none', margin: 0 },
  '& input[type=number]': { MozAppearance: 'textfield' },
};

const INPUT_44 = {
  ...NO_NATIVE_SPINNER,
  '& .MuiInputBase-root': { minHeight: 44 },
  '& .MuiInputBase-input': { height: 44, boxSizing: 'border-box' },
};

/* Nested well inside the 36px cadence control group: 3px padding + 1px group
   border = 4px inset, so radius 12 − 4 = 8 keeps the inner corners concentric
   with the outer group. The group already draws the hairline, so the inner
   outline is dropped and only the tonal fill differentiates the field. */
const CONCENTRIC_INPUT = {
  ...NO_NATIVE_SPINNER,
  '& .MuiInputBase-root': { minHeight: 28, height: 28, borderRadius: '8px' },
  '& .MuiInputBase-input': { height: 28, boxSizing: 'border-box' },
  '& .MuiInputBase-root .MuiOutlinedInput-notchedOutline': { border: '1px solid transparent' },
  '& .MuiInputBase-root:hover .MuiOutlinedInput-notchedOutline': { borderColor: 'divider' },
  '& .MuiInputBase-root.Mui-focused .MuiOutlinedInput-notchedOutline': {
    borderColor: 'primary.main',
    borderWidth: 2,
  },
};

/** WCAG 2.5.5 — the switch track is 24px tall, so grow the hit area only. */
const SWITCH_44 = {
  '&.MuiSwitch-root': {
    position: 'relative',
    /* MUI clips the switch root (overflow: hidden) — unclip it so the
       transparent hit area below is not cropped. */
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

const NOTIFICATION_ITEMS = [
  {
    key: 'ignitionOn',
    type: 'ignitionOn',
    label: 'Engine Started',
    desc: 'Alert when engine turns on',
    attributes: { uiKey: 'ignitionOn' },
  },
  {
    key: 'ignitionOff',
    type: 'ignitionOff',
    label: 'Vehicle Parked',
    desc: 'Alert when engine turns off',
    attributes: { uiKey: 'ignitionOff' },
  },
  {
    key: 'powerCut',
    type: 'alarm',
    alarmMatch: 'powerCut',
    rconfRequirement: 'POWER ALARM',
    rconfLabel: 'Battery Cut',
    label: 'Battery Disconnected',
    desc: 'Alert if car battery is unplugged',
    attributes: { alarms: 'powerCut', uiKey: 'powerCut' },
  },
  {
    key: 'lowBattery',
    type: 'alarm',
    alarmMatch: 'lowBattery',
    label: 'Low Battery',
    desc: 'Alert when battery voltage is low',
    attributes: { alarms: 'lowBattery,lowPower', uiKey: 'lowBattery' },
  },
  {
    key: 'vibration',
    type: 'alarm',
    alarmMatch: 'vibration',
    rconfRequirement: 'SHAKE ALARM',
    rconfLabel: 'Shock Sensor',
    label: 'Shock Alarm',
    desc: 'Alert if bumped while parked',
    attributes: { alarms: 'vibration,sos', uiKey: 'vibration' },
  },
  {
    key: 'commandResult',
    type: 'commandResult',
    label: 'Command Replies',
    desc: 'Alert when tracker confirms a command',
    attributes: { uiKey: 'commandResult' },
  },
];

/**
 * Scheduled Fuel Cutoff — server-side auto-immobilizer.
 *
 * The schedule lives on `device.attributes.fuelSchedule` so the engine that
 * actually cuts/restores fuel sees exactly what the UI shows. The UI only
 * writes the plan; it never sends the immobilize command itself.
 */
const DEFAULT_FUEL_SCHEDULE = {
  enabled: false,
  cutTime: '00:00',
  restoreTime: '06:00',
  days: [0, 1, 2, 3, 4, 5, 6],
  waitForAccOff: true,
};

const FUEL_DAY_OPTIONS = [
  { d: 1, label: 'Mon' },
  { d: 2, label: 'Tue' },
  { d: 3, label: 'Wed' },
  { d: 4, label: 'Thu' },
  { d: 5, label: 'Fri' },
  { d: 6, label: 'Sat' },
  { d: 0, label: 'Sun' },
];

/** "00:00" → "12:00 AM" (tracker timezone; the plan is timezone-local). */
const formatTime12h = (hhmm) => {
  const [hRaw, mRaw] = String(hhmm || '').split(':');
  const h = Number(hRaw);
  const m = Number(mRaw);
  if (!Number.isFinite(h) || !Number.isFinite(m)) return String(hhmm || '');
  return `${h % 12 === 0 ? 12 : h % 12}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`;
};

const SPEED_PRESETS = [
  { label: 'Off', kmh: 0 },
  { label: '60 km/h', kmh: 60 },
  { label: '80 km/h', kmh: 80 },
  { label: '100 km/h', kmh: 100 },
  { label: '120 km/h', kmh: 120 },
];

const TIMEZONE_OPTIONS = [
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

const CONFIG_KEYS = [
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

const HARDWARE_SWITCH_ITEMS = [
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

const SinotrackCommandPanel = ({
  deviceId: propDeviceId,
  initialSection = 'all',
  onCommandSent,
  onClose,
}) => {
  const theme = useTheme();
  const tok = theme.tokens;
  const dispatch = useDispatch();
  const devices = useSelector((state) => state.devices.items);
  const selectedDeviceId = useSelector((state) => state.devices.selectedId);
  const currentUser = useSelector((state) => state.session.user);

  const [pickedId, setPickedId] = useState(null);
  const [notifications, setNotifications] = useState([]);
  const [deviceNotifIds, setDeviceNotifIds] = useState(() => new Set());
  const [loadingRules, setLoadingRules] = useState(true);
  const [busyKey, setBusyKey] = useState(null);
  const [busyHwKey, setBusyHwKey] = useState(null);
  const [password, setPassword] = useState(
    () => (typeof window !== 'undefined' && localStorage.getItem(PASSWORD_KEY)) || '0000',
  );
  const [config, setConfig] = useState(null);
  const [lastSyncedAt, setLastSyncedAt] = useState(null);
  const [reading, setReading] = useState(false);
  const lastResultRef = useRef(null);
  const [speedKmh, setSpeedKmh] = useState('');
  const [savingSpeed, setSavingSpeed] = useState(false);
  const [phones, setPhones] = useState({ 1: '', 2: '', 3: '' });
  const [rawCmd, setRawCmd] = useState('');
  const [time1, setTime1] = useState('20');
  const [time2, setTime2] = useState('180');

  const hairline = tok.hairline;
  const surfaceBg = tok.surface.deck;
  const wellBg = tok.surface.well;
  // One easing curve + one duration set for every transition in this panel.
  const ease = tok.motion?.easing || 'cubic-bezier(0.22, 1, 0.36, 1)';
  const fast = tok.motion?.duration?.fast || 150;
  // Named transitions only — never `all`. Paint + press, nothing else.
  const pressTransition = `transform ${fast}ms ${ease}, background-color ${fast}ms ${ease}, border-color ${fast}ms ${ease}, color ${fast}ms ${ease}, opacity ${fast}ms ${ease}`;

  const deviceList = useMemo(
    () => Object.values(devices).sort((a, b) => String(a.name).localeCompare(String(b.name))),
    [devices],
  );

  const activeDeviceId = useMemo(() => {
    if (propDeviceId && devices[Number(propDeviceId)]) return Number(propDeviceId);
    if (pickedId != null && devices[pickedId]) return Number(pickedId);
    if (selectedDeviceId != null && devices[selectedDeviceId]) return Number(selectedDeviceId);
    return deviceList[0]?.id != null ? Number(deviceList[0].id) : null;
  }, [propDeviceId, pickedId, selectedDeviceId, devices, deviceList]);

  const device = activeDeviceId != null ? devices[activeDeviceId] : null;
  const position = useSelector((state) =>
    activeDeviceId != null ? state.session.positions[activeDeviceId] : null,
  );

  const showChips = deviceList.length > 1;
  const showSectionA = initialSection === 'all' || initialSection === 'notifications';
  const showSectionB = initialSection === 'all' || initialSection === 'commands';

  const toast = useCallback(
    (message, severity = 'success') => {
      dispatch(messagesActions.push({ message, severity }));
    },
    [dispatch],
  );

  // Hydrate all UI controls (U1/U2/U3, TIME1, TIME2, PW, switches) from parsed RCONF object
  const applyHydratedConfig = useCallback(
    (parsed, syncTime = null) => {
      if (!parsed) return;
      setConfig(parsed);
      if (syncTime) setLastSyncedAt(syncTime);
      setPhones({
        1: parsed.U1 || '',
        2: parsed.U2 || '',
        3: parsed.U3 || '',
      });
      if (parsed.TIME1) {
        const t1 = String(parsed.TIME1).replace(/[^0-9]/g, '');
        if (t1) setTime1(t1);
      }
      if (parsed.TIME2) {
        const t2 = String(parsed.TIME2).replace(/[^0-9]/g, '');
        if (t2) setTime2(t2);
      }
      if (parsed.PW && /^\d{4}$/.test(parsed.PW)) {
        setPassword(parsed.PW);
      }
      if (activeDeviceId) {
        try {
          localStorage.setItem(
            `sinotrack_rconf_${activeDeviceId}`,
            JSON.stringify({ parsed, syncTime: syncTime || new Date().toISOString() }),
          );
        } catch {
          // ignore storage quota errors
        }
      }
    },
    [activeDeviceId],
  );

  const updateOptimisticConfig = useCallback(
    (patch) => {
      setConfig((prev) => {
        const next = { ...(prev || {}), ...patch };
        if (activeDeviceId) {
          try {
            localStorage.setItem(
              `sinotrack_rconf_${activeDeviceId}`,
              JSON.stringify({ parsed: next, syncTime: new Date().toISOString() }),
            );
          } catch {
            // ignore
          }
        }
        return next;
      });
    },
    [activeDeviceId],
  );

  const sendRaw = useCallback(
    async (raw, title, { silent = false } = {}) => {
      const data = String(raw || '').trim();
      if (!data || activeDeviceId == null) return false;
      try {
        const response = await fetchOrThrow('/api/commands/send', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            deviceId: Number(activeDeviceId),
            type: 'custom',
            attributes: { data },
          }),
        });
        recordDispatchedCommand({
          deviceId: activeDeviceId,
          type: 'custom',
          attributes: { data, title: title || data },
          queued: response.status === 202,
          position,
        });
        if (!silent) {
          toast(title || 'Command sent');
        }
        onCommandSent?.();
        return true;
      } catch (err) {
        toast(err?.message || 'Failed to send command', 'error');
        return false;
      }
    },
    [activeDeviceId, position, toast, onCommandSent],
  );

  // ---- Section A: notification rules -------------------------------------
  const loadNotifications = useCallback(async () => {
    try {
      const [allRes, devRes] = await Promise.all([
        fetchOrThrow('/api/notifications'),
        activeDeviceId != null
          ? fetch(`/api/notifications?deviceId=${activeDeviceId}`, {
              headers: { Accept: 'application/json' },
            }).catch(() => null)
          : Promise.resolve(null),
      ]);
      const allData = await allRes.json();
      const allList = Array.isArray(allData) ? allData : [];
      setNotifications(allList);
      if (devRes?.ok) {
        const devData = await devRes.json();
        const devIds = new Set((Array.isArray(devData) ? devData : []).map((n) => n.id));
        allList.forEach((n) => {
          if (n.always) devIds.add(n.id);
        });
        setDeviceNotifIds(devIds);
      } else {
        setDeviceNotifIds(new Set(allList.map((n) => n.id)));
      }
    } catch {
      // keep last known state
    } finally {
      setLoadingRules(false);
    }
  }, [activeDeviceId]);

  useEffect(() => {
    loadNotifications();
  }, [loadNotifications]);

  useEffect(() => {
    try {
      localStorage.setItem(PASSWORD_KEY, password);
    } catch {
      // ignore
    }
  }, [password]);

  const findRule = useCallback(
    (item) =>
      notifications.find((n) => {
        if (n.type !== item.type) return false;
        if (item.type !== 'alarm') return true;
        const alarms = String(n.attributes?.alarms || '');
        return (
          n.attributes?.uiKey === item.key ||
          alarms
            .split(',')
            .map((s) => s.trim())
            .includes(item.alarmMatch)
        );
      }),
    [notifications],
  );

  const isNotificationEnabled = useCallback(
    (item) => {
      const rule = findRule(item);
      return Boolean(rule && (deviceNotifIds.has(rule.id) || rule.always));
    },
    [findRule, deviceNotifIds],
  );

  const toggleNotification = async (item, nextOn) => {
    if (activeDeviceId == null) return;
    setBusyKey(item.key);
    try {
      let rule = findRule(item);
      if (nextOn) {
        if (!rule) {
          const res = await fetchOrThrow('/api/notifications', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              type: item.type,
              always: false,
              notificators: 'web,traccar',
              attributes: item.attributes,
            }),
          });
          rule = await res.json();
        }
        if (rule?.id) {
          await fetch('/api/permissions', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              deviceId: Number(activeDeviceId),
              notificationId: Number(rule.id),
            }),
          });
        }
        if (item.key === 'powerCut') {
          await sendRaw(`011${password}`, 'Arm power-cut detection', { silent: true });
          updateOptimisticConfig({ 'POWER ALARM': 'ON' });
        }
        toast(`${item.label} alerts enabled`);
      } else if (rule) {
        if (rule.always) {
          await fetchOrThrow(`/api/notifications/${rule.id}`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ ...rule, always: false }),
          }).catch(() => {});
        }
        await fetchOrThrow('/api/permissions', {
          method: 'DELETE',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            deviceId: Number(activeDeviceId),
            notificationId: Number(rule.id),
          }),
        });
        toast(`${item.label} alerts disabled`);
      }
      await loadNotifications();
    } catch (err) {
      toast(err?.message || 'Failed to update notification', 'error');
    } finally {
      setBusyKey(null);
    }
  };

  const testNotifications = async () => {
    const title = `${device?.name || 'My Passo'} · Test Alert`;
    const body = 'In-app + OS notification active';
    playNotificationChime();
    dispatch(
      messagesActions.push({
        variant: 'event',
        title: device?.name || 'My Passo',
        badge: 'Test Alert',
        subtitle: 'Heads-up banner and chime active',
        time: 'Now',
        message: 'Heads-up banner and chime active',
        severity: 'info',
        eventType: 'test',
        duration: 5000,
      }),
    );
    await ensureNativePushTokenSynced(currentUser, dispatch).catch(() => null);
    const [, results] = await Promise.all([
      triggerOsNotification(title, body, `test-push-${Date.now()}`),
      Promise.all(
        ['traccar', 'web'].map(async (notificator) => {
          try {
            await fetchOrThrow(`/api/notifications/test/${notificator}`, { method: 'POST' });
            return true;
          } catch {
            return false;
          }
        }),
      ),
    ]);
    window.setTimeout(() => {
      fetch('/api/notifications/test/traccar', { method: 'POST' }).catch(() => {});
      triggerOsNotification(title, `${body} (background check)`, `test-push-bg-${Date.now()}`);
    }, 3500);
    const okCount = results.filter(Boolean).length;
    toast(
      okCount > 0
        ? 'Push sent — swipe home or lock screen now (background push arrives in 3.5s)'
        : 'Test notification failed',
      okCount > 0 ? 'success' : 'error',
    );
  };

  // ---- Section A: speed limit --------------------------------------------
  const currentSpeedLimitKnots = device?.attributes?.speedLimit;
  const currentSpeedKmh = currentSpeedLimitKnots
    ? Math.round(Number(currentSpeedLimitKnots) * KNOTS_PER_KMH)
    : 0;

  useEffect(() => {
    setSpeedKmh(currentSpeedKmh > 0 ? String(currentSpeedKmh) : '');
  }, [currentSpeedKmh, activeDeviceId]);

  // ---- Scheduled Fuel Cutoff: optimistic local mirror of the device plan ---
  const [fuelSchedule, setFuelSchedule] = useState(DEFAULT_FUEL_SCHEDULE);
  const fuelScheduleId = device?.id;
  const storedFuelSchedule = device?.attributes?.fuelSchedule;

  useEffect(() => {
    setFuelSchedule({ ...DEFAULT_FUEL_SCHEDULE, ...(storedFuelSchedule || {}) });
  }, [fuelScheduleId, storedFuelSchedule]);

  const updateFuelSchedule = async (patch) => {
    if (device == null || activeDeviceId == null) return;
    const previous = { ...DEFAULT_FUEL_SCHEDULE, ...(device.attributes?.fuelSchedule || {}) };
    const nextSchedule = { ...DEFAULT_FUEL_SCHEDULE, ...fuelSchedule, ...patch };
    // Paint first (0ms), persist second.
    setFuelSchedule(nextSchedule);
    const updatedDevice = {
      ...device,
      attributes: { ...(device.attributes || {}), fuelSchedule: nextSchedule },
    };
    dispatch(devicesActions.update([updatedDevice]));
    try {
      const response = await fetchOrThrow(`/api/devices/${activeDeviceId}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(updatedDevice),
      });
      try {
        const body = await response.json();
        if (body && body.id) dispatch(devicesActions.update([body]));
      } catch {
        // 204 no body
      }
    } catch (err) {
      setFuelSchedule(previous);
      dispatch(
        devicesActions.update([
          { ...device, attributes: { ...(device.attributes || {}), fuelSchedule: previous } },
        ]),
      );
      toast(err?.message || 'Failed to save fuel schedule', 'error');
    }
  };

  const ensureOverspeedRule = async () => {
    try {
      let rule = findRule({ type: 'deviceOverspeed' });
      if (!rule) {
        const res = await fetchOrThrow('/api/notifications', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            type: 'deviceOverspeed',
            always: false,
            notificators: 'web,traccar',
            attributes: { uiKey: 'deviceOverspeed' },
          }),
        });
        rule = await res.json();
      }
      if (rule?.id && activeDeviceId != null) {
        await fetch('/api/permissions', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            deviceId: Number(activeDeviceId),
            notificationId: Number(rule.id),
          }),
        });
      }
      await loadNotifications();
    } catch {
      // ignore
    }
  };

  const saveSpeedLimit = async (kmh) => {
    if (device == null || activeDeviceId == null) return;
    const value = Number(kmh);
    if (!Number.isFinite(value) || value < 0) {
      toast('Enter a valid speed limit in km/h', 'error');
      return;
    }
    setSavingSpeed(true);
    try {
      const updated = {
        ...device,
        attributes: {
          ...(device.attributes || {}),
          speedLimit: value > 0 ? value / KNOTS_PER_KMH : null,
        },
      };
      const response = await fetchOrThrow(`/api/devices/${activeDeviceId}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(updated),
      });
      let saved = updated;
      try {
        const body = await response.json();
        if (body && body.id) saved = body;
      } catch {
        // 204 no body
      }
      dispatch(devicesActions.update([saved]));
      setSpeedKmh(value > 0 ? String(Math.round(value)) : '');
      if (value > 0) {
        await ensureOverspeedRule();
        toast(`Speed limit set to ${Math.round(value)} km/h`);
      } else {
        toast('Speed limit turned off');
      }
    } catch (err) {
      toast(err?.message || 'Failed to save speed limit', 'error');
    } finally {
      setSavingSpeed(false);
    }
  };

  // ---- Section B: live RCONF state hydration & sync -----------------------
  const fetchLatestRconfFromEvents = useCallback(async () => {
    if (!activeDeviceId) return false;
    try {
      const fromIso = new Date(Date.now() - 14 * 86400000).toISOString();
      const toIso = new Date().toISOString();
      const res = await fetch(
        `/api/reports/events?deviceId=${activeDeviceId}&from=${encodeURIComponent(fromIso)}&to=${encodeURIComponent(toIso)}`,
        { headers: { Accept: 'application/json' } },
      );
      if (!res.ok) return false;
      const evts = await res.json();
      if (!Array.isArray(evts)) return false;
      for (let i = evts.length - 1; i >= 0; i -= 1) {
        const parsed = parseConfigResult(evts[i]?.attributes?.result);
        if (parsed) {
          applyHydratedConfig(parsed, evts[i].eventTime);
          return true;
        }
      }
    } catch {
      // ignore
    }
    return false;
  }, [activeDeviceId, applyHydratedConfig]);

  useEffect(() => {
    if (!activeDeviceId) return;
    try {
      const saved = localStorage.getItem(`sinotrack_rconf_${activeDeviceId}`);
      if (saved) {
        const obj = JSON.parse(saved);
        if (obj?.parsed) {
          applyHydratedConfig(obj.parsed, obj.syncTime);
        } else if (obj?.MODE || obj?.ID) {
          applyHydratedConfig(obj, null);
        }
      }
    } catch {
      // ignore
    }
    fetchLatestRconfFromEvents();
  }, [activeDeviceId, applyHydratedConfig, fetchLatestRconfFromEvents]);

  const confirmManualSync = useCallback(() => {
    if (window.__sinotrackManualSyncPending) {
      window.__sinotrackManualSyncPending = false;
      toast('Tracker settings synced', 'success');
    }
  }, [toast]);

  useEffect(() => {
    const rawResult = position?.attributes?.result;
    const parsed = parseConfigResult(rawResult);
    if (parsed) {
      applyHydratedConfig(parsed, position?.fixTime || new Date().toISOString());
      // Only treat a *new* readback as the manual-sync confirmation.
      if (rawResult !== lastResultRef.current) {
        lastResultRef.current = rawResult;
        confirmManualSync();
      }
      setReading(false);
    }
  }, [position?.attributes?.result, position?.fixTime, applyHydratedConfig, confirmManualSync]);

  const readConfig = async () => {
    setReading(true);
    window.__sinotrackManualSyncPending = true;
    toast('Syncing tracker settings...', 'info');
    const ok = await sendRaw('RCONF', 'Sync tracker settings', { silent: true });
    if (!ok) {
      window.__sinotrackManualSyncPending = false;
      setReading(false);
      return;
    }
    setTimeout(async () => {
      await fetchLatestRconfFromEvents();
      confirmManualSync();
    }, 3500);
    setTimeout(async () => {
      await fetchLatestRconfFromEvents();
      confirmManualSync();
      setReading(false);
    }, 7500);
  };

  const handleToggleHardwareSwitch = async (hwItem, nextOn) => {
    setBusyHwKey(hwItem.rconfKey);
    const cmd = nextOn ? hwItem.onCmd(password) : hwItem.offCmd(password);
    const title = `${hwItem.label} ${nextOn ? 'enabled' : 'disabled'}`;
    const ok = await sendRaw(cmd, title);
    if (ok) {
      updateOptimisticConfig({ [hwItem.rconfKey]: nextOn ? 'ON' : 'OFF' });
      setTimeout(() => sendRaw('RCONF', 'Verify config', { silent: true }), 2500);
      setTimeout(() => fetchLatestRconfFromEvents(), 6000);
    }
    setBusyHwKey(null);
  };

  // Send phone number AS-IS without auto-converting 03xx <-> 92xx
  const bindPhone = async (slot) => {
    const rawNum = String(phones[slot] || '')
      .trim()
      .replace(/[\s-]/g, '');
    if (!rawNum) {
      toast('Enter a phone number to bind', 'error');
      return;
    }
    const ok = await sendRaw(`${rawNum}${password} ${slot}`, `Slot U${slot} saved`);
    if (ok) {
      updateOptimisticConfig({ [`U${slot}`]: rawNum });
      setTimeout(() => sendRaw('RCONF', 'Verify U-slot config', { silent: true }), 2500);
      setTimeout(() => fetchLatestRconfFromEvents(), 6000);
    }
  };

  const clearPhone = async (slot) => {
    const ok = await sendRaw(`D10${slot}#`, `Slot U${slot} cleared`);
    if (ok) {
      setPhones((prev) => ({ ...prev, [slot]: '' }));
      updateOptimisticConfig({ [`U${slot}`]: '' });
      setTimeout(() => sendRaw('RCONF', 'Verify U-slot cleared', { silent: true }), 2500);
      setTimeout(() => fetchLatestRconfFromEvents(), 6000);
    }
  };

  const handleSetTimer = async (which, seconds) => {
    const sec = Number(seconds);
    const minSec = which === 1 ? 5 : 10;
    if (!Number.isFinite(sec) || sec < minSec) {
      toast(`Minimum interval is ${minSec} seconds`, 'error');
      return;
    }
    const cmdCode = which === 1 ? '805' : '809';
    const rconfKey = which === 1 ? 'TIME1' : 'TIME2';
    const label = which === 1 ? 'Driving interval' : 'Parked interval';
    const ok = await sendRaw(`${cmdCode}${password} ${sec}`, `${label} set to ${sec} s`);
    if (ok) {
      if (which === 1) setTime1(String(sec));
      else setTime2(String(sec));
      updateOptimisticConfig({ [rconfKey]: String(sec) });
      setTimeout(() => sendRaw('RCONF', 'Verify timer interval', { silent: true }), 2500);
      setTimeout(() => fetchLatestRconfFromEvents(), 6000);
    }
  };

  const activeTime1Num = Number(String(config?.TIME1 || '').replace(/[^0-9]/g, '')) || null;
  const activeTime2Num = Number(String(config?.TIME2 || '').replace(/[^0-9]/g, '')) || null;
  const activeTz = String(config?.['TIME ZONE'] || '');

  const fuelState = fuelSchedule.state || 'idle';
  const fuelTone =
    fuelState === 'armed_waiting_acc_off'
      ? tok.amber
      : fuelState === 'cut_active'
        ? tok.crimson
        : tok.accent;
  const fuelBannerText =
    fuelState === 'armed_waiting_acc_off'
      ? 'Waiting for Engine Off to cut fuel'
      : fuelState === 'cut_active'
        ? `Auto-immobilized · Restores at ${formatTime12h(fuelSchedule.restoreTime)}`
        : `Armed · Cuts at ${formatTime12h(fuelSchedule.cutTime)} · Restores at ${formatTime12h(fuelSchedule.restoreTime)}`;

  return (
    <Box
      data-testid="sinotrack-command-panel"
      className="card-stack"
      sx={{
        gap: 'var(--card-gap, 12px)',
      }}
    >
      {/* Vehicle Selector — shared component, one control style app-wide */}
      {showChips && (
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, minWidth: 0 }}>
          <VehicleSelect
            devices={deviceList}
            value={activeDeviceId}
            onChange={(deviceId) => setPickedId(deviceId)}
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
                border: `1px solid ${hairline}`,
                backgroundColor: surfaceBg,
                color: 'text.secondary',
              }}
            >
              <CloseRoundedIcon sx={{ fontSize: 20 }} />
            </IconButton>
          )}
        </Box>
      )}

      {!showChips && onClose && (
        <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <Typography sx={{ fontWeight: 800, fontSize: '0.82rem' }}>
            {device?.name || 'Vehicle'} Controls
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

      {/* ================= SECTION A: APP PUSH NOTIFICATIONS & SPEED LIMIT ================= */}
      {showSectionA && activeDeviceId != null && (
        <Box className="card-stack">
          <Box
            sx={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 1,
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
                borderRadius: 999,
                border: `1px solid ${hairline}`,
                backgroundColor: surfaceBg,
                color: 'text.primary',
                fontFamily: 'inherit',
                fontSize: '0.75rem',
                fontWeight: 700,
                transition: pressTransition,
                '&:active': { transform: 'scale(0.95)' },
                ...HIT_44,
              }}
            >
              <NotificationsActiveRoundedIcon sx={{ fontSize: 16 }} />
              <span>Test Push</span>
            </Box>
          </Box>

          {/* 6 Push Notification Toggles in Unified Tonal Container */}
          <Box
            sx={{
              borderRadius: '16px',
              backgroundColor: surfaceBg,
              border: `1px solid ${hairline}`,
              overflow: 'hidden',
            }}
          >
            {NOTIFICATION_ITEMS.map((item, index) => {
              const ruleOn = isNotificationEnabled(item);
              const hwState = item.rconfRequirement
                ? String(config?.[item.rconfRequirement] || '').toUpperCase()
                : null;
              const hwOff = hwState === 'OFF';
              const effectiveOn = ruleOn && !hwOff;
              return (
                <Box
                  key={item.key}
                  sx={{
                    display: 'grid',
                    gridTemplateColumns: 'auto 1fr auto',
                    alignItems: 'center',
                    gap: 1.5,
                    px: 1.75,
                    py: 1,
                    borderTop: index > 0 ? `1px solid ${hairline}` : 'none',
                    opacity: hwOff ? 0.5 : 1,
                    transition: `opacity ${fast}ms ${ease}`,
                  }}
                >
                  <Box
                    sx={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'flex-start',
                      minWidth: 64,
                      flexShrink: 0,
                    }}
                  >
                    <Box
                      sx={{
                        px: 1,
                        py: '1px',
                        borderRadius: 999,
                        border: `1px solid ${
                          hwOff
                            ? tok.amber.border
                            : effectiveOn
                              ? tok.emerald.border
                              : tok.neutral.border
                        }`,
                        fontSize: '0.66rem',
                        fontWeight: 700,
                        backgroundColor: hwOff
                          ? tok.amber.soft
                          : effectiveOn
                            ? tok.emerald.soft
                            : tok.neutral.soft,
                        color: hwOff
                          ? tok.amber.text
                          : effectiveOn
                            ? tok.emerald.text
                            : 'text.secondary',
                      }}
                    >
                      {hwOff ? 'Hardware off' : effectiveOn ? 'ON' : 'OFF'}
                    </Box>
                  </Box>
                  <Box sx={{ minWidth: 0 }}>
                    <Typography sx={{ fontWeight: 700, fontSize: '0.8rem' }}>
                      {item.label}
                    </Typography>
                    <Typography
                      sx={{
                        fontSize: '0.72rem',
                        color: 'text.secondary',
                        mt: 0.5,
                        lineHeight: 1.3,
                      }}
                    >
                      {hwOff ? `Turn on ${item.rconfLabel} in Tracker Control first` : item.desc}
                    </Typography>
                  </Box>

                  {busyKey === item.key ? (
                    <CircularProgress size={18} />
                  ) : (
                    <Switch
                      disabled={hwOff}
                      checked={effectiveOn}
                      onChange={(e) => toggleNotification(item, e.target.checked)}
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
              borderRadius: '16px',
              backgroundColor: surfaceBg,
              border: `1px solid ${hairline}`,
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
                <Typography sx={{ fontWeight: 800, fontSize: '0.82rem' }}>
                  Speed Limit Alert
                </Typography>
              </Box>
              <Box
                sx={{
                  px: 1,
                  py: '1px',
                  borderRadius: 999,
                  border: `1px solid ${
                    currentSpeedKmh > 0 ? tok.accent.border : tok.neutral.border
                  }`,
                  fontSize: '0.66rem',
                  fontWeight: 700,
                  fontVariantNumeric: 'tabular-nums',
                  backgroundColor: currentSpeedKmh > 0 ? tok.accent.soft : tok.neutral.soft,
                  color: currentSpeedKmh > 0 ? tok.accent.text : 'text.secondary',
                }}
              >
                {currentSpeedKmh > 0 ? `Active: ${currentSpeedKmh} km/h` : 'Disabled'}
              </Box>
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
                    onClick={() => saveSpeedLimit(preset.kmh)}
                    sx={{
                      appearance: 'none',
                      cursor: 'pointer',
                      height: 36,
                      px: '8px',
                      borderRadius: '999px',
                      whiteSpace: 'nowrap',
                      minWidth: 0,
                      border: active ? `1.5px solid ${tok.accent.border}` : `1px solid ${hairline}`,
                      backgroundColor: active ? tok.accent.soft : wellBg,
                      color: active ? tok.accent.text : 'text.primary',
                      fontFamily: 'inherit',
                      fontSize: '0.75rem',
                      fontWeight: active ? 800 : 600,
                      fontVariantNumeric: 'tabular-nums',
                      transition: pressTransition,
                      '&:active': { transform: 'scale(0.95)' },
                      ...HIT_44,
                    }}
                  >
                    {preset.label}
                  </Box>
                );
              })}
            </Box>

            <Box
              sx={{
                display: 'flex',
                alignItems: 'center',
                gap: '4px',
                p: '3px',
                boxSizing: 'border-box',
                height: 36,
                borderRadius: '12px',
                border: `1px solid ${hairline}`,
                backgroundColor: wellBg,
              }}
            >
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
                  border: 'none',
                  backgroundColor: tok.accent.solid,
                  color: tok.accent.onSolid,
                  fontFamily: 'inherit',
                  fontSize: '0.75rem',
                  fontWeight: 800,
                  flexShrink: 0,
                  transition: `transform ${fast}ms ${ease}`,
                  '&:active': { transform: 'scale(0.95)' },
                  ...HIT_44,
                }}
              >
                {savingSpeed ? 'Saving…' : 'Apply'}
              </Box>
            </Box>
          </Box>
        </Box>
      )}

      {/* ================= SECTION B: HARDWARE COMMAND & CONFIG CENTER ================= */}
      {showSectionB && activeDeviceId != null && (
        <Box className="card-stack">
          {/* Top Sync Bar: Clean 1-Row Status Header + Tonal Sync Button */}
          <Box
            sx={{
              px: 1.75,
              py: 1.5,
              borderRadius: '16px',
              backgroundColor: surfaceBg,
              border: `1px solid ${hairline}`,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 1.5,
            }}
          >
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, minWidth: 0, flex: 1 }}>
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
                  Tracker Sync
                </Typography>
                <Box
                  sx={{
                    borderRadius: 999,
                    px: 1,
                    py: '1px',
                    border: `1px solid ${lastSyncedAt ? tok.accent.border : tok.neutral.border}`,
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
                border: `1px solid ${tok.accent.border}`,
                backgroundColor: tok.accent.soft,
                color: tok.accent.text,
                fontFamily: 'inherit',
                fontSize: '0.75rem',
                fontWeight: 800,
                flexShrink: 0,
                transition: pressTransition,
                '@media (hover: hover)': {
                  '&:hover': { backgroundColor: tok.accent.softHover },
                },
                '&:active': { transform: 'scale(0.95)' },
                '&:disabled': { opacity: 0.6 },
                ...HIT_44,
              }}
            >
              {reading ? (
                <CircularProgress size={16} sx={{ color: tok.accent.text }} />
              ) : (
                <SyncRoundedIcon sx={{ fontSize: 16 }} />
              )}
              <span>{reading ? 'Syncing…' : 'Sync'}</span>
            </Box>
          </Box>

          {/* 0. Scheduled Fuel Cutoff (Auto-Immobilizer — plan read by the server engine) */}
          <Box
            data-testid="fuel-schedule-card"
            sx={{
              p: 1.75,
              borderRadius: '16px',
              backgroundColor: surfaceBg,
              border: `1px solid ${hairline}`,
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

            {fuelSchedule.enabled && (
              <>
                <Box
                  role="status"
                  sx={{
                    px: 1,
                    py: 0.75,
                    borderRadius: '8px',
                    backgroundColor: fuelTone.soft,
                    border: `1px solid ${fuelTone.border}`,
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
                          border: `1px solid ${hairline}`,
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
                            colorScheme: theme.palette.mode,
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
                              border: `1px solid ${active ? tok.accent.border : hairline}`,
                              backgroundColor: active ? tok.accent.soft : wellBg,
                              color: active ? tok.accent.text : 'text.secondary',
                              fontFamily: 'inherit',
                              fontSize: '0.72rem',
                              fontWeight: active ? 800 : 600,
                              transition: pressTransition,
                              '&:active': { transform: 'scale(0.95)' },
                              ...HIT_44,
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
                        borderTop: `1px solid ${hairline}`,
                        lineHeight: 1.35,
                      }}
                    >
                      Fuel only cuts below 20 km/h. Manual restore pauses the schedule until the
                      next window.
                    </Typography>
                  </Box>
                </Box>
              </>
            )}
          </Box>

          {/* 1. Hardware Sensor & SIM Alert Switches (Backed by Live RCONF State!) */}
          <Box
            sx={{
              p: 1.75,
              borderRadius: '16px',
              backgroundColor: surfaceBg,
              border: `1px solid ${hairline}`,
              display: 'flex',
              flexDirection: 'column',
              gap: 1,
            }}
          >
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
              <SensorsRoundedIcon sx={{ fontSize: 17, color: tok.accent.text }} />
              <Box>
                <Typography sx={{ fontWeight: 800, fontSize: '0.82rem' }}>
                  Hardware Sensors
                </Typography>
              </Box>
            </Box>

            {HARDWARE_SWITCH_ITEMS.map((hw, idx) => {
              const rawVal = String(config?.[hw.rconfKey] || '').toUpperCase();
              const isKnown = rawVal === 'ON' || rawVal === 'OFF';
              const isOn = rawVal === 'ON';
              return (
                <Box
                  key={hw.rconfKey}
                  sx={{
                    display: 'grid',
                    gridTemplateColumns: 'auto 1fr auto',
                    alignItems: 'center',
                    gap: 1.5,
                    pt: idx > 0 ? 1 : 0,
                    borderTop: idx > 0 ? `1px solid ${hairline}` : 'none',
                  }}
                >
                  <Box
                    sx={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'flex-start',
                      minWidth: 64,
                      flexShrink: 0,
                    }}
                  >
                    <Box
                      sx={{
                        px: 1,
                        py: '1px',
                        borderRadius: 999,
                        border: `1px solid ${isOn ? tok.emerald.border : tok.neutral.border}`,
                        fontSize: '0.66rem',
                        fontWeight: 700,
                        fontVariantNumeric: 'tabular-nums',
                        backgroundColor: isOn ? tok.emerald.soft : tok.neutral.soft,
                        color: isOn ? tok.emerald.text : 'text.secondary',
                      }}
                    >
                      {!isKnown ? 'Unsynced' : isOn ? 'ON' : 'OFF'}
                    </Box>
                  </Box>
                  <Box sx={{ minWidth: 0, flex: 1 }}>
                    <Typography sx={{ fontWeight: 700, fontSize: '0.8rem' }}>{hw.label}</Typography>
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

                  {busyHwKey === hw.rconfKey ? (
                    <CircularProgress size={18} />
                  ) : (
                    <Switch
                      checked={isOn}
                      onChange={(e) => handleToggleHardwareSwitch(hw, e.target.checked)}
                      slotProps={{ input: { 'aria-label': hw.label } }}
                      sx={SWITCH_44}
                    />
                  )}
                </Box>
              );
            })}
            <Typography
              sx={{
                fontSize: '0.66rem',
                color: 'text.secondary',
                pt: 1,
                borderTop: `1px solid ${hairline}`,
                lineHeight: 1.35,
              }}
            >
              Keep Parked Sleep off for continuous updates. Ignition SMS and Call use SIM balance.
            </Typography>
          </Box>

          {/* 2. Upload Cadence (TIME1 Driving & TIME2 Parked — Hydrated from RCONF) */}
          <Box
            sx={{
              p: 1.75,
              borderRadius: '16px',
              backgroundColor: surfaceBg,
              border: `1px solid ${hairline}`,
              display: 'flex',
              flexDirection: 'column',
              gap: 1.5,
            }}
          >
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
              <TimerRoundedIcon sx={{ fontSize: 17, color: tok.accent.text }} />
              <Box>
                <Typography sx={{ fontWeight: 800, fontSize: '0.82rem' }}>
                  Upload Cadence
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
                <Box
                  sx={{
                    px: 1,
                    py: '1px',
                    borderRadius: 999,
                    border: `1px solid ${activeTime1Num ? tok.accent.border : tok.neutral.border}`,
                    fontSize: '0.66rem',
                    fontWeight: 700,
                    fontVariantNumeric: 'tabular-nums',
                    backgroundColor: activeTime1Num ? tok.accent.soft : tok.neutral.soft,
                    color: activeTime1Num ? tok.accent.text : 'text.secondary',
                  }}
                >
                  {activeTime1Num ? `Active: ${activeTime1Num} s` : 'Not synced'}
                </Box>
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
                        onClick={() => handleSetTimer(1, sec)}
                        sx={{
                          appearance: 'none',
                          cursor: 'pointer',
                          height: 36,
                          px: 1.5,
                          borderRadius: 999,
                          border: active
                            ? `1.5px solid ${tok.accent.border}`
                            : `1px solid ${hairline}`,
                          backgroundColor: active ? tok.accent.soft : wellBg,
                          color: active ? tok.accent.text : 'text.primary',
                          fontFamily: 'inherit',
                          fontSize: '0.75rem',
                          fontWeight: active ? 800 : 600,
                          fontVariantNumeric: 'tabular-nums',
                          transition: pressTransition,
                          '&:active': { transform: 'scale(0.95)' },
                          ...HIT_44,
                        }}
                      >
                        {sec} s
                      </Box>
                    );
                  })}
                </Box>
                <Box
                  sx={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '4px',
                    p: '3px',
                    boxSizing: 'border-box',
                    height: 36,
                    borderRadius: '12px',
                    border: `1px solid ${hairline}`,
                    backgroundColor: wellBg,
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
                          width: 58,
                          padding: '0 8px',
                          fontSize: '0.75rem',
                          fontVariantNumeric: 'tabular-nums',
                        },
                      },
                    }}
                    sx={CONCENTRIC_INPUT}
                  />
                  <Box
                    component="button"
                    type="button"
                    disabled={!Number(time1) || Number(time1) < 5}
                    onClick={() => handleSetTimer(1, time1)}
                    sx={{
                      appearance: 'none',
                      cursor: 'pointer',
                      height: 28,
                      px: 1.5,
                      // Concentric with the 12px group shell (3px pad + 1px border = 4px
                      // inset): 12 - 4 = 8, the same arc as the input well.
                      borderRadius: '8px',
                      border: 'none',
                      backgroundColor: 'transparent',
                      color: 'text.primary',
                      fontFamily: 'inherit',
                      fontSize: '0.75rem',
                      fontWeight: 700,
                      flexShrink: 0,
                      '&:active': { transform: 'scale(0.95)' },
                      ...HIT_44,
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
                borderTop: `1px solid ${hairline}`,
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
                <Box
                  sx={{
                    px: 1,
                    py: '1px',
                    borderRadius: 999,
                    border: `1px solid ${activeTime2Num ? tok.accent.border : tok.neutral.border}`,
                    fontSize: '0.66rem',
                    fontWeight: 700,
                    fontVariantNumeric: 'tabular-nums',
                    backgroundColor: activeTime2Num ? tok.accent.soft : tok.neutral.soft,
                    color: activeTime2Num ? tok.accent.text : 'text.secondary',
                  }}
                >
                  {activeTime2Num ? `Active: ${activeTime2Num} s` : 'Not synced'}
                </Box>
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
                    { sec: 30, label: '30s' },
                    { sec: 60, label: '60s' },
                    { sec: 120, label: '120s' },
                    { sec: 300, label: '300s' },
                    { sec: 600, label: '600s' },
                  ].map((preset) => {
                    const active = activeTime2Num === preset.sec;
                    return (
                      <Box
                        key={preset.sec}
                        component="button"
                        type="button"
                        onClick={() => handleSetTimer(2, preset.sec)}
                        sx={{
                          appearance: 'none',
                          cursor: 'pointer',
                          height: 36,
                          px: 1.5,
                          borderRadius: 999,
                          border: active
                            ? `1.5px solid ${tok.accent.border}`
                            : `1px solid ${hairline}`,
                          backgroundColor: active ? tok.accent.soft : wellBg,
                          color: active ? tok.accent.text : 'text.primary',
                          fontFamily: 'inherit',
                          fontSize: '0.75rem',
                          fontWeight: active ? 800 : 600,
                          fontVariantNumeric: 'tabular-nums',
                          transition: pressTransition,
                          '&:active': { transform: 'scale(0.95)' },
                          ...HIT_44,
                        }}
                      >
                        {preset.label}
                      </Box>
                    );
                  })}
                </Box>
                <Box
                  sx={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '4px',
                    p: '3px',
                    boxSizing: 'border-box',
                    height: 36,
                    borderRadius: '12px',
                    border: `1px solid ${hairline}`,
                    backgroundColor: wellBg,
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
                          width: 58,
                          padding: '0 8px',
                          fontSize: '0.75rem',
                          fontVariantNumeric: 'tabular-nums',
                        },
                      },
                    }}
                    sx={CONCENTRIC_INPUT}
                  />
                  <Box
                    component="button"
                    type="button"
                    disabled={!Number(time2) || Number(time2) < 10}
                    onClick={() => handleSetTimer(2, time2)}
                    sx={{
                      appearance: 'none',
                      cursor: 'pointer',
                      height: 28,
                      px: 1.5,
                      // Concentric with the 12px group shell (3px pad + 1px border = 4px
                      // inset): 12 - 4 = 8, the same arc as the input well.
                      borderRadius: '8px',
                      border: 'none',
                      backgroundColor: 'transparent',
                      color: 'text.primary',
                      fontFamily: 'inherit',
                      fontSize: '0.75rem',
                      fontWeight: 700,
                      flexShrink: 0,
                      '&:active': { transform: 'scale(0.95)' },
                      ...HIT_44,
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
              borderRadius: '16px',
              backgroundColor: surfaceBg,
              border: `1px solid ${hairline}`,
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
              const boundVal = config?.[`U${slot}`] || '';
              return (
                <Box
                  key={slot}
                  sx={{
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 0.5,
                    pt: idx > 0 ? 1 : 0,
                    borderTop: idx > 0 ? `1px solid ${hairline}` : 'none',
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
                    <Box
                      sx={{
                        px: 1,
                        py: '1px',
                        borderRadius: 999,
                        border: `1px solid ${boundVal ? tok.emerald.border : tok.neutral.border}`,
                        fontSize: '0.66rem',
                        fontWeight: 700,
                        fontVariantNumeric: 'tabular-nums',
                        backgroundColor: boundVal ? tok.emerald.soft : tok.neutral.soft,
                        color: boundVal ? tok.emerald.text : 'text.secondary',
                      }}
                    >
                      {boundVal ? `Current: ${boundVal}` : 'Empty'}
                    </Box>
                  </Box>

                  <Box
                    sx={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '4px',
                      p: '3px',
                      boxSizing: 'border-box',
                      height: 36,
                      borderRadius: '12px',
                      border: `1px solid ${hairline}`,
                      backgroundColor: wellBg,
                    }}
                  >
                    <TextField
                      size="small"
                      placeholder="Enter phone number as-is"
                      value={phones[slot]}
                      onChange={(e) => setPhones((prev) => ({ ...prev, [slot]: e.target.value }))}
                      slotProps={{
                        htmlInput: {
                          'aria-label': `${title} phone number`,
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
                      onClick={() => bindPhone(slot)}
                      sx={{
                        appearance: 'none',
                        cursor: 'pointer',
                        height: 28,
                        px: 1.5,
                        borderRadius: '8px',
                        border: 'none',
                        backgroundColor: tok.accent.solid,
                        color: tok.accent.onSolid,
                        fontFamily: 'inherit',
                        fontSize: '0.75rem',
                        fontWeight: 800,
                        flexShrink: 0,
                        transition: `transform ${fast}ms ${ease}`,
                        '&:active': { transform: 'scale(0.95)' },
                        ...HIT_44,
                      }}
                    >
                      Save
                    </Box>
                    <Box
                      component="button"
                      type="button"
                      onClick={() => clearPhone(slot)}
                      sx={{
                        appearance: 'none',
                        cursor: 'pointer',
                        height: 28,
                        px: 1.5,
                        borderRadius: '8px',
                        border: `1px solid ${tok.crimson.border}`,
                        backgroundColor: tok.crimson.soft,
                        color: tok.crimson.text,
                        fontFamily: 'inherit',
                        fontSize: '0.75rem',
                        fontWeight: 700,
                        flexShrink: 0,
                        transition: `transform ${fast}ms ${ease}`,
                        '&:active': { transform: 'scale(0.95)' },
                        ...HIT_44,
                      }}
                    >
                      Clear
                    </Box>
                  </Box>
                </Box>
              );
            })}
            <Typography
              sx={{
                fontSize: '0.66rem',
                color: 'text.secondary',
                pt: 1,
                borderTop: `1px solid ${hairline}`,
                lineHeight: 1.35,
              }}
            >
              Saved in the exact format entered. Primary number receives SMS and call alerts.
            </Typography>
          </Box>

          {/* 4. Standalone Card: Tracker Timezone (Dropdown Selector) */}
          <Box
            sx={{
              p: 1.75,
              borderRadius: '16px',
              backgroundColor: surfaceBg,
              border: `1px solid ${hairline}`,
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
                      border: `1px solid ${activeTz ? tok.accent.border : tok.neutral.border}`,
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
                const picked = TIMEZONE_OPTIONS.find((t) => t.code === e.target.value);
                if (!picked) return;
                const ok = await sendRaw(`896${password}${picked.code}`, 'Timezone updated');
                if (ok) {
                  updateOptimisticConfig({ 'TIME ZONE': picked.rconfVal });
                  setTimeout(() => sendRaw('RCONF', 'Verify timezone', { silent: true }), 2500);
                  setTimeout(() => fetchLatestRconfFromEvents(), 6000);
                }
              }}
              sx={{
                // No radius override: the theme's 12px control shell applies, so
                // the field shares an arc with the cadence shells above it.
                fontSize: '0.78rem',
                fontWeight: 600,
                backgroundColor: wellBg,
                '& .MuiSelect-select.MuiInputBase-input': {
                  boxSizing: 'border-box',
                  height: 44,
                  minHeight: 44,
                  py: 0,
                  // Block + 44px line-height (not flex) centers the text vertically
                  // while letting long IANA labels ellipsis before the dropdown arrow.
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
              borderRadius: '16px',
              backgroundColor: surfaceBg,
              border: `1px solid ${hairline}`,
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
                  border: `1px solid ${hairline}`,
                  backgroundColor: wellBg,
                  color: 'text.primary',
                  fontFamily: 'inherit',
                  fontSize: '0.75rem',
                  fontWeight: 700,
                  transition: pressTransition,
                  '&:active': { transform: 'scale(0.95)' },
                }}
              >
                <CellTowerRoundedIcon sx={{ fontSize: 16 }} />
                <span>GPRS Mode</span>
              </Box>

              <Box
                component="button"
                type="button"
                onClick={() => sendRaw('RESTART', 'Rebooting tracker...')}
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
                  border: `1px solid ${tok.amber.border}`,
                  backgroundColor: tok.amber.soft,
                  color: tok.amber.text,
                  fontFamily: 'inherit',
                  fontSize: '0.75rem',
                  fontWeight: 700,
                  transition: pressTransition,
                  '&:active': { transform: 'scale(0.95)' },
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
              borderRadius: '16px',
              backgroundColor: surfaceBg,
              border: `1px solid ${hairline}`,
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

            <Box
              sx={{
                display: 'flex',
                alignItems: 'center',
                gap: '4px',
                p: '3px',
                boxSizing: 'border-box',
                height: 36,
                borderRadius: '12px',
                border: `1px solid ${hairline}`,
                backgroundColor: wellBg,
              }}
            >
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
                  border: 'none',
                  backgroundColor: tok.accent.solid,
                  color: tok.accent.onSolid,
                  fontFamily: 'inherit',
                  fontSize: '0.75rem',
                  fontWeight: 800,
                  flexShrink: 0,
                  transition: `transform ${fast}ms ${ease}`,
                  '&:active': { transform: 'scale(0.95)' },
                  '&:disabled': { opacity: 0.45, cursor: 'default' },
                  ...HIT_44,
                }}
              >
                <SendRoundedIcon sx={{ fontSize: 16 }} />
                <span>Send</span>
              </Box>
            </Box>
          </Box>
        </Box>
      )}

      {showSectionA && initialSection === 'notifications' && loadingRules && (
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
          <CircularProgress size={14} />
          <Typography sx={{ fontSize: '0.72rem', color: 'text.secondary' }}>
            Loading notification rules…
          </Typography>
        </Box>
      )}
    </Box>
  );
};

export default SinotrackCommandPanel;
