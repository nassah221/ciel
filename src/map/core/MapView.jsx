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
import useMapStyles, { resolveDarkStyle } from './useMapStyles';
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
    'openFreeMap,locationIqStreets,locationIqDark',
  );

  // Dark map: when the app is in dark mode, use the dark counterpart of the
  // chosen style instead of a blazing white road map. Opt-out via the
  // `mapDark` user preference (Settings → Preferences → Map).
  const themeDark = theme.palette.mode === 'dark';
  const mapDarkEnabled = useAttributePreference('mapDark', true);

  // The user's explicit pick (null = follow the default for the current theme).
  const [explicitStyleId, setExplicitStyleId] = usePersistedState('selectedMapStyle', null);
  const defaultStyleId = usePreference('map', 'openFreeMap');
  const maxZoom = useAttributePreference('web.maxZoom');

  const styles = useMemo(() => {
    const activeIds = activeMapStyles
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    const filtered = mapStyles.filter((s) => s.available && activeIds.includes(s.id));
    return filtered.length ? filtered : mapStyles.filter((s) => s.id === 'osm');
  }, [mapStyles, activeMapStyles]);

  const selectedStyleId = useMemo(() => {
    const base =
      explicitStyleId && styles.some((s) => s.id === explicitStyleId)
        ? explicitStyleId
        : styles.some((s) => s.id === defaultStyleId)
          ? defaultStyleId
          : styles[0]?.id || defaultStyleId;
    const candidate = themeDark && mapDarkEnabled ? resolveDarkStyle(base).styleId : base;
    return styles.some((s) => s.id === candidate) ? candidate : base;
  }, [explicitStyleId, defaultStyleId, themeDark, mapDarkEnabled, styles]);

  useAsyncTask(async () => {
    if (theme.direction === 'rtl') {
      maplibregl.setRTLTextPlugin(new URL('mapbox-gl-rtl-text.js', document.baseURI).href);
    }
  }, [theme.direction]);

  useEffect(() => {
    const attribution = new maplibregl.AttributionControl({ compact: true });
    const navigation = new maplibregl.NavigationControl();
    map.addControl(attribution, theme.direction === 'rtl' ? 'bottom-left' : 'bottom-right');
    map.addControl(navigation, theme.direction === 'rtl' ? 'top-left' : 'top-right');
    const collapseIfNarrowDesktop = () => {
      const el = attribution._container;
      if (el && window.innerWidth >= 900 && window.innerWidth < 1200) {
        el.removeAttribute('open');
        el.classList.remove('maplibregl-compact-show');
      }
    };
    collapseIfNarrowDesktop();
    map.once('styledata', collapseIfNarrowDesktop);
    return () => {
      map.off('styledata', collapseIfNarrowDesktop);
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
    const style = mapStyles.find((s) => s.id === selectedStyleId) || styles[0];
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
  }, [mapStyles, styles, selectedStyleId]);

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
