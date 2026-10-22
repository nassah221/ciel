import { useCallback, useEffect, useRef } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { useNavigate } from 'react-router-dom';
import dayjs from 'dayjs';
import { devicesActions, messagesActions, sessionActions } from './store';
import { useCatchCallback, useAsyncTask } from './reactHelper';
import { eventsActions } from './store/events';
import useFeatures from './common/util/useFeatures';
import {
  handleNativeNotificationListeners,
  nativePostMessage,
  playNotificationChime,
  triggerOsNotification,
} from './common/components/NativeInterface';
import fetchOrThrow from './common/util/fetchOrThrow';
import {
  attachCommandPositionConfirmation,
  attachCommandReply,
} from './common/util/commandAuditLog';

const logoutCode = 4000;

// Strips notification emoji/pictographs so card subtitles stay plain text.
const stripEmoji = (text) =>
  String(text || '')
    .replace(/(?:[\u{1F000}-\u{1FAFF}\u{2190}-\u{27BF}\u{2B00}-\u{2BFF}]|\u{FE0F}|\u{200D})/gu, '')
    .replace(/\s{2,}/g, ' ')
    .trim();

const ALARM_BADGES = {
  powerCut: 'Battery Unplugged',
  vibration: 'Shock Alarm',
  shock: 'Shock Alarm',
  lowBattery: 'Backup Battery Low',
  lowPower: 'Car Battery Weak',
};

const alarmEventType = (alarm) => {
  switch (alarm) {
    case 'powerCut':
      return 'powerCut';
    case 'vibration':
    case 'shock':
      return 'vibration';
    case 'lowBattery':
      return 'lowBattery';
    case 'lowPower':
      return 'lowPower';
    default:
      return alarm || 'alarm';
  }
};

const commandEvent = (resText) => {
  const text = String(resText || '');
  if (text.includes('FUEL CUT')) return { badge: 'Fuel Relay', eventType: 'fuelCut' };
  if (text.includes('S20,OK')) return { badge: 'Fuel Relay', eventType: 'fuelRestore' };
  if (text.includes('SET OK')) return { badge: 'Setting Saved', eventType: 'commandResult' };
  if (text.includes('SYSTEM RESET OK')) {
    return { badge: 'Tracker Rebooted', eventType: 'commandResult' };
  }
  return { badge: 'Command Reply', eventType: 'commandResult' };
};

