# 012 — Smooth the map vehicle cursor: interpolate replay ticks and live fixes instead of teleporting

- **Status**: Done
- **Commit**: `870a3768`
- **Severity**: MEDIUM (audit §8 — missed opportunity: a state change that teleports where continuous motion is the honest representation)
- **Category**: Missed opportunity / motion continuity (map cursor)
- **Estimated scope**: 1 new file (`src/map/core/useSmoothMarker.js`, ~110 lines) + 5 touched files, ~90 lines changed
- **Depends on**: none (new hook; `MapMarkers`/`MapPositionMarkers` are not touched by plans 001–011)

## Problem

Both map surfaces move the car by replacing the whole GeoJSON feature collection once per GPS tick. MapLibre repaints the symbol at the new point; nothing in between.

### (a) Replay Page: 2 snaps/s at 1×, worse at 8×

`src/other/ReplayPage.jsx:1080-1092` — current:

```js
  useEffect(() => {
    if (playing && positions.length > 0) {
      const interval = Math.max(40, Math.round(BASE_INTERVAL_MS / speed));
      const stepPerTick = Math.max(1, Math.round(speed / 10));
      timerRef.current = setInterval(() => {
        setIndex((prev) => Math.min(prev + stepPerTick, positions.length - 1));
      }, interval);
    } else {
      clearInterval(timerRef.current);
    }

    return () => clearInterval(timerRef.current);
  }, [playing, speed, positions]);
```

with `const BASE_INTERVAL_MS = 500;` (`ReplayPage.jsx:37`) and `const SPEED_CYCLE = [1, 2, 4, 8];` (`ReplayPage.jsx:39`). `stepPerTick` is `1` for every value in `SPEED_CYCLE`, so the cursor jumps one position every 500 ms at 1×, every 250 ms at 2×, 125 ms at 4×, 62 ms at 8×.

The render path is `src/other/ReplayPage.jsx:1365-1371` — current:

```jsx
        {clampedIndex < positions.length && (
          <MapPositionMarkers
            positions={[positions[clampedIndex]]}
            onMarkerClick={onMarkerClick}
            showStatus
          />
        )}
```

which rebuilds the marker object each tick; `MapMarkers` rebuilds the feature collection (`src/map/MapMarkers.js:139-168`) and `useMapLayer` writes it wholesale:

`src/map/core/useMapLayer.js:56-61` — current:

```js
  useEffect(() => {
    if (data !== undefined) {
      map.getSource(id)?.setData(data ?? emptyFeatureCollection);
    }
    // eslint-disable-next-line @eslint-react/exhaustive-deps
  }, [id, ...dataDeps]);
```

The direction teardrop is part of the same feature (`rotation` comes from `position.course` at `MapPositionMarkers.jsx:90`, consumed by `'icon-rotate': ['get', 'rotation']` at `MapMarkers.js:60`), so the heading also snaps by up to 180° each tick. At 1× the car visibly hops 2× per second; at 8× it strobes. Every GPS point in the replay is a real timestamped sample, so the true path between two ticks is continuous — the missing motion is the bug.

### (b) Main Page: same teleport, plus it is already lagging `easeTo`

`src/main/MainMap.jsx:48-54` — current:

```jsx
        <MapPositionMarkers
          positions={filteredPositions}
          onMarkerClick={onMarkerClick}
          selectedPosition={selectedPosition}
          showStatus
          disabled={rulerActive}
        />
```

Every new session position replaces the selected marker. Meanwhile the camera glides (`src/map/main/MapSelectedDevice.js:40-44`):

```js
      map.easeTo({
        center: toMapCoordinates(position.longitude, position.latitude),
        zoom: Math.max(followZoom(map.getZoom()), followFloor),
        offset: [0, !features.disableStatusCard && window.innerWidth < 900 ? -140 : 0],
      });
```

With `mapFollow` on, the camera eases for MapLibre's default 500 ms while the car itself has already teleported and then sits still — the marker reaches the destination before the camera, which reads as two unrelated motions. The cursor should glide to the new fix over a distance-proportional span inside that same beat.

### (c) Why this cannot be fixed inside React state

