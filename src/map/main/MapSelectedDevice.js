import { useEffect } from 'react';
import { useSelector } from 'react-redux';
import useFeatures from '../../common/util/useFeatures';
import dimensions from '../../common/theme/dimensions';
import { map } from '../core/MapView';
import { usePrevious } from '../../reactHelper';
import { useAttributePreference } from '../../common/util/preferences';
import { toMapCoordinates } from '../core/mapUtil';
import { followZoom, MAP_ZOOM_CONTEXT } from '../core/mapZoom';

const MapSelectedDevice = () => {
  const features = useFeatures();
  const currentTime = useSelector((state) => state.devices.selectTime);
  const currentId = useSelector((state) => state.devices.selectedId);
  const previousTime = usePrevious(currentTime);
  const previousId = usePrevious(currentId);

  const selectZoom = useAttributePreference('web.selectZoom', 10);
  const mapFollow = useAttributePreference('mapFollow', false);
  // The server-configured minimum for a device selection, capped so it can never
  // fight the context zoom.
  const followFloor = Math.min(Math.max(selectZoom || 0, 0), MAP_ZOOM_CONTEXT);

  const position = useSelector((state) => state.session.positions[currentId]);

  const previousPosition = usePrevious(position);

  useEffect(() => {
    const positionChanged =
      position &&
      (!previousPosition ||
        position.latitude !== previousPosition.latitude ||
        position.longitude !== previousPosition.longitude);

    if (
      (currentId !== previousId ||
        currentTime !== previousTime ||
        (mapFollow && positionChanged)) &&
      position
    ) {
      map.easeTo({
        center: toMapCoordinates(position.longitude, position.latitude),
        zoom: Math.max(followZoom(map.getZoom()), followFloor),
        offset: [0, features.disableStatusCard ? 0 : -dimensions.popupMapOffset / 2],
      });
    }
  }, [
    currentId,
    previousId,
    currentTime,
    previousTime,
    mapFollow,
    position,
    previousPosition,
    selectZoom,
    followFloor,
    features.disableStatusCard,
  ]);

  return null;
};

export default MapSelectedDevice;
