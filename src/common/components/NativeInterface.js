import { useEffect, useState } from 'react';
import dayjs from 'dayjs';
import { useDispatch, useSelector } from 'react-redux';
import { useAsyncTask } from '../../reactHelper';
import { sessionActions } from '../../store';
import fetchOrThrow from '../util/fetchOrThrow';
import { getLocalSessionId, parseLinkedSessions } from '../util/linkedSessions';
import alarm from '../../resources/alarm.mp3';

let chimeAudio;
const playAlarm = () => {
  if (!chimeAudio) {
    chimeAudio = new Audio(alarm);
  }
  chimeAudio.currentTime = 0;
  return chimeAudio.play();
};

/**
 * Two-note 880Hz -> 1174Hz WebAudio chime, used when the mp3 asset cannot play.
 */
const playWebAudioChime = () => {
  try {
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextClass) return;
    const ctx = new AudioContextClass();
    const start = ctx.currentTime;
    [
      [880, 0],
      [1174, 0.18],
    ].forEach(([frequency, offset]) => {
      const at = start + offset;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = frequency;
      gain.gain.setValueAtTime(0.0001, at);
      gain.gain.exponentialRampToValueAtTime(0.22, at + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, at + 0.18);
      osc.connect(gain).connect(ctx.destination);
      osc.start(at);
      osc.stop(at + 0.2);
    });
    setTimeout(() => ctx.close?.().catch(() => {}), 600);
  } catch {
    // audio unavailable (no gesture / unsupported) — vibration still fired
  }
};

/**
 * Foreground alert feedback: a chime plus the standard triple vibration pattern.
 * Never rejects — a blocked autoplay must not break the notification pipeline.
 */
export const playNotificationChime = () => {
  navigator.vibrate?.([200, 100, 200]);
  try {
    playAlarm()?.catch(() => playWebAudioChime());
  } catch {
    playWebAudioChime();
  }
};

export const nativeEnvironment =
  window.appInterface || (window.webkit && window.webkit.messageHandlers.appInterface);

export const nativePostMessage = (message) => {
  if (window.webkit && window.webkit.messageHandlers.appInterface) {
    window.webkit.messageHandlers.appInterface.postMessage(message);
  } else if (window.appInterface) {
    window.appInterface.postMessage(message);
  }
};

/**
 * Triggers an OS-level notification banner via the active Service Worker (PWA / mobile browser)
 * or the Web Notification API when supported.
 */
export const triggerOsNotification = async (title, body, tag = 'traccar-event') => {
  if (typeof window === 'undefined' || !('Notification' in window)) return false;
  try {
    let perm = window.Notification.permission;
    if (perm === 'default') {
      perm = await window.Notification.requestPermission();
    }
    if (perm !== 'granted') return false;

    const options = {
      body: body || '',
      icon: '/pwa-192x192.png',
      badge: '/pwa-64x64.png',
      tag,
      renotify: true,
      vibrate: [200, 100, 200],
      silent: false,
    };

    if ('serviceWorker' in navigator) {
      const reg = await navigator.serviceWorker.getRegistration();
      if (reg && typeof reg.showNotification === 'function') {
        await reg.showNotification(title, options);
        return true;
      }
    }

    new window.Notification(title, options);
    return true;
  } catch {
    return false;
  }
};

export const generateLoginToken = async () => {
  if (nativeEnvironment) {
    let token = '';
    try {
      const expiration = dayjs().add(6, 'months').toISOString();
      const response = await fetch('api/session/token', {
        method: 'POST',
        body: new URLSearchParams(`expiration=${expiration}`),
      });
      if (response.ok) {
        token = await response.text();
      }
    } catch {
      token = '';
    }
    // The wrapper saves whatever follows `login|` over the token in secure
    // storage, so an empty token would erase a working one and the next
    // handshake would 401 → `logout` → delete it for good. A bare `login` still
    // registers for push, it just leaves the stored token untouched.
    nativePostMessage(token ? `login|${token}` : 'login');
  }
};

export const handleLoginTokenListeners = new Set();
window.handleLoginToken = (token) => {
  handleLoginTokenListeners.forEach((listener) => listener(token));
};

let pendingNativeToken = null;
const updateNotificationTokenListeners = new Set();
window.updateNotificationToken = (token) => {
  if (token && typeof token === 'string' && token.trim()) {
    pendingNativeToken = token.trim();
    try {
      window.localStorage.setItem('notificationToken', pendingNativeToken);
    } catch {
      // ignore storage errors
    }
    updateNotificationTokenListeners.forEach((listener) => listener(pendingNativeToken));
  }
};

