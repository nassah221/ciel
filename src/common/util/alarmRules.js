import { ALARMS_SPEC } from '../generated/domainSpecs.js';

export const DEFAULT_ALARM_BADGE = ALARMS_SPEC.defaultBadge;

const alarmEntryByAlias = new Map();
ALARMS_SPEC.alarms.forEach((entry) => {
  entry.aliases.forEach((alias) => {
    alarmEntryByAlias.set(String(alias).toLowerCase(), entry);
  });
});

export const ALARM_BADGES = Object.fromEntries(
  ALARMS_SPEC.alarms.flatMap((entry) => entry.aliases.map((alias) => [alias, entry.label])),
);

export const POWER_CUT_ALARM_TOKENS = new Set(
  (ALARMS_SPEC.alarms.find((entry) => entry.key === 'powerCut')?.aliases || []).map((a) =>
    String(a).toLowerCase(),
  ),
);

export const isPowerCutAlarmToken = (token) =>
  POWER_CUT_ALARM_TOKENS.has(
    String(token || '')
      .trim()
      .toLowerCase(),
  );

export const getAlarmLabel = (alarmKey, fallback = DEFAULT_ALARM_BADGE) => {
  const entry = alarmEntryByAlias.get(String(alarmKey || '').toLowerCase());
  return entry ? entry.label : fallback;
};

export const normalizeAlarmEventType = (alarmKey) => {
  if (!alarmKey) return 'alarm';
  const entry = alarmEntryByAlias.get(String(alarmKey).toLowerCase());
  return entry ? entry.eventType : alarmKey;
};

export const getAlarmIconKey = (eventType) => {
  const entry = alarmEntryByAlias.get(String(eventType || '').toLowerCase());
  return entry ? entry.icon : null;
};

export const NOTIFICATION_ITEMS = ALARMS_SPEC.notificationRules
  .filter((rule) => rule.inCommandPanel)
  .sort((a, b) => (a.panelOrder || 0) - (b.panelOrder || 0))
  .map((rule) => {
    const item = {
      key: rule.key,
      type: rule.type,
      label: rule.label,
      desc: rule.desc,
      attributes: {
        ...(rule.alarms ? { alarms: rule.alarms } : {}),
        uiKey: rule.key,
        priority: true,
      },
    };
    if (rule.alarmMatch) item.alarmMatch = rule.alarmMatch;
    if (rule.capability) item.capability = rule.capability;
    if (rule.rconfRequirement) item.rconfRequirement = rule.rconfRequirement;
    return item;
  });
