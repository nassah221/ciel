import { useCallback, useEffect, useState } from 'react';

const GEO_OPTIONS = {
  enableHighAccuracy: true,
  maximumAge: 10000,
  timeout: 10000,
};

const store = {
  coords: null,
  status: 'idle', // 'idle' | 'locating' | 'active' | 'denied' | 'unavailable'
  error: null,
};

let watchId = null;
let permissionChecked = false;
const listeners = new Set();
const pendingResolvers = [];

const notify = () => {
  const snapshot = { ...store };
  listeners.forEach((listener) => listener(snapshot));
};

const flushPending = (err, coords) => {
  while (pendingResolvers.length > 0) {
    const { resolve, reject } = pendingResolvers.shift();
    if (err) reject(err);
    else resolve(coords);
  }
};

const startWatching = () => {
  if (typeof navigator === 'undefined' || !navigator.geolocation) {
    store.status = 'unavailable';
    store.error = 'Location is not supported by this browser';
    notify();
    const err = new Error(store.error);
    flushPending(err);
    return;
  }

  if (watchId !== null) {
    if (store.coords) {
      flushPending(null, store.coords);
    }
    return;
  }

  if (!store.coords) {
    store.status = 'locating';
    store.error = null;
    notify();
  }

  watchId = navigator.geolocation.watchPosition(
    (pos) => {
      store.coords = {
        latitude: pos.coords.latitude,
        longitude: pos.coords.longitude,
        accuracy: pos.coords.accuracy,
      };
      store.status = 'active';
      store.error = null;
      notify();
      flushPending(null, store.coords);
    },
    (err) => {
      if (err?.code === 1) {
        store.status = 'denied';
        store.error = 'Location permission denied';
      } else {
        store.status = 'unavailable';
        store.error = 'Could not get your location';
      }
      if (watchId !== null && err?.code === 1) {
        navigator.geolocation.clearWatch(watchId);
        watchId = null;
      }
      notify();
      flushPending(new Error(store.error));
    },
    GEO_OPTIONS,
  );
};

/**
 * Shared browser geolocation state across the map dot, FABs, and StatusCard distance.
 * Silently resumes if permission was already granted; otherwise prompts only on tap.
 */
const useUserLocation = () => {
  const [state, setState] = useState(() => ({ ...store }));

  useEffect(() => {
    listeners.add(setState);
    setState({ ...store });

    if (!permissionChecked && typeof navigator !== 'undefined' && navigator.geolocation) {
      permissionChecked = true;
      navigator.permissions
        ?.query({ name: 'geolocation' })
        .then((result) => {
          if (result?.state === 'granted' && watchId === null) {
            startWatching();
          }
        })
        .catch(() => {});
    }

    return () => {
      listeners.delete(setState);
    };
  }, []);

  const requestLocation = useCallback(
    () =>
      new Promise((resolve, reject) => {
        if (store.coords && store.status === 'active') {
          resolve(store.coords);
          return;
        }
        pendingResolvers.push({ resolve, reject });
        if (watchId !== null && store.status === 'denied') {
          navigator.geolocation.clearWatch(watchId);
          watchId = null;
        }
        startWatching();
      }),
    [],
  );

  return {
    ...state,
    requestLocation,
  };
};

export default useUserLocation;