/**
 * Copies the push token onto this device's linked session entry, so the Linked Devices
 * list can tell which phone currently receives notifications.
 */
const withSessionPushToken = (user, token) => {
  const myId = getLocalSessionId(user.id);
  const linkedSessions = parseLinkedSessions(user);
  if (!myId || !linkedSessions.some((session) => session.id === myId)) {
    return user;
  }
  return {
    ...user,
    attributes: {
      ...user.attributes,
      linkedSessions: linkedSessions.map((session) =>
        session.id === myId ? { ...session, pushToken: token } : session,
      ),
    },
  };
};

/**
 * Requests a fresh push token from the native Traccar Manager wrapper via `login|<sessionToken>`
 * and persists it to the current user's `attributes.notificationTokens` on the server.
 */
export const ensureNativePushTokenSynced = async (user, dispatch) => {
  if (!user) return null;
  let token = pendingNativeToken || window.localStorage.getItem('notificationToken') || null;

  if (nativeEnvironment) {
    const freshTokenPromise = new Promise((resolve) => {
      const timer = window.setTimeout(() => {
        updateNotificationTokenListeners.delete(onToken);
        resolve(null);
      }, 2500);
      function onToken(received) {
        window.clearTimeout(timer);
        updateNotificationTokenListeners.delete(onToken);
        resolve(received);
      }
      updateNotificationTokenListeners.add(onToken);
    });
    await generateLoginToken();
    const fresh = await freshTokenPromise;
    if (fresh) {
      token = fresh;
    }
  }

  if (!token) return null;

  const existingTokens =
    user.attributes?.notificationTokens
      ?.split(',')
      .map((t) => t.trim())
      .filter(Boolean) || [];

  if (!existingTokens.includes(token)) {
    const sessionUser = withSessionPushToken(user, token);
    const updatedUser = {
      ...sessionUser,
      attributes: {
        ...sessionUser.attributes,
        notificationTokens: [...existingTokens.slice(-2), token].join(','),
      },
    };
    const response = await fetchOrThrow(`api/users/${user.id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(updatedUser),
    });
    const saved = await response.json();
    if (dispatch) {
      dispatch(sessionActions.updateUser(saved));
    }
  }
  return token;
};

export const handleNativeNotificationListeners = new Set();
window.handleNativeNotification = (message) => {
  handleNativeNotificationListeners.forEach((listener) => listener(message));
};

const NativeInterface = () => {
  const dispatch = useDispatch();

  const user = useSelector((state) => state.session.user);
  const [notificationToken, setNotificationToken] = useState(() => {
    if (pendingNativeToken) return pendingNativeToken;
    try {
      return window.localStorage.getItem('notificationToken') || null;
    } catch {
      return null;
    }
  });

  useEffect(() => {
    const listener = (token) => {
      if (token) setNotificationToken(token.trim());
    };
    updateNotificationTokenListeners.add(listener);
    if (pendingNativeToken) {
      setNotificationToken(pendingNativeToken);
    }
    return () => updateNotificationTokenListeners.delete(listener);
  }, []);

  // Always trigger the `login|<token>` native handshake when inside the native mobile app
  // if the server user profile has no notificationTokens registered.
  useEffect(() => {
    if (!user || !nativeEnvironment) return;
    if (!user.attributes?.notificationTokens) {
      generateLoginToken();
    }
  }, [user]);

  useAsyncTask(
    async ({ signal }) => {
      if (user && notificationToken) {
        pendingNativeToken = null;
        try {
          window.localStorage.setItem('notificationToken', notificationToken);
        } catch {
          // ignore
        }

        let tokens =
          user.attributes?.notificationTokens
            ?.split(',')
            .map((t) => t.trim())
            .filter(Boolean) || [];
        // Firebase registration IDs are exactly 22 characters; a new-style token
        // must not be mixed with legacy ones on the same account.
        if (notificationToken.length === 22) {
          tokens = tokens.filter((token) => token.length === 22);
        }
        const notificationTokens = tokens.includes(notificationToken)
          ? tokens.join(',')
          : [...tokens.slice(-2), notificationToken].join(',');
        if (notificationTokens !== user.attributes?.notificationTokens) {
          const sessionUser = withSessionPushToken(user, notificationToken);
          const updatedUser = {
            ...sessionUser,
            attributes: {
              ...sessionUser.attributes,
              notificationTokens,
            },
          };

          const response = await fetchOrThrow(`api/users/${user.id}`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(updatedUser),
            signal,
          });
          dispatch(sessionActions.updateUser(await response.json()));
        }
        setNotificationToken(null);
      }
    },
    [user, notificationToken, setNotificationToken, dispatch],
  );

  return null;
};

export default NativeInterface;
