import { useCallback, useEffect, useState } from 'react';
import { nativeEnvironment } from '../components/NativeInterface';

const HIGH_ACCURACY_OPTIONS = {
  enableHighAccuracy: true,
  maximumAge: 10000,
  timeout: 10000,
};

const COARSE_OPTIONS = {
  enableHighAccuracy: false,
  maximumAge: 60000,
  timeout: 15000,
};

const store = {
  coords: null,
  heading: null,
  status: 'idle', // 'idle' | 'locating' | 'active' | 'denied' | 'insecure' | 'unavailable'
  error: null,
};

let watchId = null;
let watchGen = 0;
let permissionChecked = false;
let compassListening = false;
let hasAbsoluteCompass = false;
let iosGestureArmed = false;
let lastCompassAt = 0;
let lastPublishedHeading = null;
let smoothedHeading = null;
let lastCompassEmitAt = 0;
const listeners = new Set();
const pendingResolvers = [];

const normalizeDeg = (deg) => ((deg % 360) + 360) % 360;

const shortestAngleDelta = (from, to) => ((to - from + 540) % 360) - 180;

const getScreenOrientationAngle = () => {
  if (typeof window === 'undefined') return 0;
  if (typeof window.screen?.orientation?.angle === 'number') {
    return window.screen.orientation.angle;
  }
  if (typeof window.orientation === 'number') {
    return window.orientation;
  }
  return 0;
};

const emitHeading = (rawDeg, isCompass) => {
  if (!Number.isFinite(rawDeg)) return;
  const target = normalizeDeg(rawDeg);
  const now = Date.now();
  if (isCompass) {
    lastCompassAt = now;
  } else if (now - lastCompassAt < 5000) {
    // Prefer live compass over GPS course when compass is actively reporting.
    return;
  }

  if (smoothedHeading === null) {
    smoothedHeading = target;
  } else {
    smoothedHeading = normalizeDeg(
      smoothedHeading + shortestAngleDelta(smoothedHeading, target) * 0.24,
    );
  }

  const shouldPublish =
    lastPublishedHeading === null ||
    (now - lastCompassEmitAt >= 33 &&
      Math.abs(shortestAngleDelta(lastPublishedHeading, smoothedHeading)) >= 1.5);

  if (shouldPublish) {
    lastCompassEmitAt = now;
    lastPublishedHeading = smoothedHeading;
    store.heading = Math.round(smoothedHeading * 10) / 10;
    notify();
  }
};

const handleAbsoluteOrientation = (event) => {
  if (typeof event.alpha === 'number' && Number.isFinite(event.alpha)) {
    hasAbsoluteCompass = true;
    const heading = 360 - event.alpha + getScreenOrientationAngle();
    emitHeading(heading, true);
  }
};

const handleDeviceOrientation = (event) => {
  if (
    typeof event.webkitCompassHeading === 'number' &&
    Number.isFinite(event.webkitCompassHeading)
  ) {
    hasAbsoluteCompass = true;
    emitHeading(event.webkitCompassHeading, true);
    return;
  }
  if (typeof event.alpha === 'number' && Number.isFinite(event.alpha)) {
    if (event.absolute === true) {
      hasAbsoluteCompass = true;
      emitHeading(360 - event.alpha + getScreenOrientationAngle(), true);
    } else if (!hasAbsoluteCompass) {
      emitHeading(360 - event.alpha + getScreenOrientationAngle(), true);
    }
  }
};

const attachCompassListeners = () => {
  if (compassListening || typeof window === 'undefined') return;
  compassListening = true;
  window.addEventListener('deviceorientationabsolute', handleAbsoluteOrientation, true);
  window.addEventListener('deviceorientation', handleDeviceOrientation, true);
};

const disarmIosGesture = () => {
  if (!iosGestureArmed || typeof window === 'undefined') return;
  iosGestureArmed = false;
  window.removeEventListener('touchend', requestCompassPermission, true);
  window.removeEventListener('click', requestCompassPermission, true);
};

const requestCompassPermission = () => {
  if (typeof window === 'undefined' || !('DeviceOrientationEvent' in window)) return;
  disarmIosGesture();
  if (typeof window.DeviceOrientationEvent.requestPermission === 'function') {
    window.DeviceOrientationEvent.requestPermission()
      .then((res) => {
        if (res === 'granted') {
          attachCompassListeners();
        }
      })
      .catch(() => {});
  } else {
    attachCompassListeners();
  }
};

