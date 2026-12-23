import { useEffect, useRef, useState, useCallback, useMemo } from 'react';
import { Box, IconButton, Tooltip } from '@mui/material';
import { useTheme } from '@mui/material/styles';
import DirectionsCarRoundedIcon from '@mui/icons-material/DirectionsCarRounded';
import MyLocationRoundedIcon from '@mui/icons-material/MyLocationRounded';
import OpenInFullRoundedIcon from '@mui/icons-material/OpenInFullRounded';
import * as maplibregl from 'maplibre-gl';
import { useDispatch, useSelector } from 'react-redux';
import { map } from '../core/MapView';
import { distanceMeters, toMapCoordinates } from '../core/mapUtil';
import { followZoom } from '../core/mapZoom';
import useUserLocation from '../../common/util/useUserLocation';
import { messagesActions } from '../../store';
import { triggerHaptic } from '../../common/util/haptics';
import {
  Z_LAYER,
  registerSheetCameraSync,
  registerStageSheetTarget,
} from '../../common/util/viewportStage';
import { glassSurfaceSx as buildGlassSurfaceSx } from '../../common/components/GlassSurface';

const FIT_BOTH_MIN_METERS = 120;
const SHEET_CAMERA_SPRING_MS = 340;
// Critically-damped spring curve matching DetentSheetShell (response: 0.22, dampingRatio: 1.0)
// so the vehicle on the map and the sheet edge glide in exact phase lock with zero hesitation.
const SHEET_SPRING_DECAY = 6.5;
const SHEET_SPRING_NORM = 1 - (1 + SHEET_SPRING_DECAY) * Math.exp(-SHEET_SPRING_DECAY);
const sheetSpringEasing = (t) => {
  if (t <= 0) return 0;
  if (t >= 1) return 1;
  return (1 - (1 + SHEET_SPRING_DECAY * t) * Math.exp(-SHEET_SPRING_DECAY * t)) / SHEET_SPRING_NORM;
};

const sheetCameraOffset = (hasCard, isCollapsed) => {
  if (!hasCard) return [0, 0];
  return typeof window !== 'undefined' && window.innerWidth < 900
    ? [0, isCollapsed ? -44 : -152]
    : [0, isCollapsed ? -44 : -155];
};

const LocatingSpinner = () => (
  <Box
    component="svg"
    viewBox="0 0 24 24"
    aria-hidden="true"
    sx={{
      width: 18,
      height: 18,
      display: 'block',
      animation: 'cielLocSpin 620ms linear infinite',
      '@keyframes cielLocSpin': {
        to: { transform: 'rotate(360deg)' },
      },
      '@media (prefers-reduced-motion: reduce)': {
        animationDuration: '1400ms',
      },
    }}
  >
    <path
      d="M21 12a9 9 0 1 1-6.219-8.56"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.4"
      strokeLinecap="round"
    />
  </Box>
);

/**
 * Unified vertical smoked-glass location controls for the Live Map.
 *
 * Mounted once in MainPage so card collapse/dismiss never unmounts or shifts
 * the controls:
 * - Desktop: fixed in the viewport's bottom-right corner (0px shift on card changes).
 * - Mobile: GPU-composited `translate3d` tracks StatusCard's live top edge via `controlsRef`.
 */