The replay page re-renders for the dock readouts, chapter hover, `showCard`, and every tick. Mounting the animation in a React state tick would produce one render + one `setData` per frame (~60/s) and re-run the whole `markers`/feature-collection pipeline each frame. The GeoJSON source id (`useMapLayer` returns `useId()`, `src/map/core/useMapLayer.js:19,63`) is the only handle needed, and it can be driven outside React entirely.

## Target

### 1. Pure helpers in `src/map/core/mapUtil.js` (append after `findFonts`, line 382)

```js
// --- Smooth map cursor -------------------------------------------------------
// Small, dependency-free geodesy used by useSmoothMarker. All functions are pure.

const EARTH_RADIUS_M = 6371008.8;
const toRadians = (degrees) => (degrees * Math.PI) / 180;

// Equirectangular approximation: exact enough for the 500 m teleport guard.
export const distanceMeters = (lat1, lon1, lat2, lon2) => {
  const dLat = toRadians(lat2 - lat1);
  const dLon = toRadians(lon2 - lon1) * Math.cos(toRadians((lat1 + lat2) / 2));
  return Math.hypot(dLat, dLon) * EARTH_RADIUS_M;
};

// Signed shortest turn from `fromDeg` to `toDeg`, in (-180, 180].
// 355° -> 5° = +10°, 5° -> 355° = -10°.
export const shortestAngleDelta = (fromDeg, toDeg) => ((toDeg - fromDeg + 540) % 360) - 180;

export const easeOutCubic = (t) => 1 - Math.pow(1 - t, 3);

export const bearingDegrees = (lat1, lon1, lat2, lon2) =>
  (Math.atan2(
    Math.cos(toRadians(lat2)) * Math.sin(toRadians(lon2 - lon1)),
    Math.cos(toRadians(lat1)) * Math.sin(toRadians(lat2)) -
      Math.sin(toRadians(lat1)) * Math.cos(toRadians(lat2)) * Math.cos(toRadians(lon2 - lon1)),
  ) *
    180) /
  Math.PI;

// Linear position lerp + shortest-arc heading slerp.
// `from`/`to` are { latitude, longitude, course? }. A missing course falls back
// to the bearing of the segment, so a device that reports `course: null` never
// spins through north.
export const interpolatePosition = (from, to, t) => {
  const progress = Math.min(1, Math.max(0, t));
  const latitude = from.latitude + (to.latitude - from.latitude) * progress;
  const longitude = from.longitude + (to.longitude - from.longitude) * progress;
  const fromCourse = Number.isFinite(from.course)
    ? from.course
    : bearingDegrees(from.latitude, from.longitude, to.latitude, to.longitude);
  const toCourse = Number.isFinite(to.course) ? to.course : fromCourse;
  const rotation = fromCourse + shortestAngleDelta(fromCourse, toCourse) * progress;
  return { latitude, longitude, course: ((rotation % 360) + 360) % 360 };
};
```

### 2. New hook `src/map/core/useSmoothMarker.js`

Owns the whole source `setData` for the one unclustered `vehicle` layer. Zero React state; one `requestAnimationFrame` loop per segment; the loop cancels itself on completion, on pause, and on unmount. The speed-change retime lives inside the same effect (guard: `sequenceKey === s.sequenceKey && !paused && !isScrubbing`), so `durationMs` can be a plain dependency without restarting a segment.

```js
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
```

**Snap rules encoded above** (all verified against `ReplayPage.jsx` state names):

| Condition | Source |
| --- | --- |
| first placement / no previous state | mount, device switch |
| `paused` (replay) | `!playing`, `ReplayPage.jsx:983` |
| `isScrubbing` | `ReplayPage.jsx:984`, set by `Slider` at `1719-1725` |
| `sequenceKey !== previous + 1` | slider drag, `seekBy` (`1197-1205`), chapter jump (`1161-1177`), Arrow keys (`1247,1250`), restart to 0 (`1209`), refetch (`1017`) |
| `distanceMeters > 500` | tunnel / GPS jump |
| `|fixTime Δ| > 60000` | parked gap / 7-hour stop |
| `prefers-reduced-motion: reduce` | `matchMedia` |
| `document.hidden` | background tab; a resumed rAF also clamps `t` to 1, landing on target |

