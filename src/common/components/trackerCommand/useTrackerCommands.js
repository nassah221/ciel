import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import fetchOrThrow from '../../util/fetchOrThrow';
import { getArmedState, getDoorOpen, resolveTrackerProfile } from '../../util/trackerProfiles';
import { devicesActions, messagesActions } from '../../../store';
import { recordDispatchedCommand } from '../../util/commandAuditLog';
import {
  ensureNativePushTokenSynced,
  playNotificationChime,
  triggerOsNotification,
} from '../NativeInterface';
import { TRACKERS_SPEC } from '../../generated/domainSpecs';
import {
  DEFAULT_FUEL_SCHEDULE,
  HARDWARE_SWITCH_ITEMS,
  KNOTS_PER_KMH,
  NOTIFICATION_ITEMS,
  PASSWORD_KEY,
  formatTime12h,
  parseConfigResult,
} from './trackerCommandConfig';

const parsePositiveTimerSec = (val) => {
  const match = String(val ?? '')
    .trim()
    .match(/^(-?\d+)\s*S?$/i);
  const n = match ? Number(match[1]) : NaN;
  return Number.isFinite(n) && n > 0 ? n : null;
};

export const useTrackerCommands = ({ propDeviceId, onCommandSent, tok }) => {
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
  const [restartConfirmOpen, setRestartConfirmOpen] = useState(false);
  const [busyArm, setBusyArm] = useState(false);
  const [armedOverride, setArmedOverride] = useState(null);
  const [sosPhone, setSosPhone] = useState('');
  const [savingSos, setSavingSos] = useState(false);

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
  const profile = useMemo(() => resolveTrackerProfile(device, position), [device, position]);
  const isMicodus = profile.commandAdapter === 'micodus';
  const visibleNotificationItems = useMemo(
    () => NOTIFICATION_ITEMS.filter((item) => !item.capability || profile[item.capability]),
    [profile],
  );
  const doorOpen = getDoorOpen(position);
  const armedState = getArmedState(position);
  const isArmed = armedOverride != null ? armedOverride : Boolean(armedState);

  useEffect(() => {
    setArmedOverride(null);
  }, [activeDeviceId, armedState]);

  const showChips = deviceList.length > 1;
  const hasSyncedSensors = HARDWARE_SWITCH_ITEMS.every((hw) =>
    ['ON', 'OFF'].includes(String(config?.[hw.rconfKey] || '').toUpperCase()),
  );

  const toast = useCallback(
    (message, severity = 'success') => {
      dispatch(messagesActions.push({ message, severity }));
    },
    [dispatch],
  );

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
            `tracker_rconf_${activeDeviceId}`,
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
              `tracker_rconf_${activeDeviceId}`,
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

  const sendTypedCommand = useCallback(
    async (type, title, attributes = {}, { silent = false } = {}) => {
      if (!type || activeDeviceId == null) return false;
      try {
        const response = await fetchOrThrow('api/commands/send', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            deviceId: Number(activeDeviceId),
            type,
            attributes,
          }),
        });
        recordDispatchedCommand({
          deviceId: activeDeviceId,
          type,
          attributes: { ...attributes, title: title || type },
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

  const sendRaw = useCallback(
    async (raw, title, { silent = false } = {}) => {
      const data = String(raw || '').trim();
      if (!data || activeDeviceId == null) return false;
      try {
        const response = await fetchOrThrow('api/commands/send', {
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

  const loadNotifications = useCallback(async () => {
    try {
      const [allRes, devRes] = await Promise.all([
        fetchOrThrow('api/notifications'),
        activeDeviceId != null
          ? fetch(`api/notifications?deviceId=${activeDeviceId}`, {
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
          const res = await fetchOrThrow('api/notifications', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              type: item.type,
              always: false,
              notificators: 'web,traccar',
              attributes: { ...item.attributes, priority: true },
            }),
          });
          rule = await res.json();
        } else if (!rule.attributes?.priority) {
          const res = await fetchOrThrow(`api/notifications/${rule.id}`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              ...rule,
              attributes: { ...rule.attributes, ...item.attributes, priority: true },
            }),
          }).catch(() => null);
          if (res?.ok) {
            rule = await res.json();
          }
        }
        if (rule?.id) {
          await fetch('api/permissions', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              deviceId: Number(activeDeviceId),
              notificationId: Number(rule.id),
            }),
          });
        }
        if (item.key === 'powerCut' && profile.supportsRconf) {
          await sendRaw(`011${password}`, 'Arm power-cut detection', { silent: true });
          updateOptimisticConfig({ 'POWER ALARM': 'ON' });
        }
      } else if (rule) {
        if (rule.always) {
          await fetchOrThrow(`api/notifications/${rule.id}`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ ...rule, always: false }),
          }).catch(() => {});
        }
        await fetchOrThrow('api/permissions', {
          method: 'DELETE',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            deviceId: Number(activeDeviceId),
            notificationId: Number(rule.id),
          }),
        });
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
        subtitle: 'Test notification delivered',
        time: 'Now',
        message: 'Test notification delivered',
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
            await fetchOrThrow(`api/notifications/test/${notificator}`, { method: 'POST' });
            return true;
          } catch {
            return false;
          }
        }),
      ),
    ]);
    window.setTimeout(() => {
      fetch('api/notifications/test/traccar', { method: 'POST' }).catch(() => {});
      triggerOsNotification(title, `${body} (background check)`, `test-push-bg-${Date.now()}`);
    }, 3500);
    const okCount = results.filter(Boolean).length;
    if (okCount === 0) toast('Test notification failed', 'error');
  };

  const currentSpeedLimitKnots = device?.attributes?.speedLimit;
  const currentSpeedKmh = currentSpeedLimitKnots
    ? Math.round(Number(currentSpeedLimitKnots) * KNOTS_PER_KMH)
    : 0;

  useEffect(() => {
    setSpeedKmh(currentSpeedKmh > 0 ? String(currentSpeedKmh) : '');
  }, [currentSpeedKmh, activeDeviceId]);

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
    setFuelSchedule(nextSchedule);
    const updatedDevice = {
      ...device,
      attributes: { ...(device.attributes || {}), fuelSchedule: nextSchedule },
    };
    dispatch(devicesActions.update([updatedDevice]));
    try {
      const response = await fetchOrThrow(`api/devices/${activeDeviceId}`, {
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
        const res = await fetchOrThrow('api/notifications', {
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
        await fetch('api/permissions', {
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
      const response = await fetchOrThrow(`api/devices/${activeDeviceId}`, {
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
      }
    } catch (err) {
      toast(err?.message || 'Failed to save speed limit', 'error');
    } finally {
      setSavingSpeed(false);
    }
  };

  const fetchLatestRconfFromEvents = useCallback(async () => {
    if (!activeDeviceId) return false;
    try {
      const fromIso = new Date(Date.now() - 14 * 86400000).toISOString();
      const toIso = new Date().toISOString();
      const res = await fetch(
        `api/reports/events?deviceId=${activeDeviceId}&from=${encodeURIComponent(fromIso)}&to=${encodeURIComponent(toIso)}`,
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
    if (!profile.supportsRconf) {
      setConfig(null);
      setLastSyncedAt(null);
      setReading(false);
      return;
    }
    try {
      const saved = localStorage.getItem(`tracker_rconf_${activeDeviceId}`);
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
  }, [activeDeviceId, profile.supportsRconf, applyHydratedConfig, fetchLatestRconfFromEvents]);

  const confirmManualSync = useCallback(() => {
    if (window.__trackerManualSyncPending) {
      window.__trackerManualSyncPending = false;
      toast('Tracker settings synced', 'success');
    }
  }, [toast]);

  useEffect(() => {
    if (!profile.supportsRconf) return;
    const rawResult = position?.attributes?.result;
    const parsed = parseConfigResult(rawResult);
    if (parsed) {
      applyHydratedConfig(parsed, position?.fixTime || new Date().toISOString());
      if (rawResult !== lastResultRef.current) {
        lastResultRef.current = rawResult;
        confirmManualSync();
      }
      setReading(false);
    }
  }, [
    profile.supportsRconf,
    position?.attributes?.result,
    position?.fixTime,
    applyHydratedConfig,
    confirmManualSync,
  ]);

  const readConfig = async () => {
    setReading(true);
    window.__trackerManualSyncPending = true;
    const ok = await sendRaw('RCONF', 'Sync tracker settings', { silent: true });
    if (!ok) {
      window.__trackerManualSyncPending = false;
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
    const minSec =
      which === 1 ? TRACKERS_SPEC.h02CadenceMinSec.time1 : TRACKERS_SPEC.h02CadenceMinSec.time2;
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

  const activeTime1Num = parsePositiveTimerSec(config?.TIME1);
  const activeTime2Num = parsePositiveTimerSec(config?.TIME2);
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

  return {
    deviceList,
    activeDeviceId,
    setPickedId,
    device,
    profile,
    isMicodus,
    visibleNotificationItems,
    doorOpen,
    isArmed,
    setArmedOverride,
    busyArm,
    setBusyArm,
    showChips,
    loadingRules,
    busyKey,
    busyHwKey,
    password,
    setPassword,
    config,
    lastSyncedAt,
    reading,
    hasSyncedSensors,
    speedKmh,
    setSpeedKmh,
    currentSpeedKmh,
    savingSpeed,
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
    sosPhone,
    setSosPhone,
    savingSos,
    setSavingSos,
    restartConfirmOpen,
    setRestartConfirmOpen,
    fuelSchedule,
    fuelTone,
    fuelBannerText,
    isNotificationEnabled,
    toggleNotification,
    testNotifications,
    saveSpeedLimit,
    updateFuelSchedule,
    readConfig,
    handleToggleHardwareSwitch,
    bindPhone,
    clearPhone,
    handleSetTimer,
    sendRaw,
    sendTypedCommand,
    updateOptimisticConfig,
    fetchLatestRconfFromEvents,
  };
};