const MapLocationControls = ({
  position,
  hasDevice,
  hasStatusCard,
  desktop,
  anchorBottomRight = false,
  devicesOpen = false,
  hidden = false,
  onSelectVehicle,
}) => {
  const theme = useTheme();
  const tok = theme.tokens;
  const dispatch = useDispatch();
  const sheetCommand = useSelector((state) => state.ui.sheetCommand);
  const sheetCollapsed = useSelector((state) => state.ui.sheetDetent === 'collapsed');
  const { coords: userCoords, status: userLocStatus, requestLocation } = useUserLocation();

  const [focusMode, setFocusMode] = useState(hasStatusCard ? 'car' : 'free');
  const locating = userLocStatus === 'locating';

  // Sync default follow state when a device card is opened, switched, or retapped.
  useEffect(() => {
    if (hasStatusCard && position) {
      setFocusMode('car');
    } else if (!hasStatusCard) {
      setFocusMode((prev) => (prev === 'car' ? 'free' : prev));
    }
    // Only react to card open/close/device changes, not every GPS tick.
    // eslint-disable-next-line @eslint-react/exhaustive-deps
  }, [hasStatusCard, position?.deviceId]);

  useEffect(() => {
    if (sheetCommand?.type === 'expand') {
      setFocusMode('car');
    }
  }, [sheetCommand]);

  // Any manual map drag immediately clears active camera focus so state stays truthful.
  useEffect(() => {
    if (!map) return undefined;
    const onDragStart = () => setFocusMode('free');
    map.on('dragstart', onDragStart);
    return () => map.off('dragstart', onDragStart);
  }, []);

  const prevCameraDeviceIdRef = useRef(position?.deviceId ?? null);
  const prevSheetCollapsedRef = useRef(sheetCollapsed);
  const prevPositionRef = useRef(position);
  const prevFocusModeRef = useRef(focusMode);
  const prevHasCardRef = useRef(hasStatusCard);
  const cameraSyncStateRef = useRef({ focusMode, hasStatusCard, position });
  cameraSyncStateRef.current = { focusMode, hasStatusCard, position };

  // Imperative Frame-0 camera glide synchronized to DetentSheetShell's spring curve so
  // sheet expand/collapse never stalls Frame 0 on a synchronous Redux re-render.
  useEffect(() => {
    return registerSheetCameraSync((nextCollapsed) => {
      const { focusMode: mode, hasStatusCard: hasCard, position: pos } = cameraSyncStateRef.current;
      prevSheetCollapsedRef.current = nextCollapsed;
      if (mode === 'car' && hasCard && pos && map) {
        map.easeTo({
          center: toMapCoordinates(pos.longitude, pos.latitude),
          zoom: followZoom(map.getZoom()),
          offset: sheetCameraOffset(hasCard, nextCollapsed),
          duration: SHEET_CAMERA_SPRING_MS,
          easing: sheetSpringEasing,
        });
      }
    });
  }, []);

  // Follow Mode camera lock when tracking the selected vehicle.
  useEffect(() => {
    const devId = position?.deviceId ?? null;
    const onlyDetentChanged =
      prevCameraDeviceIdRef.current === devId &&
      prevPositionRef.current === position &&
      prevFocusModeRef.current === focusMode &&
      prevHasCardRef.current === hasStatusCard &&
      prevSheetCollapsedRef.current !== sheetCollapsed;
    const alreadySyncedDetent =
      prevCameraDeviceIdRef.current === devId &&
      prevPositionRef.current === position &&
      prevFocusModeRef.current === focusMode &&
      prevHasCardRef.current === hasStatusCard &&
      prevSheetCollapsedRef.current === sheetCollapsed;

    prevCameraDeviceIdRef.current = devId;
    prevSheetCollapsedRef.current = sheetCollapsed;
    prevPositionRef.current = position;
    prevFocusModeRef.current = focusMode;
    prevHasCardRef.current = hasStatusCard;

    if (alreadySyncedDetent) return;

    if (focusMode === 'car' && hasStatusCard && position && map) {
      map.easeTo({
        center: toMapCoordinates(position.longitude, position.latitude),
        zoom: followZoom(map.getZoom()),
        offset: sheetCameraOffset(hasStatusCard, sheetCollapsed),
        duration: onlyDetentChanged ? SHEET_CAMERA_SPRING_MS : 600,
        ...(onlyDetentChanged ? { easing: sheetSpringEasing } : {}),
      });
    }
  }, [focusMode, hasStatusCard, position, sheetCollapsed]);

  const canFitBoth = useMemo(() => {
    if (!position || !userCoords || userLocStatus !== 'active') return false;
    return (
      distanceMeters(
        position.latitude,
        position.longitude,
        userCoords.latitude,
        userCoords.longitude,
      ) >= FIT_BOTH_MIN_METERS
    );
  }, [position, userCoords, userLocStatus]);

  const handleCenterOnCar = useCallback(() => {
    triggerHaptic('selection');
    if (!hasStatusCard) {
      onSelectVehicle?.();
      setFocusMode('car');
      return;
    }
    if (position && map) {
      map.easeTo({
        center: toMapCoordinates(position.longitude, position.latitude),
        zoom: followZoom(map.getZoom()),
        offset: sheetCameraOffset(hasStatusCard, sheetCollapsed),
        duration: 600,
      });
      setFocusMode('car');
    }
  }, [hasStatusCard, onSelectVehicle, position, sheetCollapsed]);

  const handleCenterOnUser = useCallback(async () => {
    triggerHaptic('selection');
    try {
      const loc = await requestLocation();
      setFocusMode('me');
      if (map) {
        map.easeTo({
          center: toMapCoordinates(loc.longitude, loc.latitude),
          zoom: Math.max(map.getZoom(), 15),
          offset: sheetCameraOffset(hasStatusCard, sheetCollapsed),
          duration: 600,
        });
      }
    } catch (err) {
      dispatch(
        messagesActions.push({
          message: err?.message || 'Could not get your location',
          severity: 'warning',
        }),
      );
    }
  }, [requestLocation, hasStatusCard, sheetCollapsed, dispatch]);

  const handleFitBoth = useCallback(() => {
    if (!position || !userCoords || !map) return;
    triggerHaptic('selection');
    const carLngLat = toMapCoordinates(position.longitude, position.latitude);
    const userLngLat = toMapCoordinates(userCoords.longitude, userCoords.latitude);
    const bounds = new maplibregl.LngLatBounds();
    bounds.extend(carLngLat);
    bounds.extend(userLngLat);

    const bottomPad = desktop
      ? hasStatusCard
        ? sheetCollapsed
          ? 110
          : 260
        : 72
      : hasStatusCard
        ? sheetCollapsed
          ? 160
          : 380
        : 120;
    const leftPad = desktop && devicesOpen ? 396 : 48;

    map.fitBounds(bounds, {
      padding: { top: 84, right: 72, bottom: bottomPad, left: leftPad },
      maxZoom: 16,
      duration: 650,
    });
    setFocusMode('both');
  }, [position, userCoords, desktop, hasStatusCard, sheetCollapsed, devicesOpen]);

  const fast = tok.motion.duration.fast;
  const swap = tok.motion.duration.swap;
  const ease = tok.motion.easing;

  const glassSurfaceSx = buildGlassSurfaceSx(tok, 'chrome', {
    reducedShadow: tok.shadow.card,
  });

  const segmentBtnSx = (active) => ({
    position: 'relative',
    width: 34,
    height: 36,
    p: 0,
    borderRadius: '999px',
    backgroundColor: active ? tok.surface.navPill : 'transparent',
    boxShadow: active ? tok.shadow.navPill : 'none',
    color: active ? tok.accent.onGlassText : tok.text.secondary,
    '&::after': {
      content: '""',
      position: 'absolute',
      top: '50%',
      left: '50%',
      transform: 'translate(-50%, -50%)',
      width: 'max(100%, 44px)',
      height: 'max(100%, 44px)',
    },
    transition: `transform ${fast}ms ${ease}, background-color ${fast}ms ${ease}, color ${fast}ms ${ease}, box-shadow ${fast}ms ${ease}`,
    '@media (hover: hover) and (pointer: fine)': {
      '&:hover': {
        backgroundColor: active ? tok.surface.navPill : tok.surface.hoverSoft,
        color: active ? tok.accent.onGlassText : tok.text.primary,
      },
    },
    '&:active:not(:disabled)': {
      transform: tok.press.icon,
    },
    '@media (prefers-reduced-motion: reduce)': {
      transition: `background-color ${fast}ms ease, color ${fast}ms ease`,
      '&:active:not(:disabled)': { transform: 'none' },
    },
  });

  const controlsWrapRef = useRef(null);

  useEffect(() => {
    if (anchorBottomRight) return undefined;
    return registerStageSheetTarget(controlsWrapRef.current);
  }, [anchorBottomRight]);

  return (
    <Box
      ref={controlsWrapRef}
      data-testid="map-location-controls"
      aria-hidden={hidden || undefined}
      sx={{
        position: 'fixed',
        right: theme.spacing(1.75),
        bottom: desktop ? 24 : anchorBottomRight ? 36 : theme.dimensions.floatingSheetBottomCss,
        zIndex: Z_LAYER.mapChrome,
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        gap: '8px',
        pointerEvents: 'none',
        opacity: hidden ? 0 : 1,
        transform: anchorBottomRight
          ? 'none'
          : 'translate3d(0, calc(-1 * var(--ciel-sheet-offset, 0px)), 0)',
        transition: anchorBottomRight
          ? `opacity ${fast}ms ${ease}`
          : `transform var(--ciel-sheet-transition, 0ms linear), opacity ${fast}ms ${ease}`,
      }}
    >
      {/* Contextual Fit Both orb — slides in smoothly only when car & user are both known and apart */}
      {canFitBoth && (
        <Tooltip title="Fit vehicle & me" placement="left">
          <IconButton
            data-testid="map-fit-both-btn"
            aria-label="Show both vehicle and my location"
            aria-pressed={focusMode === 'both'}
            onClick={handleFitBoth}
            sx={{
              pointerEvents: hidden ? 'none' : 'auto',
              position: 'relative',
              width: 40,
              height: 40,
              p: 0,
              borderRadius: '999px',
              ...glassSurfaceSx,
              backgroundColor: focusMode === 'both' ? tok.surface.navPill : tok.surface.navGlass,
              color: focusMode === 'both' ? tok.accent.onGlassText : tok.text.secondary,
              transformOrigin: 'bottom center',
              opacity: 1,
              transform: 'translate3d(0, 0, 0) scale(1)',
              transition: `transform ${swap}ms ${ease}, opacity ${swap}ms ${ease}, background-color ${fast}ms ${ease}, color ${fast}ms ${ease}`,
              '@starting-style': {
                opacity: 0,
                transform: 'translate3d(0, 6px, 0) scale(0.92)',
              },
              '&::after': {
                content: '""',
                position: 'absolute',
                top: '50%',
                left: '50%',
                transform: 'translate(-50%, -50%)',
                width: 'max(100%, 44px)',
                height: 'max(100%, 44px)',
              },
              '@media (hover: hover) and (pointer: fine)': {
                '&:hover': {
                  backgroundColor: focusMode === 'both' ? tok.surface.navPill : tok.surface.hover,
                  color: focusMode === 'both' ? tok.accent.onGlassText : tok.text.primary,
                },
              },
              '&:active:not(:disabled)': {
                transform: tok.press.icon,
              },
              '@media (prefers-reduced-motion: reduce)': {
                transition: `opacity ${fast}ms ease, background-color ${fast}ms ease, color ${fast}ms ease`,
                '@starting-style': { opacity: 0, transform: 'none' },
                '&:active:not(:disabled)': { transform: 'none' },
              },
            }}
          >
            <OpenInFullRoundedIcon sx={{ fontSize: 18 }} />
          </IconButton>
        </Tooltip>
      )}

      {/* Unified vertical smoked-glass capsule: Vehicle + My Location */}
      <Box
        role="group"
        aria-label="Map location controls"
        sx={{
          pointerEvents: hidden ? 'none' : 'auto',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          width: 40,
          p: '3px',
          borderRadius: '999px',
          ...glassSurfaceSx,
        }}
      >
        {hasDevice && (
          <>
            <Tooltip
              title={
                focusMode === 'car' && hasStatusCard ? 'Following vehicle' : 'Center on vehicle'
              }
              placement="left"
            >
              <IconButton
                data-testid="map-center-vehicle-btn"
                aria-label="Center map on vehicle"
                aria-pressed={focusMode === 'car' && hasStatusCard}
                onClick={handleCenterOnCar}
                sx={segmentBtnSx(focusMode === 'car' && hasStatusCard)}
              >
                <DirectionsCarRoundedIcon sx={{ fontSize: 19 }} />
              </IconButton>
            </Tooltip>
            <Box
              aria-hidden="true"
              sx={{
                width: 20,
                height: '1px',
                my: '2px',
                backgroundColor: tok.surface.glassDivider,
                flexShrink: 0,
              }}
            />
          </>
        )}

        <Tooltip title={locating ? 'Locating…' : 'My location'} placement="left">
          <IconButton
            data-testid="map-my-location-btn"
            aria-label="Center map on my location"
            aria-pressed={focusMode === 'me' && userLocStatus === 'active'}
            onClick={handleCenterOnUser}
            sx={segmentBtnSx((focusMode === 'me' && userLocStatus === 'active') || locating)}
          >
            <Box
              sx={{
                display: 'grid',
                placeItems: 'center',
                transition: `filter ${fast}ms ease, opacity ${fast}ms ease`,
              }}
            >
              {locating ? <LocatingSpinner /> : <MyLocationRoundedIcon sx={{ fontSize: 19 }} />}
            </Box>
          </IconButton>
        </Tooltip>
      </Box>
    </Box>
  );
};

export default MapLocationControls;