### 3. Expose the layer source id from `MapMarkers.js`

`MapMarkers` keeps its existing signature and gains two optional props. Every existing caller (`ReplayPage` start/finish pins, report pages) is untouched because both are `undefined`.

`src/map/MapMarkers.js:13-21` — current:

```js
const MapMarkers = ({
  markers,
  showTitles,
  cluster,
  direction,
  onClick,
  disabled,
  layerGroup = direction ? 'vehicle' : 'markers',
}) => {
```

target:

```js
const MapMarkers = ({
  markers,
  showTitles,
  cluster,
  direction,
  onClick,
  disabled,
  smooth,
  sourceIdRef,
  layerGroup = direction ? 'vehicle' : 'markers',
}) => {
```

and after `const iconScale = ...` (`MapMarkers.js:25`):

```js
  const localIdRef = useRef(null);
  const layerIdRef = sourceIdRef ?? localIdRef;
```

The feature collection currently built inline inside `useMapLayer` (`MapMarkers.js:139-168`) moves to a local `const featureCollection = { type: 'FeatureCollection', features: markers.map(...) }` (identical body), then:

```js
  const layerId = useMapLayer({
    layerGroup,
    source: cluster ? { cluster: true, clusterMaxZoom: 14, clusterRadius: 50 } : undefined,
    layers,
    layersDeps: [
      showTitles,
      cluster,
      direction,
      iconScale,
      isDark,
      onMarkerClick,
      onClusterClick,
      layerGroup,
    ],
    // Smooth layers are written frame-by-frame by useSmoothMarker; letting
    // useMapLayer seed them would teleport the cursor on every React render.
    data: smooth ? undefined : featureCollection,
    dataDeps: smooth ? [] : [markers, showTitles],
  });

  layerIdRef.current = layerId;

  useSmoothMarker({
    sourceIdRef: layerIdRef,
    targetFeature: smooth ? (featureCollection.features[0] ?? null) : null,
    mode: smooth?.mode,
    sequenceKey: smooth?.sequenceKey,
    durationMs: smooth?.durationMs,
    paused: smooth?.paused,
    isScrubbing: smooth?.isScrubbing,
  });
```

`matching the repo's existing render-time ref write at MapMarkers.js:27-28` (`disabledRef.current = disabled;`).

### 4. `MapPositionMarkers.jsx` — opt-in only, and only on the unclustered layer

Props (`MapPositionMarkers.jsx:10-18`) gain `smooth`, `smoothDeviceId`. The marker model gains the two fields the hook needs (`MapPositionMarkers.jsx:82-92`), because `MapMarkers` strips `latitude`/`longitude` but spreads everything else into `properties`:

```js
    return {
      id: position.id,
      deviceId: position.deviceId,
      latitude: position.latitude,
      longitude: position.longitude,
      fixTime: position.fixTime,
      course: position.course,
      image: showDirection ? `glyph-${key}` : `${key}-${color}`,
      ...
    };
```

Then insert this block immediately **above** the existing `const markers = ...` line (`MapPositionMarkers.jsx:95`); `smoothDeviceId` here is the new prop, defaulting to the Redux-selected device. Do not re-declare it:

```js
  // The smooth layer must contain the animated marker's device, even when the
  // page's device (Replay) is not the Redux-selected one.
  const smoothTargetId = smoothDeviceId ?? selectedDeviceId;
  const smoothTarget = smooth ? positions.find((it) => it.deviceId === smoothTargetId) : undefined;
  const smoothConfig = smooth?.mode
    ? {
        mode: smooth.mode,
        sequenceKey: smooth.mode === 'replay' ? smooth.index : smoothTarget?.id,
        durationMs: smooth.durationMs,
        paused: smooth.paused,
        isScrubbing: smooth.isScrubbing,
      }
    : undefined;
```

and in JSX change the **second** `<MapMarkers>` filter (`MapPositionMarkers.jsx:118`) from `it.deviceId === selectedDeviceId` to `it.deviceId === smoothTargetId`, and add `smooth={smoothConfig}` to that same element (`117-123`):

