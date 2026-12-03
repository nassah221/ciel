import { useEffect, useRef, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { useTheme, useMediaQuery, Box, Drawer, Popover, Typography } from '@mui/material';
import { makeStyles } from 'tss-react/mui';
import { createRoot } from 'react-dom/client';
import LayersIcon from '@mui/icons-material/LayersRounded';
import MapRoundedIcon from '@mui/icons-material/MapRounded';
import SatelliteAltRoundedIcon from '@mui/icons-material/SatelliteAltRounded';
import TerrainRoundedIcon from '@mui/icons-material/TerrainRounded';
import TrafficRoundedIcon from '@mui/icons-material/TrafficRounded';
import LocationCityRoundedIcon from '@mui/icons-material/LocationCityRounded';
import PlaceRoundedIcon from '@mui/icons-material/PlaceRounded';
import TimelineRoundedIcon from '@mui/icons-material/TimelineRounded';
import { map } from '../core/MapView';
import usePersistedState from '../../common/util/usePersistedState';
import { useAttributePreference } from '../../common/util/preferences';
import { useRestriction } from '../../common/util/permissions';
import { useTranslation } from '../../common/components/LocalizationProvider';
import { useCatch } from '../../reactHelper';
import { sessionActions } from '../../store';
import fetchOrThrow from '../../common/util/fetchOrThrow';
import {
  animateSpringWAAPI,
  prefersReducedMotion,
  project,
  rubberband,
} from '../../common/util/fluidPhysics';
import { triggerHaptic } from '../../common/util/haptics';
import LiquidSegmentedBar from '../../common/components/LiquidSegmentedBar';

const MAP_TYPE_META = {
  googleRoad: { label: 'Default', Icon: MapRoundedIcon },
  googleHybrid: { label: 'Satellite', Icon: SatelliteAltRoundedIcon },
  googleTerrain: { label: 'Terrain', Icon: TerrainRoundedIcon },
  custom: { label: 'Custom', Icon: LayersIcon },
};

const applyVisibility = (hidden) => {
  map.getStyle()?.layers?.forEach((layer) => {
    const title = layer.metadata?.['traccar:title'];
    if (title) {
      const visibility = hidden.includes(title) ? 'none' : 'visible';
      if ((map.getLayoutProperty(layer.id, 'visibility') || 'visible') !== visibility) {
        map.setLayoutProperty(layer.id, 'visibility', visibility);
      }
    }
  });
};

const useStyles = makeStyles()((theme) => {
  const tok = theme.tokens;
  return {
    button: {
      '&&': {
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        color: tok.text.primary,
      },
      '& .MuiSvgIcon-root': {
        fontSize: 20,
      },
      '&.active': {
        backgroundColor: tok.accent.soft,
        color: tok.accent.text,
        borderRadius: 'inherit',
      },
    },
  };
});

const MapSwitcher = ({
  styles,
  selectedId,
  onSelect,
  trafficEnabled = false,
  onToggleTraffic,
  buildings3d = false,
  onToggleBuildings3d,
}) => {
  const theme = useTheme();
  const tok = theme.tokens;
  const t = useTranslation();
  const dispatch = useDispatch();
  const desktop = useMediaQuery(theme.breakpoints.up('md'));
  const readonly = useRestriction('readonly');
  const user = useSelector((state) => state.session.user);
  const deviceCount = useSelector((state) => Object.keys(state.devices.items).length);
  const mapLiveRoutes = useAttributePreference('mapLiveRoutes', 'none');

  const { classes, cx } = useStyles();
  const [anchorEl, setAnchorEl] = useState(null);
  const [hidden, setHidden] = usePersistedState('hiddenMapLayers', []);

  const hiddenRef = useRef(hidden);
  hiddenRef.current = hidden;
  const controlBtnRef = useRef(null);

  const zonesLayerTitle = t('sharedGeofences');
  const routeLayerTitle = t('mapLiveRoutes');
  const zonesVisible = !hidden.includes(zonesLayerTitle);
  const trailVisible = mapLiveRoutes !== 'none' && !hidden.includes(routeLayerTitle);

  useEffect(() => {
    const update = () => {
      applyVisibility(hiddenRef.current);
    };
    map.on('styledata', update);
    update();
    return () => map.off('styledata', update);
  }, []);

  useEffect(() => applyVisibility(hidden), [hidden]);

  const anyDetailActive = trafficEnabled || buildings3d;
  useEffect(() => {
    if (controlBtnRef.current) {
      controlBtnRef.current.classList.toggle('active', anyDetailActive);
    }
  }, [anyDetailActive]);

  useEffect(() => {
    let element;
    let iconRoot;
    const control = {
      onAdd: () => {
        element = document.createElement('div');
        element.className = 'maplibregl-ctrl maplibregl-ctrl-group';
        const button = document.createElement('button');
        button.type = 'button';
        button.title = 'Map layers';
        button.setAttribute('aria-label', 'Map layers');
        button.className = cx('maplibregl-ctrl-icon', classes.button);
        if (anyDetailActive) {
          button.classList.add('active');
        }
        button.onclick = () => {
          button.blur();
          setAnchorEl(button);
        };
        controlBtnRef.current = button;
        element.appendChild(button);
        iconRoot = createRoot(button);
        iconRoot.render(<LayersIcon fontSize="small" />);
        return element;
      },
      onRemove: () => {
        controlBtnRef.current = null;
        queueMicrotask(() => iconRoot.unmount());
        element.remove();
      },
    };
    map.addControl(control, theme.direction === 'rtl' ? 'top-left' : 'top-right');
    return () => map.removeControl(control);
    // eslint-disable-next-line @eslint-react/exhaustive-deps
  }, [theme.direction, classes.button, cx]);

  const toggleHiddenLayer = (title, forceVisible = null) => {
    setHidden((previous) => {
      const currentlyHidden = previous.includes(title);
      const shouldShow = forceVisible !== null ? forceVisible : currentlyHidden;
      if (shouldShow) {
        return previous.filter((item) => item !== title);
      }
      return currentlyHidden ? previous : [...previous, title];
    });
  };

  const handleToggleTrail = useCatch(async () => {
    if (readonly || !user) {
      toggleHiddenLayer(routeLayerTitle);
      return;
    }
    const nextMode = trailVisible ? 'none' : deviceCount > 1 ? 'all' : 'selected';
    if (nextMode !== 'none') {
      toggleHiddenLayer(routeLayerTitle, true);
    }
    const nextUser = {
      ...user,
      attributes: {
        ...user.attributes,
        mapLiveRoutes: nextMode,
      },
    };
    dispatch(sessionActions.updateUser(nextUser));
    const response = await fetchOrThrow(`api/users/${user.id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(nextUser),
    });
    dispatch(sessionActions.updateUser(await response.json()));
  });

  const open = Boolean(anchorEl);
  const close = () => setAnchorEl(null);
  const fast = tok.motion.duration.fast;
  const ease = tok.motion.easing;

  const sheetPaperRef = useRef(null);
  const cancelSpringRef = useRef(null);
  const dismissAnimRef = useRef(null);
  const dismissTimerRef = useRef(null);
  const dragDismissedRef = useRef(false);
  const closingDragRef = useRef(false);
  const suppressClickUntilRef = useRef(0);
  const dragRef = useRef({
    active: false,
    pointerId: null,
    startX: 0,
    startY: 0,
    locked: false,
    currentY: 0,
    samples: [],
  });

  useEffect(
    () => () => {
      cancelSpringRef.current?.();
      dismissAnimRef.current?.cancel();
      clearTimeout(dismissTimerRef.current);
    },
    [],
  );

  const handleSheetPointerDown = (e) => {
    if (desktop || closingDragRef.current || (e.pointerType === 'mouse' && e.button !== 0)) {
      return;
    }
    if (e.target?.closest?.('[role="tablist"]')) return;
    cancelSpringRef.current?.();
    dragRef.current = {
      active: true,
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      locked: false,
      currentY: 0,
      samples: [{ y: e.clientY, t: performance.now() }],
    };
  };

  const handleSheetPointerMove = (e) => {
    const st = dragRef.current;
    if (!st.active || st.pointerId !== e.pointerId) return;
    const dx = e.clientX - st.startX;
    const dy = e.clientY - st.startY;
    if (!st.locked) {
      if (Math.abs(dx) > 9 && Math.abs(dx) > Math.abs(dy) * 1.2) {
        st.active = false;
        st.pointerId = null;
        return;
      }
      if (Math.abs(dy) < 6) return;
      st.locked = true;
      e.currentTarget.setPointerCapture?.(e.pointerId);
      if (sheetPaperRef.current) {
        sheetPaperRef.current.style.willChange = 'transform';
      }
    }

    const now = performance.now();
    st.samples.push({ y: e.clientY, t: now });
    while (st.samples.length > 1 && now - st.samples[0].t > 90) st.samples.shift();

    const offsetY = dy >= 0 ? dy : -rubberband(-dy, 140, 0.45);
    st.currentY = offsetY;
    if (sheetPaperRef.current) {
      sheetPaperRef.current.style.transform = `translate3d(0, ${offsetY.toFixed(1)}px, 0)`;
    }
  };

  const handleSheetPointerEnd = (e) => {
    const st = dragRef.current;
    if (!st.active || st.pointerId !== e.pointerId) return;
    st.active = false;
    st.pointerId = null;
    if (!st.locked) return;

    suppressClickUntilRef.current = performance.now() + 260;

    const now = performance.now();
    const recent = st.samples.filter((s) => now - s.t <= 90);
    const anchor = recent[0] || { y: e.clientY, t: now };
    const dt = Math.max(0.012, (now - anchor.t) / 1000);
    const vyPxPerSec = (e.clientY - anchor.y) / dt;
    const projectedY = st.currentY + project(vyPxPerSec, 0.996);

    if (projectedY > 70 || vyPxPerSec > 420) {
      triggerHaptic('snap');
      closingDragRef.current = true;
      dragDismissedRef.current = true;
      const paper = sheetPaperRef.current;
      if (!paper) {
        close();
        return;
      }
      const offscreenY = (paper.offsetHeight || 260) + 48;
      const dismissMs = tok.motion.duration.dismiss;
      let finished = false;
      const finalizeDragClose = () => {
        if (finished) return;
        finished = true;
        clearTimeout(dismissTimerRef.current);
        dismissTimerRef.current = null;
        close();
      };
      paper.style.willChange = 'transform';
      if (typeof paper.animate === 'function' && !prefersReducedMotion()) {
        const anim = paper.animate(
          [
            { transform: `translate3d(0, ${st.currentY.toFixed(1)}px, 0)` },
            { transform: `translate3d(0, ${offscreenY}px, 0)` },
          ],
          {
            duration: dismissMs,
            easing: ease,
            fill: 'forwards',
          },
        );
        dismissAnimRef.current = anim;
        Promise.resolve(anim?.finished).then(finalizeDragClose, finalizeDragClose);
        dismissTimerRef.current = setTimeout(finalizeDragClose, dismissMs + 24);
      } else {
        paper.style.transform = `translate3d(0, ${offscreenY}px, 0)`;
        finalizeDragClose();
      }
      return;
    }

    const paper = sheetPaperRef.current;
    if (!paper) return;
    cancelSpringRef.current = animateSpringWAAPI(paper, {
      from: st.currentY,
      to: 0,
      velocity: vyPxPerSec,
      dampingRatio: 0.88,
      response: 0.19,
      buildTransform: (y) => `translate3d(0, ${y}px, 0)`,
      onComplete: () => {
        if (sheetPaperRef.current) {
          sheetPaperRef.current.style.transform = '';
          sheetPaperRef.current.style.willChange = 'auto';
        }
      },
    });
  };

  const handleSheetClickCapture = (e) => {
    if (performance.now() < suppressClickUntilRef.current) {
      e.stopPropagation();
      e.preventDefault();
    }
  };

  const detailItems = [
    {
      id: 'traffic',
      label: 'Traffic',
      active: trafficEnabled,
      Icon: TrafficRoundedIcon,
      onClick: () => onToggleTraffic?.(),
    },
    {
      id: 'buildings',
      label: '3D Buildings',
      active: buildings3d,
      Icon: LocationCityRoundedIcon,
      onClick: () => onToggleBuildings3d?.(),
    },
    {
      id: 'zones',
      label: 'Saved Zones',
      active: zonesVisible,
      Icon: PlaceRoundedIcon,
      onClick: () => toggleHiddenLayer(zonesLayerTitle),
    },
    {
      id: 'trail',
      label: 'Route Trail',
      active: trailVisible,
      Icon: TimelineRoundedIcon,
      onClick: handleToggleTrail,
    },
  ];

  const mapTypeItems = styles.map((style) => {
    const meta = MAP_TYPE_META[style.id] || {
      label: style.title,
      Icon: MapRoundedIcon,
    };
    const TypeIcon = meta.Icon;
    return {
      id: style.id,
      label: meta.label,
      icon: <TypeIcon sx={{ fontSize: 15, flexShrink: 0 }} />,
    };
  });
  const activeStyleIndex = Math.max(
    0,
    styles.findIndex((style) => style.id === selectedId),
  );
  const activeStyleLabel = mapTypeItems[activeStyleIndex]?.label || '';
  const activeDetailCount = detailItems.filter((item) => item.active).length;

  const specularTopCatchlight =
    theme.palette.mode === 'dark'
      ? 'linear-gradient(90deg, transparent, rgba(255, 255, 255, 0.28), transparent)'
      : 'linear-gradient(90deg, transparent, rgba(255, 255, 255, 0.92), transparent)';

  const sheetBody = (
    <Box
      data-testid="map-layers-sheet"
      onPointerDown={handleSheetPointerDown}
      onPointerMove={handleSheetPointerMove}
      onPointerUp={handleSheetPointerEnd}
      onPointerCancel={handleSheetPointerEnd}
      onClickCapture={handleSheetClickCapture}
      sx={{
        display: 'flex',
        flexDirection: 'column',
        gap: 1.25,
        px: 2,
        pt: desktop ? 1.75 : 1.25,
        pb: 2,
        touchAction: desktop ? 'manipulation' : 'none',
      }}
    >
      {!desktop && (
        <Box
          aria-hidden="true"
          sx={{
            width: 36,
            height: 4,
            borderRadius: 999,
            backgroundColor: tok.surface.handle,
            mx: 'auto',
            mb: 0.5,
          }}
        />
      )}

      <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', px: 0.5 }}>
        <Typography
          sx={{
            fontSize: '0.69rem',
            fontWeight: 700,
            letterSpacing: '0.06em',
            textTransform: 'uppercase',
            color: tok.text.onGlassSecondary,
          }}
        >
          Map Type
        </Typography>
        <Typography
          sx={{
            fontSize: '0.72rem',
            fontWeight: 700,
            color: tok.accent.onGlassText,
          }}
        >
          {activeStyleLabel}
        </Typography>
      </Box>

      <LiquidSegmentedBar
        items={mapTypeItems}
        activeIndex={activeStyleIndex}
        onSelect={(item) => {
          triggerHaptic('selection');
          onSelect(item.id);
        }}
        ariaLabel="Map type"
        testId="map-type-segmented"
        height={40}
        fontSize="0.78rem"
        sx={{ backgroundColor: tok.surface.glassWell }}
      />

      <Box
        sx={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          px: 0.5,
          mt: 0.5,
        }}
      >
        <Typography
          sx={{
            fontSize: '0.69rem',
            fontWeight: 700,
            letterSpacing: '0.06em',
            textTransform: 'uppercase',
            color: tok.text.onGlassSecondary,
          }}
        >
          Map Details
        </Typography>
        <Typography
          sx={{
            fontSize: '0.72rem',
            fontWeight: 600,
            color: tok.text.onGlassSecondary,
          }}
        >
          {activeDetailCount === 0 ? 'None' : `${activeDetailCount} active`}
        </Typography>
      </Box>

      <Box
        sx={{
          display: 'grid',
          gridTemplateColumns: 'repeat(4, minmax(0, 1fr))',
          gap: 1,
          pt: 0.25,
        }}
      >
        {detailItems.map(({ id, label, active, Icon, onClick }) => (
          <Box
            key={id}
            component="button"
            type="button"
            aria-pressed={active}
            onClick={() => {
              triggerHaptic('selection');
              onClick();
            }}
            sx={{
              appearance: 'none',
              cursor: 'pointer',
              fontFamily: 'inherit',
              background: 'transparent',
              border: 'none',
              p: 0,
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'flex-start',
              gap: 0.75,
              color: active ? tok.accent.onGlassText : tok.text.onGlassSecondary,
              '@media (hover: hover)': {
                '&:hover .map-detail-orb': {
                  backgroundColor: active ? tok.accent.softHover : tok.surface.glassControlHover,
                  color: active ? tok.accent.onGlassText : tok.text.primary,
                },
              },
              '&:active .map-detail-orb': {
                transform: tok.press.icon,
              },
            }}
          >
            <Box
              className="map-detail-orb"
              sx={{
                width: 52,
                height: 52,
                borderRadius: '999px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                backgroundColor: active ? tok.accent.soft : tok.surface.glassControl,
                boxShadow: active ? tok.shadow.badge : tok.shadow.glassControl,
                color: 'inherit',
                transition: `background-color ${fast}ms ${ease}, color ${fast}ms ${ease}, transform ${fast}ms ${ease}`,
              }}
            >
              <Icon sx={{ fontSize: 21 }} />
            </Box>
            <Typography
              sx={{
                fontSize: '0.69rem',
                fontWeight: active ? 700 : 600,
                lineHeight: 1.2,
                textAlign: 'center',
                color: active ? tok.accent.onGlassText : tok.text.onGlassSecondary,
                transition: `color ${fast}ms ${ease}`,
              }}
            >
              {label}
            </Typography>
          </Box>
        ))}
      </Box>
    </Box>
  );

  if (desktop) {
    return (
      <Popover
        anchorEl={anchorEl}
        open={open}
        onClose={close}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
        transformOrigin={{ vertical: 'top', horizontal: 'right' }}
        slotProps={{
          paper: {
            sx: {
              mt: 1,
              width: 332,
              borderRadius: '28px',
              overflow: 'hidden',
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
              border: 'none',
              '&::before': {
                content: '""',
                position: 'absolute',
                inset: '0 18px auto 18px',
                height: '1px',
                pointerEvents: 'none',
                background: specularTopCatchlight,
              },
            },
          },
        }}
      >
        {sheetBody}
      </Popover>
    );
  }

  return (
    <Drawer
      anchor="bottom"
      open={open}
      onClose={close}
      transitionDuration={{
        enter: tok.motion.duration.modal,
        exit: dragDismissedRef.current ? 0 : tok.motion.duration.swap,
      }}
      slotProps={{
        backdrop: {
          sx: { backdropFilter: 'none' },
        },
        transition: {
          onEnter: (node) => {
            dismissAnimRef.current?.cancel();
            dismissAnimRef.current = null;
            dragDismissedRef.current = false;
            closingDragRef.current = false;
            node.style.willChange = 'transform';
          },
          onEntered: (node) => {
            node.style.willChange = 'auto';
          },
          onExit: (node) => {
            if (!dragDismissedRef.current) {
              node.style.willChange = 'transform';
            }
          },
          onExited: (node) => {
            cancelSpringRef.current?.();
            cancelSpringRef.current = null;
            dismissAnimRef.current?.cancel();
            dismissAnimRef.current = null;
            dragDismissedRef.current = false;
            closingDragRef.current = false;
            node.style.transition = '';
            node.style.transform = '';
            node.style.willChange = 'auto';
          },
        },
        paper: {
          ref: sheetPaperRef,
          sx: (t) => ({
            left: 12,
            right: 12,
            bottom: t.dimensions.floatingNavBottomCss,
            mx: 'auto',
            width: 'auto',
            maxWidth: t.dimensions.mobileFloatingMaxWidth,
            borderRadius: '28px',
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
            border: 'none',
            overflow: 'hidden',
            '&::before': {
              content: '""',
              position: 'absolute',
              inset: '0 18px auto 18px',
              height: '1px',
              pointerEvents: 'none',
              background: specularTopCatchlight,
            },
          }),
        },
      }}
    >
      {sheetBody}
    </Drawer>
  );
};

export default MapSwitcher;
