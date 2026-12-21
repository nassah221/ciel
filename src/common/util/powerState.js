import { TRACKERS_SPEC } from '../generated/domainSpecs.js';
import { isPowerCutAlarmToken } from './alarmRules.js';

export const VOLTAGE_THRESHOLDS = {
  altLow: TRACKERS_SPEC.voltageThresholds.altLow,
  charging: TRACKERS_SPEC.voltageThresholds.charging,
  weak: TRACKERS_SPEC.voltageThresholds.weak,
  healthy: TRACKERS_SPEC.voltageThresholds.healthy,
};

const POWER_CUT_BELOW = TRACKERS_SPEC.voltageThresholds.powerCutBelow;
const BACKUP_LOW_PCT = TRACKERS_SPEC.voltageThresholds.backupLowPct;
const H02_POWER_CUT_MASK = TRACKERS_SPEC.bitmasks.h02PowerCutMask;
const MICODUS_PROTOCOLS = new Set(TRACKERS_SPEC.micodusProtocols);

export const estimateBatterySoc = (voltage) => {
  if (voltage == null || !Number.isFinite(voltage) || voltage < POWER_CUT_BELOW) return null;
  for (const [minVoltage, pct] of TRACKERS_SPEC.batterySocCurve) {
    if (voltage >= minVoltage) return pct;
  }
  return 15;
};

export const resolvePowerState = (position) => {
  const attrs = position?.attributes || {};
  const rawVoltage =
    attrs.power != null ? Number(attrs.power) : attrs.io7 != null ? Number(attrs.io7) / 10.0 : null;
  const voltage = rawVoltage != null && Number.isFinite(rawVoltage) ? rawVoltage : null;

  const rawBackup =
    attrs.batteryLevel != null
      ? Math.round(Number(attrs.batteryLevel))
      : attrs.io8 != null
        ? Math.round(Number(attrs.io8))
        : null;
  const backupPct = rawBackup != null && Number.isFinite(rawBackup) ? rawBackup : null;

  const ignition = Boolean(attrs.ignition);
  const alarmStr = typeof attrs.alarm === 'string' ? attrs.alarm : '';
  const proto = String(position?.protocol || '').toLowerCase();
  const isH02PowerCutBit =
    !MICODUS_PROTOCOLS.has(proto) &&
    typeof attrs.status === 'number' &&
    (attrs.status & H02_POWER_CUT_MASK) === 0;

  const alarmTokens = alarmStr.split(',').map((s) => s.trim());
  const isPowerCut = Boolean(
    (voltage != null && voltage < POWER_CUT_BELOW) ||
    alarmTokens.some(isPowerCutAlarmToken) ||
    isH02PowerCutBit,
  );
  const isBackupLow = backupPct != null && backupPct <= BACKUP_LOW_PCT;
  const isLowVoltage =
    !isPowerCut &&
    voltage != null &&
    (ignition ? voltage < VOLTAGE_THRESHOLDS.altLow : voltage < VOLTAGE_THRESHOLDS.weak);
  const estSoc = isPowerCut ? null : estimateBatterySoc(voltage);

  let bannerText = null;
  if (isPowerCut) {
    if (backupPct != null && isBackupLow) {
      bannerText = `Battery disconnected · Tracker backup low (${backupPct}%)`;
    } else if (backupPct != null) {
      bannerText = `Battery disconnected · Running on ${backupPct}% tracker backup`;
    } else {
      bannerText = 'External battery disconnected';
    }
  }

  const deckPrimary = isPowerCut ? 'Unplugged' : voltage != null ? `${voltage.toFixed(1)} V` : '—';

  let deckSub;
  if (isPowerCut) {
    if (backupPct != null) {
      deckSub = isBackupLow ? `Tracker ${backupPct}% · Low` : `Tracker ${backupPct}%`;
    } else {
      deckSub = voltage != null ? `${voltage.toFixed(1)} V ext` : 'External power off';
    }
  } else if (voltage == null) {
    deckSub = 'No data';
  } else if (ignition) {
    deckSub =
      voltage >= VOLTAGE_THRESHOLDS.charging
        ? 'Charging'
        : voltage < VOLTAGE_THRESHOLDS.altLow
          ? 'Alt Low'
          : 'Active';
  } else {
    const tag =
      voltage < VOLTAGE_THRESHOLDS.weak
        ? 'Weak'
        : voltage >= VOLTAGE_THRESHOLDS.healthy
          ? 'Healthy'
          : 'Fair';
    deckSub = `${tag} · ~${estSoc}%`;
  }

  const peekLabel = isPowerCut
    ? backupPct != null
      ? `Power cut · ${backupPct}% backup`
      : 'Power cut'
    : voltage != null
      ? `${voltage.toFixed(1)} V`
      : null;

  const rowPillLabel = isPowerCut
    ? backupPct != null
      ? `Unplugged · ${backupPct}%`
      : 'Unplugged'
    : voltage != null
      ? `${voltage.toFixed(1)} V`
      : null;

  return {
    voltage,
    backupPct,
    ignition,
    isPowerCut,
    isBackupLow,
    isLowVoltage,
    estSoc,
    bannerText,
    deckPrimary,
    deckSub,
    peekLabel,
    rowPillLabel,
  };
};
