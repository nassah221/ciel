import { useEffect, useMemo, useRef, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  Box,
  Dialog,
  DialogActions,
  DialogContent,
  DialogContentText,
  DialogTitle,
  IconButton,
  Typography,
  useMediaQuery,
  useTheme,
} from '@mui/material';
import ArrowBackRoundedIcon from '@mui/icons-material/ArrowBackRounded';
import AddRoundedIcon from '@mui/icons-material/AddRounded';
import DeleteOutlineRoundedIcon from '@mui/icons-material/DeleteOutlineRounded';
import MyLocationRoundedIcon from '@mui/icons-material/MyLocationRounded';
import PlaceRoundedIcon from '@mui/icons-material/PlaceRounded';
import turfCircle from '@turf/circle';
import MapView, { map } from '../map/core/MapView';
import MapGeofence from '../map/MapGeofence';
import MapPositionMarkers from '../map/MapPositionMarkers';
import MapScale from '../map/MapScale';
import useMapLayer from '../map/core/useMapLayer';
import { fromMapCoordinates, toMapCoordinates } from '../map/core/mapUtil';
import { geofencesActions, messagesActions } from '../store';
import fetchOrThrow from '../common/util/fetchOrThrow';
import { triggerHaptic } from '../common/util/haptics';
import {
  ZONE_NAME_PRESETS,
  ZONE_RADIUS_PRESETS,
  ensureGeofenceRulesLinked,
  formatCircleArea,
  formatRadiusLabel,
  isParkWatch,
  isPositionInsideGeofence,
  parseCircleArea,
  syncGeofenceToManagedUsers,
} from '../common/util/geofenceTypes';

const FALLBACK_CENTER = { latitude: 24.8138, longitude: 67.0301 };
const DEFAULT_RADIUS = 250;
const EMPTY_COLLECTION = { type: 'FeatureCollection', features: [] };

const HIT_44 = {
  position: 'relative',
  '&::after': {
    content: '""',
    position: 'absolute',
    top: '50%',
    left: '50%',
    transform: 'translate(-50%, -50%)',
    width: 'max(100%, 44px)',
    height: 'max(100%, 44px)',
  },
};

// Radius (m) -> zoom that keeps the circle inside ~35% of the map box.
const zoomForRadius = (meters) => {
  const radius = Math.max(25, Number(meters) || 25);
  const scale = 156543.03 * Math.max(0.2, Math.cos((24.86 * Math.PI) / 180));
  return Math.min(18, Math.max(3, Math.log2(scale / (radius / 130))));
};

const ZonePreviewLayer = ({ theme, latitude, longitude, radius }) => {
  const data = useMemo(() => {
    if (latitude == null || longitude == null) {
      return EMPTY_COLLECTION;
    }
    const polygon = turfCircle(
      toMapCoordinates(longitude, latitude),
      Math.max(25, Number(radius) || 25),
      { steps: 64, units: 'meters' },
    );
    polygon.properties = {
      color: theme.tokens.accent.solid,
      fillOpacity: 0.15,
      width: 2.2,
      opacity: 1,
    };
    return { type: 'FeatureCollection', features: [polygon] };
  }, [latitude, longitude, radius, theme]);

  useMapLayer({
    layerGroup: 'route-line',
    layers: [
      {
        key: 'fill',
        type: 'fill',
        paint: {
          'fill-color': ['get', 'color'],
          'fill-opacity': ['get', 'fillOpacity'],
        },
      },
      {
        key: 'line',
        type: 'line',
        paint: {
          'line-color': ['get', 'color'],
          'line-width': ['get', 'width'],
          'line-opacity': ['get', 'opacity'],
        },
      },
    ],
    layersDeps: [theme],
    data,
    dataDeps: [data],
  });

  return null;
};

