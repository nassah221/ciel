import { useCallback, useEffect } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { map } from './core/MapView';
import MapMarkers from './MapMarkers';
import { formatTime, isFuelCutPosition } from '../common/util/formatter';
import { speedFromKnots, speedUnitString } from '../common/util/converter';
import { mapIconKey, mapImages, resolveMarkerColor } from './core/preloadImages';
import { resolveVehiclePreset } from '../common/util/vehicleModels';
import { useAttributePreference } from '../common/util/preferences';
import { useTranslation } from '../common/components/LocalizationProvider';
import { fromMapCoordinates } from './core/mapUtil';
import { uiActions } from '../store';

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
  const dispatch = useDispatch();
  const devices = useSelector((state) => state.devices.items);
  const selectedDeviceId = useSelector((state) => state.devices.selectedId);
  const user = useSelector((state) => state.session.user);

  const mapCluster = useAttributePreference('mapCluster', true);
  const directionType = useAttributePreference('mapDirection', 'selected');
  const vehicleIconPref = useAttributePreference('vehicleIcon', '');
  const vehicleColorPref = useAttributePreference('vehicleColor', 'auto');
  const speedUnit = useAttributePreference('speedUnit', 'kmh');
  const t = useTranslation();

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
    const ignition = Boolean(position.attributes?.ignition);
    const speedKnots = Number(position.speed || 0);
    const isActuallyMoving = speedKnots > 0.5;
    const isActive = ignition || isActuallyMoving;
    const moving = ignition || speedKnots > 1;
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
        device.attributes?.iconColor ||
        'auto';
      if (!showStatus && customPinColor === 'auto') return 'info';
      return resolveMarkerColor(customPinColor, {
        moving,
        online: device.status === 'online',
        alarm: Boolean(position.attributes?.alarm || isFuelCutPosition(position)),
      });
    };
    const color = getDynamicColor();
    const rawCategory = vehicleIconPref || device.category || 'car';
    const iconCategory =
      rawCategory === 'navigation' || rawCategory === 'pin' || rawCategory === 'default'
        ? 'car'
        : rawCategory;
    const key = mapIconKey(iconCategory);
    const preset = resolveVehiclePreset(device, user);
    const vehicleState = isActive ? 'active' : 'idle';
    const topDownKey = preset?.topSrc ? `vehicle-top-${preset.id}-${vehicleState}` : null;
    const useTopDownVehicle = Boolean(
      topDownKey &&
      mapImages[topDownKey] &&
      (!vehicleIconPref || vehicleIconPref === 'car' || vehicleIconPref === 'default'),
    );
    const isSelectedLive = position.deviceId === selectedDeviceId && !smoothDeviceId;
    const speedVal = Math.round(speedFromKnots(speedKnots, speedUnit));
    const speedLabel =
      isActuallyMoving && speedVal > 0 ? `${speedVal} ${speedUnitString(speedUnit, t)}` : '';
    const titles = { name: device.name, fixTime: formatTime(position.fixTime, 'seconds') };
    return {
      id: position.id,
      deviceId: position.deviceId,
      latitude: position.latitude,
      longitude: position.longitude,
      fixTime: position.fixTime,
      course: position.course,
      image: useTopDownVehicle ? 'empty-glyph' : showDirection ? `glyph-${key}` : `${key}-${color}`,
      directionImage: useTopDownVehicle ? topDownKey : `direction-${color}`,
      title: isSelectedLive ? speedLabel : titles[titleField || 'name'],
      rotation: position.course,
      direction: useTopDownVehicle ? true : showDirection,
      pulse: Boolean(useTopDownVehicle && (isSelectedLive || moving) && isActive),
      pulseColor: '#4ADE9A',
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
      dispatch(uiActions.requestExpandSheet(properties.deviceId));
      onMarkerClick?.(properties.id, properties.deviceId);
    },
    [dispatch, onMarkerClick],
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