```jsx
      <MapMarkers
        markers={markers.filter((it) => it.deviceId === smoothTargetId)}
        showTitles
        direction
        smooth={smoothConfig}
        onClick={onClick}
        disabled={disabled}
      />
```

The first (clustered) `<MapMarkers>` at `109-116` is untouched — a per-frame `setData` on a `cluster: true` source would re-cluster the whole fleet 60×/s.

### 5. `ReplayPage.jsx` — pass playback state, change nothing about playback

`src/other/ReplayPage.jsx:1365-1371` becomes:

```jsx
        {clampedIndex < positions.length && (
          <MapPositionMarkers
            positions={[positions[clampedIndex]]}
            smoothDeviceId={selectedDeviceId}
            smooth={{
              mode: 'replay',
              index: clampedIndex,
              durationMs: Math.max(40, Math.round(BASE_INTERVAL_MS / speed)),
              paused: !playing,
              isScrubbing,
            }}
            onMarkerClick={onMarkerClick}
            showStatus
          />
        )}
```

Replay duration exactly mirrors the existing interval at `ReplayPage.jsx:1082`, so linear easing produces constant-speed travel with no stop/start between ticks. `BASE_INTERVAL_MS`, `SPEED_CYCLE`, `seekBy`, chapters, scrubber, keyboard handlers, and the dock readouts are not modified.

### 6. `MainMap.jsx` — live mode

`src/main/MainMap.jsx:48-54` becomes:

```jsx
        <MapPositionMarkers
          positions={filteredPositions}
          smooth={{ mode: 'live' }}
          onMarkerClick={onMarkerClick}
          selectedPosition={selectedPosition}
          showStatus
          disabled={rulerActive}
        />
```

The unclustered layer contains only the `selectedDeviceId` marker (`smoothTargetId` defaults to it), so a device switch changes `sequenceKey` and `properties.deviceId` and the hook snaps immediately. `MapLiveRoutes` (`src/map/main/MapLiveRoutes.js`, data at `45-61`) stays Redux-driven: its LineString is not touched per frame.

### Reduced-motion behaviour

With `prefers-reduced-motion: reduce`, every update lands on the target in a single `setData` — no rAF is ever started (`reducedMotion()` is part of `snap`). The replay still plays, the camera still eases (unchanged), only the car's in-between motion is dropped.

## Repo conventions to follow

- Pure map coordinate/geodesy helpers live in `src/map/core/mapUtil.js`; `toMapCoordinates`/`fromMapCoordinates` at lines 16-24 are the model for exported, side-effect-free helpers appended at the end.
- GeoJSON data is only ever pushed through `useMapLayer` (`src/map/core/useMapLayer.js:56-61`); `useSmoothMarker` deliberately bypasses React for the animated source, and is the single place allowed to call `map.getSource(...).setData` per frame (the existing precedent for direct map mutation is `MapMarkers.js:10-11` and `MapRuler.jsx:115`).
- Render-time ref assignment is already the convention: `src/map/MapMarkers.js:27-28` (`disabledRef.current = disabled;`).
- Motion values: do not add a new easing/token. The replay duration is derived from playback (`BASE_INTERVAL_MS / speed`) and is `linear` because it is constant motion (STANDARDS "Constant motion → linear"). The live glide is bounded `350–1200ms` and `easeOutCubic` — an on-screen move (ease-out family), keyed to segment distance and deliberately inside MapLibre's 500 ms `easeTo` beat (`MapSelectedDevice.js:40`). No tokens are added to `src/common/theme/tokens.js` and `docs/ui-design-system.md` §2.2 is untouched (no hand-rolled spring is introduced; these are time-parameterised interpolations, not M3 surface transitions).
- Zero new dependencies: no `framer-motion`, no `@turf/along`; `requestAnimationFrame` + plain math only.
- File placement: hooks that drive the map live in `src/map/core/` next to `useMapLayer.js` and `useMapStyle*.js`.

## Steps

