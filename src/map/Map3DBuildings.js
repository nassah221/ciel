import { createElement, useEffect, useRef } from 'react';
import { useTheme } from '@mui/material/styles';
import { map } from './core/MapView';
import useMapLayer from './core/useMapLayer';

const Map3DBuildingsLayer = () => {
  const theme = useTheme();
  const tok = theme.tokens;

  useMapLayer({
    layerGroup: 'buildings',
    source: {
      type: 'vector',
      url: 'https://tiles.openfreemap.org/planet',
    },
    layers: [
      {
        key: 'extrusion',
        type: 'fill-extrusion',
        'source-layer': 'building',
        minzoom: 14,
        paint: {
          'fill-extrusion-color': tok.surface.raised,
          'fill-extrusion-opacity': 0.72,
          'fill-extrusion-vertical-gradient': true,
          'fill-extrusion-height': ['coalesce', ['get', 'render_height'], ['get', 'height'], 8],
          'fill-extrusion-base': [
            'coalesce',
            ['get', 'render_min_height'],
            ['get', 'min_height'],
            0,
          ],
        },
      },
    ],
    layersDeps: [tok],
  });

  return null;
};

const Map3DBuildings = ({ enabled }) => {
  const prevEnabledRef = useRef(enabled);

  useEffect(() => {
    if (prevEnabledRef.current === enabled) return;
    prevEnabledRef.current = enabled;
    map.easeTo({
      pitch: enabled ? 48 : 0,
      duration: enabled ? 450 : 320,
    });
  }, [enabled]);

  return enabled ? createElement(Map3DBuildingsLayer) : null;
};

export default Map3DBuildings;
