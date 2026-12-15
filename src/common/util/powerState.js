export const VOLTAGE_THRESHOLDS = {
  altLow: 13.2,
  charging: 13.4,
  weak: 12.0,
  healthy: 12.4,
};

export const estimateBatterySoc = (voltage) => {
  if (voltage == null || !Number.isFinite(voltage) || voltage < 5.0) return null;
  if (voltage >= 12.65) return 100;
  if (voltage >= 12.55) return 90;
  if (voltage >= 12.45) return 80;
  if (voltage >= 12.35) return 70;
  if (voltage >= 12.25) return 60;
  if (voltage >= 12.15) return 50;
  if (voltage >= 12.05) return 40;
  if (voltage >= 11.95) return 25;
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
    proto !== 'jt808' &&
    proto !== 'huabao' &&
    proto !== 'gt06' &&
    typeof attrs.status === 'number' &&
    (attrs.status & 524288) === 0;

  const alarmTokens = alarmStr.split(',').map((s) => s.trim());
  const isPowerCut = Boolean(
    (voltage != null && voltage < 5.0) ||
    alarmTokens.includes('powerCut') ||
    alarmTokens.includes('powerOff') ||
    isH02PowerCutBit,
  );
  const isBackupLow = backupPct != null && backupPct <= 25;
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
