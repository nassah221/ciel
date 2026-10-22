const STORAGE_KEY = 'traccar_command_audit_v1';
const MAX_ENTRIES = 120;

export const COMMAND_AUDIT_EVENT = 'traccar-command-audit-updated';

const notifyAuditUpdated = () => {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(COMMAND_AUDIT_EVENT));
  }
};

export const formatCommandLabel = (type, attributes = {}) => {
  switch (type) {
    case 'engineStop':
      return { title: 'Cut Fuel', code: 'Immobilize', tone: 'error' };
    case 'engineResume':
      return { title: 'Restore Fuel', code: 'Resume', tone: 'success' };
    case 'custom': {
      const data = String(attributes?.data || '').trim();
      if (data.toUpperCase() === 'RCONF') {
        return { title: 'Sync Tracker Settings', code: 'Sync', tone: 'info' };
      }
      return {
        title: attributes?.title || 'Tracker Command',
        code: attributes?.data ? String(attributes.data) : 'Custom',
        tone: 'info',
      };
    }
    case 'positionSingle':
      return { title: 'Request Location', code: 'Single fix', tone: 'info' };
    case 'positionPeriodic':
      return {
        title: 'Reporting Interval',
        code: attributes?.frequency ? `${attributes.frequency}s` : 'Interval',
        tone: 'info',
      };
    case 'rebootDevice':
      return { title: 'Reboot Tracker', code: 'Restart', tone: 'warning' };
    default:
      return {
        title: type || 'Command',
        code: attributes?.data ? String(attributes.data) : String(type || 'Command'),
        tone: 'info',
      };
  }
};

export const getRecordedCommands = (deviceId = null, deviceAttributes = null) => {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    const localList = raw ? JSON.parse(raw) : [];
    const serverList = Array.isArray(deviceAttributes?.commandAuditLog)
      ? deviceAttributes.commandAuditLog
      : [];

    const byId = new Map();
    [...serverList, ...(Array.isArray(localList) ? localList : [])].forEach((item) => {
      if (item && item.id) {
        const prev = byId.get(item.id);
        // Prefer whichever copy has a confirmed replyText / ACK status
        if (!prev || (item.replyText && !prev.replyText) || item.status === 'ACK') {
          byId.set(item.id, item);
        }
      }
    });

    const merged = Array.from(byId.values()).sort(
      (a, b) => new Date(b.eventTime).getTime() - new Date(a.eventTime).getTime(),
    );

    if (deviceId == null) return merged;
    return merged.filter((item) => Number(item.deviceId) === Number(deviceId));
  } catch {
    return [];
  }
};

const saveRecordedCommands = (list) => {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(list.slice(0, MAX_ENTRIES)));
    notifyAuditUpdated();
  } catch {
    // ignore storage errors
  }
};

export const recordDispatchedCommand = ({
  deviceId,
  type,
  attributes = {},
  userName = 'Admin',
  queued = false,
  position = null,
}) => {
  try {
    const existing = getRecordedCommands(null);
    const meta = formatCommandLabel(type, attributes);
    const pAttrs = position?.attributes || {};
    const voltage =
      pAttrs.power != null
        ? Number(pAttrs.power)
        : pAttrs.io7 != null
          ? Number(pAttrs.io7) / 10.0
          : null;

    const entry = {
      id: `cmd-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      deviceId: Number(deviceId),
      type: type || 'custom',
      title: meta.title,
      code: meta.code,
      tone: meta.tone,
      rawData: attributes?.data || null,
      userName: userName || 'Admin',
      status: queued ? 'Queued' : 'Sent',
      eventTime: new Date().toISOString(),
      replyText: null,
      replyTime: null,
      replyLatencySec: null,
      positionId: position?.id || null,
      latitude: position?.latitude ?? null,
      longitude: position?.longitude ?? null,
      address: position?.address || null,
      speed: position?.speed ?? 0,
      voltage,
    };

    const next = [entry, ...existing].slice(0, MAX_ENTRIES);
    saveRecordedCommands(next);
    return entry;
  } catch {
    return null;
  }
};

export const attachCommandReply = ({
  deviceId,
  resultText,
  eventTime = new Date().toISOString(),
  position = null,
}) => {
  try {
    const list = getRecordedCommands(null);
    const evMs = new Date(eventTime).getTime();
    let updated = false;

    const next = list.map((item) => {
      if (updated) return item;
      if (Number(item.deviceId) !== Number(deviceId)) return item;
      if (item.replyText) return item;
      const sentMs = new Date(item.eventTime).getTime();
      if (evMs >= sentMs - 5000 && evMs <= sentMs + 15 * 60 * 1000) {
        updated = true;
        const latency = Math.max(1, Math.round((evMs - sentMs) / 1000));
        const rawReply = String(resultText || '');
        const isConfigDump = rawReply.includes('ID:') || rawReply.includes('MODE:');
        return {
          ...item,
          status: 'ACK',
          replyText: isConfigDump ? 'Settings synced' : rawReply || 'ACK · Confirmed by tracker',
          replyTime: eventTime,
          replyLatencySec: latency,
          latitude: item.latitude ?? position?.latitude ?? null,
          longitude: item.longitude ?? position?.longitude ?? null,
          address: item.address || position?.address || null,
        };
      }
      return item;
    });

    if (updated) {
      saveRecordedCommands(next);
    }
    return updated;
  } catch {
    return false;
  }
};

export const attachCommandPositionConfirmation = (positions = []) => {
  try {
    if (!Array.isArray(positions) || positions.length === 0) return false;
    const list = getRecordedCommands(null);
    let anyUpdated = false;

    const next = list.map((item) => {
      if (item.replyText) return item;
      if (item.type !== 'engineStop' && item.type !== 'engineResume') return item;

      const pos = positions.find((p) => Number(p.deviceId) === Number(item.deviceId));
      if (!pos) return item;

      const sentMs = new Date(item.eventTime).getTime();
      const fixMs = new Date(pos.fixTime || pos.serverTime || Date.now()).getTime();
      if (fixMs < sentMs - 2000 || fixMs > sentMs + 15 * 60 * 1000) return item;

      const attrs = pos.attributes || {};
      const rawStatus = attrs.status;
      const isFuelCut =
        (typeof rawStatus === 'number' && (rawStatus & 134217728) === 0) ||
        (typeof attrs.Status === 'string' && attrs.Status.includes('FUEL CUT'));

      if (item.type === 'engineStop' && isFuelCut) {
        anyUpdated = true;
        return {
          ...item,
          status: 'ACK',
          replyText: 'Fuel cut confirmed',
          replyTime: pos.fixTime || new Date().toISOString(),
          replyLatencySec: Math.max(1, Math.round((fixMs - sentMs) / 1000)),
          latitude: item.latitude ?? pos.latitude,
          longitude: item.longitude ?? pos.longitude,
          address: item.address || pos.address || null,
        };
      }
      if (item.type === 'engineResume' && !isFuelCut && typeof rawStatus === 'number') {
        anyUpdated = true;
        return {
          ...item,
          status: 'ACK',
          replyText: 'Fuel supply restored',
          replyTime: pos.fixTime || new Date().toISOString(),
          replyLatencySec: Math.max(1, Math.round((fixMs - sentMs) / 1000)),
          latitude: item.latitude ?? pos.latitude,
          longitude: item.longitude ?? pos.longitude,
          address: item.address || pos.address || null,
        };
      }
      return item;
    });

    if (anyUpdated) {
      saveRecordedCommands(next);
    }
    return anyUpdated;
  } catch {
    return false;
  }
};
