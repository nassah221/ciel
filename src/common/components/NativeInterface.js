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

// Capture early window.updateNotificationToken(token) calls fired by the native mobile
// wrapper before <ServerProvider> / <NativeInterface /> has finished mounting!
let pendingNativeToken = null;
const updateNotificationTokenListeners = new Set();
window.updateNotificationToken = (token) => {
  if (token) {
    pendingNativeToken = token;
    try {
      window.localStorage.setItem('notificationToken', token);
    } catch {
      // ignore storage errors
    }
  }
  updateNotificationTokenListeners.forEach((listener) => listener(token));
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
      if (token) setNotificationToken(token);
    };
    updateNotificationTokenListeners.add(listener);
    if (pendingNativeToken) {
      setNotificationToken(pendingNativeToken);
    }
    return () => updateNotificationTokenListeners.delete(listener);
  }, []);

  // If running in the native mobile app and the user's server profile has no notificationTokens
  // (e.g. after Firebase token rotation or NotRegistered pruning), trigger login|token handshake once
  // so the native wrapper immediately calls window.updateNotificationToken(freshToken).
  useEffect(() => {
    if (!user || !nativeEnvironment) return;
    const serverTokens = user.attributes?.notificationTokens;
    const localToken = pendingNativeToken || window.localStorage.getItem('notificationToken');
    if (!serverTokens && localToken) {
      setNotificationToken(localToken);
    }
    if (!sessionStorage.getItem('traccar_native_push_handshake_v1')) {
      sessionStorage.setItem('traccar_native_push_handshake_v1', '1');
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
