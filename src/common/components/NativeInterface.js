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

// A valid FCM registration token is ~142 chars ("<22-char-fid>:APA91b...").
// Reject bare 22-char Firebase Installation IDs (from traccar-manager 6.2.1 bug) so they never pollute notificationTokens.
export const isValidFcmRegistrationToken = (token) =>
  typeof token === 'string' && token.trim().length > 100 && token.includes(':APA91b');

/**
 * Triggers an OS-level notification banner via the active Service Worker (PWA / mobile browser)
 * or the Web Notification API so the user receives both in-app toast + OS notification.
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
  if (isValidFcmRegistrationToken(token)) {
    pendingNativeToken = token.trim();
    try {
      window.localStorage.setItem('notificationToken', pendingNativeToken);
    } catch {
      // ignore storage errors
    }
    updateNotificationTokenListeners.forEach((listener) => listener(pendingNativeToken));
  } else {
    // Purge invalid/truncated 22-char Installation ID from localStorage
    try {
      const existing = window.localStorage.getItem('notificationToken');
      if (existing && !isValidFcmRegistrationToken(existing)) {
        window.localStorage.removeItem('notificationToken');
      }
    } catch {
      // ignore
    }
  }
};

export const handleNativeNotificationListeners = new Set();
window.handleNativeNotification = (message) => {
  handleNativeNotificationListeners.forEach((listener) => listener(message));
};

const NativeInterface = () => {
  const dispatch = useDispatch();

  const user = useSelector((state) => state.session.user);
  const [notificationToken, setNotificationToken] = useState(() => {
    if (isValidFcmRegistrationToken(pendingNativeToken)) return pendingNativeToken;
    try {
      const stored = window.localStorage.getItem('notificationToken');
      if (stored && !isValidFcmRegistrationToken(stored)) {
        window.localStorage.removeItem('notificationToken');
        return null;
      }
      return isValidFcmRegistrationToken(stored) ? stored.trim() : null;
    } catch {
      return null;
    }
  });

  useEffect(() => {
    const listener = (token) => {
      if (isValidFcmRegistrationToken(token)) {
        setNotificationToken(token.trim());
      }
    };
    updateNotificationTokenListeners.add(listener);
    if (isValidFcmRegistrationToken(pendingNativeToken)) {
      setNotificationToken(pendingNativeToken);
    }
    return () => updateNotificationTokenListeners.delete(listener);
  }, []);

  useAsyncTask(
    async ({ signal }) => {
      if (!user) return;

      const rawServerList =
        user.attributes?.notificationTokens
          ?.split(',')
          .map((t) => t.trim())
          .filter(Boolean) || [];
      const validServerTokens = rawServerList.filter(isValidFcmRegistrationToken);
      const hasInvalidOnServer = validServerTokens.length !== rawServerList.length;

      if (isValidFcmRegistrationToken(notificationToken)) {
        pendingNativeToken = null;
        try {
          window.localStorage.setItem('notificationToken', notificationToken);
        } catch {
          // ignore
        }

        if (!validServerTokens.includes(notificationToken) || hasInvalidOnServer) {
          const nextTokens = [
            ...validServerTokens.filter((t) => t !== notificationToken).slice(-2),
            notificationToken,
          ].join(',');
          const updatedUser = {
            ...user,
            attributes: {
              ...user.attributes,
              notificationTokens: nextTokens,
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
      } else if (hasInvalidOnServer) {
        // Automatically purge any invalid 22-char Installation IDs from the user's server profile
        const nextAttributes = { ...user.attributes };
        if (validServerTokens.length > 0) {
          nextAttributes.notificationTokens = validServerTokens.join(',');
        } else {
          delete nextAttributes.notificationTokens;
        }
        const updatedUser = {
          ...user,
          attributes: nextAttributes,
        };
        const response = await fetchOrThrow(`/api/users/${user.id}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(updatedUser),
          signal,
        });
        dispatch(sessionActions.updateUser(await response.json()));
      }
    },
    [user, notificationToken, setNotificationToken, dispatch],
  );

  return null;
};

export default NativeInterface;
