import { useEffect } from 'react';
import * as maplibregl from 'maplibre-gl';
import { map } from './core/MapView';
import { toMapCoordinates } from './core/mapUtil';
import { followZoom } from './core/mapZoom';

const MapCamera = ({ latitude, longitude, positions, coordinates }) => {
  useEffect(() => {
    map.resize();
    if (coordinates || positions) {
      const coords = coordinates
        ? coordinates.map(([longitude, latitude]) => toMapCoordinates(longitude, latitude))
        : positions.map((item) => toMapCoordinates(item.longitude, item.latitude));
      if (coords.length) {
        const bounds = coords.reduce(
          (bounds, item) => bounds.extend(item),
          new maplibregl.LngLatBounds(coords[0], coords[0]),
        );
        const canvas = map.getCanvas();
        const cssMin = Math.min(canvas.clientWidth || 300, canvas.clientHeight || 210);
        map.fitBounds(bounds, {
          padding: Math.max(24, Math.round(cssMin * 0.14)),
          maxZoom: 16,
          duration: 0,
        });
      }
    } else if (latitude != null && longitude != null) {
      map.jumpTo({
        center: toMapCoordinates(longitude, latitude),
        zoom: Math.max(followZoom(map.getZoom()), 15),
      });
    }
  }, [latitude, longitude, positions, coordinates]);

  return null;
};

export default MapCamera;