const startCompass = () => {
  if (compassListening || typeof window === 'undefined') return;
  if (!('DeviceOrientationEvent' in window)) return;
  if (typeof window.DeviceOrientationEvent.requestPermission === 'function') {
    // Attach immediately in case permission was already granted in this session,
    // and arm a one-shot gesture hook so the first tap requests iOS compass access.
    attachCompassListeners();
    if (!iosGestureArmed) {
      iosGestureArmed = true;
      window.addEventListener('touchend', requestCompassPermission, { capture: true, once: true });
      window.addEventListener('click', requestCompassPermission, { capture: true, once: true });
    }
    return;
  }
  attachCompassListeners();
};

const stopCompass = () => {
  disarmIosGesture();
  if (!compassListening || typeof window === 'undefined') return;
  compassListening = false;
  window.removeEventListener('deviceorientationabsolute', handleAbsoluteOrientation, true);
  window.removeEventListener('deviceorientation', handleDeviceOrientation, true);
};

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

const clearActiveWatch = () => {
  watchGen += 1;
  if (watchId !== null && typeof navigator !== 'undefined' && navigator.geolocation) {
    navigator.geolocation.clearWatch(watchId);
  }
  watchId = null;
};

const failWith = (status, message) => {
  store.status = status;
  store.error = message;
  notify();
  flushPending(new Error(message));
};

const startWatching = (useCoarse = false) => {
  if (typeof window !== 'undefined' && window.isSecureContext === false) {
    clearActiveWatch();
    failWith('insecure', 'My Location requires HTTPS — switch this app to an https:// URL');
    return;
  }

  if (typeof navigator === 'undefined' || !navigator.geolocation) {
    clearActiveWatch();
    failWith('unavailable', 'Location is not supported by this browser');
    return;
  }

  if (watchId !== null && store.status === 'locating') {
    if (store.coords) {
      flushPending(null, store.coords);
    }
    return;
  }

  clearActiveWatch();
  const gen = watchGen;

  if (!store.coords) {
    store.status = 'locating';
    store.error = null;
    notify();
  }

  const options = useCoarse ? COARSE_OPTIONS : HIGH_ACCURACY_OPTIONS;
  const id = navigator.geolocation.watchPosition(
    (pos) => {
      if (gen !== watchGen) return;
      store.coords = {
        latitude: pos.coords.latitude,
        longitude: pos.coords.longitude,
        accuracy: pos.coords.accuracy,
      };
      if (
        typeof pos.coords.heading === 'number' &&
        Number.isFinite(pos.coords.heading) &&
        (pos.coords.speed == null || pos.coords.speed > 0.8)
      ) {
        emitHeading(pos.coords.heading, false);
      }
      startCompass();
      store.status = 'active';
      store.error = null;
      notify();
      flushPending(null, store.coords);
    },
    (err) => {
      if (gen !== watchGen) return;
      if (err?.code === 1) {
        clearActiveWatch();
        if (/secure origin/i.test(err?.message || '')) {
          failWith('insecure', 'My Location requires HTTPS — switch this app to an https:// URL');
        } else if (nativeEnvironment) {
          failWith(
            'denied',
            'Location was blocked by the Traccar Manager app — open the HTTPS web app in your browser or check app location settings',
          );
        } else {
          failWith(
            'denied',
            'Location permission denied — allow location in browser site settings',
          );
        }
        return;
      }

      if (!useCoarse) {
        clearActiveWatch();
        startWatching(true);
        return;
      }

      clearActiveWatch();
      failWith('unavailable', 'Could not lock onto your GPS — try again near a window or outdoors');
    },
    options,
  );

  if (gen === watchGen) {
    watchId = id;
  } else {
    navigator.geolocation.clearWatch(id);
  }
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

    if (
      !permissionChecked &&
      typeof navigator !== 'undefined' &&
      navigator.geolocation &&
      (typeof window === 'undefined' || window.isSecureContext !== false)
    ) {
      permissionChecked = true;
      navigator.permissions
        ?.query({ name: 'geolocation' })
        .then((result) => {
          if (result?.state === 'granted' && watchId === null) {
            startWatching(false);
          }
        })
        .catch(() => {});
    }

    return () => {
      listeners.delete(setState);
      if (listeners.size === 0 && pendingResolvers.length === 0) {
        clearActiveWatch();
        stopCompass();
      }
    };
  }, []);

  const requestLocation = useCallback(
    () =>
      new Promise((resolve, reject) => {
        requestCompassPermission();
        if (store.coords && store.status === 'active') {
          resolve(store.coords);
          return;
        }
        pendingResolvers.push({ resolve, reject });
        if (watchId === null || store.status !== 'locating') {
          startWatching(false);
        }
      }),
    [],
  );

  return {
    ...state,
    requestLocation,
  };
};

export default useUserLocation;
