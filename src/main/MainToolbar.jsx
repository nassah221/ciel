import { useState, useRef, useEffect } from 'react';
import { useSelector, useDispatch } from 'react-redux';
import { useNavigate } from 'react-router-dom';
import {
  IconButton,
  InputBase,
  Popover,
  FormControl,
  InputLabel,
  Select,
  Menu,
  MenuItem,
  Divider,
  FormGroup,
  FormControlLabel,
  Checkbox,
  Badge,
  ListItemButton,
  ListItemIcon,
  ListItemText,
  Tooltip,
  Box,
  Collapse,
  Avatar,
  useTheme,
} from '@mui/material';
import { makeStyles } from 'tss-react/mui';
import ArrowBackRoundedIcon from '@mui/icons-material/ArrowBackRounded';
import CloseRoundedIcon from '@mui/icons-material/CloseRounded';
import FormatListBulletedRoundedIcon from '@mui/icons-material/FormatListBulletedRounded';
import AddRoundedIcon from '@mui/icons-material/AddRounded';
import TuneRoundedIcon from '@mui/icons-material/TuneRounded';
import KeyboardArrowDownRoundedIcon from '@mui/icons-material/KeyboardArrowDownRounded';
import MyLocationRoundedIcon from '@mui/icons-material/MyLocationRounded';
import DirectionsCarRoundedIcon from '@mui/icons-material/DirectionsCarRounded';
import SettingsRoundedIcon from '@mui/icons-material/SettingsRounded';
import { useTranslation } from '../common/components/LocalizationProvider';
import { useDeviceReadonly, useRestriction } from '../common/util/permissions';
import { mapIconKey, mapIcons } from '../map/core/preloadImages';
import { map } from '../map/core/MapView';
import { toMapCoordinates } from '../map/core/mapUtil';
import { followZoom } from '../map/core/mapZoom';
import { devicesActions } from '../store';
import { isFuelCutPosition } from '../common/util/formatter';
import DeviceRow from './DeviceRow';

// Browsers that understand `linear()` get the M3 Expressive spring; the rest fall
// back to the single app easing so the transition is never dropped entirely.
const supportsLinearEasing =
  typeof CSS !== 'undefined' && typeof CSS.supports === 'function'
    ? CSS.supports('transition-timing-function', 'linear(0, 1)')
    : false;

const avatarSpringBack = (tok) =>
  supportsLinearEasing
    ? `transform ${tok.motion.spring.expressiveFastDuration}ms ${tok.motion.spring.expressiveFast}`
    : `transform ${tok.motion.duration.modal}ms ${tok.motion.easing}`;

// Interactive filter pills: raised tactile pill at rest, tonal semantic fill when active.
const statusPillSx = (tok, tone, active) => ({
  position: 'relative',
  display: 'inline-flex',
  alignItems: 'center',
  gap: '5px',
  height: 32,
  px: '10px',
  borderRadius: '999px',
  cursor: 'pointer',
  flexShrink: 0,
  border: 'none',
  backgroundColor: active ? tone.soft : tok.control.fill,
  boxShadow: active ? tok.shadow.badge : tok.shadow.button,
  color: active ? tone.text : tok.text.secondary,
  fontSize: '0.69rem',
  whiteSpace: 'nowrap',
  fontWeight: active ? 700 : 600,
  fontVariantNumeric: 'tabular-nums',
  transition: `background-color ${tok.motion.duration.fast}ms ${tok.motion.easing}, color ${tok.motion.duration.fast}ms ${tok.motion.easing}, box-shadow ${tok.motion.duration.fast}ms ${tok.motion.easing}, transform ${tok.motion.duration.fast}ms ${tok.motion.easing}`,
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
      backgroundColor: active ? tone.softHover : tok.control.fillHover,
    },
  },
  '&:active': { transform: tok.press.button },
});

