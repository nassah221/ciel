import { useCallback, useEffect, useRef } from 'react';
import * as maplibregl from 'maplibre-gl';
import { useTheme } from '@mui/material/styles';
import { useMediaQuery } from '@mui/material';
import { map } from './core/MapView';
import useMapLayer from './core/useMapLayer';
import useSmoothMarker from './core/useSmoothMarker';
import { useAttributePreference } from '../common/util/preferences';
import { useCatchCallback } from '../reactHelper';
import { findFonts, toMapCoordinates } from './core/mapUtil';
import { isSheetInteracting, subscribeSheetInteracting } from '../common/util/viewportStage';

const onMouseEnter = () => (map.getCanvas().style.cursor = 'pointer');
const onMouseLeave = () => (map.getCanvas().style.cursor = '');

const RADAR_STYLE_ID = 'ciel-radar-pulse-style';
const ensureRadarStyle = () => {
  if (typeof document === 'undefined' || document.getElementById(RADAR_STYLE_ID)) return;
  const style = document.createElement('style');
  style.id = RADAR_STYLE_ID;
  style.textContent = `
@keyframes cielRadarPulse {
  0% { transform: scale(0.44); opacity: 0; }
  10% { transform: scale(0.56); opacity: 0.22; }
  100% { transform: scale(1); opacity: 0; }
}
.ciel-radar-pulse-wrap {
  pointer-events: none;
  contain: layout style paint;
}
.ciel-radar-pulse-fade {
  pointer-events: none;
  opacity: 1;
  transition: opacity 180ms ease-out;
}
.ciel-radar-pulse-wrap.ciel-radar-moving .ciel-radar-pulse-fade {
  opacity: 0;
  transition: opacity 65ms ease-out;
}
.ciel-radar-pulse-ring {
  border-radius: 50%;
  box-sizing: border-box;
  pointer-events: none;
  will-change: transform, opacity;
  backface-visibility: hidden;
  animation: cielRadarPulse 4200ms cubic-bezier(0.22, 1, 0.36, 1) infinite;
}
.ciel-radar-pulse-wrap.ciel-radar-moving .ciel-radar-pulse-ring,
.ciel-radar-pulse-wrap.ciel-radar-sheet-active .ciel-radar-pulse-ring {
  animation-play-state: paused !important;
}
@media (prefers-reduced-motion: reduce) {
  .ciel-radar-pulse-ring { animation: none; opacity: 0; }
}
`;
  document.head.appendChild(style);
};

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
  const theme = useTheme();
  const isDark = theme.palette.mode === 'dark';
  const desktop = useMediaQuery(theme.breakpoints.up('md'));
  const iconScale = useAttributePreference('iconScale', desktop ? 0.75 : 1);

  const localIdRef = useRef(null);
  const layerIdRef = sourceIdRef ?? localIdRef;

  const disabledRef = useRef(disabled);
  disabledRef.current = disabled;

  const onMarkerClick = useCallback(
    (event) => {
      if (disabledRef.current) return;
      event.preventDefault();
      onClick?.(event.features[0].properties);
    },
    [onClick],
  );

  const onClusterClick = useCatchCallback(async (event) => {
    if (disabledRef.current) return;
    event.preventDefault();
    const feature = event.features[0];
    const zoom = await map
      .getSource(feature.source)
      .getClusterExpansionZoom(feature.properties.cluster_id);
    map.easeTo({ center: feature.geometry.coordinates, zoom });
  }, []);

  const layers = [];

  if (direction) {
    layers.push({
      key: 'direction',
      type: 'symbol',
      filter: ['all', ['!has', 'point_count'], ['==', 'direction', true]],
      layout: {
        'icon-image': '{directionImage}',
        'icon-size': iconScale,
        'icon-allow-overlap': true,
        'icon-rotate': ['get', 'rotation'],
        'icon-rotation-alignment': 'map',
        'symbol-sort-key': ['get', 'id'],
      },
      ...(onClick
        ? { on: { mouseenter: onMouseEnter, mouseleave: onMouseLeave, click: onMarkerClick } }
        : {}),
    });
  }

  layers.push({
    type: 'symbol',
    filter: ['!has', 'point_count'],
    layout: showTitles
      ? {
          'icon-image': '{image}',
          'icon-size': iconScale,
          'icon-allow-overlap': true,
          'text-field': '{title}',
          'text-allow-overlap': true,
          'text-anchor': 'bottom',
          'text-offset': [0, -2.55 * iconScale],
          'text-font': findFonts(map),
          'text-size': 11.5,
          'symbol-sort-key': ['get', 'id'],
        }
      : {
          'icon-image': '{image}',
          'icon-size': iconScale,
          'icon-allow-overlap': true,
          'symbol-sort-key': ['get', 'id'],
        },
    ...(showTitles
      ? {
          paint: {
            'text-color': theme.tokens.text.primary,
            'text-halo-color': 'rgba(13, 16, 23, 0.92)',
            'text-halo-width': 2.5,
            'text-halo-blur': 0.6,
          },
        }
      : {}),
    ...(onClick
      ? { on: { mouseenter: onMouseEnter, mouseleave: onMouseLeave, click: onMarkerClick } }
      : {}),
  });

  if (cluster) {
    layers.push({
      key: 'clusters',
      type: 'symbol',
      filter: ['has', 'point_count'],
      layout: {
        'icon-image': 'background',
        'icon-size': iconScale,
        'icon-allow-overlap': true,
        'text-field': '{point_count_abbreviated}',
        'text-font': findFonts(map),
        'text-size': 14,
        'text-allow-overlap': true,
      },
      on: { mouseenter: onMouseEnter, mouseleave: onMouseLeave, click: onClusterClick },
    });
  }

  const featureCollection = {
    type: 'FeatureCollection',
    features: markers.map(
      ({
        latitude,
        longitude,
        image,
        directionImage,
        title,
        rotation,
        direction: showDirection,
        ...rest
      }) => ({
        type: 'Feature',
        geometry: {
          type: 'Point',
          coordinates: toMapCoordinates(longitude, latitude),
        },
        properties: {
          ...rest,
          image: image || 'default-neutral',
          directionImage: directionImage || 'direction',
          title: title || '',
          rotation: rotation || 0,
          direction: showDirection || false,
        },
      }),
    ),
  };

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

  // Pure GPU-composited CSS radar ripple on active (ACC On) vehicle markers.
  // Replaces the previous 60fps `map.setPaintProperty` rAF loop which forced full-screen
  // MapLibre WebGL redraws + `backdrop-filter` re-blurs on StatusCard every single frame.
  const pulseMarkersRef = useRef(new Map());

  useEffect(() => {
    const active = pulseMarkersRef.current;
    const reduced =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const pulsing =
      direction && !reduced ? markers.filter((m) => Boolean(m.pulse)).slice(0, 8) : [];

    if (pulsing.length > 0) {
      ensureRadarStyle();
    }

    const keepIds = new Set();
    const sizePx = Math.round(100 * iconScale);

    for (let i = 0; i < pulsing.length; i += 1) {
      const m = pulsing[i];
      const key = String(m.id ?? i);
      keepIds.add(key);
      const color = m.pulseColor || '#60A5FA';
      const coords = toMapCoordinates(m.longitude, m.latitude);
      let entry = active.get(key);
      if (!entry) {
        const wrap = document.createElement('div');
        const movingCls = map.isMoving() ? ' ciel-radar-moving' : '';
        const sheetCls = isSheetInteracting() ? ' ciel-radar-sheet-active' : '';
        wrap.className = `ciel-radar-pulse-wrap${movingCls}${sheetCls}`;
        const fade = document.createElement('div');
        fade.className = 'ciel-radar-pulse-fade';
        const ring = document.createElement('div');
        ring.className = 'ciel-radar-pulse-ring';
        fade.appendChild(ring);
        wrap.appendChild(fade);
        const marker = new maplibregl.Marker({
          element: wrap,
          anchor: 'center',
          pitchAlignment: 'map',
          subpixelPositioning: true,
        })
          .setLngLat(coords)
          .addTo(map);
        entry = { marker, wrap, ring, sizePx: 0, color: '' };
        active.set(key, entry);
      } else {
        entry.marker.setLngLat(coords);
      }
      if (entry.sizePx !== sizePx) {
        entry.ring.style.width = `${sizePx}px`;
        entry.ring.style.height = `${sizePx}px`;
        entry.sizePx = sizePx;
      }
      if (entry.color !== color) {
        entry.ring.style.border = `1px solid ${color}`;
        entry.ring.style.backgroundColor = `color-mix(in srgb, ${color} 16%, transparent)`;
        entry.color = color;
      }
    }

    for (const [key, entry] of active.entries()) {
      if (!keepIds.has(key)) {
        entry.marker.remove();
        active.delete(key);
      }
    }
  }, [direction, iconScale, markers]);

  useEffect(() => {
    const active = pulseMarkersRef.current;
    const onMoveStart = () => {
      for (const entry of active.values()) {
        entry.wrap?.classList.add('ciel-radar-moving');
      }
    };
    const onMoveEnd = () => {
      for (const entry of active.values()) {
        entry.wrap?.classList.remove('ciel-radar-moving');
      }
    };
    const unsubscribeSheet = subscribeSheetInteracting((interacting) => {
      for (const entry of active.values()) {
        entry.wrap?.classList.toggle('ciel-radar-sheet-active', interacting);
      }
    });
    map.on('movestart', onMoveStart);
    map.on('moveend', onMoveEnd);
    return () => {
      unsubscribeSheet();
      map.off('movestart', onMoveStart);
      map.off('moveend', onMoveEnd);
      for (const entry of active.values()) {
        entry.marker.remove();
      }
      active.clear();
    };
  }, []);

  return null;
};

export default MapMarkers;
