import { useCallback } from 'react';
import { map } from './core/MapView';
import useMapLayer from './core/useMapLayer';
import { toMapCoordinates } from './core/mapUtil';
import MapSpeedLegend from './control/MapSpeedLegend';

const onMouseEnter = () => (map.getCanvas().style.cursor = 'pointer');
const onMouseLeave = () => (map.getCanvas().style.cursor = '');

const MIN_EDGE_SEPARATION = 0.00025; // ~28m: keep chevrons clear of Start/Finish icons
const MIN_ARROW_SPACING = 0.0003; // ~33m: stop chevrons stacking on parked points

const distance = (a, b) => Math.hypot(a.longitude - b.longitude, a.latitude - b.latitude);

const segmentBearing = (a, b) => {
  const dLon = (b.longitude - a.longitude) * Math.cos(((a.latitude + b.latitude) * Math.PI) / 360);
  const dLat = b.latitude - a.latitude;
  if (Math.hypot(dLon, dLat) < 1e-6) return a.course || 0;
  return ((Math.atan2(dLon, dLat) * 180) / Math.PI + 360) % 360;
};

const buildArrowFeatures = (positions) => {
  if (positions.length < 2) return [];
  const first = positions[0];
  const last = positions[positions.length - 1];
  let prevMid = null;
  const out = [];
  for (let i = 0; i < positions.length - 1; i += 1) {
    const a = positions[i];
    const b = positions[i + 1];
    if (distance(a, b) < 0.00008) continue;
    const mid = {
      longitude: (a.longitude + b.longitude) / 2,
      latitude: (a.latitude + b.latitude) / 2,
    };
    if (distance(mid, first) < MIN_EDGE_SEPARATION) continue;
    if (distance(mid, last) < MIN_EDGE_SEPARATION) continue;
    if (prevMid && distance(mid, prevMid) < MIN_ARROW_SPACING) continue;
    prevMid = mid;
    out.push({
      type: 'Feature',
      geometry: {
        type: 'Point',
        coordinates: toMapCoordinates(mid.longitude, mid.latitude),
      },
      properties: {
        index: i,
        id: a.id,
        rotation: segmentBearing(a, b),
        isArrow: true,
      },
    });
  }
  return out;
};

const MapRoutePoints = ({ positions, onClick, showSpeedControl }) => {
  const onMarkerClick = useCallback(
    (event) => {
      event.preventDefault();
      const feature = event.features[0];
      if (onClick) {
        onClick(feature.properties.id, feature.properties.index);
      }
    },
    [onClick],
  );

  const arrowFeatures = buildArrowFeatures(positions);

  useMapLayer({
    layerGroup: 'route-points',
    layers: [
      {
        key: 'hit',
        type: 'circle',
        filter: ['!=', ['get', 'isArrow'], true],
        paint: {
          'circle-radius': 9,
          'circle-opacity': 0,
        },
        on: {
          mouseenter: onMouseEnter,
          mouseleave: onMouseLeave,
          click: onMarkerClick,
        },
      },
      {
        type: 'symbol',
        filter: ['==', ['get', 'isArrow'], true],
        layout: {
          'icon-image': 'route-chevron',
          'icon-size': 0.9,
          'icon-rotate': ['get', 'rotation'],
          'icon-rotation-alignment': 'map',
          'icon-allow-overlap': false,
          'icon-padding': 12,
        },
      },
    ],
    layersDeps: [onMarkerClick],
    data: {
      type: 'FeatureCollection',
      features: [
        ...positions.map((position, index) => ({
          type: 'Feature',
          geometry: {
            type: 'Point',
            coordinates: toMapCoordinates(position.longitude, position.latitude),
          },
          properties: {
            index,
            id: position.id,
            isArrow: false,
          },
        })),
        ...arrowFeatures,
      ],
    },
    dataDeps: [positions],
  });

  return showSpeedControl ? <MapSpeedLegend positions={positions} /> : null;
};

export default MapRoutePoints;