1. Re-read `src/map/core/mapUtil.js` tail; confirm `findFonts` is still the last export (line 373-382). Append the §1 helpers verbatim. If the tail does not match, STOP and report drift.
2. Create `src/map/core/useSmoothMarker.js` with the §2 code verbatim.
3. `src/map/MapMarkers.js`: add `useSmoothMarker` to the imports; add `smooth, sourceIdRef` to the props at 13-21; add the refs after line 25; hoist the feature collection out of the `useMapLayer` call; replace `data`/`dataDeps` with the `smooth`-aware values; assign `layerIdRef.current = layerId;`; call `useSmoothMarker(...)` exactly as in §3.
4. `src/map/MapPositionMarkers.jsx`: add `fixTime: position.fixTime,` and `course: position.course,` to `buildMarker`'s return (82-92); add `smooth, smoothDeviceId` to the destructured props (10-18); insert the `smoothTargetId`/`smoothTarget`/`smoothConfig` block above line 95; change the second `<MapMarkers>` filter at 118 to `smoothTargetId` and pass `smooth={smoothConfig}` **only** to that element (117-123).
5. `src/other/ReplayPage.jsx`: replace the `MapPositionMarkers` block at 1365-1371 with §5.
6. `src/main/MainMap.jsx`: add `smooth={{ mode: 'live' }}` at 48-54 per §6.
7. Grep for `useSmoothMarker` — must appear in exactly the new file and `MapMarkers.js`. Grep `smoothDeviceId` — must appear only in `MapPositionMarkers.jsx` and `ReplayPage.jsx`.

## Boundaries

- Do NOT animate clustered sources. Only the second, unclustered `<MapMarkers>` inside `MapPositionMarkers.jsx` may receive `smooth`.
- Do NOT change replay playback semantics: `BASE_INTERVAL_MS`, `SPEED_CYCLE`, `stepPerTick`, `seekBy`, chapters, scrubber wiring, keyboard handlers, or any dock readout. `index`/`playing`/`speed`/`isScrubbing` are read-only inputs to the new prop.
- Do NOT put per-frame values into React state; no `setState` in the rAF loop.
- Do NOT modify `MapLiveRoutes.js` (breadcrumb line stays Redux-driven), `MapSelectedDevice.js` (`easeTo` unchanged), `MapCamera`, `MapRoutePath`, or `MapRoutePoints`.
- Do NOT add dependencies or new easing tokens.
- Do NOT touch `src/map/core/useMapLayer.js`'s cleanup/ordering; the hook consumes its returned id.
- Known, accepted limitation: a live map-style/theme change recreates the GeoJSON source (`useMapLayer` re-runs on `isDark`); the cursor reappears on the next GPS fix (≤ one tick). Do not paper over it with extra listeners in this plan.
- If any quoted snippet no longer matches the repo at `870a3768`, STOP and report the drift instead of improvising.

## Verification

### Mechanical

```bash
npm run test:smoke && npm run lint && npm run build
```

Expected: smoke passes; `eslint --max-warnings 0` clean (the hook needs no disable comments — its dependency array is `[mode, sequenceKey, paused, isScrubbing, durationMs, sourceIdRef]`); `vite build` succeeds.

### Pure-function check (real module, browser module graph)

With the dev server running (`npm start` → `http://localhost:5173`), execute in the page context (headless Chromium via the harness `browser` tool, or DevTools console) on any page that has booted the map:

```js
const { distanceMeters, shortestAngleDelta, easeOutCubic, interpolatePosition } =
  await import('/src/map/core/mapUtil.js');
const eq = (a, b, eps = 1e-6) => {
  if (!(Math.abs(a - b) <= eps)) throw new Error(`${a} !== ${b}`);
};

// shortest arc across north
eq(shortestAngleDelta(355, 5), 10);
eq(shortestAngleDelta(5, 355), -10);
eq(shortestAngleDelta(350, 10), 20);
eq(shortestAngleDelta(10, 350), -20);

// distanceMeters: 1° latitude, and the 500 m teleport guard boundary
eq(distanceMeters(0, 0, 1, 0), 111195.08, 1);
const m500 = distanceMeters(24.86, 67.0, 24.8645, 67.0);
eq(m500 > 500 && m500 < 501, true);

// ease + heading slerp
eq(easeOutCubic(0.5), 0.875);
const mid = interpolatePosition(
  { latitude: 0, longitude: 0, course: 355 },
  { latitude: 0, longitude: 1, course: 5 },
  0.5,
);
eq(mid.longitude, 0.5);
eq(mid.course, 0); // 355 + 10*0.5 = 360 → 0, never swings the long way

// missing course falls back to bearing (east) instead of spinning to 0
const bearing = interpolatePosition(
  { latitude: 0, longitude: 0 },
  { latitude: 0, longitude: 0.01 },
  0.5,
);
eq(Math.abs(bearing.course - 90) < 0.5, true);
```

