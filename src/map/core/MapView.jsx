import 'maplibre-gl/dist/maplibre-gl.css';
import * as maplibregl from 'maplibre-gl';
import maplibreWorkerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url';
import { googleProtocol } from 'maplibre-google-maps';
import { Protocol } from 'pmtiles';
import { useRef, useLayoutEffect, useEffect, useState, useMemo } from 'react';
import { useTheme } from '@mui/material';
import MapSwitcher from '../control/MapSwitcher';
import { useAttributePreference, usePreference } from '../../common/util/preferences';
import usePersistedState from '../../common/util/usePersistedState';
import { mapImages } from './preloadImages';
import useMapStyles, { resolveDarkStyle, DARK_MAP_STYLE_ID } from './useMapStyles';
import { useAsyncTask } from '../../reactHelper';

const element = document.createElement('div');
element.style.width = '100%';
element.style.height = '100%';
element.style.boxSizing = 'initial';

maplibregl.setWorkerUrl(maplibreWorkerUrl);
maplibregl.addProtocol('google', googleProtocol);
maplibregl.addProtocol('pmtiles', new Protocol().tile);

export const map = new maplibregl.Map({
  container: element,
  attributionControl: false,
});

let ready = false;
const readyListeners = new Set();

const addReadyListener = (listener) => {
  readyListeners.add(listener);
  listener(ready);
};

const removeReadyListener = (listener) => {
  readyListeners.delete(listener);
};

const updateReadyValue = (value) => {
  ready = value;
  readyListeners.forEach((listener) => listener(value));
};

export const useMapReady = () => {
  const [mapReady, setMapReady] = useState(false);

  useEffect(() => {
    const listener = (value) => setMapReady(value);
    addReadyListener(listener);
    return () => {
      removeReadyListener(listener);
    };
  }, []);

  return mapReady;
};

const initMap = async () => {
  if (ready) return;
  if (!map.hasImage('background')) {
    Object.entries(mapImages).forEach(([key, value]) => {
      map.addImage(key, value, {
        pixelRatio: window.devicePixelRatio,
      });
    });
  }
};

const MapView = ({ children }) => {
  const theme = useTheme();

  const containerRef = useRef(null);

  const mapReady = useMapReady();

  const mapStyles = useMapStyles();
  const activeMapStyles = useAttributePreference(
    'activeMapStyles',
    'locationIqStreets,locationIqDark,openFreeMap',
  );

  // Dark map: when the app is in dark mode, use the dark counterpart of the
  // chosen style instead of a blazing white road map. Opt-out via the
  // `mapDark` user preference (Settings → Preferences → Map).
  const themeDark = theme.palette.mode === 'dark';
  const mapDarkEnabled = useAttributePreference('mapDark', true);

  // The user's explicit pick (null = follow the default for the current theme).
  const [explicitStyleId, setExplicitStyleId] = usePersistedState('selectedMapStyle', null);
  const defaultStyleId = usePreference('map', 'googleRoad');

  const maxZoom = useAttributePreference('web.maxZoom');

  const styles = useMemo(() => {
    const active = activeMapStyles.includes(DARK_MAP_STYLE_ID)
      ? activeMapStyles
      : `${activeMapStyles},${DARK_MAP_STYLE_ID}`;
    const filtered = mapStyles.filter((s) => s.available && active.includes(s.id));
    return filtered.length ? filtered : mapStyles.filter((s) => s.id === 'osm');
  }, [mapStyles, activeMapStyles]);

  const selectedStyleId = useMemo(() => {
    const base = explicitStyleId || defaultStyleId;
    const candidate = themeDark && mapDarkEnabled ? resolveDarkStyle(base, styles).styleId : base;
    // If the candidate is not enabled on this server, fall back to the first
    // available style without persisting that choice as an explicit one.
    return styles.some((s) => s.id === candidate) ? candidate : styles[0]?.id || candidate;
  }, [explicitStyleId, defaultStyleId, themeDark, mapDarkEnabled, styles]);

  // A light raster basemap is turned into its dark counterpart by inverting the
  // MapLibre canvas (lightness flips, hue is preserved — the same treatment
  // Google Maps' own night mode uses). DOM markers and map controls live outside
  // the canvas and are unaffected.
  const inverted = useMemo(() => {
    if (!themeDark || !mapDarkEnabled) {
      return false;
    }
    return resolveDarkStyle(explicitStyleId || defaultStyleId, styles).inverted;
  }, [explicitStyleId, defaultStyleId, styles, themeDark, mapDarkEnabled]);

  useEffect(() => {
    const container = map.getCanvasContainer?.();
    if (container) {
      container.classList.toggle('maplibregl-dark-raster', inverted);
    }
  }, [inverted]);

  useAsyncTask(async () => {
    if (theme.direction === 'rtl') {
      maplibregl.setRTLTextPlugin('/mapbox-gl-rtl-text.js');
    }
  }, [theme.direction]);

  useEffect(() => {
    const attribution = new maplibregl.AttributionControl({ compact: true });
    const navigation = new maplibregl.NavigationControl();
    map.addControl(attribution, theme.direction === 'rtl' ? 'bottom-left' : 'bottom-right');
    map.addControl(navigation, theme.direction === 'rtl' ? 'top-left' : 'top-right');
    return () => {
      map.removeControl(navigation);
      map.removeControl(attribution);
    };
  }, [theme.direction]);

  useEffect(() => {
    if (maxZoom) {
      map.setMaxZoom(maxZoom);
    }
  }, [maxZoom]);

  useEffect(() => {
    const style = styles.find((s) => s.id === selectedStyleId);
    if (!style) {
      return;
    }
    updateReadyValue(false);
    map.coordinateSystem = style.coordinateSystem;
    map.setStyle(style.style, { diff: false });
    map.setTransformRequest(style.transformRequest);
    let timeoutId;
    const waiting = () => {
      if (!map.loaded()) {
        timeoutId = setTimeout(waiting, 33);
      } else {
        initMap();
        updateReadyValue(true);
      }
    };
    map.once('styledata', waiting);
    return () => clearTimeout(timeoutId);
  }, [styles, selectedStyleId]);

  useLayoutEffect(() => {
    const currentEl = containerRef.current;
    currentEl.appendChild(element);
    map.resize();
    return () => {
      currentEl.removeChild(element);
    };
  }, [containerRef]);

  return (
    <div style={{ width: '100%', height: '100%' }} ref={containerRef}>
      <MapSwitcher styles={styles} selectedId={selectedStyleId} onSelect={setExplicitStyleId} />
      {mapReady && children}
    </div>
  );
};

export default MapView;
