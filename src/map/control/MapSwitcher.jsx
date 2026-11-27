import { useEffect, useRef, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import {
  useTheme,
  useMediaQuery,
  Box,
  Drawer,
  Popover,
  IconButton,
  Typography,
  Divider,
} from '@mui/material';
import { makeStyles } from 'tss-react/mui';
import { createRoot } from 'react-dom/client';
import LayersIcon from '@mui/icons-material/LayersRounded';
import CloseRoundedIcon from '@mui/icons-material/CloseRounded';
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

  const sheetBody = (
    <Box
      data-testid="map-layers-sheet"
      sx={{
        display: 'flex',
        flexDirection: 'column',
        gap: 1.5,
        px: 2,
        pt: desktop ? 1.75 : 1.5,
        pb: 2,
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
            mb: 0.25,
          }}
        />
      )}

      <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 1 }}>
        <Typography sx={{ fontSize: '0.88rem', fontWeight: 800, color: tok.text.primary }}>
          Map type
        </Typography>
        <IconButton
          size="small"
          aria-label="Close map layers"
          onClick={close}
          sx={{
            position: 'relative',
            width: 32,
            height: 32,
            mr: -0.75,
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
            '@media (hover: hover)': {
              '&:hover': { backgroundColor: tok.surface.hoverSoft },
            },
            '&:active': { transform: tok.press.icon },
          }}
        >
          <CloseRoundedIcon fontSize="small" />
        </IconButton>
      </Box>

      <Box
        sx={{
          display: 'grid',
          gridTemplateColumns: `repeat(${Math.min(3, Math.max(1, styles.length))}, minmax(0, 1fr))`,
          gap: 1.25,
        }}
      >
        {styles.map((style) => {
          const active = style.id === selectedId;
          const meta = MAP_TYPE_META[style.id] || {
            label: style.title,
            Icon: MapRoundedIcon,
          };
          const TypeIcon = meta.Icon;
          return (
            <Box
              key={style.id}
              component="button"
              type="button"
              aria-pressed={active}
              onClick={() => onSelect(style.id)}
              sx={{
                appearance: 'none',
                cursor: 'pointer',
                fontFamily: 'inherit',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                gap: 0.75,
                p: 1,
                borderRadius: '12px',
                border: 'none',
                backgroundColor: active ? tok.accent.soft : tok.control.fill,
                boxShadow: active ? tok.shadow.cardSelected : tok.shadow.button,
                color: active ? tok.accent.text : tok.text.primary,
                transition: `background-color ${fast}ms ${ease}, box-shadow ${fast}ms ${ease}, color ${fast}ms ${ease}, transform ${fast}ms ${ease}`,
                '@media (hover: hover)': {
                  '&:hover': {
                    backgroundColor: active ? tok.accent.softHover : tok.control.fillHover,
                  },
                },
                '&:active': { transform: tok.press.button },
              }}
            >
              <Box
                sx={{
                  width: '100%',
                  height: 44,
                  borderRadius: '8px',
                  backgroundColor: active ? tok.accent.soft : tok.surface.well,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  color: active ? tok.accent.text : tok.text.secondary,
                }}
              >
                <TypeIcon sx={{ fontSize: 22 }} />
              </Box>
              <Typography
                sx={{
                  fontSize: '0.75rem',
                  fontWeight: active ? 700 : 600,
                  lineHeight: 1.2,
                  color: 'inherit',
                  whiteSpace: 'nowrap',
                }}
              >
                {meta.label}
              </Typography>
            </Box>
          );
        })}
      </Box>

      <Divider sx={{ borderColor: tok.hairline, borderBottomWidth: tok.lineWidth }} />

      <Typography sx={{ fontSize: '0.88rem', fontWeight: 800, color: tok.text.primary }}>
        Map details
      </Typography>

      <Box
        sx={{
          display: 'grid',
          gridTemplateColumns: 'repeat(4, minmax(0, 1fr))',
          gap: 1,
        }}
      >
        {detailItems.map(({ id, label, active, Icon, onClick }) => (
          <Box
            key={id}
            component="button"
            type="button"
            aria-pressed={active}
            onClick={onClick}
            sx={{
              appearance: 'none',
              cursor: 'pointer',
              fontFamily: 'inherit',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'flex-start',
              gap: 0.75,
              px: 0.5,
              py: 1,
              minHeight: 68,
              borderRadius: '12px',
              border: 'none',
              backgroundColor: active ? tok.accent.soft : tok.control.fill,
              boxShadow: active ? tok.shadow.cardSelected : tok.shadow.button,
              color: active ? tok.accent.text : tok.text.secondary,
              transition: `background-color ${fast}ms ${ease}, box-shadow ${fast}ms ${ease}, color ${fast}ms ${ease}, transform ${fast}ms ${ease}`,
              '@media (hover: hover)': {
                '&:hover': {
                  backgroundColor: active ? tok.accent.softHover : tok.control.fillHover,
                  color: active ? tok.accent.text : tok.text.primary,
                },
              },
              '&:active': { transform: tok.press.button },
            }}
          >
            <Icon sx={{ fontSize: 20, flexShrink: 0 }} />
            <Typography
              sx={{
                fontSize: '0.69rem',
                fontWeight: active ? 700 : 600,
                lineHeight: 1.2,
                textAlign: 'center',
                color: active ? tok.accent.text : tok.text.primary,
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
              width: 320,
              borderRadius: '20px',
              backgroundColor: tok.surface.sheetGlass,
              backgroundImage: 'none',
              backdropFilter: 'blur(20px) saturate(160%)',
              WebkitBackdropFilter: 'blur(20px) saturate(160%)',
              '@media (prefers-reduced-transparency: reduce)': {
                backgroundColor: tok.surface.deck,
                backdropFilter: 'none',
                WebkitBackdropFilter: 'none',
              },
              boxShadow: tok.shadow.modal,
              border: 'none',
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
      slotProps={{
        paper: {
          sx: (t) => ({
            left: 12,
            right: 12,
            bottom: 'calc(14px + env(safe-area-inset-bottom, 0px))',
            mx: 'auto',
            width: 'auto',
            maxWidth: t.dimensions.mobileFloatingMaxWidth,
            borderRadius: '24px',
            backgroundColor: tok.surface.sheetGlass,
            backgroundImage: 'none',
            backdropFilter: 'blur(20px) saturate(160%)',
            WebkitBackdropFilter: 'blur(20px) saturate(160%)',
            '@media (prefers-reduced-transparency: reduce)': {
              backgroundColor: tok.surface.deck,
              backdropFilter: 'none',
              WebkitBackdropFilter: 'none',
            },
            boxShadow: tok.shadow.modal,
            border: 'none',
            overflow: 'hidden',
          }),
        },
      }}
    >
      {sheetBody}
    </Drawer>
  );
};

export default MapSwitcher;
