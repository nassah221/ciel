import 'maplibre-gl/dist/maplibre-gl.css';
import * as maplibregl from 'maplibre-gl';
import maplibreWorkerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url';
import { googleProtocol } from 'maplibre-google-maps';
import { Protocol } from 'pmtiles';
import { useRef, useLayoutEffect, useEffect, useState, useMemo } from 'react';
import { useTheme } from '@mui/material';
import MapSwitcher from '../control/MapSwitcher';
import Map3DBuildings from '../Map3DBuildings';
import { useAttributePreference, usePreference } from '../../common/util/preferences';
import usePersistedState from '../../common/util/usePersistedState';
import preloadImages, { ensureMapImage, mapImages } from './preloadImages';
import { setMap } from './mapInstance';
import useMapStyles, { resolveDarkStyle } from './useMapStyles';
import { useAsyncTask } from '../../reactHelper';

const CURATED_STYLE_IDS = ['googleRoad', 'googleHybrid', 'googleTerrain', 'custom'];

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
setMap(map);

// Start essential map-icon preload only once MapView actually loads (never on /login or /garage)
const essentialImagesReady = preloadImages();

map.on('styleimagemissing', ({ id }) => {
  ensureMapImage(id)
    .then((imageData) => {
      if (imageData && !map.hasImage(id)) {
        map.addImage(id, imageData, { pixelRatio: window.devicePixelRatio });
      }
    })
    .catch(() => {});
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
  await essentialImagesReady;
  Object.entries(mapImages).forEach(([key, value]) => {
    if (!map.hasImage(key)) {
      map.addImage(key, value, {
        pixelRatio: window.devicePixelRatio,
      });
    }
  });
};

const MapView = ({ children }) => {
  const theme = useTheme();

  const containerRef = useRef(null);

  const mapReady = useMapReady();

  const [trafficEnabled, setTrafficEnabled] = usePersistedState('mapTraffic', false);
  const [buildings3d, setBuildings3d] = usePersistedState('map3dBuildings', false);

  const mapStyles = useMapStyles({ traffic: trafficEnabled });

  // Dark map: when the app is in dark mode, Google Road & Terrain use server-side
  // Night Mode tiles instead of a blazing white road map.
  const themeDark = theme.palette.mode === 'dark';
  const mapDarkEnabled = useAttributePreference('mapDark', true);

  // The user's explicit pick (null = follow Google Road default).
  const [explicitStyleId, setExplicitStyleId] = usePersistedState('selectedMapStyle', null);
  const defaultStyleId = usePreference('map', 'googleRoad');
  const maxZoom = useAttributePreference('web.maxZoom');

  const styles = useMemo(
    () =>
      CURATED_STYLE_IDS.map((id) => mapStyles.find((s) => s.id === id)).filter(
        (s) => s && s.available,
      ),
    [mapStyles],
  );

  const selectedStyleId = useMemo(() => {
    const base =
      explicitStyleId && styles.some((s) => s.id === explicitStyleId)
        ? explicitStyleId
        : styles.some((s) => s.id === defaultStyleId)
          ? defaultStyleId
          : styles[0]?.id || 'googleRoad';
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
    map.addControl(attribution, theme.direction === 'rtl' ? 'bottom-left' : 'bottom-right');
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
        initMap().then(() => updateReadyValue(true));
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
      <MapSwitcher
        styles={styles}
        selectedId={selectedStyleId}
        onSelect={setExplicitStyleId}
        trafficEnabled={trafficEnabled}
        onToggleTraffic={() => setTrafficEnabled((prev) => !prev)}
        buildings3d={buildings3d}
        onToggleBuildings3d={() => setBuildings3d((prev) => !prev)}
      />
      {mapReady && (
        <>
          <Map3DBuildings enabled={buildings3d} />
          {children}
        </>
      )}
    </div>
  );
};

export default MapView;