const GeofencesPage = () => {
  const theme = useTheme();
  const tok = theme.tokens;
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const params = useParams();
  const [searchParams] = useSearchParams();

  const geofences = useSelector((state) => state.geofences.items);
  const devices = useSelector((state) => state.devices.items);
  const positions = useSelector((state) => state.session.positions);
  const selectedDeviceId = useSelector((state) => state.devices.selectedId);

  const desktop = useMediaQuery(theme.breakpoints.up('md'));

  const [name, setName] = useState('');
  const [radius, setRadius] = useState(DEFAULT_RADIUS);
  // Text draft so clearing the field stays blank mid-edit instead of snapping to a value.
  const [radiusDraft, setRadiusDraft] = useState(String(DEFAULT_RADIUS));
  const [center, setCenter] = useState(FALLBACK_CENTER);
  const [circleMode, setCircleMode] = useState(true);
  const [selectedDevices, setSelectedDevices] = useState(() => new Set());
  const [initialDevices, setInitialDevices] = useState(() => new Set());
  const [linkedLoaded, setLinkedLoaded] = useState(false);
  const [saving, setSaving] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);

  // Radius changes from presets, zone loading or the slider keep the draft in step.
  useEffect(() => {
    setRadiusDraft(String(radius));
  }, [radius]);

  const savedZones = useMemo(
    () =>
      Object.values(geofences)
        .filter((geofence) => !isParkWatch(geofence))
        .sort((a, b) => (a.name || '').localeCompare(b.name || '')),
    [geofences],
  );

  const deviceList = useMemo(() => Object.values(devices), [devices]);

  const positionList = useMemo(() => Object.values(positions), [positions]);

  const requestedId = params.id || searchParams.get('id');
  const openedFromOutside = Boolean(params.id || searchParams.get('id') || searchParams.get('new'));

  const activeZone = requestedId
    ? geofences[requestedId] || geofences[Number(requestedId)] || null
    : null;

  const wantsNew = searchParams.get('new') === '1' || savedZones.length === 0;
  const mode = requestedId ? 'edit' : wantsNew ? 'create' : 'list';

  const livePosition = useMemo(() => {
    const requestedDevice = searchParams.get('deviceId');
    return (
      (requestedDevice != null &&
        positionList.find((item) => Number(item.deviceId) === Number(requestedDevice))) ||
      positionList.find((item) => Number(item.deviceId) === Number(selectedDeviceId)) ||
      positionList[0] ||
      null
    );
  }, [positionList, selectedDeviceId, searchParams]);

  const liveDevice = livePosition ? devices[livePosition.deviceId] : null;

  // Keep the MapLibre canvas matched to the map box on layout / mode changes.
  useEffect(() => {
    const timer = setTimeout(() => map.resize(), 60);
    return () => clearTimeout(timer);
  }, [mode, desktop, circleMode]);

  // Panning the map is the primary way of moving a zone: mirror the camera
  // centre into the form so the pin always sits on the saved coordinates.
  useEffect(() => {
    if (mode === 'list' || !circleMode) {
      return undefined;
    }
    const syncCenter = () => {
      const camera = map.getCenter();
      const [longitude, latitude] = fromMapCoordinates(camera.lng, camera.lat);
      setCenter((previous) =>
        previous.latitude === latitude && previous.longitude === longitude
          ? previous
          : { latitude, longitude },
      );
    };
    map.on('move', syncCenter);
    return () => map.off('move', syncCenter);
  }, [mode, circleMode]);

  // Load an existing zone into the editor.
  useEffect(() => {
    if (mode !== 'edit' || !activeZone) {
      return undefined;
    }
    setName(activeZone.name || '');
    setLinkedLoaded(false);
    const zoneCircle = parseCircleArea(activeZone.area);
    setCircleMode(Boolean(zoneCircle));
    if (zoneCircle) {
      setCenter({ latitude: zoneCircle.latitude, longitude: zoneCircle.longitude });
      setRadius(zoneCircle.radius);
      map.jumpTo({
        center: toMapCoordinates(zoneCircle.longitude, zoneCircle.latitude),
        zoom: zoomForRadius(zoneCircle.radius),
      });
    }
    let cancelled = false;
    Promise.all(
      deviceList.map((device) =>
        fetch(`api/geofences?deviceId=${device.id}`, {
          headers: { Accept: 'application/json' },
        })
          .then((response) => (response.ok ? response.json() : []))
          .catch(() => []),
      ),
    ).then((lists) => {
      if (cancelled) {
        return;
      }
      const linked = new Set(
        deviceList
          .filter((device, index) =>
            (lists[index] || []).some((item) => Number(item.id) === Number(activeZone.id)),
          )
          .map((device) => device.id),
      );
      setSelectedDevices(linked);
      setInitialDevices(linked);
      setLinkedLoaded(true);
    });
    return () => {
      cancelled = true;
    };
  }, [mode, activeZone, deviceList]);

  const createSeededRef = useRef({ devices: false, position: false });

  // Fresh zone: reset form state on entering create mode.
  useEffect(() => {
    if (mode !== 'create') {
      createSeededRef.current = { devices: false, position: false };
      return;
    }
    setName('');
    setRadius(DEFAULT_RADIUS);
    setCircleMode(true);
    setInitialDevices(new Set());
    setLinkedLoaded(true);
    if (deviceList.length > 0) {
      setSelectedDevices(new Set(deviceList.map((device) => device.id)));
      createSeededRef.current.devices = true;
    } else {
      setSelectedDevices(new Set());
      createSeededRef.current.devices = false;
    }
    const requestedDevice = searchParams.get('deviceId');
    const preferred =
      positionList.find((item) => Number(item.deviceId) === Number(requestedDevice)) ||
      positionList.find((item) => Number(item.deviceId) === Number(selectedDeviceId)) ||
      positionList[0];
    const target = preferred
      ? { latitude: preferred.latitude, longitude: preferred.longitude }
      : FALLBACK_CENTER;
    createSeededRef.current.position = Boolean(preferred);
    setCenter(target);
    map.jumpTo({
      center: toMapCoordinates(target.longitude, target.latitude),
      zoom: zoomForRadius(DEFAULT_RADIUS),
    });
    // eslint-disable-next-line @eslint-react/exhaustive-deps
  }, [mode]);

  // If devices or live positions hydrate asynchronously after direct entry to /geofences?new=1,
  // auto-select all vehicles and snap the initial center once before the user edits.
  useEffect(() => {
    if (mode !== 'create') return;
    if (!createSeededRef.current.devices && deviceList.length > 0) {
      createSeededRef.current.devices = true;
      setSelectedDevices(new Set(deviceList.map((device) => device.id)));
    }
    if (!createSeededRef.current.position && positionList.length > 0) {
      const requestedDevice = searchParams.get('deviceId');
      const preferred =
        positionList.find((item) => Number(item.deviceId) === Number(requestedDevice)) ||
        positionList.find((item) => Number(item.deviceId) === Number(selectedDeviceId)) ||
        positionList[0];
      if (preferred) {
        createSeededRef.current.position = true;
        const target = { latitude: preferred.latitude, longitude: preferred.longitude };
        setCenter(target);
        map.jumpTo({
          center: toMapCoordinates(target.longitude, target.latitude),
          zoom: zoomForRadius(radius),
        });
      }
    }
  }, [mode, deviceList, positionList, searchParams, selectedDeviceId, radius]);

  const applyRadius = (meters) => {
    const value = Math.min(10000, Math.max(25, Math.round(Number(meters) || 25)));
    setRadius(value);
    setRadiusDraft(String(value));
    map.easeTo({
      center: toMapCoordinates(center.longitude, center.latitude),
      zoom: zoomForRadius(value),
      duration: tok.motion.spring.expressiveDuration,
    });
    return value;
  };

  const commitRadiusDraft = () => {
    const parsed = Number.parseInt(radiusDraft.trim(), 10);
    if (!Number.isFinite(parsed)) {
      setRadiusDraft(String(radius));
      return radius;
    }
    return applyRadius(Math.min(10000, Math.max(25, parsed)));
  };

  const snapToVehicle = () => {
    if (!livePosition) {
      return;
    }
    map.easeTo({
      center: toMapCoordinates(livePosition.longitude, livePosition.latitude),
      zoom: Math.max(map.getZoom(), 15),
      duration: tok.motion.spring.expressiveDuration,
    });
  };

  const flyToZone = (zone) => {
    const zoneCircle = parseCircleArea(zone.area);
    if (!zoneCircle) {
      return;
    }
    map.easeTo({
      center: toMapCoordinates(zoneCircle.longitude, zoneCircle.latitude),
      zoom: zoomForRadius(zoneCircle.radius),
      duration: tok.motion.spring.expressiveDuration,
    });
  };

  const hasSpaBack = () => (window.history.state?.idx ?? 0) > 0;

  const goBack = () => {
    if (mode !== 'list' && savedZones.length > 0 && !openedFromOutside) {
      navigate('/geofences', { replace: true });
    } else if (hasSpaBack()) {
      navigate(-1);
    } else {
      navigate('/');
    }
  };

  const leaveEditor = () => {
    if (openedFromOutside && hasSpaBack()) {
      navigate(-1);
    } else {
      navigate('/geofences', { replace: true });
    }
  };

  const toggleDevice = (deviceId) => {
    setSelectedDevices((previous) => {
      const next = new Set(previous);
      if (next.has(deviceId)) {
        next.delete(deviceId);
      } else {
        next.add(deviceId);
      }
      return next;
    });
  };

  const ready = mode !== 'edit' || Boolean(activeZone);
  const canSave = ready && linkedLoaded && Boolean(name.trim()) && !saving;

  const handleSave = async () => {
    if (!canSave) {
      return;
    }
    const effectiveRadius = circleMode ? commitRadiusDraft() : radius;
    setSaving(true);
    try {
      const area = circleMode
        ? formatCircleArea(center.latitude, center.longitude, effectiveRadius)
        : activeZone.area;
      const response = activeZone
        ? await fetchOrThrow(`api/geofences/${activeZone.id}`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              ...activeZone,
              name: name.trim(),
              area,
              attributes: activeZone.attributes || {},
            }),
          })
        : await fetchOrThrow('api/geofences', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ name: name.trim(), area, attributes: {} }),
          });
      const saved = await response.json();
      dispatch(geofencesActions.update([saved]));

      const permissionCalls = [];
      deviceList.forEach((device) => {
        const wasLinked = initialDevices.has(device.id);
        const isLinked = selectedDevices.has(device.id);
        if (isLinked && !wasLinked) {
          permissionCalls.push(
            fetchOrThrow('api/permissions', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ deviceId: device.id, geofenceId: saved.id }),
            }),
          );
        } else if (!isLinked && wasLinked) {
          permissionCalls.push(
            fetchOrThrow('api/permissions', {
              method: 'DELETE',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ deviceId: device.id, geofenceId: saved.id }),
            }),
          );
        }
      });
      await Promise.all(permissionCalls);
      await Promise.all([
        ...deviceList
          .filter((device) => selectedDevices.has(device.id))
          .map((device) => ensureGeofenceRulesLinked(device.id)),
        syncGeofenceToManagedUsers(saved.id),
      ]);

      dispatch(
        messagesActions.push({
          message: activeZone ? 'Zone updated' : 'Zone saved',
          severity: 'success',
        }),
      );
      leaveEditor();
    } catch {
      dispatch(messagesActions.push({ message: 'Could not save zone', severity: 'error' }));
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!activeZone) {
      return;
    }
    setDeleteOpen(false);
    try {
      await fetchOrThrow(`api/geofences/${activeZone.id}`, { method: 'DELETE' });
      dispatch(geofencesActions.remove(activeZone.id));
      dispatch(messagesActions.push({ message: 'Zone deleted', severity: 'success' }));
      leaveEditor();
    } catch {
      dispatch(messagesActions.push({ message: 'Could not delete zone', severity: 'error' }));
    }
  };

  // Keyboard: Enter saves, Escape closes the dialog or leaves the editor.
  const keyboardRef = useRef({});
  keyboardRef.current = { mode, canSave, deleteOpen, save: handleSave, back: goBack };
  useEffect(() => {
    const onKeyDown = (event) => {
      const current = keyboardRef.current;
      if (event.key === 'Escape') {
        if (current.deleteOpen) {
          setDeleteOpen(false);
        } else if (current.mode !== 'list') {
          current.back();
        }
        return;
      }
      const isField = event.target?.tagName === 'INPUT' || event.target?.tagName === 'TEXTAREA';
      if (
        !event.defaultPrevented &&
        event.key === 'Enter' &&
        isField &&
        current.mode !== 'list' &&
        current.canSave
      ) {
        event.preventDefault();
        current.save();
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, []);

  const transition = `transform ${tok.motion.duration.fast}ms ${tok.motion.easing}, background-color ${tok.motion.duration.fast}ms ${tok.motion.easing}, color ${tok.motion.duration.fast}ms ${tok.motion.easing}, filter ${tok.motion.duration.fast}ms ${tok.motion.easing}`;

  const pillIdle = {
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    gap: '6px',
    border: 'none',
    cursor: 'pointer',
    font: 'inherit',
    backgroundColor: tok.control.fill,
    color: tok.text.primary,
    boxShadow: tok.shadow.button,
    borderRadius: '999px',
    transition,
    '@media (hover: hover) and (pointer: fine)': {
      '&:hover': { backgroundColor: tok.control.fillHover },
    },
    '&:active:not(:disabled)': { transform: tok.press.button },
  };

  const pillActive = {
    ...pillIdle,
    backgroundColor: tok.accent.soft,
    color: tok.accent.text,
    boxShadow: tok.shadow.badge,
    '@media (hover: hover) and (pointer: fine)': {
      '&:hover': { backgroundColor: tok.accent.softHover },
    },
  };

  const sectionLabel = {
    fontSize: '0.72rem',
    fontWeight: 600,
    letterSpacing: '0.01em',
    color: tok.text.secondary,
  };

  const renderZoneCard = (zone) => {
    const zoneCircle = parseCircleArea(zone.area);
    const inside = livePosition
      ? isPositionInsideGeofence(zone, livePosition.latitude, livePosition.longitude)
      : false;
    return (
      <Box key={zone.id} sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
        <Box
          component="button"
          type="button"
          onClick={() => navigate(`/settings/geofence/${zone.id}`)}
          sx={{
            ...pillIdle,
            flex: '1 1 auto',
            minWidth: 0,
            height: '52px',
            borderRadius: '12px',
            px: 1.5,
            justifyContent: 'space-between',
            textAlign: 'left',
            '&:active:not(:disabled)': { transform: tok.press.card },
          }}
        >
          <Box sx={{ display: 'flex', flexDirection: 'column', gap: '2px', minWidth: 0 }}>
            <Typography
              component="span"
              sx={{
                fontFamily: '"Geist", -apple-system, BlinkMacSystemFont, sans-serif',
                fontSize: '0.9rem',
                fontWeight: 800,
                lineHeight: 1.15,
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap',
              }}
            >
              {zone.name}
            </Typography>
            <Typography
              component="span"
              sx={{ fontSize: '0.72rem', fontWeight: 600, color: tok.text.secondary }}
            >
              {zoneCircle ? formatRadiusLabel(zoneCircle.radius) : 'Saved shape'}
            </Typography>
          </Box>
          {livePosition && (
            <Box
              component="span"
              sx={{
                flexShrink: 0,
                px: 1,
                py: '3px',
                borderRadius: '999px',
                fontSize: '0.68rem',
                fontWeight: 700,
                backgroundColor: inside ? tok.emerald.soft : tok.surface.well,
                color: inside ? tok.emerald.text : tok.text.secondary,
                boxShadow: inside ? tok.shadow.badge : 'none',
              }}
            >
              {inside ? 'Inside' : 'Outside'}
            </Box>
          )}
        </Box>
        {zoneCircle && (
          <IconButton
            aria-label={`Center on ${zone.name}`}
            onClick={() => flyToZone(zone)}
            sx={{
              ...HIT_44,
              flexShrink: 0,
              width: '40px',
              height: '40px',
              borderRadius: '12px',
              color: tok.text.secondary,
              backgroundColor: tok.control.fill,
              '--omp-btn-rest-bg': tok.control.fill,
              boxShadow: tok.shadow.button,
              '&:active': { transform: tok.press.icon },
            }}
          >
            <PlaceRoundedIcon sx={{ fontSize: 18 }} />
          </IconButton>
        )}
      </Box>
    );
  };

  const renderList = () => (
    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1.5, p: 2 }}>
      <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 1 }}>
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
          <IconButton
            aria-label="Back"
            onClick={() => (hasSpaBack() ? navigate(-1) : navigate('/'))}
            sx={{
              ...HIT_44,
              flexShrink: 0,
              width: '36px',
              height: '36px',
              borderRadius: '12px',
              color: tok.text.primary,
              backgroundColor: tok.control.fill,
              '--omp-btn-rest-bg': tok.control.fill,
              boxShadow: tok.shadow.button,
              '&:active': { transform: tok.press.icon },
            }}
          >
            <ArrowBackRoundedIcon sx={{ fontSize: 18 }} />
          </IconButton>
          <Typography
            component="h1"
            sx={{
              m: 0,
              fontFamily: '"Geist", -apple-system, BlinkMacSystemFont, sans-serif',
              fontSize: '0.95rem',
              fontWeight: 800,
              color: tok.text.primary,
            }}
          >
            Saved Zones
          </Typography>
        </Box>
        <Box
          component="button"
          type="button"
          onClick={() => navigate('/geofences?new=1')}
          sx={{
            ...pillActive,
            ...HIT_44,
            height: '32px',
            px: 1.5,
            fontSize: '0.76rem',
            fontWeight: 700,
          }}
        >
          <AddRoundedIcon sx={{ fontSize: 16 }} />
          New Zone
        </Box>
      </Box>
      {savedZones.map(renderZoneCard)}
      {savedZones.length > 0 && (
        <Typography sx={{ fontSize: '0.72rem', fontWeight: 600, color: tok.text.secondary }}>
          {liveDevice
            ? `${liveDevice.name} is ${savedZones.some((zone) => isPositionInsideGeofence(zone, livePosition.latitude, livePosition.longitude)) ? 'inside a zone' : 'outside every zone'}`
            : 'No live position yet'}
        </Typography>
      )}
    </Box>
  );

  const renderEditor = () => (
    <Box
      sx={{
        display: 'flex',
        flexDirection: 'column',
        gap: desktop ? 1.5 : 1,
        px: 2,
        py: desktop ? 1.5 : 1.25,
      }}
    >
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
        <IconButton
          aria-label="Back"
          onClick={goBack}
          sx={{
            ...HIT_44,
            flexShrink: 0,
            width: '36px',
            height: '36px',
            borderRadius: '12px',
            color: tok.text.primary,
            backgroundColor: tok.control.fill,
            '--omp-btn-rest-bg': tok.control.fill,
            boxShadow: tok.shadow.button,
            '&:active': { transform: tok.press.icon },
          }}
        >
          <ArrowBackRoundedIcon sx={{ fontSize: 18 }} />
        </IconButton>
        <Typography
          component="h1"
          sx={{
            flex: '1 1 auto',
            minWidth: 0,
            m: 0,
            fontFamily: '"Geist", -apple-system, BlinkMacSystemFont, sans-serif',
            fontSize: '0.95rem',
            fontWeight: 800,
            color: tok.text.primary,
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            whiteSpace: 'nowrap',
          }}
        >
          {mode === 'edit' ? 'Edit Zone' : 'New Zone'}
        </Typography>
        {savedZones.length > 0 && (
          <Box
            component="button"
            type="button"
            onClick={() => navigate('/geofences', { replace: true })}
            sx={{
              ...pillIdle,
              ...HIT_44,
              height: '30px',
              px: 1.25,
              fontSize: '0.72rem',
              fontWeight: 700,
            }}
          >
            All Zones
          </Box>
        )}
        {mode === 'edit' && activeZone && (
          <Box
            component="button"
            type="button"
            onClick={() => setDeleteOpen(true)}
            sx={{
              ...pillIdle,
              ...HIT_44,
              height: '30px',
              px: 1.25,
              fontSize: '0.72rem',
              fontWeight: 700,
              backgroundColor: tok.crimson.soft,
              color: tok.crimson.text,
              boxShadow: tok.shadow.badge,
              '@media (hover: hover) and (pointer: fine)': {
                '&:hover': { backgroundColor: tok.crimson.softHover },
              },
            }}
          >
            Delete
          </Box>
        )}
      </Box>

      <Box sx={{ display: 'flex', flexDirection: 'column', gap: '5px' }}>
        <Typography sx={sectionLabel}>Zone name</Typography>
        <Box
          component="input"
          type="text"
          aria-label="Zone name"
          value={name}
          onChange={(event) => setName(event.target.value)}
          placeholder="Zone name (e.g. Home)"
          sx={{
            width: '100%',
            height: desktop ? '40px' : '36px',
            px: 1.5,
            border: 'none',
            outline: 'none',
            borderRadius: '10px',
            backgroundColor: tok.surface.input,
            color: tok.text.primary,
            fontSize: '1rem',
            fontFamily: 'inherit',
            boxSizing: 'border-box',
            caretColor: tok.accent.solid,
            transition: `background-color ${tok.motion.duration.fast}ms ${tok.motion.easing}`,
            '&::-webkit-input-placeholder': { color: tok.text.secondary, opacity: 1 },
            '&::-moz-placeholder': { color: tok.text.secondary, opacity: 1 },
            '&:focus': {
              backgroundColor: tok.surface.inputFocus,
              boxShadow: `0 0 0 2px ${tok.focusRing}`,
            },
          }}
        />
        <Box sx={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
          {ZONE_NAME_PRESETS.map((preset) => (
            <Box
              key={preset}
              component="button"
              type="button"
              aria-pressed={name === preset}
              onClick={() => {
                triggerHaptic('selection');
                setName(preset);
              }}
              sx={{
                ...(name === preset ? pillActive : pillIdle),
                ...HIT_44,
                height: '30px',
                px: 1.25,
                fontSize: '0.72rem',
                fontWeight: 700,
              }}
            >
              {preset}
            </Box>
          ))}
        </Box>
      </Box>

      <Box sx={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
        <Typography sx={sectionLabel}>Radius</Typography>
        <Box sx={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
          {ZONE_RADIUS_PRESETS.map((preset) => (
            <Box
              key={preset}
              component="button"
              type="button"
              aria-pressed={radius === preset}
              onClick={() => {
                triggerHaptic('selection');
                applyRadius(preset);
              }}
              sx={{
                ...(radius === preset ? pillActive : pillIdle),
                ...HIT_44,
                height: '30px',
                px: 1.25,
                fontSize: '0.72rem',
                fontWeight: 700,
              }}
            >
              {formatRadiusLabel(preset)}
            </Box>
          ))}
          <Box
            sx={{
              flex: '1 1 80px',
              minWidth: '80px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'flex-end',
              gap: '4px',
              height: '34px',
              px: 1.25,
              borderRadius: '10px',
              backgroundColor: tok.surface.input,
              '&:focus-within': {
                backgroundColor: tok.surface.inputFocus,
                boxShadow: `0 0 0 2px ${tok.focusRing}`,
              },
            }}
          >
            <Box
              component="input"
              type="number"
              aria-label="Zone radius in meters"
              inputMode="numeric"
              min={25}
              max={10000}
              value={radiusDraft}
              onChange={(event) => {
                const next = event.target.value;
                setRadiusDraft(next);
                const parsed = Number.parseInt(next.trim(), 10);
                if (Number.isFinite(parsed) && parsed >= 25 && parsed <= 10000) {
                  setRadius(parsed);
                }
              }}
              onBlur={commitRadiusDraft}
              onKeyDown={(event) => {
                if (event.key === 'Enter') {
                  const trimmed = radiusDraft.trim();
                  const parsed = Number.parseInt(trimmed, 10);
                  const needsClamp =
                    !Number.isFinite(parsed) ||
                    parsed < 25 ||
                    parsed > 10000 ||
                    trimmed !== String(radius);
                  if (needsClamp) {
                    event.preventDefault();
                    commitRadiusDraft();
                  }
                }
              }}
              sx={{
                flex: '1 1 0',
                minWidth: 0,
                border: 'none',
                outline: 'none',
                background: 'transparent',
                color: tok.text.primary,
                fontSize: '0.82rem',
                fontWeight: 700,
                fontFamily: 'inherit',
                textAlign: 'right',
                MozAppearance: 'textfield',
                '&::-webkit-outer-spin-button': { WebkitAppearance: 'none', margin: 0 },
                '&::-webkit-inner-spin-button': { WebkitAppearance: 'none', margin: 0 },
              }}
            />
            <Typography
              component="span"
              sx={{ fontSize: '0.72rem', fontWeight: 600, color: tok.text.secondary }}
            >
              m
            </Typography>
          </Box>
        </Box>
      </Box>

      <Box sx={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
        <Typography sx={sectionLabel}>Vehicles</Typography>
        <Box sx={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
          {deviceList.map((device) => {
            const isSelected = selectedDevices.has(device.id);
            return (
              <Box
                key={device.id}
                component="button"
                type="button"
                aria-pressed={isSelected}
                onClick={() => {
                  triggerHaptic('selection');
                  toggleDevice(device.id);
                }}
                sx={{
                  ...(isSelected ? pillActive : pillIdle),
                  ...HIT_44,
                  height: '30px',
                  px: 1.25,
                  fontSize: '0.72rem',
                  fontWeight: 700,
                }}
              >
                {device.name}
              </Box>
            );
          })}
          {deviceList.length === 0 && (
            <Typography sx={{ fontSize: '0.72rem', fontWeight: 600, color: tok.text.secondary }}>
              No vehicles yet
            </Typography>
          )}
        </Box>
      </Box>

      {!circleMode && (
        <Box sx={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
          <Typography sx={sectionLabel}>Saved shape</Typography>
          <Typography sx={{ fontSize: '0.75rem', fontWeight: 600, color: tok.text.secondary }}>
            This zone was drawn as a polygon. Keep it, or replace it with a circle at the map
            centre.
          </Typography>
          <Box
            component="button"
            type="button"
            onClick={() => {
              setCircleMode(true);
              const camera = map.getCenter();
              const [longitude, latitude] = fromMapCoordinates(camera.lng, camera.lat);
              setCenter({ latitude, longitude });
              applyRadius(radius);
            }}
            sx={{
              ...pillIdle,
              ...HIT_44,
              alignSelf: 'flex-start',
              height: '30px',
              px: 1.25,
              fontSize: '0.72rem',
              fontWeight: 700,
            }}
          >
            Reset as circle here
          </Box>
        </Box>
      )}

      <Box
        component="button"
        type="button"
        disabled={!canSave}
        onClick={handleSave}
        sx={{
          width: '100%',
          height: desktop ? '42px' : '38px',
          border: 'none',
          cursor: canSave ? 'pointer' : 'default',
          borderRadius: '999px',
          backgroundColor: tok.accent.solid,
          color: tok.accent.onSolid,
          boxShadow: tok.shadow.primary,
          fontFamily: '"Geist", -apple-system, BlinkMacSystemFont, sans-serif',
          fontSize: '0.82rem',
          fontWeight: 800,
          transition,
          '@media (hover: hover) and (pointer: fine)': {
            '&:hover:not(:disabled)': { filter: 'brightness(1.06)' },
          },
          '&:active:not(:disabled)': { transform: tok.press.button },
          '&:disabled': {
            boxShadow: 'none',
            opacity: 1,
            backgroundColor: tok.control.disabledBg,
            color: tok.control.disabledText,
          },
        }}
      >
        {saving ? 'Saving…' : 'Save Zone'}
      </Box>
    </Box>
  );

  const contentSx = desktop
    ? {
        width: 380,
        flexShrink: 0,
        display: 'flex',
        flexDirection: 'column',
        backgroundColor: tok.surface.deck,
        backgroundImage: tok.surface.cardSheen,
        boxShadow: tok.shadow.card,
        zIndex: 2,
        overflowY: 'auto',
      }
    : {
        position: 'fixed',
        left: 12,
        right: 12,
        bottom: (t) => t.dimensions.floatingSheetBottomCss,
        mx: 'auto',
        maxWidth: (t) => t.dimensions.mobileFloatingMaxWidth,
        // Keep the sheet's top edge safely below the 50%-centered zone pin across mobile viewports.
        maxHeight: 'min(44dvh, calc(50dvh - 102px))',
        zIndex: 5,
        overflowY: 'auto',
        paddingBottom: '12px',
        backgroundColor: tok.surface.sheetGlass,
        backgroundImage: tok.surface.glassSheen,
        backdropFilter: tok.glass.sheetFilter,
        WebkitBackdropFilter: tok.glass.sheetFilter,
        '@media (prefers-reduced-transparency: reduce)': {
          backgroundColor: tok.surface.deck,
          backgroundImage: 'none',
          backdropFilter: 'none',
          WebkitBackdropFilter: 'none',
        },
        '@media (prefers-contrast: more)': {
          backgroundColor: tok.surface.deck,
          backgroundImage: 'none',
          backdropFilter: 'none',
          WebkitBackdropFilter: 'none',
          border: tok.glass.contrastBorder,
        },
        borderRadius: '24px',
        boxShadow: tok.shadow.glassSheet,
        transition: `box-shadow ${tok.motion.duration.fast}ms ${tok.motion.easing}`,
      };

  const content = <Box sx={contentSx}>{mode === 'list' ? renderList() : renderEditor()}</Box>;

  const showPin = mode !== 'list' && circleMode;

  return (
    <Box
      sx={{
        display: 'flex',
        flexDirection: desktop ? 'row' : 'column',
        height: '100%',
        backgroundColor: tok.surface.page,
      }}
    >
      {desktop && content}
      <Box
        sx={{
          flex: 1,
          minHeight: desktop ? 0 : 220,
          position: 'relative',
          overflow: 'hidden',
        }}
      >
        <MapView>
          <MapGeofence
            excludeId={mode === 'edit' && showPin && activeZone ? activeZone.id : null}
          />
          <MapPositionMarkers positions={positionList} showStatus />
          <MapScale />
          {showPin && (
            <ZonePreviewLayer
              theme={theme}
              latitude={center.latitude}
              longitude={center.longitude}
              radius={radius}
            />
          )}
        </MapView>

        {livePosition && (
          <Box
            component="button"
            type="button"
            onClick={snapToVehicle}
            sx={{
              ...pillIdle,
              ...HIT_44,
              position: 'absolute',
              right: '12px',
              ...(desktop ? { bottom: '48px' } : { top: '12px' }),
              height: '36px',
              px: 1.5,
              fontSize: '0.74rem',
              fontWeight: 700,
              backgroundColor: tok.surface.navGlass,
              backgroundImage: tok.surface.glassSheen,
              backdropFilter: tok.glass.chromeFilter,
              WebkitBackdropFilter: tok.glass.chromeFilter,
              boxShadow: tok.shadow.floatingNav,
            }}
          >
            <MyLocationRoundedIcon sx={{ fontSize: 16 }} />
            {`Snap to ${liveDevice?.name || 'vehicle'}`}
          </Box>
        )}

        {showPin && (
          <Box
            data-testid="zone-center-pin"
            sx={{
              position: 'absolute',
              left: '50%',
              top: '50%',
              transform: 'translate(-50%, -100%)',
              pointerEvents: 'none',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              gap: '4px',
            }}
          >
            <Box
              sx={{
                px: 1.1,
                py: '3px',
                borderRadius: '999px',
                backgroundColor: tok.surface.navGlass,
                backgroundImage: tok.surface.glassSheen,
                backdropFilter: tok.glass.chromeFilter,
                WebkitBackdropFilter: tok.glass.chromeFilter,
                color: tok.accent.onGlassText,
                boxShadow: tok.shadow.floatingNav,
                fontFamily: tok.font?.mono,
                fontSize: '0.7rem',
                fontWeight: 600,
                whiteSpace: 'nowrap',
              }}
            >
              {formatRadiusLabel(radius)}
            </Box>
            <PlaceRoundedIcon sx={{ fontSize: 38, color: tok.accent.solid, mb: '-3px' }} />
          </Box>
        )}
      </Box>
      {!desktop && content}

      <Dialog
        open={deleteOpen}
        onClose={() => setDeleteOpen(false)}
        slotProps={{
          paper: {
            sx: {
              borderRadius: '24px',
              backgroundColor: tok.surface.sheetGlass,
              backgroundImage: tok.surface.glassSheen,
              backdropFilter: tok.glass.sheetFilter,
              WebkitBackdropFilter: tok.glass.sheetFilter,
              '@media (prefers-reduced-transparency: reduce)': {
                backgroundColor: tok.surface.deck,
                backgroundImage: 'none',
                backdropFilter: 'none',
                WebkitBackdropFilter: 'none',
              },
              '@media (prefers-contrast: more)': {
                backgroundColor: tok.surface.deck,
                backgroundImage: 'none',
                backdropFilter: 'none',
                WebkitBackdropFilter: 'none',
                border: tok.glass.contrastBorder,
              },
              boxShadow: tok.shadow.glassSheet,
            },
          },
        }}
      >
        <DialogTitle
          sx={{
            fontFamily: '"Geist", -apple-system, BlinkMacSystemFont, sans-serif',
            fontSize: '0.95rem',
            fontWeight: 800,
            color: tok.text.primary,
          }}
        >
          Delete Zone?
        </DialogTitle>
        <DialogContent>
          <DialogContentText sx={{ fontSize: '0.82rem', color: tok.text.secondary }}>
            {`${activeZone?.name || 'This zone'} stops sending enter and exit alerts for every linked vehicle.`}
          </DialogContentText>
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2.5, pt: 0.5, gap: 1 }}>
          <Box
            component="button"
            type="button"
            onClick={() => setDeleteOpen(false)}
            sx={{
              ...pillIdle,
              ...HIT_44,
              height: '34px',
              px: 1.5,
              fontSize: '0.76rem',
              fontWeight: 700,
            }}
          >
            Cancel
          </Box>
          <Box
            component="button"
            type="button"
            onClick={handleDelete}
            sx={{
              ...pillIdle,
              ...HIT_44,
              height: '34px',
              px: 1.5,
              fontSize: '0.76rem',
              fontWeight: 700,
              backgroundColor: tok.crimson.soft,
              color: tok.crimson.text,
              boxShadow: tok.shadow.badge,
              '@media (hover: hover) and (pointer: fine)': {
                '&:hover': { backgroundColor: tok.crimson.softHover },
              },
            }}
          >
            <DeleteOutlineRoundedIcon sx={{ fontSize: 16 }} />
            Delete
          </Box>
        </DialogActions>
      </Dialog>
    </Box>
  );
};

export default GeofencesPage;
