import { useCallback, useEffect } from 'react';
import { useSelector } from 'react-redux';
import { map } from './core/MapView';
import MapMarkers from './MapMarkers';
import { formatTime } from '../common/util/formatter';
import { mapIconKey, MARKER_PALETTE } from './core/preloadImages';
import { useAttributePreference } from '../common/util/preferences';
import { fromMapCoordinates } from './core/mapUtil';

const MapPositionMarkers = ({
  positions,
  onMapClick,
  onMarkerClick,
  showStatus,
  selectedPosition,
  titleField,
  disabled,
  smooth,
  smoothDeviceId,
}) => {
  const devices = useSelector((state) => state.devices.items);
  const selectedDeviceId = useSelector((state) => state.devices.selectedId);

  const mapCluster = useAttributePreference('mapCluster', true);
  const directionType = useAttributePreference('mapDirection', 'selected');
  const vehicleIconPref = useAttributePreference('vehicleIcon', '');
  const vehicleColorPref = useAttributePreference('vehicleColor', 'auto');

  const onMapClickCallback = useCallback(
    (event) => {
      if (!event.defaultPrevented && onMapClick) {
        const [longitude, latitude] = fromMapCoordinates(event.lngLat.lng, event.lngLat.lat);
        onMapClick(latitude, longitude);
      }
    },
    [onMapClick],
  );

  useEffect(() => {
    map.on('click', onMapClickCallback);
    return () => map.off('click', onMapClickCallback);
  }, [onMapClickCallback]);

  const buildMarker = (position) => {
    const device = devices[position.deviceId];
    const moving = Boolean(position.attributes?.ignition) || (position.speed || 0) > 1;
    let showDirection;
    switch (directionType) {
      case 'none':
        showDirection = false;
        break;
      case 'all':
        showDirection = true;
        break;
      default:
        showDirection =
          selectedPosition?.id === position.id || position.deviceId === selectedDeviceId || moving;
        break;
    }
    const getDynamicColor = () => {
      const customPinColor =
        (vehicleColorPref && vehicleColorPref !== 'auto' ? vehicleColorPref : null) ||
        device.attributes?.iconColor;
      if (customPinColor && customPinColor !== 'auto' && MARKER_PALETTE[customPinColor]) {
        return customPinColor;
      }
      if (!showStatus) return 'info';
      if (device.status !== 'online') return 'neutral';
      const rawSt = position.attributes?.status;
      if (position.attributes?.alarm || (typeof rawSt === 'number' && (rawSt & 134217728) === 0)) {
        return 'error';
      }
      if (moving) return 'success';
      return 'info';
    };
    const color = getDynamicColor();
    const rawCategory = vehicleIconPref || device.category || 'car';
    const iconCategory =
      rawCategory === 'navigation' || rawCategory === 'pin' || rawCategory === 'default'
        ? 'car'
        : rawCategory;
    const key = mapIconKey(iconCategory);
    const titles = { name: device.name, fixTime: formatTime(position.fixTime, 'seconds') };
    return {
      id: position.id,
      deviceId: position.deviceId,
      latitude: position.latitude,
      longitude: position.longitude,
      fixTime: position.fixTime,
      course: position.course,
      image: showDirection ? `glyph-${key}` : `${key}-${color}`,
      directionImage: `direction-${color}`,
      title: titles[titleField || 'name'],
      rotation: position.course,
      direction: showDirection,
    };
  };

  // The smooth layer must contain the animated marker's device, even when the
  // page's device (Replay) is not the Redux-selected one.
  const smoothTargetId = smoothDeviceId ?? selectedDeviceId;
  const smoothTarget = smooth ? positions.find((it) => it.deviceId === smoothTargetId) : undefined;
  const smoothConfig = smooth?.mode
    ? {
        mode: smooth.mode,
        sequenceKey: smooth.mode === 'replay' ? smooth.index : smoothTarget?.id,
        durationMs: smooth.durationMs,
        paused: smooth.paused,
        isScrubbing: smooth.isScrubbing,
      }
    : undefined;

  const markers = positions.filter((it) => devices.hasOwnProperty(it.deviceId)).map(buildMarker);

  const onClick = useCallback(
    (properties) => {
      window.dispatchEvent(
        new CustomEvent('traccar-expand-sheet', { detail: { deviceId: properties.deviceId } }),
      );
      onMarkerClick?.(properties.id, properties.deviceId);
    },
    [onMarkerClick],
  );

  return (
    <>
      <MapMarkers
        markers={markers.filter((it) => it.deviceId !== selectedDeviceId)}
        showTitles
        direction
        cluster={mapCluster}
        onClick={onClick}
        disabled={disabled}
      />
      <MapMarkers
        markers={markers.filter((it) => it.deviceId === smoothTargetId)}
        showTitles
        direction
        smooth={smoothConfig}
        onClick={onClick}
        disabled={disabled}
      />
    </>
  );
};

export default MapPositionMarkers;
