import { useEffect, useState } from 'react';
import dayjs from 'dayjs';
import { useDispatch, useSelector } from 'react-redux';
import { useAsyncTask } from '../../reactHelper';
import { sessionActions } from '../../store';
import fetchOrThrow from '../util/fetchOrThrow';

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
    };

    if ('serviceWorker' in navigator) {
      const reg = await navigator.serviceWorker.getRegistration();
      if (reg && typeof reg.showNotification === 'function') {
        await reg.showNotification(title, options);
        return true;
      }
    }
    // eslint-disable-next-line no-new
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
      const response = await fetch('/api/session/token', {
        method: 'POST',
        body: new URLSearchParams(`expiration=${expiration}`),
      });
      if (response.ok) {
        token = await response.text();
      }
    } catch {
      token = '';
    }
    nativePostMessage(`login|${token}`);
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
    const updatedUser = {
      ...user,
      attributes: {
        ...user.attributes,
        notificationTokens: [...existingTokens.slice(-2), token].join(','),
      },
    };
    const response = await fetchOrThrow(`/api/users/${user.id}`, {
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

        const tokens =
          user.attributes?.notificationTokens
            ?.split(',')
            .map((t) => t.trim())
            .filter(Boolean) || [];
        if (!tokens.includes(notificationToken)) {
          const updatedUser = {
            ...user,
            attributes: {
              ...user.attributes,
              notificationTokens: [...tokens.slice(-2), notificationToken].join(','),
            },
          };

          const response = await fetchOrThrow(`/api/users/${user.id}`, {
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
