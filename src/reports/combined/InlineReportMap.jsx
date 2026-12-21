import { Box, IconButton } from '@mui/material';
import CloseRoundedIcon from '@mui/icons-material/CloseRounded';
import MapView from '../../map/core/MapView';
import MapGeofence from '../../map/MapGeofence';
import MapMarkers from '../../map/MapMarkers';
import MapRoutePath from '../../map/MapRoutePath';
import MapRoutePoints from '../../map/MapRoutePoints';
import MapCamera from '../../map/MapCamera';
import MapScale from '../../map/MapScale';
import { hitArea } from './reportHelpers';

const InlineReportMap = ({
  cardKey,
  tok,
  openMapKey,
  renderedMapKey,
  switchingMapKey,
  selectedTrip,
  selectedTripRoute,
  selectedPin,
  toggleCardMap,
}) => {
  const isOpen = openMapKey === cardKey;
  const isRendered = renderedMapKey === cardKey;
  const isSwitchingOut = switchingMapKey === cardKey;

  return (
    <div
      onClick={(e) => e.stopPropagation()}
      role="presentation"
      inert={!isOpen}
      style={{
        display: 'grid',
        gridTemplateRows: isOpen ? '1fr' : '0fr',
        opacity: isOpen ? 1 : 0,
        pointerEvents: isOpen ? 'auto' : 'none',
        transition: isSwitchingOut
          ? 'grid-template-rows 0ms linear, opacity 0ms linear'
          : isOpen
            ? `grid-template-rows ${tok.motion.duration.modal}ms ${tok.motion.easing}, opacity ${tok.motion.duration.fast}ms ${tok.motion.easing}`
            : `grid-template-rows ${tok.motion.duration.swap}ms ${tok.motion.easing}, opacity ${tok.motion.duration.exit}ms ${tok.motion.easing}`,
      }}
    >
      <div style={{ overflow: 'hidden', minHeight: 0 }}>
        <Box sx={{ pt: '6px' }}>
          <Box
            className="inline-report-map"
            sx={{
              position: 'relative',
              height: 'clamp(230px, 34vh, 285px)',
              borderRadius: '12px',
              overflow: 'hidden',
              border: 'none',
              transform: isOpen ? 'scale(1)' : 'scale(0.985)',
              transition: isOpen
                ? `transform ${tok.motion.duration.modal}ms ${tok.motion.easing}`
                : `transform ${tok.motion.duration.swap}ms ${tok.motion.easing}`,
            }}
          >
            {isRendered && (
              <>
                <MapView>
                  <MapGeofence />
                  {selectedTrip && selectedTripRoute?.length > 0 && (
                    <>
                      <MapRoutePath positions={selectedTripRoute} />
                      <MapRoutePoints positions={selectedTripRoute} />
                    </>
                  )}
                  {selectedTrip && (
                    <MapMarkers
                      markers={[
                        {
                          latitude: selectedTripRoute?.[0]?.latitude ?? selectedTrip.startLat,
                          longitude: selectedTripRoute?.[0]?.longitude ?? selectedTrip.startLon,
                          image: 'start-success',
                        },
                        {
                          latitude:
                            selectedTripRoute?.[selectedTripRoute.length - 1]?.latitude ??
                            selectedTrip.endLat,
                          longitude:
                            selectedTripRoute?.[selectedTripRoute.length - 1]?.longitude ??
                            selectedTrip.endLon,
                          image: 'finish-error',
                        },
                      ].filter((m) => m.latitude != null && m.longitude != null)}
                    />
                  )}
                  {selectedPin && (
                    <MapMarkers
                      markers={[
                        {
                          latitude: selectedPin.latitude,
                          longitude: selectedPin.longitude,
                          image: 'default-info',
                        },
                      ]}
                    />
                  )}
                  {selectedTrip && selectedTripRoute?.length > 0 && (
                    <MapCamera positions={selectedTripRoute} />
                  )}
                  {selectedPin && (
                    <MapCamera latitude={selectedPin.latitude} longitude={selectedPin.longitude} />
                  )}
                </MapView>
                <MapScale />
                <IconButton
                  size="small"
                  aria-label="Collapse map preview"
                  title="Collapse map preview"
                  onClick={(e) => {
                    e.stopPropagation();
                    toggleCardMap(cardKey, {});
                  }}
                  sx={{
                    position: 'absolute',
                    top: 8,
                    right: 8,
                    zIndex: 5,
                    width: 36,
                    height: 36,
                    borderRadius: '12px',
                    '--omp-btn-rest-bg': tok.surface.glass,
                    backgroundColor: tok.surface.glass,
                    border: 'none',
                    color: tok.text.primary,
                    boxShadow: tok.shadow.deck,
                    backdropFilter: 'blur(10px)',
                    '@media (hover: hover) and (pointer: fine)': {
                      '&:hover': {
                        backgroundColor: tok.surface.glass,
                      },
                    },
                    '&:active:not(:disabled)': { transform: tok.press.icon },
                    ...hitArea,
                  }}
                >
                  <CloseRoundedIcon sx={{ fontSize: 16 }} />
                </IconButton>
              </>
            )}
          </Box>
        </Box>
      </div>
    </div>
  );
};

export default InlineReportMap;
