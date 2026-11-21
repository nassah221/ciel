import { useEffect, useRef } from 'react';
import { map } from './MapView';
import { distanceMeters, easeOutCubic, interpolatePosition } from './mapUtil';

const JUMP_LIMIT_METERS = 500;
const GAP_LIMIT_MS = 60000;
const MIN_FRAME_MS = 40;
const LIVE_MS_PER_METER = 25;
const LIVE_MIN_MS = 350;
const LIVE_MAX_MS = 1200;
const FIT_EPSILON_METERS = 0.5;

const reducedMotion = () =>
  typeof window !== 'undefined' &&
  typeof window.matchMedia === 'function' &&
  window.matchMedia('(prefers-reduced-motion: reduce)').matches;

const readState = (feature) => {
  const [longitude, latitude] = feature.geometry.coordinates;
  const rawCourse = feature.properties.course;
  return {
    latitude,
    longitude,
    course: typeof rawCourse === 'number' && Number.isFinite(rawCourse) ? rawCourse : undefined,
  };
};

// Traccar serves `fixTime` as an ISO string, not a number.
const fixTimeMs = (feature) => {
  const value = feature?.properties?.fixTime;
  const millis = typeof value === 'number' ? value : new Date(value).getTime();
  return Number.isFinite(millis) ? millis : undefined;
};

const useSmoothMarker = ({
  sourceIdRef,
  targetFeature,
  mode,
  sequenceKey,
  durationMs,
  paused,
  isScrubbing,
}) => {
  const targetRef = useRef(targetFeature);
  targetRef.current = targetFeature;

  const stateRef = useRef({
    feature: null,
    sequenceKey: undefined,
    dynamic: null,
    t0: 0,
    duration: 0,
    frame: 0,
  });

  // Passive effect on purpose: useMapLayer registers its source/layer effect first
  // in this component, so by the time this runs the GeoJSON source exists.
  useEffect(() => {
    const s = stateRef.current;
    const target = targetRef.current;

    const setFrame = (feature, state) => {
      const id = sourceIdRef.current;
      const source = id ? map.getSource(id) : null;
      if (!source) return; // style reloading / source re-added — next tick re-seeds
      source.setData({
        type: 'FeatureCollection',
        features: [
          {
            ...feature,
            geometry: { type: 'Point', coordinates: [state.longitude, state.latitude] },
            properties: {
              ...feature.properties,
              rotation: state.course ?? feature.properties.rotation,
            },
          },
        ],
      });
    };
    const stopFrame = () => {
      if (s.frame) {
        cancelAnimationFrame(s.frame);
        s.frame = 0;
      }
    };

    stopFrame();
    if (!mode) return;
    if (!target) {
      s.feature = null;
      s.sequenceKey = undefined;
      s.dynamic = null;
      const id = sourceIdRef.current;
      const source = id ? map.getSource(id) : null;
      source?.setData({ type: 'FeatureCollection', features: [] });
      return;
    }

    // Replay speed change mid-segment: same target, so keep the travelled
    // fraction and only retime the remainder. Never restart the segment.
    if (mode === 'replay' && s.frame && sequenceKey === s.sequenceKey && !paused && !isScrubbing) {
      const now = performance.now();
      const progress = Math.min(1, (now - s.t0) / s.duration);
      const nextDuration = Math.max(MIN_FRAME_MS, durationMs || MIN_FRAME_MS);
      s.t0 = now - progress * nextDuration;
      s.duration = nextDuration;
      return;
    }

    const next = readState(target);
    const previous = s.dynamic;
    const prevFixTime = fixTimeMs(s.feature);
    const nextFixTime = fixTimeMs(target);
    const gapMs =
      prevFixTime !== undefined && nextFixTime !== undefined
        ? Math.abs(nextFixTime - prevFixTime)
        : 0;
    const travelled = previous
      ? distanceMeters(previous.latitude, previous.longitude, next.latitude, next.longitude)
      : 0;
    const sameDevice = !s.feature || s.feature.properties.deviceId === target.properties.deviceId;
    const sequential = sequenceKey === s.sequenceKey + 1;
    const snap =
      !previous ||
      !sameDevice ||
      reducedMotion() ||
      document.hidden ||
      travelled > JUMP_LIMIT_METERS ||
      gapMs > GAP_LIMIT_MS ||
      travelled < FIT_EPSILON_METERS ||
      (mode === 'replay' && (paused || isScrubbing || !sequential));

    s.feature = target;
    s.sequenceKey = sequenceKey;

    if (snap) {
      s.dynamic = next;
      setFrame(target, next);
      return;
    }

    const from = previous;
    const duration =
      mode === 'live'
        ? Math.min(LIVE_MAX_MS, Math.max(LIVE_MIN_MS, travelled * LIVE_MS_PER_METER))
        : Math.max(MIN_FRAME_MS, durationMs || MIN_FRAME_MS);
    s.t0 = performance.now();
    s.duration = duration;

    const step = (now) => {
      const t = s.duration > 0 ? Math.min(1, (now - s.t0) / s.duration) : 1;
      const position = interpolatePosition(from, next, mode === 'live' ? easeOutCubic(t) : t);
      s.dynamic = position;
      setFrame(target, position);
      s.frame = t < 1 ? requestAnimationFrame(step) : 0;
    };
    s.frame = requestAnimationFrame(step);
  }, [mode, sequenceKey, paused, isScrubbing, durationMs, sourceIdRef]);

  useEffect(
    () => () => {
      const s = stateRef.current;
      if (s.frame) cancelAnimationFrame(s.frame);
      s.frame = 0;
    },
    [],
  );
};

export default useSmoothMarker;
