import { useEffect, useRef } from 'react';
import { map } from './MapView';
import { isSheetInteracting, subscribeSheetInteracting } from '../../common/util/viewportStage';
import {
  distanceMeters,
  easeOutCubic,
  interpolatePosition,
  shortestAngleDelta,
  stepAngularSpring,
} from './mapUtil';

const JUMP_LIMIT_METERS = 500;
const GAP_LIMIT_MS = 60000;
const MIN_FRAME_MS = 40;
const LIVE_MS_PER_METER = 25;
const LIVE_MIN_MS = 350;
const LIVE_MAX_MS = 1200;
const FIT_EPSILON_METERS = 0.5;
const PIVOT_SNAP_DEG = 1.5;
const LIVE_OMEGA = 10;
const FRAME_FALLBACK_SEC = 1 / 60;

// Replay scales with speed: 1x is buttery, 8x still tracks sharp corners.
const angularOmega = (mode, durationMs) =>
  mode === 'replay'
    ? Math.min(28, Math.max(LIVE_OMEGA, 4500 / Math.max(1, durationMs || MIN_FRAME_MS)))
    : LIVE_OMEGA;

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
    displayCourse: null,
    angularVelocity: 0,
    lastFrame: 0,
    resumeStep: null,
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
      s.resumeStep = null;
    };

    stopFrame();
    if (!mode) return;
    if (!target) {
      s.feature = null;
      s.sequenceKey = undefined;
      s.dynamic = null;
      s.displayCourse = null;
      s.angularVelocity = 0;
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
    const hardSnap =
      !previous ||
      !sameDevice ||
      reducedMotion() ||
      document.hidden ||
      travelled > JUMP_LIMIT_METERS ||
      gapMs > GAP_LIMIT_MS ||
      (mode === 'replay' && (paused || isScrubbing || !sequential));

    s.feature = target;
    s.sequenceKey = sequenceKey;

    // Seed heading from the fix, else keep what we're already showing, else the
    // layer's own rotation so a course-less device never spins through north.
    const rotationFallback = target.properties.rotation;
    const seedCourse = Number.isFinite(next.course)
      ? next.course
      : Number.isFinite(s.displayCourse)
        ? s.displayCourse
        : Number.isFinite(rotationFallback)
          ? rotationFallback
          : 0;

    if (hardSnap) {
      s.displayCourse = seedCourse;
      s.angularVelocity = 0;
      s.dynamic = { latitude: next.latitude, longitude: next.longitude, course: seedCourse };
      setFrame(target, s.dynamic);
      return;
    }
    if (!Number.isFinite(s.displayCourse)) s.displayCourse = seedCourse;

    const frameDelta = (now) => {
      const dt = s.lastFrame ? (now - s.lastFrame) / 1000 : FRAME_FALLBACK_SEC;
      s.lastFrame = now;
      return dt;
    };

    // Sub-0.5m fix (parking-lot pivot, heading-only update): hold position and
    // let the spring swing the nose round instead of teleporting the heading.
    if (travelled < FIT_EPSILON_METERS) {
      const delta = Math.abs(shortestAngleDelta(s.displayCourse, seedCourse));
      if (delta <= PIVOT_SNAP_DEG) {
        s.displayCourse = seedCourse;
        s.angularVelocity = 0;
        s.dynamic = { latitude: next.latitude, longitude: next.longitude, course: seedCourse };
        setFrame(target, s.dynamic);
        return;
      }
      const omega = angularOmega(mode, durationMs);
      const { latitude, longitude } = next;
      s.lastFrame = 0;
      const step = (now) => {
        if (mode === 'live' && isSheetInteracting()) {
          s.frame = 0;
          s.lastFrame = 0;
          s.resumeStep = step;
          return;
        }
        const spring = stepAngularSpring(
          s.displayCourse,
          s.angularVelocity,
          seedCourse,
          frameDelta(now),
          omega,
        );
        s.displayCourse = spring.settled ? seedCourse : spring.angle;
        s.angularVelocity = spring.settled ? 0 : spring.velocity;
        s.dynamic = { latitude, longitude, course: s.displayCourse };
        setFrame(target, s.dynamic);
        s.frame = spring.settled ? 0 : requestAnimationFrame(step);
      };
      if (mode === 'live' && isSheetInteracting()) {
        s.resumeStep = step;
      } else {
        s.frame = requestAnimationFrame(step);
      }
      return;
    }

    const from = previous;
    const duration =
      mode === 'live'
        ? Math.min(LIVE_MAX_MS, Math.max(LIVE_MIN_MS, travelled * LIVE_MS_PER_METER))
        : Math.max(MIN_FRAME_MS, durationMs || MIN_FRAME_MS);
    const omega = angularOmega(mode, duration);
    s.t0 = performance.now();
    s.duration = duration;
    s.lastFrame = 0;

    const step = (now) => {
      if (mode === 'live' && isSheetInteracting()) {
        s.frame = 0;
        s.lastFrame = 0;
        s.resumeStep = step;
        return;
      }
      const t = s.duration > 0 ? Math.min(1, (now - s.t0) / s.duration) : 1;
      const position = interpolatePosition(from, next, mode === 'live' ? easeOutCubic(t) : t);
      // Heading springs independently of the position lerp, so a sharp corner
      // eases round instead of snapping with the linear progress.
      const spring = stepAngularSpring(
        s.displayCourse,
        s.angularVelocity,
        position.course,
        frameDelta(now),
        omega,
      );
      s.displayCourse = spring.angle;
      s.angularVelocity = spring.velocity;
      s.dynamic = {
        latitude: position.latitude,
        longitude: position.longitude,
        course: spring.angle,
      };
      setFrame(target, s.dynamic);
      s.frame = t < 1 || !spring.settled ? requestAnimationFrame(step) : 0;
    };
    if (mode === 'live' && isSheetInteracting()) {
      s.resumeStep = step;
    } else {
      s.frame = requestAnimationFrame(step);
    }
  }, [mode, sequenceKey, paused, isScrubbing, durationMs, sourceIdRef]);

  useEffect(() => {
    const s = stateRef.current;
    const unsubscribe = subscribeSheetInteracting((interacting) => {
      if (!interacting) {
        if (s.resumeStep && !s.frame) {
          const fn = s.resumeStep;
          s.resumeStep = null;
          s.frame = requestAnimationFrame(fn);
        }
      }
    });
    return () => {
      unsubscribe();
      if (s.frame) cancelAnimationFrame(s.frame);
      s.frame = 0;
      s.resumeStep = null;
    };
  }, []);
};

export default useSmoothMarker;
