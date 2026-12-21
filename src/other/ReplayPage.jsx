import dayjs from 'dayjs';
import MapView from '../map/core/MapView';
import MapRoutePath from '../map/MapRoutePath';
import MapRoutePoints from '../map/MapRoutePoints';
import MapPositionMarkers from '../map/MapPositionMarkers';
import MapMarkers from '../map/MapMarkers';
import MapCamera from '../map/MapCamera';
import MapGeofence from '../map/MapGeofence';
import M3DatePickerModal from '../common/components/M3DatePickerModal';
import MapOverlay from '../map/overlay/MapOverlay';
import { BASE_INTERVAL_MS } from './replay/replayHelpers';
import { useReplayStyles } from './replay/replayStyles';
import { useReplayEngine } from './replay/useReplayEngine';
import ReplayDock from './replay/ReplayDock';

const ReplayPage = () => {
  const { classes, cx, theme } = useReplayStyles();
  const tok = theme.tokens;
  const engine = useReplayEngine();

  return (
    <div className={classes.root}>
      <MapView>
        <MapOverlay />
        <MapGeofence />
        <MapRoutePath positions={engine.positions} />
        <MapRoutePoints positions={engine.positions} onClick={engine.onPointClick} />
        {engine.positions.length >= 2 && (
          <MapMarkers
            markers={[
              {
                latitude: engine.positions[0].latitude,
                longitude: engine.positions[0].longitude,
                image: 'start-success',
              },
              {
                latitude: engine.positions[engine.positions.length - 1].latitude,
                longitude: engine.positions[engine.positions.length - 1].longitude,
                image: 'finish-error',
              },
            ]}
          />
        )}
        {engine.clampedIndex < engine.positions.length && (
          <MapPositionMarkers
            positions={[engine.positions[engine.clampedIndex]]}
            smoothDeviceId={engine.selectedDeviceId}
            smooth={{
              mode: 'replay',
              index: engine.clampedIndex,
              durationMs: Math.max(40, Math.round(BASE_INTERVAL_MS / engine.speed)),
              paused: !engine.playing,
              isScrubbing: engine.isScrubbing,
            }}
            onMarkerClick={engine.onMarkerClick}
            showStatus
          />
        )}
        <MapCamera positions={engine.positions} />
      </MapView>

      <ReplayDock classes={classes} cx={cx} tok={tok} engine={engine} />

      <M3DatePickerModal
        open={engine.dateModalOpen}
        value={engine.from}
        maxDate={dayjs().format('YYYY-MM-DD')}
        onClose={() => engine.setDateModalOpen(false)}
        onSelect={engine.selectDateString}
      />
    </div>
  );
};

export default ReplayPage;
