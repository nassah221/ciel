import fetchOrThrow from './fetchOrThrow';
import { geofencesActions } from '../../store';
import {
  DEFAULT_PARK_WATCH_RADIUS_M,
  PARK_WATCH_KIND,
  formatCircleArea,
  isParkWatch,
} from './geofenceMath';

export * from './geofenceMath';

export const ensureGeofenceExitRuleLinked = async (deviceId) => {
  if (deviceId == null) return;
  const [allRes, devRes] = await Promise.all([
    fetchOrThrow('/api/notifications'),
    fetch(`/api/notifications?deviceId=${deviceId}`, {
      headers: { Accept: 'application/json' },
    }).catch(() => null),
  ]);
  const allList = await allRes.json();
  const list = Array.isArray(allList) ? allList : [];
  let rule = list.find((n) => n.type === 'geofenceExit');
  if (!rule) {
    const createRes = await fetchOrThrow('/api/notifications', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        type: 'geofenceExit',
        always: false,
        notificators: 'web,traccar',
        attributes: { uiKey: 'geofenceExit' },
      }),
    });
    rule = await createRes.json();
  }
  const devList = devRes?.ok ? await devRes.json() : [];
  const linked =
    rule.always ||
    (Array.isArray(devList) && devList.some((n) => Number(n.id) === Number(rule.id)));
  if (!linked && rule?.id != null) {
    await fetch('/api/permissions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        deviceId: Number(deviceId),
        notificationId: Number(rule.id),
      }),
    });
  }
};

export const armParkWatch = async ({
  deviceId,
  latitude,
  longitude,
  radius = DEFAULT_PARK_WATCH_RADIUS_M,
  existingGeofences = {},
  dispatch,
}) => {
  const stale = Object.values(existingGeofences).filter(
    (g) =>
      isParkWatch(g) &&
      (Number(g.attributes?.deviceId) === Number(deviceId) || g.attributes?.deviceId == null),
  );
  await Promise.all(
    stale.map(async (old) => {
      await fetch(`/api/geofences/${old.id}`, { method: 'DELETE' }).catch(() => {});
      dispatch?.(geofencesActions.remove(old.id));
    }),
  );

  const response = await fetchOrThrow('/api/geofences', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name: 'Park Watch',
      area: formatCircleArea(latitude, longitude, radius),
      attributes: {
        kind: PARK_WATCH_KIND,
        deviceId: Number(deviceId),
        armedAt: new Date().toISOString(),
      },
    }),
  });
  const created = await response.json();
  await fetchOrThrow('/api/permissions', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      deviceId: Number(deviceId),
      geofenceId: Number(created.id),
    }),
  });
  ensureGeofenceExitRuleLinked(deviceId).catch(() => {});
  dispatch?.(geofencesActions.update([created]));
  return created;
};

export const disarmParkWatch = async ({ geofenceId, dispatch }) => {
  if (geofenceId == null) return;
  await fetchOrThrow(`/api/geofences/${geofenceId}`, { method: 'DELETE' });
  dispatch?.(geofencesActions.remove(geofenceId));
};
