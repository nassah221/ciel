import { useCallback, useEffect, useMemo, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import {
  Box,
  Typography,
  Switch,
  Button,
  TextField,
  Chip,
  IconButton,
  Tooltip,
  CircularProgress,
  Divider,
} from '@mui/material';
import CloseRoundedIcon from '@mui/icons-material/CloseRounded';
import NotificationsActiveRoundedIcon from '@mui/icons-material/NotificationsActiveRounded';
import SpeedRoundedIcon from '@mui/icons-material/SpeedRounded';
import RefreshRoundedIcon from '@mui/icons-material/RefreshRounded';
import SendRoundedIcon from '@mui/icons-material/SendRounded';
import SettingsRemoteRoundedIcon from '@mui/icons-material/SettingsRemoteRounded';

import fetchOrThrow from '../util/fetchOrThrow';
import { devicesActions, messagesActions } from '../../store';
import { recordDispatchedCommand } from '../util/commandAuditLog';

const PASSWORD_KEY = 'sinotrack_tracker_password';
const KNOTS_PER_KMH = 1.852;

// Section A — the 6 clean notification toggles (mirrors the rules seeded by bootstrap)
const NOTIFICATION_ITEMS = [
  {
    key: 'ignitionOn',
    type: 'ignitionOn',
    label: 'Engine Started',
    desc: 'Push alert when ignition turns ON',
    attributes: { uiKey: 'ignitionOn' },
  },
  {
    key: 'ignitionOff',
    type: 'ignitionOff',
    label: 'Engine Off / Parked',
    desc: 'Push alert when vehicle parks',
    attributes: { uiKey: 'ignitionOff' },
  },
  {
    key: 'powerCut',
    type: 'alarm',
    alarmMatch: 'powerCut',
    label: 'Car Battery Disconnected',
    desc: 'Alert when 12V battery is cut (< 5V or hardware bit 19)',
    attributes: { alarms: 'powerCut', uiKey: 'powerCut' },
  },
  {
    key: 'lowBattery',
    type: 'alarm',
    alarmMatch: 'lowBattery',
    label: 'Low Battery',
    desc: 'Alert when tracker backup ≤ 20% or car battery < 11.6V',
    attributes: { alarms: 'lowBattery,lowPower', uiKey: 'lowBattery' },
  },
  {
    key: 'vibration',
    type: 'alarm',
    alarmMatch: 'vibration',
    label: 'Vibration / Shock',
    desc: 'Alert when parked shock sensor triggers',
    attributes: { alarms: 'vibration,sos', uiKey: 'vibration' },
  },
  {
    key: 'commandResult',
    type: 'commandResult',
    label: 'Command Replies',
    desc: 'Alert when tracker replies (SET OK, S20,OK, RCONF)',
    attributes: { uiKey: 'commandResult' },
  },
];

const SPEED_PRESETS = [
  { label: 'Off', kmh: 0 },
  { label: '60 km/h', kmh: 60 },
  { label: '80 km/h', kmh: 80 },
  { label: '100 km/h', kmh: 100 },
  { label: '120 km/h', kmh: 120 },
];

const CONFIG_KEYS = [
  'MODE',
  'ID',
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

// ST-906L `RCONF` replies look like `MODE:3,TIME1:30,...` (separators vary between firmwares)
const parseConfigResult = (text) => {
  if (!text || typeof text !== 'string') return null;
  if (!/MODE\s*[:=]|ID\s*[:=]/i.test(text)) return null;
  const found = {};
  CONFIG_KEYS.forEach((key) => {
    const pattern = new RegExp(`${key.replace(/ /g, '\\s*')}\\s*[:=]\\s*([^,;\\n]+)`, 'i');
    const match = text.match(pattern);
    if (match) found[key] = match[1].trim();
  });
  return Object.keys(found).length > 0 ? found : null;
};

// ST-906L sender-gate drops writes from `03...` numbers, so normalise to 92... international form
const formatSinotrackPhone = (raw) => {
  let digits = String(raw || '').replace(/[^0-9]/g, '');
  if (digits.startsWith('0092')) digits = digits.slice(4);
  if (digits.startsWith('03') && digits.length === 11) return `92${digits.slice(1)}`;
  if (digits.startsWith('92')) return digits;
  if (digits.startsWith('3') && digits.length === 10) return `92${digits}`;
  if (digits.startsWith('0') && digits.length >= 10) return `92${digits.slice(1)}`;
  return digits;
};

const SectionCard = ({ title, desc, compact, children }) => (
  <Box
    sx={{
      p: compact ? 1.25 : 1.6,
      borderRadius: '15px',
      border: '1px solid',
      borderColor: 'divider',
      backgroundColor: 'background.paper',
      display: 'flex',
      flexDirection: 'column',
      gap: 1,
    }}
  >
    <Box>
      <Typography sx={{ fontWeight: 800, fontSize: compact ? '0.8rem' : '0.86rem' }}>
        {title}
      </Typography>
      {desc && (
        <Typography sx={{ fontSize: '0.72rem', color: 'text.secondary', mt: 0.25 }}>
          {desc}
        </Typography>
      )}
    </Box>
    {children}
  </Box>
);

const SinotrackCommandPanel = ({
  deviceId: propDeviceId,
  compact = false,
  initialSection = 'all',
  onCommandSent,
  onClose,
}) => {
  const dispatch = useDispatch();
  const devices = useSelector((state) => state.devices.items);
  const selectedDeviceId = useSelector((state) => state.devices.selectedId);

  const [pickedId, setPickedId] = useState(null);
  const [notifications, setNotifications] = useState([]);
  const [deviceNotifIds, setDeviceNotifIds] = useState(() => new Set());
  const [loadingRules, setLoadingRules] = useState(true);
  const [busyKey, setBusyKey] = useState(null);
  const [password, setPassword] = useState(
    () => (typeof window !== 'undefined' && localStorage.getItem(PASSWORD_KEY)) || '0000',
  );
  const [config, setConfig] = useState(null);
  const [reading, setReading] = useState(false);
  const [speedKmh, setSpeedKmh] = useState('');
  const [savingSpeed, setSavingSpeed] = useState(false);
  const [phones, setPhones] = useState({ 1: '', 2: '', 3: '' });
  const [rawCmd, setRawCmd] = useState('');
  const [time1, setTime1] = useState('30');
  const [time2, setTime2] = useState('180');

  const deviceList = useMemo(
    () => Object.values(devices).sort((a, b) => String(a.name).localeCompare(String(b.name))),
    [devices],
  );

  const activeDeviceId = useMemo(() => {
    if (propDeviceId) return Number(propDeviceId);
    if (pickedId != null && devices[pickedId]) return Number(pickedId);
    if (selectedDeviceId != null && devices[selectedDeviceId]) return Number(selectedDeviceId);
    return deviceList[0]?.id != null ? Number(deviceList[0].id) : null;
  }, [propDeviceId, pickedId, selectedDeviceId, devices, deviceList]);

  const device = activeDeviceId != null ? devices[activeDeviceId] : null;
  const position = useSelector((state) =>
    activeDeviceId != null ? state.session.positions[activeDeviceId] : null,
  );

  const showChips = !propDeviceId || deviceList.length > 1;
  const showSectionA = initialSection === 'all' || initialSection === 'notifications';
  const showSectionB = initialSection === 'all' || initialSection === 'commands';

  const toast = useCallback(
    (message, severity = 'success') => {
      dispatch(messagesActions.push({ message, severity }));
    },
    [dispatch],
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
          toast(`${title || data} — sent to tracker`);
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
        const devIds = new Set(
          (Array.isArray(devData) ? devData : []).map((n) => n.id),
        );
        allList.forEach((n) => {
          if (n.always) devIds.add(n.id);
        });
        setDeviceNotifIds(devIds);
      } else {
        setDeviceNotifIds(new Set(allList.map((n) => n.id)));
      }
    } catch {
      // leave last known list; server may be temporarily unreachable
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
      // ignore storage errors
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
    const results = await Promise.all(
      ['traccar', 'web'].map(async (notificator) => {
        try {
          await fetchOrThrow(`/api/notifications/test/${notificator}`, { method: 'POST' });
          return true;
        } catch {
          return false;
        }
      }),
    );
    const okCount = results.filter(Boolean).length;
    toast(
      okCount > 0 ? `Test notification sent via ${okCount}/2 channels` : 'Test notification failed',
      okCount > 0 ? 'success' : 'error',
    );
  };

  // ---- Section A: speed limit --------------------------------------------
  const currentSpeedLimitKnots = device?.attributes?.speedLimit;

  useEffect(() => {
    setSpeedKmh(
      currentSpeedLimitKnots
        ? String(Math.round(Number(currentSpeedLimitKnots) * KNOTS_PER_KMH))
        : '',
    );
  }, [currentSpeedLimitKnots, activeDeviceId]);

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
      // speed limit still saved; the rule can be created on next save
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
        // Traccar may answer 204 with no body
      }
      dispatch(devicesActions.update([saved]));
      setSpeedKmh(value > 0 ? String(Math.round(value)) : '');
      if (value > 0) {
        await ensureOverspeedRule();
        toast(`Speed limit set to ${Math.round(value)} km/h`);
      } else {
        toast('Speed limit alerts turned off');
      }
    } catch (err) {
      toast(err?.message || 'Failed to save speed limit', 'error');
    } finally {
      setSavingSpeed(false);
    }
  };

  // ---- Section B: live RCONF status --------------------------------------
  useEffect(() => {
    if (!activeDeviceId) return;
    try {
      const saved = localStorage.getItem(`sinotrack_rconf_${activeDeviceId}`);
      if (saved) setConfig(JSON.parse(saved));
    } catch {
      // ignore
    }
    const fromIso = new Date(Date.now() - 7 * 86400000).toISOString();
    const toIso = new Date().toISOString();
    fetch(
      `/api/reports/events?deviceId=${activeDeviceId}&from=${encodeURIComponent(fromIso)}&to=${encodeURIComponent(toIso)}`,
      { headers: { Accept: 'application/json' } },
    )
      .then((r) => (r.ok ? r.json() : []))
      .then((evts) => {
        if (!Array.isArray(evts)) return;
        for (let i = evts.length - 1; i >= 0; i -= 1) {
          const parsed = parseConfigResult(evts[i]?.attributes?.result);
          if (parsed) {
            setConfig(parsed);
            try {
              localStorage.setItem(`sinotrack_rconf_${activeDeviceId}`, JSON.stringify(parsed));
            } catch {
              // ignore
            }
            break;
          }
        }
      })
      .catch(() => {});
  }, [activeDeviceId]);

  useEffect(() => {
    const parsed = parseConfigResult(position?.attributes?.result);
    if (parsed) {
      setConfig(parsed);
      setReading(false);
      if (activeDeviceId) {
        try {
          localStorage.setItem(`sinotrack_rconf_${activeDeviceId}`, JSON.stringify(parsed));
        } catch {
          // ignore
        }
      }
    }
  }, [position?.attributes?.result, activeDeviceId]);

  const readConfig = async () => {
    setReading(true);
    const ok = await sendRaw('RCONF', 'Read tracker configuration (RCONF)');
    if (!ok) {
      setReading(false);
      return;
    }
    // ponytail: fixed 30s guard so the spinner clears on non-replying trackers
    window.setTimeout(() => setReading(false), 30000);
  };

  const bindPhone = async (slot) => {
    const normalized = formatSinotrackPhone(phones[slot]);
    if (!normalized) {
      toast('Enter a valid phone number to bind', 'error');
      return;
    }
    const ok = await sendRaw(`${normalized}${password} ${slot}`, `Bind U${slot} → +${normalized}`);
    if (ok) setPhones((prev) => ({ ...prev, [slot]: normalized }));
  };

  const cellSx = { fontSize: compact ? '0.78rem' : '0.82rem' };

  return (
    <Box
      sx={{
        display: 'flex',
        flexDirection: 'column',
        gap: compact ? 1 : 1.4,
        width: '100%',
        minWidth: 0,
      }}
    >
      {/* Header */}
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75, minWidth: 0 }}>
        <SettingsRemoteRoundedIcon sx={{ fontSize: 18, color: 'primary.main' }} />
        <Typography sx={{ fontWeight: 800, fontSize: compact ? '0.82rem' : '0.92rem' }}>
          Sinotrack ST-906L Control Center
        </Typography>
        {device?.name && (
          <Typography
            sx={{
              fontSize: '0.72rem',
              color: 'text.secondary',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              whiteSpace: 'nowrap',
            }}
          >
            · {device.name}
          </Typography>
        )}
        {onClose && (
          <IconButton size="small" onClick={onClose} sx={{ ml: 'auto' }}>
            <CloseRoundedIcon sx={{ fontSize: 16 }} />
          </IconButton>
        )}
      </Box>

      {showChips && (
        <Box sx={{ display: 'flex', gap: 0.6, flexWrap: 'wrap' }}>
          {deviceList.map((dev) => (
            <Chip
              key={dev.id}
              size="small"
              label={dev.name}
              color={Number(dev.id) === Number(activeDeviceId) ? 'primary' : 'default'}
              variant={Number(dev.id) === Number(activeDeviceId) ? 'filled' : 'outlined'}
              onClick={() => setPickedId(dev.id)}
              sx={{ fontSize: '0.7rem' }}
            />
          ))}
        </Box>
      )}

      {activeDeviceId == null && (
        <Typography sx={{ fontSize: '0.78rem', color: 'text.secondary' }}>
          No vehicle available for this account.
        </Typography>
      )}

      {/* ================= SECTION A ================= */}
      {showSectionA && activeDeviceId != null && (
        <>
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.6 }}>
            <NotificationsActiveRoundedIcon sx={{ fontSize: 16, color: 'primary.main' }} />
            <Typography sx={{ fontWeight: 800, fontSize: '0.8rem' }}>
              Live Notification Toggles
            </Typography>
            <Button
              size="small"
              variant="outlined"
              onClick={testNotifications}
              sx={{ ml: 'auto', fontSize: '0.7rem', px: 1.1, py: 0.2, minWidth: 0 }}
            >
              Test 🔔
            </Button>
          </Box>

          <Box
            sx={{
              display: 'flex',
              flexDirection: 'column',
              borderRadius: '15px',
              border: '1px solid',
              borderColor: 'divider',
              backgroundColor: 'background.paper',
              overflow: 'hidden',
            }}
          >
            {NOTIFICATION_ITEMS.map((item, index) => {
              const on = isNotificationEnabled(item);
              return (
                <Box key={item.key}>
                  {index > 0 && <Divider />}
                  <Box
                    sx={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 1,
                      px: compact ? 1.1 : 1.5,
                      py: compact ? 0.75 : 1,
                    }}
                  >
                    <Box sx={{ minWidth: 0, flex: 1 }}>
                      <Typography sx={{ fontWeight: 700, fontSize: '0.78rem' }}>
                        {item.label}
                      </Typography>
                      <Typography sx={{ fontSize: '0.69rem', color: 'text.secondary' }}>
                        {item.desc}
                      </Typography>
                    </Box>
                    {busyKey === item.key ? (
                      <CircularProgress size={18} />
                    ) : (
                      <Switch
                        size="small"
                        checked={on}
                        onChange={(e) => toggleNotification(item, e.target.checked)}
                        inputProps={{ 'aria-label': item.label }}
                      />
                    )}
                  </Box>
                </Box>
              );
            })}
          </Box>

          <SectionCard
            title="Speed Limit (km/h)"
            desc="Traccar stores the limit in knots; presets convert automatically."
            compact={compact}
          >
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.6, flexWrap: 'wrap' }}>
              <SpeedRoundedIcon sx={{ fontSize: 16, color: 'text.secondary' }} />
              {SPEED_PRESETS.map((preset) => {
                const currentKmh = currentSpeedLimitKnots
                  ? Math.round(Number(currentSpeedLimitKnots) * KNOTS_PER_KMH)
                  : 0;
                const active = currentKmh === preset.kmh;
                return (
                  <Chip
                    key={preset.label}
                    size="small"
                    label={preset.label}
                    color={active ? 'primary' : 'default'}
                    variant={active ? 'filled' : 'outlined'}
                    disabled={savingSpeed}
                    onClick={() => saveSpeedLimit(preset.kmh)}
                    sx={{ fontSize: '0.7rem' }}
                  />
                );
              })}
            </Box>
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75 }}>
              <TextField
                size="small"
                type="number"
                label="Custom km/h"
                value={speedKmh}
                onChange={(e) => setSpeedKmh(e.target.value)}
                inputProps={{ min: 0 }}
                sx={{ width: 130 }}
              />
              <Button
                size="small"
                variant="contained"
                disabled={savingSpeed}
                onClick={() => saveSpeedLimit(speedKmh)}
                sx={{ fontSize: '0.72rem' }}
              >
                {savingSpeed ? 'Saving…' : 'Save'}
              </Button>
            </Box>
          </SectionCard>
        </>
      )}

      {/* ================= SECTION B ================= */}
      {showSectionB && activeDeviceId != null && (
        <>
          <Divider />
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.6 }}>
            <SettingsRemoteRoundedIcon sx={{ fontSize: 16, color: 'primary.main' }} />
            <Typography sx={{ fontWeight: 800, fontSize: '0.8rem' }}>
              Hardware Command Center (H02 Data Channel)
            </Typography>
          </Box>

          {/* Password + Read Config */}
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75, flexWrap: 'wrap' }}>
            <TextField
              size="small"
              label="Tracker Password"
              value={password}
              onChange={(e) => setPassword(e.target.value.replace(/[^0-9]/g, '').slice(0, 4))}
              inputProps={{ maxLength: 4, inputMode: 'numeric' }}
              sx={{ width: 140 }}
            />
            <Button
              size="small"
              variant="outlined"
              startIcon={reading ? <CircularProgress size={14} /> : <RefreshRoundedIcon />}
              disabled={reading}
              onClick={readConfig}
              sx={{ fontSize: '0.72rem' }}
            >
              Read Config (RCONF)
            </Button>
          </Box>

          {config && (
            <Box sx={{ display: 'flex', gap: 0.5, flexWrap: 'wrap' }}>
              {CONFIG_KEYS.filter((key) => config[key] != null).map((key) => (
                <Chip
                  key={key}
                  size="small"
                  variant="outlined"
                  color="primary"
                  label={`${key}: ${config[key]}`}
                  sx={{ fontSize: '0.68rem' }}
                />
              ))}
            </Box>
          )}

          {/* 1. Upload cadence */}
          <SectionCard
            title="Upload Cadence (TIME1 / TIME2)"
            desc="TIME1 = GPS interval while Driving (ACC ON). TIME2 = GPS interval while Parked (ACC OFF)."
            compact={compact}
          >
            <Typography sx={{ fontSize: '0.74rem', fontWeight: 700 }}>
              Driving (TIME1 — 805&lt;pw&gt; &lt;sec&gt;)
            </Typography>
            <Box sx={{ display: 'flex', gap: 0.5, flexWrap: 'wrap', alignItems: 'center' }}>
              {[10, 20, 30, 60].map((sec) => (
                <Chip
                  key={sec}
                  size="small"
                  label={`${sec}s`}
                  variant="outlined"
                  onClick={() =>
                    sendRaw(`805${password} ${sec}`, `Driving upload interval ${sec}s (TIME1)`)
                  }
                  sx={{ fontSize: '0.7rem' }}
                />
              ))}
              <TextField
                size="small"
                type="number"
                label="Custom sec (min 5)"
                value={time1}
                onChange={(e) => setTime1(e.target.value)}
                inputProps={{ min: 5 }}
                sx={{ width: 150 }}
              />
              <Button
                size="small"
                variant="outlined"
                disabled={!Number(time1) || Number(time1) < 5}
                onClick={() =>
                  sendRaw(
                    `805${password} ${Number(time1)}`,
                    `Driving upload interval ${Number(time1)}s (TIME1)`,
                  )
                }
                sx={{ fontSize: '0.72rem' }}
              >
                Set
              </Button>
            </Box>

            <Typography sx={{ fontSize: '0.74rem', fontWeight: 700, mt: 0.5 }}>
              Parked (TIME2 — 809&lt;pw&gt; &lt;sec&gt;)
            </Typography>
            <Box sx={{ display: 'flex', gap: 0.5, flexWrap: 'wrap', alignItems: 'center' }}>
              {[
                { sec: 60, label: '60s (1m)' },
                { sec: 180, label: '180s (3m)' },
                { sec: 300, label: '300s (5m)' },
                { sec: 600, label: '600s (10m)' },
              ].map((preset) => (
                <Chip
                  key={preset.sec}
                  size="small"
                  label={preset.label}
                  variant="outlined"
                  onClick={() =>
                    sendRaw(
                      `809${password} ${preset.sec}`,
                      `Parked upload interval ${preset.label} (TIME2)`,
                    )
                  }
                  sx={{ fontSize: '0.7rem' }}
                />
              ))}
              <TextField
                size="small"
                type="number"
                label="Custom sec (min 10)"
                value={time2}
                onChange={(e) => setTime2(e.target.value)}
                inputProps={{ min: 10 }}
                sx={{ width: 150 }}
              />
              <Button
                size="small"
                variant="outlined"
                disabled={!Number(time2) || Number(time2) < 10}
                onClick={() =>
                  sendRaw(
                    `809${password} ${Number(time2)}`,
                    `Parked upload interval ${Number(time2)}s (TIME2)`,
                  )
                }
                sx={{ fontSize: '0.72rem' }}
              >
                Set
              </Button>
            </Box>
          </SectionCard>

          {/* 2. Hardware sensor alarms */}
          <SectionCard
            title="Hardware Sensor Alarms (Tracker-Side)"
            desc="These run inside the tracker even without GPRS data sessions."
            compact={compact}
          >
            <Typography sx={{ fontSize: '0.74rem', fontWeight: 700 }}>
              Car Battery Cut Sensor (POWER ALARM)
            </Typography>
            <Box sx={{ display: 'flex', gap: 0.5, flexWrap: 'wrap' }}>
              <Button
                size="small"
                variant="outlined"
                color="success"
                sx={cellSx}
                onClick={() => sendRaw(`011${password}`, 'Enable power-cut alarm')}
              >
                Enable ON (011{password})
              </Button>
              <Button
                size="small"
                variant="outlined"
                color="error"
                sx={cellSx}
                onClick={() => sendRaw(`010${password}`, 'Disable power-cut alarm')}
              >
                Disable OFF (010{password})
              </Button>
            </Box>

            <Typography sx={{ fontSize: '0.74rem', fontWeight: 700, mt: 0.5 }}>
              Vibration / Shake Sensor (SHAKE ALARM)
            </Typography>
            <Box sx={{ display: 'flex', gap: 0.5, flexWrap: 'wrap' }}>
              <Button
                size="small"
                variant="outlined"
                sx={cellSx}
                onClick={() => sendRaw(`181${password}T10`, 'Enable shake alarm (10s)')}
              >
                Enable 10s (181{password}T10)
              </Button>
              <Button
                size="small"
                variant="outlined"
                sx={cellSx}
                onClick={() => sendRaw(`181${password}T20`, 'Enable shake alarm (20s)')}
              >
                Enable 20s (181{password}T20)
              </Button>
              <Button
                size="small"
                variant="outlined"
                color="error"
                sx={cellSx}
                onClick={() => sendRaw(`180${password}`, 'Disable shake alarm')}
              >
                Disable OFF (180{password})
              </Button>
            </Box>

            <Typography sx={{ fontSize: '0.74rem', fontWeight: 700, mt: 0.5 }}>
              Hardware Park Geofence (GEOFENCE)
            </Typography>
            <Box sx={{ display: 'flex', gap: 0.5, flexWrap: 'wrap' }}>
              <Button
                size="small"
                variant="outlined"
                sx={cellSx}
                onClick={() => sendRaw(`211${password}`, 'Enable 1km hardware geofence')}
              >
                Enable 1km (211{password})
              </Button>
              <Button
                size="small"
                variant="outlined"
                sx={cellSx}
                onClick={() => sendRaw(`005${password} 1000`, 'Set 1km geofence radius')}
              >
                Set 1km Radius (005{password} 1000)
              </Button>
              <Button
                size="small"
                variant="outlined"
                color="error"
                sx={cellSx}
                onClick={() => sendRaw(`210${password}`, 'Disable hardware geofence')}
              >
                Disable OFF (210{password})
              </Button>
            </Box>
          </SectionCard>

          {/* 3. SIM call & SMS alerts */}
          <SectionCard
            title="Cellular SIM Call & SMS Alerts"
            desc="Uses the tracker SIM balance. Disable these if you rely on Traccar push alerts."
            compact={compact}
          >
            <Box sx={{ display: 'flex', gap: 0.5, flexWrap: 'wrap', alignItems: 'center' }}>
              <Typography sx={{ fontSize: '0.74rem', fontWeight: 700, mr: 0.5 }}>
                ACC Ignition SMS (ACCSMS)
              </Typography>
              <Button
                size="small"
                variant="outlined"
                color="success"
                sx={cellSx}
                onClick={() => sendRaw(`886${password}`, 'Enable ACC ignition SMS alert')}
              >
                ON (886{password})
              </Button>
              <Button
                size="small"
                variant="outlined"
                color="error"
                sx={cellSx}
                onClick={() => sendRaw(`887${password}`, 'Disable ACC ignition SMS alert')}
              >
                OFF (887{password})
              </Button>
            </Box>
            <Box sx={{ display: 'flex', gap: 0.5, flexWrap: 'wrap', alignItems: 'center' }}>
              <Typography sx={{ fontSize: '0.74rem', fontWeight: 700, mr: 0.5 }}>
                ACC Ignition Call (ACCCALL)
              </Typography>
              <Button
                size="small"
                variant="outlined"
                color="success"
                sx={cellSx}
                onClick={() => sendRaw(`888${password}`, 'Enable ACC ignition call alert')}
              >
                ON (888{password})
              </Button>
              <Button
                size="small"
                variant="outlined"
                color="error"
                sx={cellSx}
                onClick={() => sendRaw(`889${password}`, 'Disable ACC ignition call alert')}
              >
                OFF (889{password})
              </Button>
            </Box>
          </SectionCard>

          {/* 4. Authorized numbers */}
          <SectionCard
            title="Authorized Admin & SOS Numbers"
            desc="03xx-xxxxxxx numbers are auto-converted to 92 3xx-xxxxxxx so the sender-gate accepts them."
            compact={compact}
          >
            {[1, 2, 3].map((slot) => (
              <Box
                key={slot}
                sx={{ display: 'flex', gap: 0.75, alignItems: 'center', flexWrap: 'wrap' }}
              >
                <Typography sx={{ fontSize: '0.74rem', fontWeight: 700, width: 168 }}>
                  {slot === 1
                    ? 'Slot 1 (U1 Primary Admin)'
                    : slot === 2
                      ? 'Slot 2 (U2 Secondary)'
                      : 'Slot 3 (U3 / SOS Number)'}
                </Typography>
                <TextField
                  size="small"
                  label="Phone"
                  value={phones[slot]}
                  onChange={(e) => setPhones((prev) => ({ ...prev, [slot]: e.target.value }))}
                  placeholder="0300 1234567"
                  sx={{ width: 170 }}
                />
                <Button
                  size="small"
                  variant="outlined"
                  onClick={() => bindPhone(slot)}
                  sx={{ fontSize: '0.72rem' }}
                >
                  Bind
                </Button>
                <Tooltip title={`Unbind U${slot} — removes this number from the tracker`} arrow>
                  <Button
                    size="small"
                    variant="outlined"
                    color="error"
                    onClick={() => sendRaw(`D10${slot}#`, `Unbind U${slot} authorized number`)}
                    sx={{ fontSize: '0.72rem' }}
                  >
                    Clear
                  </Button>
                </Tooltip>
              </Box>
            ))}
          </SectionCard>

          {/* 5. System, sleep & timezone */}
          <SectionCard title="System, Sleep Mode & Timezone" compact={compact}>
            <Box sx={{ display: 'flex', gap: 0.5, flexWrap: 'wrap', alignItems: 'center' }}>
              <Typography sx={{ fontSize: '0.74rem', fontWeight: 700, mr: 0.5 }}>
                Sleep Mode (SLEEP)
              </Typography>
              <Button
                size="small"
                variant="outlined"
                color="success"
                sx={cellSx}
                onClick={() => sendRaw(`SLEEP${password} 0`, 'Always awake (no sleep)')}
              >
                Always Awake (SLEEP{password} 0)
              </Button>
              <Button
                size="small"
                variant="outlined"
                sx={cellSx}
                onClick={() => sendRaw(`SLEEP${password} 5`, 'Sleep after 5m parked')}
              >
                Sleep after 5m Parked (SLEEP{password} 5)
              </Button>
            </Box>
            <Box sx={{ display: 'flex', gap: 0.5, flexWrap: 'wrap', alignItems: 'center' }}>
              <Typography sx={{ fontSize: '0.74rem', fontWeight: 700, mr: 0.5 }}>
                Timezone (896)
              </Typography>
              <Button
                size="small"
                variant="outlined"
                color="success"
                sx={cellSx}
                onClick={() => sendRaw(`896${password}E00`, 'Set tracker timezone UTC (E00)')}
              >
                UTC E00 (896{password}E00)
              </Button>
              <Button
                size="small"
                variant="outlined"
                sx={cellSx}
                onClick={() => sendRaw(`896${password}E05`, 'Set tracker timezone PKT (E05)')}
              >
                PKT E05 (896{password}E05)
              </Button>
            </Box>
            <Box sx={{ display: 'flex', gap: 0.5, flexWrap: 'wrap', alignItems: 'center' }}>
              <Typography sx={{ fontSize: '0.74rem', fontWeight: 700, mr: 0.5 }}>
                Data Channel
              </Typography>
              <Button
                size="small"
                variant="outlined"
                color="success"
                sx={cellSx}
                onClick={() => sendRaw(`710${password}`, 'Keep GPRS active')}
              >
                Keep GPRS Active (710{password})
              </Button>
            </Box>
            <Box sx={{ display: 'flex', gap: 0.5, flexWrap: 'wrap', alignItems: 'center' }}>
              <Typography sx={{ fontSize: '0.74rem', fontWeight: 700, mr: 0.5 }}>
                Maintenance
              </Typography>
              <Button
                size="small"
                variant="outlined"
                color="warning"
                sx={cellSx}
                onClick={() => sendRaw('RESTART', 'Reboot tracker')}
              >
                Reboot Tracker (RESTART)
              </Button>
            </Box>
          </SectionCard>

          {/* Custom raw command */}
          <SectionCard title="Custom Raw Command" compact={compact}>
            <Box sx={{ display: 'flex', gap: 0.75, alignItems: 'center' }}>
              <TextField
                size="small"
                placeholder="e.g. RCONF, CXZT#, 8050000 30"
                value={rawCmd}
                onChange={(e) => setRawCmd(e.target.value)}
                fullWidth
              />
              <Button
                size="small"
                variant="contained"
                startIcon={<SendRoundedIcon sx={{ fontSize: 14 }} />}
                disabled={!rawCmd.trim()}
                onClick={async () => {
                  const ok = await sendRaw(rawCmd.trim(), `Raw command ${rawCmd.trim()}`);
                  if (ok) setRawCmd('');
                }}
                sx={{ fontSize: '0.72rem', whiteSpace: 'nowrap' }}
              >
                Send
              </Button>
            </Box>
          </SectionCard>
        </>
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