const SocketController = () => {
  const dispatch = useDispatch();
  const navigate = useNavigate();

  const authenticated = useSelector((state) => Boolean(state.session.user));
  const includeLogs = useSelector((state) => state.session.includeLogs);
  const devices = useSelector((state) => state.devices.items);
  const positions = useSelector((state) => state.session.positions);

  const socketRef = useRef();
  const reconnectTimeoutRef = useRef();
  const seenEventIdsRef = useRef(new Set());

  const clearReconnectTimeout = useCallback(() => {
    if (reconnectTimeoutRef.current) {
      clearTimeout(reconnectTimeoutRef.current);
      reconnectTimeoutRef.current = null;
    }
  }, []);

  const features = useFeatures();

  const handleEvents = useCallback(
    (events) => {
      if (!features.disableEvents) {
        dispatch(eventsActions.add(events));
      }
      events.forEach((event) => {
        if (event.id != null) {
          if (seenEventIdsRef.current.has(event.id)) {
            return;
          }
          seenEventIdsRef.current.add(event.id);
        }

        if (event.type === 'commandResult') {
          attachCommandReply({
            deviceId: event.deviceId,
            resultText: event.attributes?.result || 'OK',
            eventTime: event.eventTime,
          });

          const resText = String(event.attributes?.result || '');
          const msgText = String(event.attributes?.message || '');
          const isConfigReadback =
            resText.includes('ID:') ||
            resText.includes('MODE:') ||
            msgText.includes('ID:') ||
            msgText.includes('MODE:') ||
            msgText.includes('Config Readback') ||
            msgText.includes('Settings Synced');
          if (isConfigReadback) {
            // RCONF readbacks are silent background verifications unless the user
            // pressed Sync themselves.
            if (window.__sinotrackManualSyncPending) {
              window.__sinotrackManualSyncPending = false;
              dispatch(
                messagesActions.push({ message: 'Tracker settings synced', severity: 'success' }),
              );
            }
            return;
          }
        }

        const isVehicleEvent =
          ['ignitionOn', 'ignitionOff', 'deviceOverspeed', 'alarm'].includes(event.type) ||
          (event.type === 'commandResult' && Boolean(event.attributes?.message));
        if (!isVehicleEvent) {
          return;
        }

        const deviceName = devices[event.deviceId]?.name || 'Vehicle';
        const rawMessage = stripEmoji(event.attributes?.message);
        const position = positions[event.deviceId];
        const location =
          position?.address ||
          position?.attributes?.address ||
          (position?.latitude != null
            ? `${Number(position.latitude).toFixed(4)}, ${Number(position.longitude).toFixed(4)}`
            : '');
        let badge;
        let severity;
        let eventType;
        let baseSubtitle;

        switch (event.type) {
          case 'ignitionOn':
            badge = 'Engine Started';
            severity = 'success';
            eventType = 'ignitionOn';
            baseSubtitle = 'Engine started';
            break;
          case 'ignitionOff':
            badge = 'Vehicle Parked';
            severity = 'info';
            eventType = 'ignitionOff';
            baseSubtitle = 'Engine switched off';
            break;
          case 'deviceOverspeed':
            badge = 'Speed Limit';
            severity = 'warning';
            eventType = 'deviceOverspeed';
            baseSubtitle = 'Speed limit exceeded';
            break;
          case 'alarm': {
            const alarmKey = event.attributes?.alarm;
            badge = ALARM_BADGES[alarmKey] || 'Security Alert';
            severity = 'error';
            eventType = alarmEventType(alarmKey);
            baseSubtitle = badge;
            break;
          }
          default: {
            const command = commandEvent(event.attributes?.result);
            badge = command.badge;
            severity = 'info';
            eventType = command.eventType;
            baseSubtitle = 'Tracker reply received';
            break;
          }
        }

        const subtitle = rawMessage || [location, baseSubtitle].filter(Boolean).join(' · ');

        // Foreground chime (audible + vibration) for every vehicle alert; RCONF
        // config readbacks returned earlier and stay silent.
        playNotificationChime();

        dispatch(
          messagesActions.push({
            variant: 'event',
            title: deviceName,
            badge,
            subtitle,
            time: dayjs(event.eventTime).format('h:mm A'),
            message: `${deviceName} · ${badge} — ${subtitle}`,
            severity,
            eventType,
            duration: 5000,
          }),
        );
        triggerOsNotification(
          `${deviceName} · ${badge}`,
          subtitle,
          `traccar-evt-${event.id || Date.now()}`,
        );
      });
    },
    [features, dispatch, devices, positions],
  );

  const handleEventsRef = useRef(handleEvents);
  handleEventsRef.current = handleEvents;

  const includeLogsRef = useRef(includeLogs);
  includeLogsRef.current = includeLogs;

  const connectSocketRef = useRef();

  const connectSocket = useCallback(() => {
    clearReconnectTimeout();
    if (socketRef.current && socketRef.current.readyState !== WebSocket.CLOSED) {
      socketRef.current.close();
    }
    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const socket = new WebSocket(`${protocol}//${window.location.host}/api/socket`);
    socketRef.current = socket;

    socket.onopen = () => {
      dispatch(sessionActions.updateSocket(true));
      socket.send(JSON.stringify({ logs: includeLogsRef.current }));
    };

    socket.onclose = async (event) => {
      dispatch(sessionActions.updateSocket(false));
      if (event.code === logoutCode) return;
      try {
        const devicesResponse = await fetch('/api/devices');
        if (socketRef.current !== socket) return;
        if (devicesResponse.ok) {
          dispatch(devicesActions.update(await devicesResponse.json()));
        }
        const positionsResponse = await fetch('/api/positions');
        if (socketRef.current !== socket) return;
        if (positionsResponse.ok) {
          dispatch(sessionActions.updatePositions(await positionsResponse.json()));
        }
        if (devicesResponse.status === 401 || positionsResponse.status === 401) {
          navigate('/login');
        }
      } catch {
        // ignore errors
      }
      if (socketRef.current !== socket) return;
      clearReconnectTimeout();
      reconnectTimeoutRef.current = setTimeout(() => {
        reconnectTimeoutRef.current = null;
        connectSocketRef.current?.();
      }, 60000);
    };

    socket.onmessage = (event) => {
      const data = JSON.parse(event.data);
      if (data.devices) {
        dispatch(devicesActions.update(data.devices));
      }
      if (data.positions) {
        dispatch(sessionActions.updatePositions(data.positions));
        attachCommandPositionConfirmation(data.positions);
      }
      if (data.events) {
        handleEventsRef.current(data.events);
      }
      if (data.logs) {
        dispatch(sessionActions.updateLogs(data.logs));
      }
    };
  }, [clearReconnectTimeout, dispatch, navigate]);

  connectSocketRef.current = connectSocket;

  useEffect(() => {
    if (socketRef.current?.readyState === WebSocket.OPEN) {
      socketRef.current.send(JSON.stringify({ logs: includeLogs }));
    }
  }, [includeLogs]);

  useAsyncTask(
    async ({ signal }) => {
      if (authenticated) {
        const response = await fetchOrThrow('/api/devices', { signal });
        dispatch(devicesActions.refresh(await response.json()));
        nativePostMessage('authenticated');
        connectSocket();
        return () => {
          clearReconnectTimeout();
          socketRef.current?.close(logoutCode);
        };
      }
      return null;
    },
    [authenticated, dispatch, clearReconnectTimeout, connectSocket],
  );

  const handleNativeNotification = useCatchCallback(
    async (message) => {
      const eventId = message.data.eventId;
      if (eventId) {
        const response = await fetch(`/api/events/${eventId}`);
        if (response.ok) {
          const event = await response.json();
          const eventWithMessage = {
            ...event,
            attributes: { ...event.attributes, message: message.notification.body },
          };
          handleEvents([eventWithMessage]);
        }
      }
    },
    [handleEvents],
  );

  useEffect(() => {
    handleNativeNotificationListeners.add(handleNativeNotification);
    return () => handleNativeNotificationListeners.delete(handleNativeNotification);
  }, [handleNativeNotification]);

  useEffect(() => {
    if (!authenticated) return;
    const reconnectIfNeeded = () => {
      const socket = socketRef.current;
      if (!socket || socket.readyState === WebSocket.CLOSED) {
        connectSocket();
      } else if (socket.readyState === WebSocket.OPEN) {
        try {
          socket.send('{}');
        } catch {
          // test connection
        }
      }
    };
    const onVisibility = () => {
      if (!document.hidden) {
        reconnectIfNeeded();
      }
    };
    window.addEventListener('online', reconnectIfNeeded);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('online', reconnectIfNeeded);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [authenticated, connectSocket]);

  return null;
};

export default SocketController;
