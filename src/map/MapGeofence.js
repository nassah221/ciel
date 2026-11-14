import { useSelector } from 'react-redux';
import { useTheme } from '@mui/material/styles';
import { map } from './core/MapView';
import useMapLayer from './core/useMapLayer';
import { findFonts, geofenceToFeature } from './core/mapUtil';
import { useTranslation } from '../common/components/LocalizationProvider';

const MapGeofence = ({ excludeId = null }) => {
  const theme = useTheme();
  const t = useTranslation();

  const geofences = useSelector((state) => state.geofences.items);

  useMapLayer({
    // Geofences always render underneath vehicle medallions and markers.
    layerGroup: 'route-line',
    layers: [
      {
        key: 'fill',
        type: 'fill',
        filter: ['all', ['==', '$type', 'Polygon']],
        metadata: { 'traccar:title': t('sharedGeofences') },
        paint: {
          'fill-color': ['get', 'color'],
          'fill-outline-color': ['get', 'color'],
          'fill-opacity': ['get', 'fillOpacity'],
        },
      },
      {
        key: 'line',
        type: 'line',
        filter: ['all', ['!=', ['get', 'dashed'], true]],
        metadata: { 'traccar:title': t('sharedGeofences') },
        paint: {
          'line-color': ['get', 'color'],
          'line-width': ['get', 'width'],
          'line-opacity': ['get', 'opacity'],
        },
      },
      {
        key: 'line-dashed',
        type: 'line',
        filter: ['all', ['==', ['get', 'dashed'], true]],
        metadata: { 'traccar:title': t('sharedGeofences') },
        paint: {
          'line-color': ['get', 'color'],
          'line-width': 2.2,
          'line-dasharray': [3, 2.5],
          'line-opacity': 0.95,
        },
      },
      {
        key: 'title',
        type: 'symbol',
        metadata: { 'traccar:title': t('sharedGeofences') },
        layout: {
          'text-field': ['get', 'label'],
          'text-font': findFonts(map),
          'text-size': 12,
        },
        paint: {
          'text-color': theme.tokens.text.primary,
          'text-halo-color': theme.tokens.surface.deck,
          'text-halo-width': 1.5,
        },
      },
    ],
    layersDeps: [t, theme],
    data: {
      type: 'FeatureCollection',
      features: Object.values(geofences)
        .filter(
          (geofence) =>
            !geofence.attributes?.hide &&
            (excludeId == null || Number(geofence.id) !== Number(excludeId)),
        )
        .map((geofence) => geofenceToFeature(theme, geofence)),
    },
    dataDeps: [geofences, theme, excludeId],
  });

  return null;
};

export default MapGeofence;
