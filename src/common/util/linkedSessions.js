import fetchOrThrow from './fetchOrThrow.js';

const isNativeApp = () =>
  typeof window !== 'undefined' &&
  Boolean(window.appInterface || window.webkit?.messageHandlers?.appInterface);

const storage = () => {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
};

const readStorage = (key) => {
  try {
    return storage()?.getItem(key) ?? null;
  } catch {
    return null;
  }
};

const writeStorage = (key, value) => {
  try {
    storage()?.setItem(key, value);
  } catch {
    // ignore storage failures (private mode, quota)
  }
};

const removeStorage = (key) => {
  try {
    storage()?.removeItem(key);
  } catch {
    // ignore storage failures
  }
};

const sessionKey = (userId) => `traccar_session_id_${userId}`;

const splitTokens = (value) =>
  value
    ?.split(',')
    .map((token) => token.trim())
    .filter(Boolean) || [];

export const getLocalSessionId = (userId) => readStorage(sessionKey(userId));

const detectBrowser = () => {
  const ua = navigator.userAgent || '';
  const isEdge = /Edg\//.test(ua);
  const isChrome = /Chrome\//.test(ua) && !isEdge;
  const isFirefox = /Firefox\//.test(ua);
  const isSafari = /Safari\//.test(ua) && !isChrome && !isEdge;
  const browser = isEdge
    ? 'Edge'
    : isChrome
      ? 'Chrome'
      : isFirefox
        ? 'Firefox'
        : isSafari
          ? 'Safari'
          : 'Browser';
  const os = /Macintosh|Mac OS X/.test(ua)
    ? 'Mac'
    : /Windows/.test(ua)
      ? 'Windows'
      : /Linux/.test(ua)
        ? 'Linux'
        : null;
  return os ? `${os} · ${browser}` : browser === 'Browser' ? 'Web Browser' : browser;
};

export const detectDeviceMeta = () => {
  const ua = navigator.userAgent || '';
  const isIPad = /iPad/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
  const isIPhone = /iPhone|iPod/.test(ua);
  const isAndroid = /Android/.test(ua);
  const native = isNativeApp();
  const isMobile = native || isIPhone || isAndroid || isIPad;
  const mobilePlatform = native ? 'Traccar Mobile App' : 'Mobile Browser';

  if (isIPad) return { label: 'iPad', platform: mobilePlatform, isMobile: true };
  if (isIPhone) return { label: 'iPhone', platform: mobilePlatform, isMobile: true };
  if (isAndroid) return { label: 'Android Phone', platform: mobilePlatform, isMobile: true };
  return {
    label: detectBrowser(),
    platform: native ? 'Traccar Mobile App' : 'Web Browser',
    isMobile,
  };
};

export const parseLinkedSessions = (user) => {
  const raw = user?.attributes?.linkedSessions;
  if (!raw) return [];
  let list = raw;
  if (typeof raw === 'string') {
    try {
      list = JSON.parse(raw);
    } catch {
      return [];
    }
  }
  return Array.isArray(list) ? list.filter((entry) => entry?.id) : [];
};

const sessionEpochKey = (userId) => `sessionEpoch_${userId}`;

export const isSessionRevoked = (user) => {
  if (!user) return false;
  const epoch = user.attributes?.sessionEpoch;
  if (epoch && readStorage(sessionEpochKey(user.id)) !== String(epoch)) {
    return true;
  }
  if (user.attributes?.linkedSessionsInitialized) {
    const myId = getLocalSessionId(user.id);
    const list = parseLinkedSessions(user);
    if (!myId || !list.some((session) => session.id === myId)) {
      return true;
    }
  }
  return false;
};

const saveUser = async (user) => {
  const response = await fetchOrThrow(`api/users/${user.id}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(user),
  });
  return response.json();
};

const generateSessionId = () =>
  `sess_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;

export const registerCurrentSession = async (user, { pushToken = null, forceNew = false } = {}) => {
  if (!user || user.readonly) return user;

  let sessionId = getLocalSessionId(user.id);
  if (forceNew || !sessionId) {
    sessionId = generateSessionId();
    writeStorage(sessionKey(user.id), sessionId);
  }

  const epoch = user.attributes?.sessionEpoch;
  if (epoch) {
    writeStorage(sessionEpochKey(user.id), String(epoch));
  }

  const existing = parseLinkedSessions(user);
  const previous = existing.find((session) => session.id === sessionId);
  const meta = detectDeviceMeta();
  const now = new Date().toISOString();
  const entry = {
    id: sessionId,
    label: previous?.label || meta.label,
    platform: previous?.platform || meta.platform,
    isMobile: previous?.isMobile ?? meta.isMobile,
    pushToken: pushToken || previous?.pushToken || readStorage('notificationToken') || undefined,
    createdAt: previous?.createdAt || now,
    lastSeenAt: now,
  };

  const linkedSessions = [...existing.filter((session) => session.id !== sessionId), entry].slice(
    -10,
  );

  return saveUser({
    ...user,
    attributes: {
      ...user.attributes,
      linkedSessions,
      linkedSessionsInitialized: true,
    },
  });
};

export const revokeLinkedSession = async (user, targetSessionId) => {
  if (!user || user.readonly) return user;
  const existing = parseLinkedSessions(user);
  const removed = existing.find((session) => session.id === targetSessionId);
  const notificationTokens = splitTokens(user.attributes?.notificationTokens).filter(
    (token) => !removed?.pushToken || token !== removed.pushToken,
  );

  return saveUser({
    ...user,
    attributes: {
      ...user.attributes,
      linkedSessions: existing.filter((session) => session.id !== targetSessionId),
      notificationTokens: notificationTokens.length ? notificationTokens.join(',') : undefined,
    },
  });
};

export const revokeOtherLinkedSessions = async (user) => {
  if (!user || user.readonly) return user;
  const myId = getLocalSessionId(user.id);
  const existing = parseLinkedSessions(user);
  const myToken = readStorage('notificationToken');
  const newEpoch = new Date().toISOString();

  writeStorage(sessionEpochKey(user.id), newEpoch);

  return saveUser({
    ...user,
    attributes: {
      ...user.attributes,
      linkedSessions: existing.filter((session) => session.id === myId),
      notificationTokens: myToken || undefined,
      sessionEpoch: newEpoch,
    },
  });
};

export const renameLinkedSession = async (user, targetSessionId, newLabel) => {
  if (!user || user.readonly) return user;
  const existing = parseLinkedSessions(user);
  return saveUser({
    ...user,
    attributes: {
      ...user.attributes,
      linkedSessions: existing.map((session) =>
        session.id === targetSessionId ? { ...session, label: newLabel.trim() } : session,
      ),
    },
  });
};

export const cleanupCurrentSessionOnLogout = async (user) => {
  if (!user) return user;
  const myId = getLocalSessionId(user.id);
  const myToken = readStorage('notificationToken');

  let result = user;
  if (!user.readonly) {
    const existing = parseLinkedSessions(user);
    const notificationTokens = splitTokens(user.attributes?.notificationTokens).filter(
      (token) => !myToken || token !== myToken,
    );
    result = await saveUser({
      ...user,
      attributes: {
        ...user.attributes,
        linkedSessions: existing.filter((session) => session.id !== myId),
        notificationTokens: notificationTokens.length ? notificationTokens.join(',') : undefined,
      },
    });
  }

  removeStorage(sessionKey(user.id));
  removeStorage('notificationToken');
  return result;
};