Any throw fails the plan. This runs the shipped module, not a copy.

### Smoothness instrumentation (Replay Page)

Instrument the unclustered `vehicle` GeoJSON source, then drive the real UI:

```js
const { map } = await import('/src/map/core/MapView.jsx');
const layer = map.getStyle().layers.find((l) => {
  if (l.metadata?.layerGroup !== 'vehicle' || l.type !== 'symbol') return false;
  const candidate = map.getSource(l.source);
  return candidate && !(candidate.serialize?.().cluster ?? false);
});
const source = map.getSource(layer.source);
const original = source.setData.bind(source);
window.__frames = [];
source.setData = (data) => {
  window.__frames.push({
    t: performance.now(),
    c: data.features[0]?.geometry?.coordinates ?? null,
    r: data.features[0]?.properties?.rotation ?? null,
  });
  return original(data);
};
```

1. **Continuous playback at 1×**: click Play; after 1000 ms `__frames` must contain **≥ 25** entries (rAF cadence), coordinates must progress monotonically between consecutive fixes (each `c` lies strictly between the previous and next tick's endpoints; no repeated end-point for 500 ms at a time).
2. **Chapter/seek jump snaps**: while playing, click a chapter segment (`data-testid^="replay-chapter-seg-"`) or a 5 s seek button. `__frames` must gain **exactly one** entry, at the target coordinate, within the same frame — no intermediate samples.
3. **Scrub snaps**: drag the scrubber thumb; while dragging, every sample equals the thumb's position; no rAF trail.
4. **Pause freezes**: click Pause, clear `__frames`, wait 2000 ms → **0** new entries (no idle rAF).
5. **End of playback**: let it run to the last index; after `playing` flips false, `__frames` stops growing (loop self-cancels at `t === 1`).

### Live Page

1. Select a device; instrument its unclustered `vehicle` source the same way.
2. On the next fix (`session.positions` update), `__frames` must show ≥ 10 intermediate coordinates over 350–1200 ms, with the camera `easeTo` and the glide arriving in the same beat.
3. Switch device: exactly one sample, at the new device's position (snap, no glide).
4. With `mapFollow` on, the car must not reach the destination before the camera finishes easing.

### Reduced motion

```js
// CDP: Emulation.setEmulatedMedia { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] }
```

(or DevTools → Rendering → `prefers-reduced-motion: reduce`), then repeat Replay steps 1 and 2: every tick produces **exactly one** sample at the target coordinate — same as step 2, at 1× as well.

### Feel check

- Play a highway chapter at 10% DevTools animation speed (or 1× at 8× playback): the car glides at constant speed between fixes, no per-tick stop/start, and its heading rotates the short way (`355° → 5°` turns right through north, not 350° left).
- The direction teardrop and the icon stay welded together.
- Start/finish pins and the route chevrons are pixel-identical to `870a3768` (they never receive `smooth`).
- Toggle `prefers-reduced-motion`: motion drops to discrete jumps, but the car still appears at every fix and the camera still eases.
- Replay the same chapter while paused and step with Arrow keys: each step snaps, never glides.

### Done when

- Replay playback samples the source ≥ 25×/s at 1× with monotonic coordinates, and heading changes take the shortest arc.
- Any non-sequential index change (scrub, seek, chapter, keyboard, restart, refetch), pause, device switch, >500 m jump, >60 s fix gap, background tab, and `prefers-reduced-motion: reduce` all produce exactly one `setData` at the target.
- Paused and parked maps produce zero `setData`/rAF activity.
- `npm run test:smoke && npm run lint && npm run build` all pass.