const useStyles = makeStyles()((theme, { devicesOpen, singleVehicleMode }) => {
  const tok = theme.tokens;
  return {
    wrapper: {
      padding: singleVehicleMode ? theme.spacing(1.5) : theme.spacing(1, 1.5),
      pointerEvents: devicesOpen ? 'auto' : 'none',
    },
    searchPill: {
      pointerEvents: 'auto',
      display: 'flex',
      alignItems: 'center',
      height: 50,
      padding: '0 7px',
      borderRadius: 999,
      backgroundColor: devicesOpen ? tok.surface.raised : tok.surface.navGlass,
      backgroundImage: devicesOpen ? 'none' : tok.surface.glassSheen,
      border: 'none',
      boxShadow: devicesOpen ? tok.shadow.card : tok.shadow.floatingNav,
      backdropFilter: devicesOpen ? 'none' : tok.glass.chromeFilter,
      WebkitBackdropFilter: devicesOpen ? 'none' : tok.glass.chromeFilter,
      gap: 4,
      transition: `box-shadow ${tok.motion.duration.fast}ms ${tok.motion.easing}`,
      '@media (max-width: 360px)': {
        gap: 2,
        padding: '0 4px',
      },
      ...(!devicesOpen
        ? {
            '@media (prefers-reduced-transparency: reduce)': {
              backgroundColor: tok.surface.deck,
              backdropFilter: 'none',
              WebkitBackdropFilter: 'none',
              boxShadow: tok.shadow.card,
            },
            '@media (prefers-contrast: more)': {
              backgroundColor: tok.surface.deck,
              backdropFilter: 'none',
              WebkitBackdropFilter: 'none',
              border: tok.glass.contrastBorder,
            },
          }
        : {}),
      // Focus reads as a tonal accent ring only when the search input itself is focused,
      // not when clicking toolbar icon buttons.
      '&:has(input:focus)': {
        boxShadow: `0 0 0 2px ${tok.focusRing}, ${devicesOpen ? tok.shadow.card : tok.shadow.floatingNav}`,
      },
    },
    singleCarRow: {
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'flex-start',
      gap: 8,
      width: '100%',
      pointerEvents: 'none',
    },
    singleCarPill: {
      pointerEvents: 'auto',
      position: 'relative',
      display: 'inline-flex',
      alignItems: 'center',
      height: 44,
      padding: 0,
      borderRadius: 999,
      backgroundColor: tok.surface.navGlass,
      backgroundImage: tok.surface.glassSheen,
      border: 'none',
      boxShadow: tok.shadow.floatingNav,
      backdropFilter: tok.glass.chromeFilter,
      WebkitBackdropFilter: tok.glass.chromeFilter,
      '@media (prefers-reduced-transparency: reduce)': {
        backgroundColor: tok.surface.deck,
        backgroundImage: 'none',
        backdropFilter: 'none',
        WebkitBackdropFilter: 'none',
        boxShadow: tok.shadow.card,
      },
      '@media (prefers-contrast: more)': {
        backgroundColor: tok.surface.deck,
        backgroundImage: 'none',
        backdropFilter: 'none',
        WebkitBackdropFilter: 'none',
        border: tok.glass.contrastBorder,
      },
      color: tok.text.primary,
      fontFamily: '"Geist", -apple-system, BlinkMacSystemFont, sans-serif',
      maxWidth: 'calc(100% - 102px)',
      [theme.breakpoints.up('md')]: {
        maxWidth: 'calc(100% - 52px)',
      },
    },
    singleSettingsBtn: {
      pointerEvents: 'auto',
      position: 'relative',
      width: 40,
      height: 40,
      borderRadius: '999px',
      flexShrink: 0,
      backgroundColor: tok.surface.navGlass,
      backgroundImage: tok.surface.glassSheen,
      '--omp-btn-rest-bg': tok.surface.navGlass,
      color: tok.text.primary,
      border: 'none',
      boxShadow: tok.shadow.floatingNav,
      backdropFilter: tok.glass.chromeFilter,
      WebkitBackdropFilter: tok.glass.chromeFilter,
      '@media (prefers-reduced-transparency: reduce)': {
        backgroundColor: tok.surface.deck,
        backgroundImage: 'none',
        backdropFilter: 'none',
        WebkitBackdropFilter: 'none',
        boxShadow: tok.shadow.card,
      },
      '@media (prefers-contrast: more)': {
        backgroundColor: tok.surface.deck,
        backgroundImage: 'none',
        backdropFilter: 'none',
        WebkitBackdropFilter: 'none',
        border: tok.glass.contrastBorder,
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
      transition: `transform ${tok.motion.duration.fast}ms ${tok.motion.easing}, background-color ${tok.motion.duration.fast}ms ${tok.motion.easing}`,
      '@media (hover: hover) and (pointer: fine)': {
        '&:hover': { backgroundColor: tok.surface.hover },
      },
      '&:active': { transform: tok.press.icon },
    },
    singleCarMenuTrigger: {
      appearance: 'none',
      border: 'none',
      background: 'transparent',
      margin: 0,
      height: '100%',
      padding: '0 12px 0 8px',
      borderRadius: '0 999px 999px 0',
      display: 'inline-flex',
      alignItems: 'center',
      gap: 8,
      color: 'inherit',
      fontFamily: 'inherit',
      cursor: 'pointer',
      minWidth: 0,
      transition: `transform ${tok.motion.duration.fast}ms ${tok.motion.easing}, background-color ${tok.motion.duration.fast}ms ${tok.motion.easing}`,
      '@media (hover: hover) and (pointer: fine)': {
        '&:hover': {
          backgroundColor: tok.surface.hoverSoft,
        },
      },
      '&:active': { transform: tok.press.button },
      '&:focus-visible': {
        outline: 'none',
        boxShadow: `inset 0 0 0 2px ${tok.focusRing}`,
      },
    },
    pillIconBtn: {
      position: 'relative',
      width: 36,
      height: 36,
      '@media (max-width: 360px)': {
        width: 32,
        height: 32,
      },
      color: tok.text.primary,
      flexShrink: 0,
      transition: `transform ${tok.motion.duration.fast}ms ${tok.motion.easing}, background-color ${tok.motion.duration.fast}ms ${tok.motion.easing}`,
      '@media (hover: hover) and (pointer: fine)': {
        '&:hover': {
          backgroundColor: tok.surface.hoverSoft,
        },
      },
      '&:active:not(:disabled):not(.Mui-disabled)': { transform: tok.press.icon },
      // 44px touch target without enlarging the visual chip
      '&::after': {
        content: '""',
        position: 'absolute',
        top: '50%',
        left: '50%',
        transform: 'translate(-50%, -50%)',
        width: 'max(100%, 44px)',
        height: 'max(100%, 44px)',
      },
    },
    searchInput: {
      flex: 1,
      minWidth: 0,
      fontSize: '0.9rem',
      fontWeight: 500,
      padding: '0 6px',
      color: tok.text.primary,
      opacity: 0.95,
      // iOS/Safari paint a white UA focus ring on the bare input for one frame.
      // Focus is communicated by the pill's accent border instead.
      outline: 'none',
      appearance: 'none',
      WebkitAppearance: 'none',
      boxShadow: 'none',
      WebkitTapHighlightColor: 'transparent',
      '&:focus, &:focus-visible': { outline: 'none', boxShadow: 'none' },
    },
    carAvatarIcon: {
      width: 17,
      height: 17,
      filter: theme.palette.mode === 'dark' ? 'brightness(0) invert(1)' : 'brightness(0)',
      opacity: theme.palette.mode === 'dark' ? 1 : 0.88,
    },
    filterPanel: {
      display: 'flex',
      flexDirection: 'column',
      padding: theme.spacing(2),
      gap: theme.spacing(2),
      width: 'min(320px, calc(100vw - 24px))',
      boxSizing: 'border-box',
    },
    dropdownPaper: {
      borderRadius: 20,
      marginTop: 8,
      padding: theme.spacing(0.75, 0),
      maxWidth: 'calc(100vw - 24px)',
      backgroundColor: tok.surface.sheetGlass,
      backgroundImage: tok.surface.glassSheen,
      backdropFilter: tok.glass.sheetFilter,
      WebkitBackdropFilter: tok.glass.sheetFilter,
      '@media (prefers-reduced-transparency: reduce)': {
        backgroundColor: tok.surface.raised,
        backdropFilter: 'none',
        WebkitBackdropFilter: 'none',
      },
      '@media (prefers-contrast: more)': {
        backgroundColor: tok.surface.deck,
        backdropFilter: 'none',
        WebkitBackdropFilter: 'none',
        border: tok.glass.contrastBorder,
      },
      border: 'none',
      boxShadow: tok.shadow.glassSheet,
      overflow: 'hidden',
      // MUI focuses the popover root/paper on open; Safari then paints a 1px
      // UA focus ring that flashes as a bright line under the search pill.
      outline: 'none',
      '&:focus, &:focus-visible': { outline: 'none' },
    },
  };
});

const MainToolbar = ({
  filteredDevices,
  devicesOpen,
  setDevicesOpen,
  keyword,
  setKeyword,
  filter,
  setFilter,
  filterSort,
  setFilterSort,
  filterMap,
  setFilterMap,
  motionFilter,
  setMotionFilter,
}) => {
  const theme = useTheme();
  const tok = theme.tokens;
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const t = useTranslation();

  const deviceReadonly = useDeviceReadonly();
  const readonly = useRestriction('readonly');

  const groups = useSelector((state) => state.groups.items);
  const devices = useSelector((state) => state.devices.items);
  const positions = useSelector((state) => state.session.positions);
  const selectedDeviceId = useSelector((state) => state.devices.selectedId);
  const devicesLoaded = useSelector((state) => state.devices.loaded);
  const geofences = useSelector((state) => state.geofences.items);

  const deviceList = Object.values(devices);
  const singleVehicleMode = deviceList.length === 1 && !devicesOpen;
  const { classes } = useStyles({ devicesOpen, singleVehicleMode });

  const toolbarRef = useRef();
  const singleCarPillRef = useRef(null);
  const searchInputRef = useRef(null);
  const keyboardSearchRef = useRef(false);
  const devicesPaperRef = useRef(null);
  const avatarInnerRef = useRef(null);
  const avatarSwipeRef = useRef({
    active: false,
    swiping: false,
    touchId: null,
    startY: 0,
    lastY: 0,
    startTime: 0,
  });
  const avatarTimersRef = useRef([]);
  const avatarMouseCleanupRef = useRef(null);
  const avatarSuppressClickUntilRef = useRef(0);
  const [filterAnchorEl, setFilterAnchorEl] = useState(null);
  const [devicesAnchorEl, setDevicesAnchorEl] = useState(null);
  const [singleCarMenuAnchor, setSingleCarMenuAnchor] = useState(null);

  const clearAvatarTimers = () => {
    avatarTimersRef.current.forEach((id) => clearTimeout(id));
    avatarTimersRef.current = [];
  };

  useEffect(
    () => () => {
      clearAvatarTimers();
      avatarMouseCleanupRef.current?.();
    },
    [],
  );

  const selectedDevice = (selectedDeviceId && devices[selectedDeviceId]) || deviceList[0] || null;
  const selectedPos = selectedDevice ? positions[selectedDevice.id] : null;
  const isSelectedMoving =
    Boolean(selectedPos?.attributes?.ignition) || (selectedPos?.speed || 0) > 1;
  const isSelectedFuelCut = isFuelCutPosition(selectedPos);
  const ringColor =
    selectedDevice?.status === 'offline'
      ? tok.neutral.text
      : isSelectedFuelCut
        ? tok.crimson.text
        : isSelectedMoving
          ? tok.emerald.text
          : tok.accent.text;

  const handleSelectedCarAvatarClick = () => {
    if (performance.now() < avatarSuppressClickUntilRef.current) return;
    if (!selectedDevice) return;
    dispatch(devicesActions.selectId(selectedDevice.id));
    window.dispatchEvent(
      new CustomEvent('traccar-expand-sheet', { detail: { deviceId: selectedDevice.id } }),
    );
    if (selectedPos && map) {
      map.easeTo({
        center: toMapCoordinates(selectedPos.longitude, selectedPos.latitude),
        zoom: followZoom(map.getZoom()),
        offset: [0, window.innerWidth < 900 ? -140 : -155],
        duration: 650,
      });
    }
  };

  const beginAvatarSwipe = (clientY, touchId = null) => {
    clearAvatarTimers();
    if (avatarInnerRef.current) {
      avatarInnerRef.current.style.transition = 'none';
      avatarInnerRef.current.style.opacity = '1';
      avatarInnerRef.current.style.transform = 'translateY(0px) scale(1)';
      avatarInnerRef.current.style.willChange = 'transform, opacity';
    }
    avatarSwipeRef.current = {
      active: true,
      swiping: false,
      touchId,
      startY: clientY,
      lastY: clientY,
      startTime: performance.now(),
    };
  };

  const updateAvatarSwipe = (clientY) => {
    const st = avatarSwipeRef.current;
    if (!st.active) return;
    const dy = clientY - st.startY;
    st.lastY = clientY;

    if (!st.swiping && Math.abs(dy) >= 4) {
      st.swiping = true;
    }
    if (!st.swiping || !avatarInnerRef.current) return;

    const maxPull = deviceList.length <= 1 ? 12 : 16;
    const offsetY = Math.sign(dy) * Math.min(maxPull, Math.pow(Math.abs(dy), 0.78));
    avatarInnerRef.current.style.transition = 'none';
    avatarInnerRef.current.style.transform = `translateY(${offsetY.toFixed(1)}px) scale(0.94)`;
  };

  const cancelAvatarSwipe = () => {
    const st = avatarSwipeRef.current;
    if (!st.active) return;
    st.active = false;
    st.swiping = false;
    st.touchId = null;
    clearAvatarTimers();
    const el = avatarInnerRef.current;
    if (!el) return;
    avatarSuppressClickUntilRef.current = performance.now() + 260;
    el.style.opacity = '1';
    el.style.transition = avatarSpringBack(tok);
    el.style.transform = 'translateY(0px) scale(1)';
    const t = setTimeout(() => {
      if (avatarInnerRef.current) avatarInnerRef.current.style.willChange = 'auto';
    }, tok.motion.spring.expressiveFastDuration);
    avatarTimersRef.current.push(t);
  };

  const finishAvatarSwipe = (clientY) => {
    const st = avatarSwipeRef.current;
    if (!st.active) return;
    st.active = false;
    st.touchId = null;
    const wasSwiping = st.swiping;
    st.swiping = false;

    const dy = (clientY ?? st.lastY) - st.startY;
    const dt = Math.max(1, performance.now() - st.startTime);
    const vy = dy / dt;
    const el = avatarInnerRef.current;
    if (!wasSwiping || !el) {
      if (el) el.style.willChange = 'auto';
      return;
    }

    avatarSuppressClickUntilRef.current = performance.now() + 260;

    // Single device or short/slow pull -> elastic spring-back in direction of gesture
    if (deviceList.length <= 1 || (Math.abs(dy) < 11 && Math.abs(vy) <= 0.11)) {
      const peak = Math.sign(dy || 1) * Math.max(8, Math.min(12, Math.abs(dy) * 0.55));
      el.style.transition = `transform ${tok.motion.duration.exit}ms ${tok.motion.easing}`;
      el.style.transform = `translateY(${peak.toFixed(1)}px) scale(0.94)`;
      const t1 = setTimeout(() => {
        if (!avatarInnerRef.current) return;
        avatarInnerRef.current.style.transition = avatarSpringBack(tok);
        avatarInnerRef.current.style.transform = 'translateY(0px) scale(1)';
        const t2 = setTimeout(() => {
          if (avatarInnerRef.current) avatarInnerRef.current.style.willChange = 'auto';
        }, tok.motion.spring.expressiveFastDuration);
        avatarTimersRef.current.push(t2);
      }, 70);
      avatarTimersRef.current.push(t1);
      return;
    }

    // Multiple devices -> slot-reel slide out + switch device + spring in from opposite side
    const dir = dy < 0 ? 1 : -1; // swipe UP (dy < 0) -> next device; swipe DOWN (dy > 0) -> prev device
    const curIdx = Math.max(
      0,
      deviceList.findIndex((d) => d.id === selectedDevice?.id),
    );
    const nextIdx = (curIdx + dir + deviceList.length) % deviceList.length;
    const nextDevice = deviceList[nextIdx];
    const exitY = dir > 0 ? -20 : 20;
    const enterY = dir > 0 ? 20 : -20;

    el.style.transition = `transform ${tok.motion.duration.exit}ms ${tok.motion.easing}, opacity ${tok.motion.duration.exit}ms ${tok.motion.easing}`;
    el.style.transform = `translateY(${exitY}px) scale(0.82)`;
    el.style.opacity = '0';

    const t1 = setTimeout(() => {
      if (nextDevice) {
        dispatch(devicesActions.selectId(nextDevice.id));
        window.dispatchEvent(
          new CustomEvent('traccar-expand-sheet', { detail: { deviceId: nextDevice.id } }),
        );
        const nextPos = positions[nextDevice.id];
        if (nextPos && map) {
          map.easeTo({
            center: toMapCoordinates(nextPos.longitude, nextPos.latitude),
            zoom: followZoom(map.getZoom()),
            offset: [0, window.innerWidth < 900 ? -140 : -155],
            duration: 550,
          });
        }
      }
      if (!avatarInnerRef.current) return;
      avatarInnerRef.current.style.transition = 'none';
      avatarInnerRef.current.style.transform = `translateY(${enterY}px) scale(0.84)`;

      avatarInnerRef.current.offsetHeight;
      avatarInnerRef.current.style.transition = `transform ${tok.motion.duration.swap}ms ${tok.motion.easing}, opacity ${tok.motion.duration.fast}ms ${tok.motion.easing}`;
      avatarInnerRef.current.style.transform = 'translateY(0px) scale(1)';
      avatarInnerRef.current.style.opacity = '1';
      const t2 = setTimeout(() => {
        if (avatarInnerRef.current) avatarInnerRef.current.style.willChange = 'auto';
      }, tok.motion.duration.swap);
      avatarTimersRef.current.push(t2);
    }, 85);
    avatarTimersRef.current.push(t1);
  };

  const handleAvatarMouseDown = (e) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    avatarMouseCleanupRef.current?.();
    beginAvatarSwipe(e.clientY);
    const onMove = (ev) => updateAvatarSwipe(ev.clientY);
    const onUp = (ev) => {
      cleanup();
      finishAvatarSwipe(ev.clientY);
    };
    const cleanup = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
      avatarMouseCleanupRef.current = null;
    };
    avatarMouseCleanupRef.current = cleanup;
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  // Shneiderman's Rule 2 (universal shortcuts): `/` or Cmd/Ctrl+K reaches the
  // search field from anywhere, without stealing keys from a live text field.
  useEffect(() => {
    const onKeyDown = (event) => {
      const target = event.target;
      const typing =
        target instanceof HTMLElement &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);
      if (typing || event.isComposing) return;
      const isSlash = event.key === '/' && !event.metaKey && !event.ctrlKey && !event.altKey;
      const isCommandK = (event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k';
      if (!isSlash && !isCommandK) return;
      event.preventDefault();
      keyboardSearchRef.current = true;
      searchInputRef.current?.focus();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const avatarSwipeHandlers = {
    onTouchStart: (e) => {
      e.stopPropagation();
      if (avatarSwipeRef.current.active || e.touches?.length !== 1) return;
      beginAvatarSwipe(e.touches[0].clientY, e.touches[0].identifier);
    },
    onTouchMove: (e) => {
      const st = avatarSwipeRef.current;
      if (!st.active) return;
      const touch = Array.from(e.touches || []).find((item) => item.identifier === st.touchId);
      if (touch) updateAvatarSwipe(touch.clientY);
    },
    onTouchEnd: (e) => {
      const st = avatarSwipeRef.current;
      if (!st.active) return;
      const touch = Array.from(e.changedTouches || []).find(
        (item) => item.identifier === st.touchId,
      );
      if (touch) finishAvatarSwipe(touch.clientY);
    },
    onTouchCancel: () => cancelAvatarSwipe(),
    onMouseDown: handleAvatarMouseDown,
  };

  const deviceStatusCount = (status) => deviceList.filter((d) => d.status === status).length;

  const movingCount = deviceList.filter((d) => {
    const p = positions[d.id];
    return d.status === 'online' && (Boolean(p?.attributes?.ignition) || (p?.speed || 0) > 1);
  }).length;
  const parkedCount = deviceList.filter((d) => {
    const p = positions[d.id];
    return d.status === 'online' && !(Boolean(p?.attributes?.ignition) || (p?.speed || 0) > 1);
  }).length;
  const offlineCount = deviceStatusCount('offline');

  const singleCarStatusLabel =
    selectedDevice?.status === 'offline'
      ? 'Offline'
      : isSelectedFuelCut
        ? 'Fuel Cut'
        : isSelectedMoving
          ? 'Driving'
          : 'Live';

  if (singleVehicleMode && selectedDevice) {
    const menuOpen = Boolean(singleCarMenuAnchor);
    return (
      <Box className={classes.wrapper}>
        <div className={classes.singleCarRow} data-testid="single-vehicle-header">
          <div ref={singleCarPillRef} className={classes.singleCarPill}>
            <Tooltip title={`Center on ${selectedDevice.name}`}>
              <IconButton
                size="small"
                aria-label={`Center map on ${selectedDevice.name}`}
                onClick={handleSelectedCarAvatarClick}
                {...avatarSwipeHandlers}
                sx={{
                  position: 'relative',
                  p: 0,
                  ml: '6px',
                  flexShrink: 0,
                  touchAction: 'none',
                  userSelect: 'none',
                  '&::after': {
                    content: '""',
                    position: 'absolute',
                    top: '50%',
                    left: '50%',
                    transform: 'translate(-50%, -50%)',
                    width: 'max(100%, 40px)',
                    height: 'max(100%, 44px)',
                  },
                  '&:active:not(:disabled)': { transform: tok.press.icon },
                }}
              >
                <div
                  ref={avatarInnerRef}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    overflow: 'hidden',
                    borderRadius: '50%',
                  }}
                >
                  <Avatar
                    sx={{
                      width: 32,
                      height: 32,
                      backgroundColor: `${ringColor}28`,
                      border: 'none',
                      boxShadow: tok.shadow.glassControl,
                      transition: `box-shadow ${tok.motion.duration.fast}ms ${tok.motion.easing}, background-color ${tok.motion.duration.fast}ms ${tok.motion.easing}`,
                    }}
                  >
                    <img
                      className={classes.carAvatarIcon}
                      src={mapIcons[mapIconKey(selectedDevice.category)]}
                      alt=""
                    />
                  </Avatar>
                </div>
              </IconButton>
            </Tooltip>
            <button
              type="button"
              className={classes.singleCarMenuTrigger}
              data-focus-ring="custom"
              aria-haspopup="menu"
              aria-expanded={menuOpen}
              aria-label={`${selectedDevice.name} (${singleCarStatusLabel}) — vehicle menu`}
              onClick={() => setSingleCarMenuAnchor(singleCarPillRef.current)}
            >
              <Box
                component="span"
                sx={{
                  fontWeight: 800,
                  fontSize: '0.88rem',
                  letterSpacing: '-0.015em',
                  whiteSpace: 'nowrap',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                }}
              >
                {selectedDevice.name}
              </Box>
              <Box
                component="span"
                sx={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '4px',
                  fontSize: '0.72rem',
                  fontWeight: 700,
                  color: ringColor,
                  flexShrink: 0,
                }}
              >
                <Box
                  component="span"
                  aria-hidden="true"
                  sx={{
                    width: 6,
                    height: 6,
                    borderRadius: '50%',
                    backgroundColor: ringColor,
                  }}
                />
                {singleCarStatusLabel}
              </Box>
              <KeyboardArrowDownRoundedIcon
                aria-hidden="true"
                sx={{
                  fontSize: 18,
                  color: tok.text.onGlassSecondary,
                  ml: -0.25,
                  flexShrink: 0,
                  transform: menuOpen ? 'rotate(180deg)' : 'rotate(0deg)',
                  transition: `transform ${tok.motion.duration.fast}ms ${tok.motion.easing}`,
                }}
              />
            </button>
          </div>
          {!readonly && (
            <Tooltip title="Settings">
              <IconButton
                size="small"
                className={classes.singleSettingsBtn}
                data-testid="topbar-settings-btn"
                aria-label="Open settings"
                onClick={() => navigate('/settings/preferences')}
              >
                <SettingsRoundedIcon sx={{ fontSize: 19 }} />
              </IconButton>
            </Tooltip>
          )}
        </div>

        <Menu
          anchorEl={singleCarMenuAnchor}
          open={menuOpen}
          onClose={() => setSingleCarMenuAnchor(null)}
          anchorOrigin={{ vertical: 'bottom', horizontal: 'left' }}
          transformOrigin={{ vertical: 'top', horizontal: 'left' }}
          slotProps={{
            paper: {
              sx: {
                mt: 0.75,
                minWidth: 204,
              },
            },
          }}
        >
          <MenuItem
            onClick={() => {
              setSingleCarMenuAnchor(null);
              handleSelectedCarAvatarClick();
            }}
          >
            <ListItemIcon>
              <MyLocationRoundedIcon fontSize="small" sx={{ color: tok.accent.onGlassText }} />
            </ListItemIcon>
            <ListItemText primary={`Center on ${selectedDevice.name}`} />
          </MenuItem>
          <Divider sx={{ my: 0.5 }} />
          {!deviceReadonly && (
            <MenuItem
              onClick={() => {
                setSingleCarMenuAnchor(null);
                navigate('/settings/device');
              }}
            >
              <ListItemIcon>
                <AddRoundedIcon fontSize="small" />
              </ListItemIcon>
              <ListItemText primary="Add vehicle" />
            </MenuItem>
          )}
          <MenuItem
            onClick={() => {
              setSingleCarMenuAnchor(null);
              navigate('/settings/devices');
            }}
          >
            <ListItemIcon>
              <DirectionsCarRoundedIcon fontSize="small" />
            </ListItemIcon>
            <ListItemText primary="Manage vehicles" />
          </MenuItem>
        </Menu>
      </Box>
    );
  }

  return (
    <Box className={classes.wrapper}>
      {/* Multi-vehicle Material 3 Search Bar pill */}
      <div ref={toolbarRef} className={classes.searchPill}>
        <IconButton
          size="small"
          className={classes.pillIconBtn}
          aria-label={devicesOpen ? 'Show map' : 'Show vehicle list'}
          onClick={() => setDevicesOpen(!devicesOpen)}
        >
          <Box
            aria-hidden="true"
            sx={{
              position: 'relative',
              width: 20,
              height: 20,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <FormatListBulletedRoundedIcon
              sx={{
                position: 'absolute',
                fontSize: 20,
                opacity: devicesOpen ? 0 : 1,
                transform: devicesOpen ? 'rotate(90deg) scale(0.75)' : 'rotate(0deg) scale(1)',
                transition: `opacity ${tok.motion.duration.fast}ms ${tok.motion.easing}, transform ${tok.motion.duration.base}ms ${tok.motion.easing}`,
                '@supports (transition-timing-function: linear(0, 1))': {
                  transition: `opacity ${tok.motion.duration.fast}ms ${tok.motion.easing}, transform ${tok.motion.spring.standardDuration}ms ${tok.motion.spring.standard}`,
                },
              }}
            />
            <ArrowBackRoundedIcon
              sx={{
                position: 'absolute',
                fontSize: 20,
                opacity: devicesOpen ? 1 : 0,
                transform: devicesOpen ? 'rotate(0deg) scale(1)' : 'rotate(-90deg) scale(0.75)',
                transition: `opacity ${tok.motion.duration.fast}ms ${tok.motion.easing}, transform ${tok.motion.duration.base}ms ${tok.motion.easing}`,
                '@supports (transition-timing-function: linear(0, 1))': {
                  transition: `opacity ${tok.motion.duration.fast}ms ${tok.motion.easing}, transform ${tok.motion.spring.standardDuration}ms ${tok.motion.spring.standard}`,
                },
              }}
            />
          </Box>
        </IconButton>

        <InputBase
          className={classes.searchInput}
          inputRef={searchInputRef}
          inputProps={{ 'aria-label': 'Search vehicles' }}
          placeholder="Search vehicles"
          value={keyword}
          onChange={(e) => setKeyword(e.target.value)}
          onPointerDown={() => {
            keyboardSearchRef.current = false;
          }}
          onFocus={() => setDevicesAnchorEl(toolbarRef.current)}
          onBlur={(e) => {
            keyboardSearchRef.current = false;
            if (!devicesPaperRef.current?.contains(e.relatedTarget)) {
              setDevicesAnchorEl(null);
            }
          }}
        />

        {keyword.length > 0 ? (
          <IconButton
            size="small"
            className={classes.pillIconBtn}
            aria-label="Clear search"
            onClick={() => {
              setKeyword('');
              searchInputRef.current?.focus();
            }}
          >
            <CloseRoundedIcon sx={{ fontSize: 18 }} />
          </IconButton>
        ) : (
          <>
            <IconButton
              size="small"
              className={classes.pillIconBtn}
              aria-label="Filter vehicles"
              onClick={(e) => setFilterAnchorEl(e.currentTarget)}
            >
              <Badge
                color="info"
                variant="dot"
                invisible={
                  !filter.statuses.length && !filter.groups.length && !filter.geofences.length
                }
              >
                <TuneRoundedIcon sx={{ fontSize: 20 }} />
              </Badge>
            </IconButton>

            {!deviceReadonly && (
              <IconButton
                size="small"
                className={classes.pillIconBtn}
                aria-label="Add vehicle"
                onClick={() => navigate('/settings/device')}
              >
                <Tooltip
                  open={!deviceReadonly && devicesLoaded && Object.keys(devices).length === 0}
                  title={t('deviceRegisterFirst')}
                  arrow
                >
                  <AddRoundedIcon sx={{ fontSize: 20 }} />
                </Tooltip>
              </IconButton>
            )}
            {!readonly && (
              <IconButton
                size="small"
                className={classes.pillIconBtn}
                data-testid="topbar-settings-btn"
                aria-label="Open settings"
                onClick={() => navigate('/settings/preferences')}
              >
                <SettingsRoundedIcon sx={{ fontSize: 19 }} />
              </IconButton>
            )}
          </>
        )}

        {/* Google-Maps-style Selected Car Avatar Ring inside right end of search pill */}
        {selectedDevice && (
          <Tooltip title={selectedDevice.name}>
            <IconButton
              size="small"
              aria-label={`Selected vehicle: ${selectedDevice.name}`}
              onClick={handleSelectedCarAvatarClick}
              {...avatarSwipeHandlers}
              sx={{
                position: 'relative',
                p: 0.25,
                ml: 0.25,
                flexShrink: 0,
                touchAction: 'none',
                userSelect: 'none',
                '&::after': {
                  content: '""',
                  position: 'absolute',
                  top: '50%',
                  left: '50%',
                  transform: 'translate(-50%, -50%)',
                  width: 'max(100%, 44px)',
                  height: 'max(100%, 44px)',
                },
              }}
            >
              <div
                ref={avatarInnerRef}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  overflow: 'hidden',
                  borderRadius: '50%',
                }}
              >
                <Avatar
                  sx={{
                    width: 34,
                    height: 34,
                    backgroundColor: `${ringColor}28`,
                    border: 'none',
                    boxShadow: tok.shadow.glassControl,
                    transition: `box-shadow ${tok.motion.duration.fast}ms ${tok.motion.easing}, background-color ${tok.motion.duration.fast}ms ${tok.motion.easing}`,
                  }}
                >
                  <img
                    className={classes.carAvatarIcon}
                    src={mapIcons[mapIconKey(selectedDevice.category)]}
                    alt={selectedDevice.name}
                  />
                </Avatar>
              </div>
            </IconButton>
          </Tooltip>
        )}
      </div>

      <Popover
        open={!!devicesAnchorEl && !devicesOpen}
        anchorEl={devicesAnchorEl}
        onClose={() => setDevicesAnchorEl(null)}
        transitionDuration={
          keyboardSearchRef.current
            ? 0
            : { enter: tok.motion.duration.fast, exit: tok.motion.duration.exit }
        }
        anchorOrigin={{
          vertical: 'bottom',
          horizontal: 'left',
        }}
        marginThreshold={0}
        slotProps={{
          paper: {
            ref: devicesPaperRef,
            className: classes.dropdownPaper,
            style: { width: toolbarRef.current?.clientWidth },
            onMouseDown: (e) => e.preventDefault(),
            onClick: () => setDevicesAnchorEl(null),
          },
        }}
        elevation={0}
        disableAutoFocus
        disableEnforceFocus
      >
        {filteredDevices.slice(0, 3).map((_, index) => (
          <DeviceRow key={filteredDevices[index].id} devices={filteredDevices} index={index} />
        ))}
        {filteredDevices.length > 3 && (
          <ListItemButton
            alignItems="center"
            onClick={() => setDevicesOpen(true)}
            sx={{
              transition: `transform ${tok.motion.duration.fast}ms ${tok.motion.easing}, background-color ${tok.motion.duration.fast}ms ${tok.motion.easing}`,
              '&:active': { transform: tok.press.card },
            }}
          >
            <ListItemText primary={t('notificationAlways')} style={{ textAlign: 'center' }} />
          </ListItemButton>
        )}
      </Popover>

      <Popover
        open={!!filterAnchorEl}
        anchorEl={filterAnchorEl}
        onClose={() => setFilterAnchorEl(null)}
        anchorOrigin={{
          vertical: 'bottom',
          horizontal: 'right',
        }}
        transformOrigin={{
          vertical: 'top',
          horizontal: 'right',
        }}
        slotProps={{
          paper: {
            className: classes.dropdownPaper,
          },
        }}
      >
        <div className={classes.filterPanel}>
          <FormControl>
            <InputLabel>{t('deviceStatus')}</InputLabel>
            <Select
              label={t('deviceStatus')}
              value={filter.statuses}
              onChange={(e) => {
                setMotionFilter?.(null);
                setFilter({ ...filter, statuses: e.target.value });
              }}
              multiple
            >
              <MenuItem value="online">{`${t('deviceStatusOnline')} (${deviceStatusCount('online')})`}</MenuItem>
              <MenuItem value="offline">{`${t('deviceStatusOffline')} (${deviceStatusCount('offline')})`}</MenuItem>
              <MenuItem value="unknown">{`${t('deviceStatusUnknown')} (${deviceStatusCount('unknown')})`}</MenuItem>
            </Select>
          </FormControl>
          <FormControl>
            <InputLabel>{t('settingsGroups')}</InputLabel>
            <Select
              label={t('settingsGroups')}
              value={filter.groups}
              onChange={(e) => setFilter({ ...filter, groups: e.target.value })}
              multiple
            >
              <ObjectValuesGroups groups={groups} />
            </Select>
          </FormControl>
          <FormControl>
            <InputLabel>{t('sharedGeofences')}</InputLabel>
            <Select
              label={t('sharedGeofences')}
              value={filter.geofences}
              onChange={(e) => setFilter({ ...filter, geofences: e.target.value })}
              multiple
            >
              {Object.values(geofences)
                .sort((a, b) => a.name.localeCompare(b.name))
                .map((geofence) => (
                  <MenuItem key={geofence.id} value={geofence.id}>
                    {geofence.name}
                  </MenuItem>
                ))}
            </Select>
          </FormControl>
          <FormControl>
            <InputLabel>{t('sharedSortBy')}</InputLabel>
            <Select
              label={t('sharedSortBy')}
              value={filterSort}
              onChange={(e) => setFilterSort(e.target.value)}
            >
              <MenuItem value="">Default</MenuItem>
              <MenuItem value="name">{t('sharedName')}</MenuItem>
              <MenuItem value="lastUpdate">{t('deviceLastUpdate')}</MenuItem>
            </Select>
          </FormControl>
          <FormGroup>
            <FormControlLabel
              control={
                <Checkbox checked={filterMap} onChange={(e) => setFilterMap(e.target.checked)} />
              }
              label={t('sharedFilterMap')}
            />
          </FormGroup>
        </div>
      </Popover>

      <Collapse
        in={Boolean(devicesOpen && deviceList.length > 1)}
        timeout={tok.motion.duration.base}
      >
        <Box
          sx={{
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            gap: '6px',
            pt: 1,
            pb: '2px',
          }}
        >
          <Box
            component="button"
            type="button"
            aria-pressed={filter.statuses.length === 0 && !motionFilter}
            onClick={() => {
              setFilter({ ...filter, statuses: [] });
              setMotionFilter?.(null);
            }}
            sx={statusPillSx(tok, tok.accent, filter.statuses.length === 0 && !motionFilter)}
          >
            All · {deviceList.length}
          </Box>

          <Box
            component="button"
            type="button"
            aria-pressed={motionFilter === 'driving'}
            onClick={() => {
              setFilter({ ...filter, statuses: [] });
              setMotionFilter?.((prev) => (prev === 'driving' ? null : 'driving'));
            }}
            sx={statusPillSx(tok, tok.emerald, motionFilter === 'driving')}
          >
            <Box sx={{ width: 6, height: 6, borderRadius: '50%', bgcolor: tok.emerald.text }} />
            Driving · {movingCount}
          </Box>

          <Box
            component="button"
            type="button"
            aria-pressed={motionFilter === 'parked'}
            onClick={() => {
              setFilter({ ...filter, statuses: [] });
              setMotionFilter?.((prev) => (prev === 'parked' ? null : 'parked'));
            }}
            sx={statusPillSx(tok, tok.amber, motionFilter === 'parked')}
          >
            <Box sx={{ width: 6, height: 6, borderRadius: '50%', bgcolor: tok.amber.text }} />
            Parked · {parkedCount}
          </Box>

          {offlineCount > 0 && (
            <Box
              component="button"
              type="button"
              aria-pressed={
                !motionFilter && filter.statuses.length === 1 && filter.statuses[0] === 'offline'
              }
              onClick={() => {
                setMotionFilter?.(null);
                const next =
                  filter.statuses.length === 1 && filter.statuses[0] === 'offline'
                    ? []
                    : ['offline'];
                setFilter({ ...filter, statuses: next });
              }}
              sx={statusPillSx(
                tok,
                tok.neutral,
                !motionFilter && filter.statuses.length === 1 && filter.statuses[0] === 'offline',
              )}
            >
              Offline · {offlineCount}
            </Box>
          )}
        </Box>
      </Collapse>
    </Box>
  );
};

const ObjectValuesGroups = ({ groups }) =>
  Object.values(groups)
    .sort((a, b) => a.name.localeCompare(b.name))
    .map((group) => (
      <MenuItem key={group.id} value={group.id}>
        {group.name}
      </MenuItem>
    ));

export default MainToolbar;
