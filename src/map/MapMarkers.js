import { useCallback, useRef } from 'react';
import { useTheme } from '@mui/material/styles';
import { useMediaQuery } from '@mui/material';
import { map } from './core/MapView';
import useMapLayer from './core/useMapLayer';
import useSmoothMarker from './core/useSmoothMarker';
import { useAttributePreference } from '../common/util/preferences';
import { useCatchCallback } from '../reactHelper';
import { findFonts, toMapCoordinates } from './core/mapUtil';

const onMouseEnter = () => (map.getCanvas().style.cursor = 'pointer');
const onMouseLeave = () => (map.getCanvas().style.cursor = '');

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
          'text-offset': [0, -2.35 * iconScale],
          'text-font': findFonts(map),
          'text-size': 12,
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
            'text-halo-color': theme.tokens.surface.deck,
            'text-halo-width': 2,
            'text-halo-blur': 0.5,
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

  return null;
};

export default MapMarkers;
