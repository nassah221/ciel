import { useMemo } from 'react';
import { useTheme } from '@mui/material/styles';
import useMapLayer from './core/useMapLayer';
import { toMapCoordinates } from './core/mapUtil';
import useUserLocation from '../common/util/useUserLocation';

const MapUserLocation = () => {
  const theme = useTheme();
  const tok = theme.tokens;
  const isDark = theme.palette.mode === 'dark';
  const { coords, heading } = useUserLocation();

  const data = useMemo(
    () => ({
      type: 'FeatureCollection',
      features: coords
        ? [
            {
              type: 'Feature',
              geometry: {
                type: 'Point',
                coordinates: toMapCoordinates(coords.longitude, coords.latitude),
              },
              properties: {
                hasHeading: Number.isFinite(heading),
                heading: Number.isFinite(heading) ? heading : 0,
              },
            },
          ]
        : [],
    }),
    [coords, heading],
  );

  const coneImage = isDark ? 'user-heading-cone-dark' : 'user-heading-cone-light';

  useMapLayer({
    layerGroup: 'markers',
    layers: [
      {
        key: 'halo',
        type: 'circle',
        paint: {
          'circle-radius': 18,
          'circle-color': tok.accent.solid,
          'circle-opacity': 0.2,
          'circle-pitch-alignment': 'map',
        },
      },
      {
        key: 'cone',
        type: 'symbol',
        layout: {
          'icon-image': coneImage,
          'icon-size': 1,
          'icon-rotate': ['get', 'heading'],
          'icon-rotation-alignment': 'map',
          'icon-pitch-alignment': 'map',
          'icon-allow-overlap': true,
          'icon-ignore-placement': true,
        },
        paint: {
          'icon-opacity': ['case', ['==', ['get', 'hasHeading'], true], 1, 0],
        },
      },
      {
        key: 'dot',
        type: 'circle',
        paint: {
          'circle-radius': 7,
          'circle-color': tok.accent.fill,
          'circle-stroke-width': 2.5,
          'circle-stroke-color': tok.control.thumb,
          'circle-pitch-alignment': 'map',
        },
      },
    ],
    layersDeps: [tok, coneImage],
    data,
    dataDeps: [data],
  });

  return null;
};

export default MapUserLocation;
