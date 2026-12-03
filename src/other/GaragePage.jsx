import { useEffect, useMemo, useRef, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { useNavigate, useSearchParams } from 'react-router-dom';
import dayjs from 'dayjs';
import {
  Box,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogContentText,
  DialogTitle,
  IconButton,
  Menu,
  MenuItem,
  Paper,
  Tooltip,
  Typography,
  useMediaQuery,
  useTheme,
} from '@mui/material';
import AddRoundedIcon from '@mui/icons-material/AddRounded';
import DeleteOutlineRoundedIcon from '@mui/icons-material/DeleteOutlineRounded';
import DirectionsCarRoundedIcon from '@mui/icons-material/DirectionsCarRounded';
import InfoRoundedIcon from '@mui/icons-material/InfoRounded';
import KeyboardArrowDownRoundedIcon from '@mui/icons-material/KeyboardArrowDownRounded';
import LocalGasStationRoundedIcon from '@mui/icons-material/LocalGasStationRounded';
import PowerSettingsNewRoundedIcon from '@mui/icons-material/PowerSettingsNewRounded';
import SettingsRemoteRoundedIcon from '@mui/icons-material/SettingsRemoteRounded';
import SettingsRoundedIcon from '@mui/icons-material/SettingsRounded';
import ShieldRoundedIcon from '@mui/icons-material/ShieldRounded';

import BottomMenu from '../common/components/BottomMenu';
import FuelLogSheet from '../common/components/FuelLogSheet';
import VehicleModelPicker from '../common/components/VehicleModelPicker';
import { useTranslation } from '../common/components/LocalizationProvider';
import { useCatch } from '../reactHelper';
import { devicesActions, messagesActions, sessionActions } from '../store';
import { recordDispatchedCommand } from '../common/util/commandAuditLog';
import fetchOrThrow from '../common/util/fetchOrThrow';
import { isFuelCutPosition } from '../common/util/formatter';
import {
  computeDistanceSinceLastFillKm,
  computeFuelStats,
  deleteRefuelEntry,
  dismissPendingRefuel,
  formatPkrCompact,
  getDeviceGpsOdometerKm,
  getFuelLedger,
} from '../common/util/fuelLedger';
import {
  DEFAULT_PARK_WATCH_RADIUS_M,
  armParkWatch,
  disarmParkWatch,
  findParkWatchForDevice,
  formatRadiusLabel,
  isPositionInsideGeofence,
  parseCircleArea,
} from '../common/util/geofenceTypes';
import { useDeviceReadonly, useRestriction } from '../common/util/permissions';
import useFeatures from '../common/util/useFeatures';
import {
  getUserVehicleModelValue,
  getUserVehicleModelsMap,
  getVehicleImageSrc,
  preloadAllVehicleImages,
  preloadVehicleImage,
  resolveVehiclePreset,
} from '../common/util/vehicleModels';

const formatEntryDate = (iso) => {
  if (!iso) return '';
  const d = dayjs(iso);
  if (d.isSame(dayjs(), 'day')) return `Today · ${d.format('h:mm A')}`;
  if (d.isSame(dayjs().subtract(1, 'day'), 'day')) return `Yesterday · ${d.format('h:mm A')}`;
  return d.format('MMM D · h:mm A');
};

const DECK_MODES = [
  { id: 'security', label: 'Security', Icon: ShieldRoundedIcon },
  { id: 'fuel', label: 'Fuel', Icon: LocalGasStationRoundedIcon },
  { id: 'relay', label: 'Relay', Icon: PowerSettingsNewRoundedIcon },
];

const PARK_WATCH_RADII = [50, 100, 250];

const GaragePage = () => {
  const theme = useTheme();
  const tok = theme.tokens;
  const darkMode = theme.palette.mode === 'dark';
  const ease = tok.motion.easing;
  const fast = tok.motion.duration.fast;
  const desktop = useMediaQuery(theme.breakpoints.up('md'));
  const features = useFeatures();
  const navigate = useNavigate();
  const dispatch = useDispatch();
  const t = useTranslation();
  const [searchParams] = useSearchParams();

  const deviceReadonly = useDeviceReadonly();
  const readonly = useRestriction('readonly');
  const limitCommands = useRestriction('limitCommands');
  const user = useSelector((state) => state.session.user);
  const devices = useSelector((state) => state.devices.items);
  const selectedId = useSelector((state) => state.devices.selectedId);
  const positions = useSelector((state) => state.session.positions);
  const geofences = useSelector((state) => state.geofences.items);

  const deviceList = Object.values(devices);
  const device =
    (selectedId && devices[selectedId]) ||
    deviceList.find((d) => d.name?.toLowerCase().includes('my passo')) ||
    deviceList[0] ||
    null;
  const deviceId = device?.id;
  const position = deviceId ? positions[deviceId] : null;
  const vehiclePreset = resolveVehiclePreset(device, user);
  const carImgSrc = getVehicleImageSrc(vehiclePreset, darkMode);

  useEffect(() => {
    if (carImgSrc) preloadVehicleImage(carImgSrc);
  }, [carImgSrc]);

  const ledger = useMemo(() => getFuelLedger(device), [device]);
  const stats = useMemo(() => computeFuelStats(ledger.entries), [ledger.entries]);
  const gpsOdoKm = getDeviceGpsOdometerKm(position);
  const drivenSinceFill = computeDistanceSinceLastFillKm(ledger, gpsOdoKm, ledger.pending[0]);

  const tankLiters = vehiclePreset?.tankLiters || 36;
  const effectiveKmPerL = stats.avgKmPerLiter || vehiclePreset?.avgKmPerL || 14.5;
  const fullTankRangeKm = Math.round(tankLiters * effectiveKmPerL);
  const drivenKm = drivenSinceFill != null ? drivenSinceFill : 0;
  const estRemainingKm = Math.max(0, Math.round(fullTankRangeKm - drivenKm));
  const estRemainingPct = Math.max(
    4,
    Math.min(100, Math.round((estRemainingKm / fullTankRangeKm) * 100)),
  );

  const [switcherAnchor, setSwitcherAnchor] = useState(null);
  const [carPickerOpen, setCarPickerOpen] = useState(false);
  const [savingCar, setSavingCar] = useState(false);

  useEffect(() => {
    if (carPickerOpen) preloadAllVehicleImages();
  }, [carPickerOpen]);
  const [deckMode, setDeckMode] = useState('fuel');
  const [deckSwapping, setDeckSwapping] = useState(false);
  const [carSwapping, setCarSwapping] = useState(false);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [activePending, setActivePending] = useState(null);
  const [busyId, setBusyId] = useState(null);
  const [busyWatch, setBusyWatch] = useState(false);
  const [confirmFuelModal, setConfirmFuelModal] = useState(false);
  const [sendingFuel, setSendingFuel] = useState(false);
  const deepLinkHandledRef = useRef(false);

  // Preserve notification deep-link `?logRefuel=1` or `?logRefuel=<pendingId>`
  useEffect(() => {
    if (deepLinkHandledRef.current || !device) return;
    const param = searchParams.get('logRefuel');
    if (!param) return;
    deepLinkHandledRef.current = true;
    const match = ledger.pending.find((p) => p.id === param) || ledger.pending[0] || null;
    setActivePending(match);
    setSheetOpen(true);
  }, [searchParams, device, ledger.pending]);

  const attrs = position?.attributes || {};
  const isFuelCut = isFuelCutPosition(position);
  const batt =
    attrs.batteryLevel != null
      ? Number(attrs.batteryLevel)
      : attrs.io8 != null
        ? Number(attrs.io8)
        : null;
  const fuelSchedule = device?.attributes?.fuelSchedule;

  const activeParkWatch = deviceId ? findParkWatchForDevice(geofences, deviceId) : null;
  const watchCircle = activeParkWatch ? parseCircleArea(activeParkWatch.area) : null;
  const activeRadiusM = watchCircle?.radius || DEFAULT_PARK_WATCH_RADIUS_M;
  const watchBreached = Boolean(
    activeParkWatch &&
    position &&
    !isPositionInsideGeofence(activeParkWatch, position.latitude, position.longitude),
  );

  const handleSelectDeckMode = (nextMode) => {
    if (nextMode === deckMode) return;
    setDeckSwapping(true);
    window.setTimeout(() => {
      setDeckMode(nextMode);
      setDeckSwapping(false);
    }, 85);
  };

  const handleSelectCarPreset = async (nextPresetId) => {
    if (!device || !user || savingCar) return;
    setSavingCar(true);
    setCarSwapping(true);
    setCarPickerOpen(false);
    const prevUser = user;
    const prevMap = getUserVehicleModelsMap(user);
    const nextUser = {
      ...user,
      attributes: {
        ...(user.attributes || {}),
        vehicleModels: {
          ...prevMap,
          [String(device.id)]: nextPresetId,
        },
      },
    };
    dispatch(sessionActions.updateUser(nextUser));
    try {
      const response = await fetchOrThrow(`api/users/${user.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(nextUser),
      });
      const updated = await response.json();
      dispatch(sessionActions.updateUser(updated));
      dispatch(messagesActions.push({ message: 'Vehicle appearance saved', severity: 'success' }));
    } catch (error) {
      dispatch(sessionActions.updateUser(prevUser));
      dispatch(
        messagesActions.push({
          message: error?.message || 'Could not update vehicle preset',
          severity: 'error',
        }),
      );
    } finally {
      setSavingCar(false);
      window.setTimeout(() => setCarSwapping(false), 120);
    }
  };

  const handleArmRadius = async (radius) => {
    if (!deviceId || !position || busyWatch) return;
    setBusyWatch(true);
    try {
      await armParkWatch({
        deviceId,
        latitude: position.latitude,
        longitude: position.longitude,
        radius,
        existingGeofences: geofences,
        dispatch,
      });
      dispatch(
        messagesActions.push({
          message: `Park Watch armed · ${formatRadiusLabel(radius)}`,
          severity: 'success',
        }),
      );
    } catch (error) {
      dispatch(messagesActions.push({ message: error.message, severity: 'error' }));
    } finally {
      setBusyWatch(false);
    }
  };

  const handleDisarmWatch = async () => {
    if (!activeParkWatch || busyWatch) return;
    setBusyWatch(true);
    try {
      await disarmParkWatch({ geofenceId: activeParkWatch.id, dispatch });
      dispatch(messagesActions.push({ message: 'Park Watch disarmed', severity: 'info' }));
    } catch (error) {
      dispatch(messagesActions.push({ message: error.message, severity: 'error' }));
    } finally {
      setBusyWatch(false);
    }
  };

  const handleSkipPending = async (item) => {
    if (!device || busyId) return;
    setBusyId(item.id);
    try {
      const updated = await dismissPendingRefuel(device, item);
      dispatch(devicesActions.update([updated]));
    } catch (err) {
      dispatch(
        messagesActions.push({
          message: err?.message || 'Could not skip pending fill-up',
          severity: 'error',
        }),
      );
    } finally {
      setBusyId(null);
    }
  };

  const handleDeleteEntry = async (entryId) => {
    if (!device || busyId) return;
    setBusyId(entryId);
    try {
      const updated = await deleteRefuelEntry(device, entryId);
      dispatch(devicesActions.update([updated]));
      dispatch(messagesActions.push({ message: 'Refuel entry removed', severity: 'info' }));
    } catch (err) {
      dispatch(
        messagesActions.push({
          message: err?.message || 'Could not delete refuel entry',
          severity: 'error',
        }),
      );
    } finally {
      setBusyId(null);
    }
  };

  const handleFuelToggle = useCatch(async () => {
    setSendingFuel(true);
    const cmdType = isFuelCut ? 'engineResume' : 'engineStop';
    try {
      const response = await fetchOrThrow('api/commands/send', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ deviceId, type: cmdType }),
      });
      const queued = response.status === 202;
      recordDispatchedCommand({
        deviceId,
        type: cmdType,
        userName: user?.name || user?.email || 'Admin',
        queued,
        position,
      });
      const label = isFuelCut ? 'Fuel restore' : 'Fuel cut';
      dispatch(
        messagesActions.push({
          message: queued
            ? `${label} queued — runs when tracker reconnects`
            : `${label} command sent to ${device?.name || 'vehicle'}`,
          severity: queued ? 'info' : 'success',
        }),
      );
    } finally {
      setSendingFuel(false);
      setConfirmFuelModal(false);
    }
  });

  const openPendingSheet = (item) => {
    setActivePending(item);
    setSheetOpen(true);
  };

  const openManualSheet = () => {
    setActivePending(null);
    setSheetOpen(true);
  };

  return (
    <Box
      className="page-scroll-shell"
      data-testid="garage-page"
      style={{ '--page-header-inset': '0px' }}
      sx={{
        backgroundColor: tok.surface.page,
        paddingTop: desktop ? '18px' : 'max(14px, env(safe-area-inset-top, 14px))',
      }}
    >
      <div className="page-card-stack">
        {/* Top Header Row: Vehicle Selector + Model Swatch Picker + Settings Gear */}
        <Box
          sx={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 1,
            minHeight: 38,
          }}
        >
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, minWidth: 0, flex: 1 }}>
            {device ? (
              <Box
                component={deviceList.length > 1 ? 'button' : 'div'}
                type={deviceList.length > 1 ? 'button' : undefined}
                onClick={
                  deviceList.length > 1 ? (e) => setSwitcherAnchor(e.currentTarget) : undefined
                }
                aria-haspopup={deviceList.length > 1 ? 'menu' : undefined}
                aria-expanded={deviceList.length > 1 ? Boolean(switcherAnchor) : undefined}
                sx={{
                  position: 'relative',
                  appearance: 'none',
                  border: 'none',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '7px',
                  height: 36,
                  px: 1.5,
                  minWidth: 0,
                  maxWidth: '100%',
                  borderRadius: '999px',
                  backgroundColor: tok.surface.navGlass,
                  backgroundImage: tok.surface.glassSheen,
                  backdropFilter: tok.glass.chromeFilter,
                  WebkitBackdropFilter: tok.glass.chromeFilter,
                  boxShadow: tok.shadow.floatingNav,
                  color: tok.text.primary,
                  fontFamily: 'inherit',
                  fontSize: '0.84rem',
                  fontWeight: 700,
                  cursor: deviceList.length > 1 ? 'pointer' : 'default',
                  transition: `background-color ${fast}ms ${ease}, transform ${fast}ms ${ease}`,
                  ...(deviceList.length > 1 && {
                    '@media (hover: hover) and (pointer: fine)': {
                      '&:hover': { backgroundColor: tok.surface.hover },
                    },
                    '&:active': { transform: tok.press.button },
                    '&::after': {
                      content: '""',
                      position: 'absolute',
                      left: 0,
                      right: 0,
                      top: '50%',
                      transform: 'translateY(-50%)',
                      height: 44,
                    },
                  }),
                }}
              >
                <DirectionsCarRoundedIcon
                  sx={{ fontSize: 17, color: tok.accent.text, flexShrink: 0 }}
                />
                <Box
                  component="span"
                  dir="auto"
                  sx={{
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap',
                    minWidth: 0,
                  }}
                >
                  {device.name}
                </Box>
                {deviceList.length > 1 && (
                  <KeyboardArrowDownRoundedIcon
                    sx={{ fontSize: 18, color: tok.text.secondary, flexShrink: 0, mr: -0.5 }}
                  />
                )}
              </Box>
            ) : (
              <Typography variant="subtitle1" sx={{ fontWeight: 700 }}>
                Garage
              </Typography>
            )}

            {device && !readonly && !deviceReadonly && (
              <Box
                component="button"
                type="button"
                data-testid="garage-car-picker-btn"
                disabled={savingCar}
                onClick={() => setCarPickerOpen(true)}
                sx={{
                  position: 'relative',
                  appearance: 'none',
                  border: 'none',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '6px',
                  height: 36,
                  px: 1.35,
                  borderRadius: '999px',
                  backgroundColor: tok.surface.navGlass,
                  backgroundImage: tok.surface.glassSheen,
                  backdropFilter: tok.glass.chromeFilter,
                  WebkitBackdropFilter: tok.glass.chromeFilter,
                  boxShadow: tok.shadow.floatingNav,
                  color: tok.text.primary,
                  fontFamily: 'inherit',
                  fontSize: '0.74rem',
                  fontWeight: 700,
                  whiteSpace: 'nowrap',
                  flexShrink: 0,
                  cursor: 'pointer',
                  transition: `background-color ${fast}ms ${ease}, transform ${fast}ms ${ease}`,
                  '&::after': {
                    content: '""',
                    position: 'absolute',
                    left: 0,
                    right: 0,
                    top: '50%',
                    transform: 'translateY(-50%)',
                    height: 44,
                  },
                  '@media (hover: hover) and (pointer: fine)': {
                    '&:hover:not(:disabled)': { backgroundColor: tok.control.fillHover },
                  },
                  '&:active:not(:disabled)': { transform: tok.press.button },
                }}
              >
                {vehiclePreset?.swatch && (
                  <Box
                    component="span"
                    aria-hidden="true"
                    sx={{
                      width: 9,
                      height: 9,
                      borderRadius: '50%',
                      backgroundColor: vehiclePreset.swatch,
                      boxShadow: tok.shadow.control,
                      flexShrink: 0,
                    }}
                  />
                )}
                <span>{vehiclePreset ? 'Model' : 'Choose Car'}</span>
              </Box>
            )}
          </Box>

          {!readonly && (
            <Tooltip title="Settings">
              <IconButton
                size="small"
                data-testid="topbar-settings-btn"
                aria-label="Open settings"
                onClick={() => navigate('/settings/preferences')}
                sx={{
                  position: 'relative',
                  width: 36,
                  height: 36,
                  flexShrink: 0,
                  backgroundColor: tok.surface.navGlass,
                  backgroundImage: tok.surface.glassSheen,
                  backdropFilter: tok.glass.chromeFilter,
                  WebkitBackdropFilter: tok.glass.chromeFilter,
                  boxShadow: tok.shadow.floatingNav,
                  color: tok.text.secondary,
                  '&::after': {
                    content: '""',
                    position: 'absolute',
                    top: '50%',
                    left: '50%',
                    transform: 'translate(-50%, -50%)',
                    width: 44,
                    height: 44,
                  },
                  '@media (hover: hover) and (pointer: fine)': {
                    '&:hover': { backgroundColor: tok.surface.hover },
                  },
                  '&:active': { transform: tok.press.icon },
                }}
              >
                <SettingsRoundedIcon sx={{ fontSize: 19 }} />
              </IconButton>
            </Tooltip>
          )}
        </Box>

        {!device ? (
          <Paper
            elevation={0}
            sx={{
              p: 4,
              borderRadius: '16px',
              backgroundColor: tok.surface.deck,
              boxShadow: tok.shadow.card,
              textAlign: 'center',
            }}
          >
            <DirectionsCarRoundedIcon sx={{ fontSize: 40, color: tok.text.secondary, mb: 1 }} />
            <Typography variant="subtitle1" sx={{ fontWeight: 700 }}>
              No vehicles in Garage
            </Typography>
            <Typography variant="body2" sx={{ color: tok.text.secondary, mt: 0.5 }}>
              Add a vehicle in Settings to track fuel range, fill-ups, and security controls.
            </Typography>
          </Paper>
        ) : (
          <>
            {/* Open Studio Hero + Range Bar + Signature Ciel Sky-Blue Control Deck */}
            <Paper
              elevation={0}
              sx={{
                p: 2,
                borderRadius: '16px',
                backgroundColor: tok.surface.deck,
                backgroundImage: tok.surface.cardSheen,
                boxShadow: tok.shadow.card,
                display: 'flex',
                flexDirection: 'column',
                gap: 1.5,
              }}
            >
              {/* Editorial Fuel Range Header */}
              <Box
                sx={{
                  display: 'flex',
                  alignItems: 'flex-start',
                  justifyContent: 'space-between',
                  gap: 1.5,
                }}
              >
                <Box sx={{ minWidth: 0 }}>
                  <Typography
                    sx={{
                      fontSize: '0.72rem',
                      fontWeight: 600,
                      color: tok.text.secondary,
                      whiteSpace: 'nowrap',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                    }}
                  >
                    {vehiclePreset?.subtitle || device.model || 'Fuel & Hardware'}
                  </Typography>
                  <Typography
                    component="h1"
                    data-testid="garage-range-headline"
                    sx={{
                      margin: 0,
                      mt: 0.25,
                      fontFamily: '"Geist", -apple-system, BlinkMacSystemFont, sans-serif',
                      fontSize: 'clamp(1.65rem, 6.4vw, 2.05rem)',
                      fontWeight: 700,
                      letterSpacing: '-0.03em',
                      lineHeight: 1.08,
                      fontVariantNumeric: 'tabular-nums',
                      color: tok.text.primary,
                    }}
                  >
                    {`~${estRemainingKm} km`}
                  </Typography>
                  <Typography
                    sx={{
                      mt: 0.35,
                      fontSize: '0.74rem',
                      fontWeight: 600,
                      color: tok.text.secondary,
                      fontVariantNumeric: 'tabular-nums',
                    }}
                  >
                    {`Est. range · ${effectiveKmPerL.toFixed(1)} km/L${
                      stats.avgKmPerLiter ? ' avg' : ' baseline'
                    }`}
                  </Typography>
                </Box>

                <Box sx={{ textAlign: 'right', flexShrink: 0, pt: 0.5 }}>
                  <Typography
                    sx={{
                      fontSize: '0.82rem',
                      fontWeight: 800,
                      color: tok.accent.text,
                      fontVariantNumeric: 'tabular-nums',
                    }}
                  >
                    {`${estRemainingPct}% est.`}
                  </Typography>
                  <Typography
                    sx={{
                      mt: 0.25,
                      fontSize: '0.7rem',
                      fontWeight: 600,
                      color: tok.text.secondary,
                      fontVariantNumeric: 'tabular-nums',
                    }}
                  >
                    {drivenSinceFill != null
                      ? `${drivenSinceFill.toFixed(1)} km since fill`
                      : `${ledger.entries.length} fill-ups logged`}
                  </Typography>
                </Box>
              </Box>

              {/* Unobstructed Dual-Theme Car Canvas (NO R/S/F overlay circles) */}
              <Box
                sx={{
                  width: '100%',
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <Box
                  sx={{
                    width: '100%',
                    maxWidth: 268,
                    aspectRatio: '16 / 10',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    opacity: carSwapping ? 0.45 : 1,
                    filter: carSwapping ? 'blur(2px)' : 'none',
                    transform: carSwapping ? 'scale(0.98)' : 'scale(1)',
                    transition: `opacity 180ms ${ease}, filter 180ms ${ease}, transform 180ms ${ease}`,
                  }}
                >
                  {carImgSrc ? (
                    <Box
                      component="img"
                      data-testid="garage-hero-car-img"
                      src={carImgSrc}
                      alt={vehiclePreset?.subtitle || device.name}
                      draggable={false}
                      sx={{
                        width: '100%',
                        height: '100%',
                        objectFit: 'contain',
                        filter: darkMode
                          ? 'drop-shadow(0 12px 16px rgba(3, 8, 20, 0.48))'
                          : 'drop-shadow(0 8px 14px rgba(11, 17, 30, 0.16))',
                        pointerEvents: 'none',
                        userSelect: 'none',
                      }}
                    />
                  ) : (
                    <Box
                      sx={{
                        width: 76,
                        height: 76,
                        borderRadius: '22px',
                        backgroundColor: tok.surface.well,
                        boxShadow: tok.shadow.card,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        color: tok.text.secondary,
                      }}
                    >
                      <DirectionsCarRoundedIcon sx={{ fontSize: 40 }} />
                    </Box>
                  )}
                </Box>

                {/* Tank Bar + Pending Shell Prompt */}
                <Box sx={{ width: '100%', mt: 0.75 }}>
                  <Box
                    sx={{
                      width: '100%',
                      height: 8,
                      p: '1px',
                      borderRadius: '999px',
                      backgroundColor: tok.surface.well,
                      boxShadow: tok.shadow.glassWell,
                      overflow: 'hidden',
                    }}
                  >
                    <Box
                      sx={{
                        height: '100%',
                        width: `${estRemainingPct}%`,
                        borderRadius: '999px',
                        background: tok.surface.fuelBar,
                        transition: `width 280ms ${ease}`,
                      }}
                    />
                  </Box>
                  <Box
                    sx={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 1,
                      mt: 0.75,
                      fontSize: '0.7rem',
                      fontWeight: 600,
                      fontVariantNumeric: 'tabular-nums',
                    }}
                  >
                    <span
                      style={{ color: tok.text.secondary, whiteSpace: 'nowrap', flexShrink: 0 }}
                    >
                      {`Tank · ${tankLiters} L`}
                    </span>
                    {!readonly && !deviceReadonly && ledger.pending.length > 0 ? (
                      <Box
                        component="button"
                        type="button"
                        data-testid="garage-hero-pending-btn"
                        onClick={() => openPendingSheet(ledger.pending[0])}
                        sx={{
                          position: 'relative',
                          appearance: 'none',
                          border: 'none',
                          background: 'transparent',
                          padding: 0,
                          margin: 0,
                          color: tok.amber.text,
                          fontFamily: 'inherit',
                          fontSize: 'inherit',
                          fontWeight: 700,
                          cursor: 'pointer',
                          textAlign: 'right',
                          minWidth: 0,
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          whiteSpace: 'nowrap',
                          '&::after': {
                            content: '""',
                            position: 'absolute',
                            left: 0,
                            right: 0,
                            top: '50%',
                            transform: 'translateY(-50%)',
                            height: 44,
                          },
                        }}
                      >
                        {`Detected: ${ledger.pending[0].stationName || 'Fuel stop'} · Tap to log`}
                      </Box>
                    ) : (
                      !readonly &&
                      !deviceReadonly && (
                        <Box
                          component="button"
                          type="button"
                          onClick={openManualSheet}
                          sx={{
                            position: 'relative',
                            appearance: 'none',
                            border: 'none',
                            background: 'transparent',
                            padding: 0,
                            margin: 0,
                            color: tok.accent.text,
                            fontFamily: 'inherit',
                            fontSize: 'inherit',
                            fontWeight: 700,
                            cursor: 'pointer',
                            '&::after': {
                              content: '""',
                              position: 'absolute',
                              left: 0,
                              right: 0,
                              top: '50%',
                              transform: 'translateY(-50%)',
                              height: 44,
                            },
                          }}
                        >
                          + Log fill-up
                        </Box>
                      )
                    )}
                  </Box>
                </Box>
              </Box>

              {/* Signature Ciel Sky-Blue Control Deck */}
              <Box
                data-testid="garage-ciel-deck"
                sx={{
                  borderRadius: '20px',
                  p: 1.5,
                  background: tok.surface.cielDeck,
                  boxShadow: tok.shadow.cielDeck,
                  border: `1px solid ${tok.surface.cielDeckBorder}`,
                  color: tok.text.onCielDeck,
                }}
              >
                {/* Carved Smoked-Glass Segmented Mode Switcher */}
                <Box
                  sx={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(3, minmax(0, 1fr))',
                    gap: '4px',
                    p: '4px',
                    borderRadius: '999px',
                    backgroundColor: tok.surface.cielDeckTrack,
                    boxShadow: tok.shadow.cielDeckTrack,
                    mb: 1.25,
                  }}
                >
                  {DECK_MODES.map(({ id, label, Icon }) => {
                    const active = deckMode === id;
                    return (
                      <Box
                        key={id}
                        component="button"
                        type="button"
                        data-testid={`garage-deck-tab-${id}`}
                        aria-pressed={active}
                        onClick={() => handleSelectDeckMode(id)}
                        sx={{
                          appearance: 'none',
                          border: 'none',
                          margin: 0,
                          py: '6px',
                          borderRadius: '999px',
                          display: 'inline-flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          gap: '5px',
                          fontFamily: 'inherit',
                          fontSize: '0.74rem',
                          fontWeight: 700,
                          cursor: 'pointer',
                          backgroundColor: active ? tok.surface.cielDeckPillActive : 'transparent',
                          color: active ? tok.text.onCielDeckPillActive : tok.text.onCielDeckMuted,
                          boxShadow: active ? tok.shadow.cielDeckCta : 'none',
                          transition: `background-color ${fast}ms ${ease}, color ${fast}ms ${ease}, transform ${fast}ms ${ease}`,
                          '&:active': { transform: tok.press.button },
                        }}
                      >
                        <Icon sx={{ fontSize: 14, flexShrink: 0 }} />
                        <span>{label}</span>
                      </Box>
                    );
                  })}
                </Box>

                {/* Dynamic Deck Body with Blur Crossfade */}
                <Box
                  data-testid="garage-deck-body"
                  sx={{
                    minHeight: 86,
                    display: 'flex',
                    flexDirection: 'column',
                    justifyContent: 'space-between',
                    gap: 1,
                    opacity: deckSwapping ? 0.35 : 1,
                    filter: deckSwapping ? 'blur(2px)' : 'none',
                    transition: `opacity 180ms ${ease}, filter 180ms ${ease}`,
                  }}
                >
                  {deckMode === 'security' && (
                    <>
                      <Box
                        sx={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          gap: 1,
                        }}
                      >
                        <Box sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.75 }}>
                          <ShieldRoundedIcon
                            sx={{
                              fontSize: 16,
                              color: watchBreached
                                ? tok.crimson.text
                                : activeParkWatch
                                  ? tok.amber.text
                                  : tok.text.onCielDeck,
                            }}
                          />
                          <Typography sx={{ fontSize: '0.78rem', fontWeight: 700 }}>
                            {activeParkWatch
                              ? watchBreached
                                ? 'Park Watch Triggered'
                                : `Park Watch Active · ${formatRadiusLabel(activeRadiusM)}`
                              : 'Park Watch Off'}
                          </Typography>
                        </Box>
                        {activeParkWatch && !readonly && !deviceReadonly && (
                          <Box
                            component="button"
                            type="button"
                            disabled={busyWatch}
                            onClick={handleDisarmWatch}
                            sx={{
                              appearance: 'none',
                              border: 'none',
                              px: 1.25,
                              py: 0.4,
                              borderRadius: '999px',
                              backgroundColor: tok.surface.cielDeckPillActive,
                              color: tok.text.onCielDeckPillActive,
                              boxShadow: tok.shadow.cielDeckCta,
                              fontFamily: 'inherit',
                              fontSize: '0.7rem',
                              fontWeight: 700,
                              cursor: 'pointer',
                              '&:active': { transform: tok.press.button },
                            }}
                          >
                            Disarm
                          </Box>
                        )}
                      </Box>
                      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                        {PARK_WATCH_RADII.map((r) => {
                          const selected = Boolean(activeParkWatch && activeRadiusM === r);
                          return (
                            <Box
                              key={r}
                              component="button"
                              type="button"
                              disabled={!position || busyWatch || readonly || deviceReadonly}
                              onClick={() => handleArmRadius(r)}
                              sx={{
                                appearance: 'none',
                                border: 'none',
                                flex: 1,
                                height: 32,
                                borderRadius: '999px',
                                background: selected
                                  ? tok.surface.cielDeckPillActive
                                  : tok.surface.cielDeckPillBg,
                                boxShadow: selected
                                  ? tok.shadow.cielDeckCta
                                  : tok.shadow.cielDeckPill,
                                color: selected
                                  ? tok.text.onCielDeckPillActive
                                  : tok.text.onCielDeck,
                                fontFamily: 'inherit',
                                fontSize: '0.72rem',
                                fontWeight: 700,
                                cursor: 'pointer',
                                transition: `transform ${fast}ms ${ease}, filter ${fast}ms ${ease}`,
                                '@media (hover: hover) and (pointer: fine)': {
                                  '&:hover:not(:disabled)': { filter: 'brightness(1.08)' },
                                },
                                '&:active:not(:disabled)': { transform: tok.press.button },
                                '&:disabled': { opacity: 0.45, cursor: 'default' },
                              }}
                            >
                              {formatRadiusLabel(r)}
                            </Box>
                          );
                        })}
                        <Box
                          component="button"
                          type="button"
                          onClick={() => navigate('/geofences')}
                          sx={{
                            appearance: 'none',
                            border: 'none',
                            px: 1.35,
                            height: 32,
                            borderRadius: '999px',
                            background: tok.surface.cielDeckPillBg,
                            boxShadow: tok.shadow.cielDeckPill,
                            color: tok.text.onCielDeck,
                            fontFamily: 'inherit',
                            fontSize: '0.72rem',
                            fontWeight: 700,
                            whiteSpace: 'nowrap',
                            cursor: 'pointer',
                            transition: `transform ${fast}ms ${ease}, filter ${fast}ms ${ease}`,
                            '@media (hover: hover) and (pointer: fine)': {
                              '&:hover': { filter: 'brightness(1.08)' },
                            },
                            '&:active': { transform: tok.press.button },
                          }}
                        >
                          Zones
                        </Box>
                      </Box>
                    </>
                  )}

                  {deckMode === 'fuel' && (
                    <>
                      <Box
                        sx={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          gap: 1,
                        }}
                      >
                        <Typography
                          sx={{
                            fontSize: '0.76rem',
                            fontWeight: 700,
                            fontVariantNumeric: 'tabular-nums',
                          }}
                        >
                          {`Month: ${
                            stats.thisMonthPkr > 0 ? formatPkrCompact(stats.thisMonthPkr) : 'Rs. 0'
                          }`}
                        </Typography>
                        <Typography
                          sx={{
                            fontSize: '0.72rem',
                            fontWeight: 600,
                            color: tok.text.onCielDeckMuted,
                            fontVariantNumeric: 'tabular-nums',
                          }}
                        >
                          {stats.avgCostPerKm
                            ? `Rs ${stats.avgCostPerKm.toFixed(1)} / km`
                            : '— / km'}
                        </Typography>
                      </Box>
                      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                        <Box
                          component="button"
                          type="button"
                          data-testid="garage-log-refuel-btn"
                          disabled={readonly || deviceReadonly}
                          onClick={() =>
                            ledger.pending.length > 0
                              ? openPendingSheet(ledger.pending[0])
                              : openManualSheet()
                          }
                          sx={{
                            appearance: 'none',
                            border: 'none',
                            flex: 1,
                            height: 34,
                            borderRadius: '999px',
                            display: 'inline-flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            gap: 0.5,
                            backgroundColor: tok.surface.cielDeckPillActive,
                            color: tok.text.onCielDeckPillActive,
                            boxShadow: tok.shadow.cielDeckCta,
                            fontFamily: 'inherit',
                            fontSize: '0.76rem',
                            fontWeight: 800,
                            cursor: 'pointer',
                            transition: `transform ${fast}ms ${ease}`,
                            '&:active:not(:disabled)': { transform: tok.press.button },
                            '&:disabled': { opacity: 0.45, cursor: 'default' },
                          }}
                        >
                          <AddRoundedIcon sx={{ fontSize: 16 }} />
                          <span>
                            {ledger.pending.length > 0
                              ? `Log ${ledger.pending[0].stationName || 'Pending'}`
                              : 'Log Fill-up'}
                          </span>
                        </Box>
                      </Box>
                    </>
                  )}

                  {deckMode === 'relay' && (
                    <>
                      <Box
                        sx={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          gap: 1,
                        }}
                      >
                        <Typography sx={{ fontSize: '0.76rem', fontWeight: 700 }}>
                          {isFuelCut ? 'Immobilizer Engaged' : 'Starter Relay · Fuel OK'}
                        </Typography>
                        <Typography
                          sx={{
                            fontSize: '0.72rem',
                            fontWeight: 600,
                            color: tok.text.onCielDeckMuted,
                            fontVariantNumeric: 'tabular-nums',
                          }}
                        >
                          {fuelSchedule?.enabled
                            ? `Curfew ${fuelSchedule.cutTime}–${fuelSchedule.restoreTime}`
                            : batt != null
                              ? `Backup ${batt}%`
                              : 'Curfew Off'}
                        </Typography>
                      </Box>
                      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                        <Box
                          component="button"
                          type="button"
                          disabled={deviceReadonly || readonly || limitCommands}
                          onClick={() => setConfirmFuelModal(true)}
                          sx={{
                            appearance: 'none',
                            border: 'none',
                            flex: 1,
                            height: 34,
                            px: 1.25,
                            borderRadius: '999px',
                            display: 'inline-flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            gap: 0.5,
                            background: isFuelCut
                              ? tok.emerald.solid
                              : tok.surface.cielDeckDangerBg,
                            boxShadow: isFuelCut ? tok.shadow.button : tok.shadow.cielDeckDanger,
                            color: isFuelCut ? tok.emerald.onSolid : tok.surface.cielDeckDangerText,
                            fontFamily: 'inherit',
                            fontSize: '0.73rem',
                            fontWeight: 700,
                            cursor: 'pointer',
                            '&:active:not(:disabled)': { transform: tok.press.button },
                            '&:disabled': { opacity: 0.45, cursor: 'default' },
                          }}
                        >
                          <PowerSettingsNewRoundedIcon sx={{ fontSize: 15 }} />
                          <span>{isFuelCut ? 'Restore' : 'Cut Fuel'}</span>
                        </Box>

                        {!deviceReadonly && !limitCommands && (
                          <Box
                            component="button"
                            type="button"
                            onClick={() => navigate(`/settings/device/${deviceId}/command`)}
                            sx={{
                              appearance: 'none',
                              border: 'none',
                              flex: 1,
                              height: 34,
                              px: 1.25,
                              borderRadius: '999px',
                              display: 'inline-flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              gap: 0.5,
                              background: tok.surface.cielDeckPillBg,
                              boxShadow: tok.shadow.cielDeckPill,
                              color: tok.text.onCielDeck,
                              fontFamily: 'inherit',
                              fontSize: '0.73rem',
                              fontWeight: 700,
                              cursor: 'pointer',
                              transition: `transform ${fast}ms ${ease}, filter ${fast}ms ${ease}`,
                              '@media (hover: hover) and (pointer: fine)': {
                                '&:hover': { filter: 'brightness(1.08)' },
                              },
                              '&:active': { transform: tok.press.button },
                            }}
                          >
                            <SettingsRemoteRoundedIcon sx={{ fontSize: 15 }} />
                            <span>ST-906L</span>
                          </Box>
                        )}

                        {position && (
                          <Box
                            component="button"
                            type="button"
                            onClick={() => navigate(`/position/${position.id}`)}
                            sx={{
                              appearance: 'none',
                              border: 'none',
                              height: 34,
                              px: 1.25,
                              borderRadius: '999px',
                              display: 'inline-flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              gap: 0.5,
                              background: tok.surface.cielDeckPillBg,
                              boxShadow: tok.shadow.cielDeckPill,
                              color: tok.text.onCielDeck,
                              fontFamily: 'inherit',
                              fontSize: '0.73rem',
                              fontWeight: 700,
                              cursor: 'pointer',
                              transition: `transform ${fast}ms ${ease}, filter ${fast}ms ${ease}`,
                              '@media (hover: hover) and (pointer: fine)': {
                                '&:hover': { filter: 'brightness(1.08)' },
                              },
                              '&:active': { transform: tok.press.button },
                            }}
                          >
                            <InfoRoundedIcon sx={{ fontSize: 15 }} />
                            <span>Info</span>
                          </Box>
                        )}
                      </Box>
                    </>
                  )}
                </Box>
              </Box>
            </Paper>

            {/* Pending Refuels Queue (if more than 1 or explicit skip access) */}
            {!readonly && !deviceReadonly && ledger.pending.length > 0 && (
              <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1 }}>
                {ledger.pending.map((item) => {
                  const stoppedMin = item.stoppedDurationSec
                    ? Math.max(1, Math.round(item.stoppedDurationSec / 60))
                    : null;
                  return (
                    <Box
                      key={item.id}
                      data-testid="garage-pending-card"
                      sx={{
                        p: 1.5,
                        borderRadius: '16px',
                        backgroundColor: tok.surface.deck,
                        backgroundImage: tok.surface.cardSheen,
                        boxShadow: `0 0 0 1px ${tok.amber.border}, ${tok.shadow.card}`,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 1.25,
                      }}
                    >
                      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.25, minWidth: 0 }}>
                        <Box
                          sx={{
                            width: 34,
                            height: 34,
                            borderRadius: '10px',
                            backgroundColor: tok.amber.soft,
                            color: tok.amber.text,
                            display: 'inline-flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            flexShrink: 0,
                          }}
                        >
                          <LocalGasStationRoundedIcon sx={{ fontSize: 18 }} />
                        </Box>
                        <Box sx={{ minWidth: 0 }}>
                          <Typography noWrap sx={{ fontSize: '0.82rem', fontWeight: 700 }}>
                            {item.stationName || 'Fuel Stop'} · {formatEntryDate(item.detectedAt)}
                          </Typography>
                          <Typography
                            noWrap
                            sx={{
                              fontSize: '0.7rem',
                              color: tok.text.secondary,
                              fontVariantNumeric: 'tabular-nums',
                            }}
                          >
                            {stoppedMin ? `Stopped ${stoppedMin}m · ` : ''}
                            {item.distanceSinceLastKm > 0
                              ? `+${Number(item.distanceSinceLastKm).toFixed(1)} km`
                              : 'Odometer saved'}
                          </Typography>
                        </Box>
                      </Box>

                      <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75, flexShrink: 0 }}>
                        <Box
                          component="button"
                          type="button"
                          disabled={busyId === item.id}
                          onClick={() => handleSkipPending(item)}
                          sx={{
                            position: 'relative',
                            height: 30,
                            px: 1.25,
                            borderRadius: '8px',
                            border: 'none',
                            backgroundColor: tok.control.fill,
                            color: tok.text.secondary,
                            boxShadow: tok.shadow.button,
                            fontFamily: 'inherit',
                            fontSize: '0.73rem',
                            fontWeight: 700,
                            cursor: 'pointer',
                            '&::after': {
                              content: '""',
                              position: 'absolute',
                              left: 0,
                              right: 0,
                              top: '50%',
                              transform: 'translateY(-50%)',
                              height: 44,
                            },
                          }}
                        >
                          Skip
                        </Box>
                        <Box
                          component="button"
                          type="button"
                          disabled={busyId === item.id}
                          onClick={() => openPendingSheet(item)}
                          sx={{
                            position: 'relative',
                            height: 30,
                            px: 1.5,
                            borderRadius: '8px',
                            border: 'none',
                            backgroundColor: tok.accent.solid,
                            color: tok.accent.onSolid,
                            boxShadow: tok.shadow.primary,
                            fontFamily: 'inherit',
                            fontSize: '0.73rem',
                            fontWeight: 800,
                            cursor: 'pointer',
                            '&::after': {
                              content: '""',
                              position: 'absolute',
                              left: 0,
                              right: 0,
                              top: '50%',
                              transform: 'translateY(-50%)',
                              height: 44,
                            },
                          }}
                        >
                          Log
                        </Box>
                      </Box>
                    </Box>
                  );
                })}
              </Box>
            )}

            {/* Logged Fuel Ledger History */}
            <Paper
              elevation={0}
              sx={{
                borderRadius: '16px',
                backgroundColor: tok.surface.deck,
                backgroundImage: tok.surface.cardSheen,
                boxShadow: tok.shadow.card,
                overflow: 'hidden',
              }}
            >
              <Box
                sx={{
                  px: 2,
                  py: 1.35,
                  borderBottom: `${tok.lineWidth} solid ${tok.hairline}`,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                }}
              >
                <Typography sx={{ fontSize: '0.82rem', fontWeight: 800 }}>
                  Refuel History
                </Typography>
                {!readonly && !deviceReadonly && (
                  <Box
                    component="button"
                    type="button"
                    onClick={openManualSheet}
                    sx={{
                      appearance: 'none',
                      border: 'none',
                      background: 'transparent',
                      padding: 0,
                      color: tok.accent.text,
                      fontFamily: 'inherit',
                      fontSize: '0.74rem',
                      fontWeight: 700,
                      cursor: 'pointer',
                    }}
                  >
                    + Add Entry
                  </Box>
                )}
              </Box>

              {ledger.entries.length === 0 ? (
                <Box sx={{ p: 2.5, textAlign: 'center' }}>
                  <Typography sx={{ fontSize: '0.8rem', color: tok.text.secondary }}>
                    No fill-ups logged yet. Log a tank to unlock real km/L range tracking.
                  </Typography>
                </Box>
              ) : (
                ledger.entries.map((entry, idx) => (
                  <Box
                    key={entry.id}
                    data-testid="garage-history-row"
                    sx={{
                      px: 2,
                      py: 1.25,
                      borderBottom:
                        idx < ledger.entries.length - 1
                          ? `${tok.lineWidth} solid ${tok.hairline}`
                          : 'none',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 1,
                    }}
                  >
                    <Box sx={{ minWidth: 0, flex: 1 }}>
                      <Typography noWrap sx={{ fontSize: '0.82rem', fontWeight: 700 }}>
                        {entry.stationName || 'Refuel'}
                      </Typography>
                      <Typography
                        noWrap
                        sx={{
                          fontSize: '0.7rem',
                          color: tok.text.secondary,
                          fontVariantNumeric: 'tabular-nums',
                        }}
                      >
                        {`${formatEntryDate(entry.loggedAt)} · ${Number(entry.liters).toFixed(
                          1,
                        )} L · ${formatPkrCompact(entry.totalPkr)}`}
                      </Typography>
                    </Box>

                    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, flexShrink: 0 }}>
                      {entry.kmPerLiter != null && (
                        <Box
                          component="span"
                          sx={{
                            px: 1,
                            py: 0.3,
                            borderRadius: '999px',
                            backgroundColor: tok.emerald.soft,
                            color: tok.emerald.text,
                            fontSize: '0.7rem',
                            fontWeight: 700,
                            fontVariantNumeric: 'tabular-nums',
                          }}
                        >
                          {`${Number(entry.kmPerLiter).toFixed(1)} km/L`}
                        </Box>
                      )}
                      {!readonly && !deviceReadonly && (
                        <IconButton
                          size="small"
                          aria-label="Delete refuel entry"
                          disabled={busyId === entry.id}
                          onClick={() => handleDeleteEntry(entry.id)}
                          sx={{ color: tok.text.secondary }}
                        >
                          <DeleteOutlineRoundedIcon sx={{ fontSize: 17 }} />
                        </IconButton>
                      )}
                    </Box>
                  </Box>
                ))
              )}
            </Paper>
          </>
        )}
      </div>

      {/* Multi-Vehicle Switcher */}
      <Menu
        anchorEl={switcherAnchor}
        open={Boolean(switcherAnchor)}
        onClose={() => setSwitcherAnchor(null)}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'left' }}
        transformOrigin={{ vertical: 'top', horizontal: 'left' }}
        slotProps={{ paper: { sx: { minWidth: 200, mt: 0.5 } } }}
      >
        {deviceList.map((d) => (
          <MenuItem
            key={d.id}
            selected={d.id === deviceId}
            onClick={() => {
              dispatch(devicesActions.selectId(d.id));
              setSwitcherAnchor(null);
            }}
          >
            {d.name}
          </MenuItem>
        ))}
      </Menu>

      {/* Visual Car Model Switcher Modal */}
      <Dialog open={carPickerOpen} onClose={() => setCarPickerOpen(false)} maxWidth="xs" fullWidth>
        <DialogTitle sx={{ fontWeight: 800, fontSize: '1rem' }}>Choose Garage Vehicle</DialogTitle>
        <DialogContent sx={{ pt: '4px !important' }}>
          <VehicleModelPicker
            value={getUserVehicleModelValue(device, user)}
            resolvedPresetId={vehiclePreset?.id || null}
            onChange={handleSelectCarPreset}
          />
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2 }}>
          <Button onClick={() => setCarPickerOpen(false)}>{t('sharedCancel')}</Button>
        </DialogActions>
      </Dialog>

      {/* Cut Fuel Safety Confirmation */}
      <Dialog
        open={confirmFuelModal}
        onClose={() => !sendingFuel && setConfirmFuelModal(false)}
        maxWidth="xs"
        fullWidth
      >
        <DialogTitle sx={{ fontWeight: 700 }}>
          {isFuelCut ? 'Restore Fuel?' : 'Cut Fuel?'}
        </DialogTitle>
        <DialogContent>
          <DialogContentText>
            {isFuelCut
              ? `Immediately restores fuel supply to ${device?.name}.`
              : `Cuts fuel to ${device?.name} once speed drops below 20 km/h.`}
          </DialogContentText>
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2.5 }}>
          <Button
            variant="outlined"
            disabled={sendingFuel}
            onClick={() => setConfirmFuelModal(false)}
            sx={{
              boxShadow: tok.shadow.button,
              '&:active:not(:disabled)': { transform: tok.press.button },
            }}
          >
            {t('sharedCancel')}
          </Button>
          <Button
            variant="contained"
            color={isFuelCut ? 'secondary' : 'error'}
            disabled={sendingFuel}
            onClick={handleFuelToggle}
            sx={
              isFuelCut
                ? {
                    backgroundColor: tok.emerald.solid,
                    color: tok.emerald.onSolid,
                    boxShadow: tok.shadow.button,
                    '@media (hover: hover) and (pointer: fine)': {
                      '&:hover:not(:disabled)': {
                        backgroundColor: tok.emerald.fill,
                        filter: 'none',
                      },
                    },
                    '&:active:not(:disabled)': {
                      backgroundColor: tok.emerald.fill,
                      filter: 'none',
                      transform: tok.press.button,
                    },
                  }
                : { '&:active:not(:disabled)': { transform: tok.press.button } }
            }
          >
            {sendingFuel ? 'Sending...' : isFuelCut ? 'Restore Fuel' : 'Cut Fuel'}
          </Button>
        </DialogActions>
      </Dialog>

      <FuelLogSheet
        open={sheetOpen}
        onClose={() => {
          setSheetOpen(false);
          setActivePending(null);
        }}
        device={device}
        position={position}
        pendingItem={activePending}
      />

      {desktop && !features.disableTabs && (
        <Box
          sx={{
            position: 'fixed',
            left: theme.spacing(1.5),
            bottom: theme.spacing(1.5),
            zIndex: 10,
          }}
        >
          <BottomMenu variant="floating-horizontal" />
        </Box>
      )}
    </Box>
  );
};

export default GaragePage;
