import { useMemo } from 'react';
import { useTheme } from '@mui/material/styles';
import useMapLayer from './core/useMapLayer';
import { toMapCoordinates } from './core/mapUtil';
import useUserLocation from '../common/util/useUserLocation';

const MapUserLocation = () => {
  const theme = useTheme();
  const tok = theme.tokens;
  const { coords } = useUserLocation();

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
            },
          ]
        : [],
    }),
    [coords],
  );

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
    layersDeps: [tok],
    data,
    dataDeps: [data],
  });

  return null;
};

export default MapUserLocation;
