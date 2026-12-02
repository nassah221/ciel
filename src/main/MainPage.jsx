import { lazy, Suspense, useState, useCallback, useEffect, useRef } from 'react';
import { Box, Paper, IconButton, Tooltip } from '@mui/material';
import DirectionsCarRoundedIcon from '@mui/icons-material/DirectionsCarRounded';
import MyLocationRoundedIcon from '@mui/icons-material/MyLocationRounded';
import { makeStyles } from 'tss-react/mui';
import { useTheme } from '@mui/material/styles';
import useMediaQuery from '@mui/material/useMediaQuery';
import { useDispatch, useSelector } from 'react-redux';
import DeviceList from './DeviceList';
import BottomMenu from '../common/components/BottomMenu';
import StatusCard from '../common/components/StatusCard';
import { devicesActions, messagesActions } from '../store';
import usePersistedState from '../common/util/usePersistedState';
import EventsDrawer from './EventsDrawer';
import useFilter from './useFilter';
import MainToolbar from './MainToolbar';
import { useAttributePreference } from '../common/util/preferences';
import dayjs from 'dayjs';
import { prefetchReportFast } from '../common/util/reportCache';
import useFeatures from '../common/util/useFeatures';
import useUserLocation from '../common/util/useUserLocation';
import { map } from '../map/core/MapView';
import { toMapCoordinates } from '../map/core/mapUtil';
import { followZoom } from '../map/core/mapZoom';

const MainMap = lazy(() => import('./MainMap'));

let autoSelectedForUserId = null;

const useStyles = makeStyles()((theme, { devicesOpen }) => {
  const tok = theme.tokens;
  const EASE = tok.motion.easing;
  return {
    root: {
      height: '100%',
    },
    sidebar: {
      pointerEvents: 'none',
      display: 'flex',
      flexDirection: 'column',
      [theme.breakpoints.up('md')]: devicesOpen
        ? {
            position: 'fixed',
            left: 0,
            top: 0,
            height: `calc(100% - ${theme.spacing(3)})`,
            width: theme.dimensions.drawerWidthDesktop,
            margin: theme.spacing(1.5),
            zIndex: 3,
            borderRadius: 16,
            overflow: 'hidden',
            border: 'none',
            // `shadow.deck` already carries the crisp ring — a CSS border here
            // would stack a second edge on top of it.
            boxShadow: tok.shadow.deck,
            backgroundColor: tok.surface.deck,
            transition: `background-color 240ms ${EASE}`,
          }
        : {
            position: 'fixed',
            left: 0,
            top: 0,
            width: theme.dimensions.drawerWidthDesktop,
            margin: 0,
            zIndex: 3,
            backgroundColor: 'transparent',
            border: 'none',
            boxShadow: 'none',
          },
      [theme.breakpoints.down('md')]: {
        height: '100%',
        width: '100%',
      },
    },
    header: {
      pointerEvents: devicesOpen ? 'auto' : 'none',
      zIndex: 6,
      position: 'relative',
      isolation: 'isolate',
      backgroundColor: 'transparent',
      [theme.breakpoints.up('md')]: devicesOpen
        ? { borderBottom: `${tok.lineWidth} solid ${tok.hairline}` }
        : { border: 'none', boxShadow: 'none' },
      [theme.breakpoints.down('md')]: devicesOpen
        ? { borderBottom: `${tok.lineWidth} solid ${tok.hairline}` }
        : {
            position: 'fixed',
            top: 0,
            left: 0,
            right: 0,
            border: 'none',
            boxShadow: 'none',
          },
    },
    // The paper fill fades on its own layer. Transitioning `background-color`
    // on the header itself makes Chromium repaint a 1px white seam across the
    // viewport for a frame while the vehicle list opens.
    headerBg: {
      position: 'absolute',
      inset: 0,
      zIndex: -1,
      pointerEvents: 'none',
      backgroundColor: tok.surface.deck,
      opacity: devicesOpen ? 1 : 0,
      transition: `opacity 240ms ${EASE}`,
    },
    footer: {
      pointerEvents: devicesOpen ? 'auto' : 'none',
      zIndex: 5,
      opacity: devicesOpen ? 1 : 0,
      transition: `opacity 220ms ${EASE}`,
    },
    middle: {
      flex: 1,
      display: 'grid',
      minHeight: 0,
    },
    contentMap: {
      pointerEvents: 'auto',
      gridArea: '1 / 1',
    },
    contentList: {
      pointerEvents: devicesOpen ? 'auto' : 'none',
      gridArea: '1 / 1',
      zIndex: 4,
      display: 'flex',
      minHeight: 0,
      transformOrigin: '50% 0%',
      opacity: devicesOpen ? 1 : 0,
      transform: devicesOpen ? 'translateY(0) scale(1)' : 'translateY(-14px) scale(0.985)',
      visibility: devicesOpen ? 'visible' : 'hidden',
      transition: devicesOpen
        ? `opacity 240ms ${EASE}, transform 260ms ${EASE}, visibility 0ms`
        : `opacity 150ms ${EASE}, transform 160ms ${EASE}, visibility 0ms linear 160ms`,
      [theme.breakpoints.down('md')]: {
        paddingTop: 0,
        paddingBottom: `calc(82px + ${theme.dimensions.floatingNavBottomCss})`,
      },
    },
  };
});

const MainPage = () => {
  const dispatch = useDispatch();
  const theme = useTheme();

  const features = useFeatures();
  const { status: userLocStatus, requestLocation } = useUserLocation();

  const desktop = useMediaQuery(theme.breakpoints.up('md'));

  const mapOnSelect = useAttributePreference('mapOnSelect', true);

  const selectedDeviceId = useSelector((state) => state.devices.selectedId);
  const userId = useSelector((state) => state.session.user?.id);
  const devices = useSelector((state) => state.devices.items);
  const positions = useSelector((state) => state.session.positions);
  const [filteredPositions, setFilteredPositions] = useState([]);
  const selectedPosition = filteredPositions.find(
    (position) => selectedDeviceId && position.deviceId === selectedDeviceId,
  );

  const [filteredDevices, setFilteredDevices] = useState([]);

  const [keyword, setKeyword] = useState('');
  const [filter, setFilter] = usePersistedState('deviceFilter', {
    statuses: [],
    groups: [],
    geofences: [],
  });
  const [filterSort, setFilterSort] = usePersistedState('filterSort', '');
  const [filterMap, setFilterMap] = usePersistedState('filterMap', false);
  const [motionFilter, setMotionFilter] = useState(null);

  const deviceCount = Object.keys(devices).length;
  const [devicesOpen, setDevicesOpen] = useState(false);
  const autoOpenedDesktopRef = useRef(false);
  useEffect(() => {
    if (desktop && deviceCount > 1 && !autoOpenedDesktopRef.current) {
      autoOpenedDesktopRef.current = true;
      setDevicesOpen(true);
    } else if (deviceCount === 1 && devicesOpen) {
      setDevicesOpen(false);
    }
  }, [desktop, deviceCount, devicesOpen]);
  const [eventsOpen, setEventsOpen] = useState(false);

  const { classes } = useStyles({ devicesOpen });

  const onEventsClick = useCallback(() => setEventsOpen(true), [setEventsOpen]);

  // Auto-select the primary vehicle once per user session; never re-open after user dismisses.
  useEffect(() => {
    if (!userId) return;
    if (selectedDeviceId) {
      autoSelectedForUserId = userId;
      return;
    }
    if (autoSelectedForUserId !== userId) {
      const list = Object.values(devices);
      if (list.length > 0) {
        autoSelectedForUserId = userId;
        const preferred = list.find((d) => d.name?.toLowerCase().includes('my passo')) || list[0];
        dispatch(devicesActions.selectId(preferred.id));
      }
    }
  }, [userId, devices, selectedDeviceId, dispatch]);

  useEffect(() => {
    if (!desktop && mapOnSelect && selectedDeviceId) {
      setDevicesOpen(false);
    }
  }, [desktop, mapOnSelect, selectedDeviceId]);

  // Pre-warm 7d & today reports in one pass after initial view settles
  useEffect(() => {
    if (!selectedDeviceId) return undefined;
    const timer = setTimeout(() => {
      const now = dayjs();
      prefetchReportFast(
        selectedDeviceId,
        '7d',
        now.subtract(6, 'day').startOf('day').toISOString(),
        now.toISOString(),
      );
    }, 2000);
    return () => clearTimeout(timer);
  }, [selectedDeviceId]);

  useEffect(() => {
    const onRetapMap = () => {
      if (!desktop && devicesOpen) {
        setDevicesOpen(false);
      }
      const list = Object.values(devices);
      const preferred = list.find((d) => d.name?.toLowerCase().includes('my passo')) || list[0];
      const targetId = selectedDeviceId || preferred?.id;
      if (!targetId) return;
      dispatch(devicesActions.selectId(targetId));
      window.dispatchEvent(
        new CustomEvent('traccar-expand-sheet', { detail: { deviceId: targetId } }),
      );
      const pos = positions[targetId];
      if (pos && map) {
        map.easeTo({
          center: toMapCoordinates(pos.longitude, pos.latitude),
          zoom: followZoom(map.getZoom()),
          offset: [0, window.innerWidth < 900 ? -140 : -155],
          duration: 550,
        });
      }
    };
    window.addEventListener('traccar-nav-retap-map', onRetapMap);
    return () => window.removeEventListener('traccar-nav-retap-map', onRetapMap);
  }, [desktop, devicesOpen, selectedDeviceId, devices, positions, dispatch]);

  useFilter(
    keyword,
    filter,
    filterSort,
    filterMap && !features.disableDeviceList,
    positions,
    setFilteredDevices,
    setFilteredPositions,
  );

  const displayedDevices = motionFilter
    ? filteredDevices.filter((d) => {
        const p = positions[d.id];
        const moving = Boolean(p?.attributes?.ignition) || (p?.speed || 0) > 1;
        return d.status === 'online' && (motionFilter === 'driving' ? moving : !moving);
      })
    : filteredDevices;

  const hasActiveFilter =
    keyword.trim() !== '' ||
    motionFilter != null ||
    Boolean(filter?.statuses?.length || filter?.groups?.length || filter?.geofences?.length);

  const handleClearFilters = useCallback(() => {
    setKeyword('');
    setFilter({ statuses: [], groups: [], geofences: [] });
    setMotionFilter(null);
  }, [setFilter]);

  const singleVehicleMode = deviceCount === 1 && !devicesOpen;

  return (
    <div className={classes.root} data-single-vehicle={singleVehicleMode ? 'true' : undefined}>
      {desktop && (
        <Suspense fallback={null}>
          <MainMap
            filteredPositions={filteredPositions}
            selectedPosition={selectedPosition}
            onEventsClick={onEventsClick}
            devicesOpen={devicesOpen}
          />
        </Suspense>
      )}
      <div className={classes.sidebar}>
        {!features.disableDeviceList && (
          <Paper
            square={devicesOpen || desktop}
            elevation={0}
            className={classes.header}
            style={{ backgroundColor: 'transparent' }}
          >
            <div className={classes.headerBg} />
            <MainToolbar
              filteredDevices={displayedDevices}
              devicesOpen={devicesOpen}
              setDevicesOpen={setDevicesOpen}
              keyword={keyword}
              setKeyword={setKeyword}
              filter={filter}
              setFilter={setFilter}
              filterSort={filterSort}
              setFilterSort={setFilterSort}
              filterMap={filterMap}
              setFilterMap={setFilterMap}
              motionFilter={motionFilter}
              setMotionFilter={setMotionFilter}
            />
          </Paper>
        )}
        <div className={classes.middle}>
          {!desktop && (
            <div className={classes.contentMap}>
              <Suspense fallback={null}>
                <MainMap
                  filteredPositions={filteredPositions}
                  selectedPosition={selectedPosition}
                  onEventsClick={onEventsClick}
                />
              </Suspense>
            </div>
          )}
          {!features.disableDeviceList && (
            <Paper square elevation={0} className={classes.contentList}>
              <DeviceList
                devices={displayedDevices}
                hasActiveFilter={hasActiveFilter}
                onClearFilters={handleClearFilters}
              />
            </Paper>
          )}
        </div>
        {desktop && devicesOpen && !features.disableTabs && (
          <div className={classes.footer}>
            <BottomMenu />
          </div>
        )}
      </div>
      {desktop && !devicesOpen && !features.disableTabs && (
        <Box
          data-testid="desktop-collapsed-nav-dock"
          sx={{
            position: 'fixed',
            left: theme.spacing(1.5),
            bottom: theme.spacing(1.5),
            width: 'auto',
            zIndex: 4,
            opacity: 1,
            transform: 'translateY(0)',
            transition: `opacity ${theme.tokens.motion.duration.base}ms ${theme.tokens.motion.easing}, transform ${theme.tokens.motion.duration.base}ms ${theme.tokens.motion.easing}`,
            '@starting-style': {
              opacity: 0,
              transform: 'translateY(10px)',
            },
          }}
        >
          <BottomMenu variant="floating-horizontal" />
        </Box>
      )}
      <EventsDrawer open={eventsOpen} onClose={() => setEventsOpen(false)} />
      {selectedDeviceId && !features.disableStatusCard ? (
        <StatusCard
          deviceId={selectedDeviceId}
          position={selectedPosition}
          onClose={() => dispatch(devicesActions.selectId(null))}
          desktopPadding={
            features.disableDeviceList || !devicesOpen ? '0px' : theme.dimensions.drawerWidthDesktop
          }
          desktopMinLeft={
            features.disableTabs
              ? '0px'
              : `calc(${theme.spacing(1.5)} + ${
                  devicesOpen
                    ? theme.dimensions.drawerWidthDesktop
                    : `${theme.dimensions.desktopFloatingNavWidth}px`
                } + ${theme.spacing(2)})`
          }
          hidden={!desktop && devicesOpen}
        />
      ) : (
        <>
          <Tooltip title="My location">
            <IconButton
              aria-label="Center map on my location"
              onClick={async () => {
                try {
                  const loc = await requestLocation();
                  map.easeTo({
                    center: toMapCoordinates(loc.longitude, loc.latitude),
                    zoom: Math.max(map.getZoom(), 15),
                    duration: 650,
                  });
                } catch (err) {
                  dispatch(
                    messagesActions.push({
                      message: err?.message || 'Could not get your location',
                      severity: 'warning',
                    }),
                  );
                }
              }}
              sx={{
                position: 'fixed',
                right: theme.spacing(1.75),
                bottom: desktop
                  ? 72
                  : `calc(${theme.dimensions.floatingNavHeight + 62}px + ${theme.dimensions.floatingNavBottomCss})`,
                zIndex: 5,
                width: 40,
                height: 40,
                borderRadius: '999px',
                backgroundColor: theme.tokens.surface.navGlass,
                '--omp-btn-rest-bg': theme.tokens.surface.navGlass,
                backdropFilter: theme.tokens.glass.chromeFilter,
                WebkitBackdropFilter: theme.tokens.glass.chromeFilter,
                border: 'none',
                boxShadow: theme.tokens.shadow.floatingNav,
                '@media (prefers-reduced-transparency: reduce)': {
                  backgroundColor: theme.tokens.surface.deck,
                  backdropFilter: 'none',
                  WebkitBackdropFilter: 'none',
                  boxShadow: theme.tokens.shadow.card,
                },
                '@media (prefers-contrast: more)': {
                  backgroundColor: theme.tokens.surface.deck,
                  backdropFilter: 'none',
                  WebkitBackdropFilter: 'none',
                  border: theme.tokens.glass.contrastBorder,
                },
                color:
                  userLocStatus === 'active'
                    ? theme.tokens.accent.text
                    : theme.tokens.text.secondary,
                '&::after': {
                  content: '""',
                  position: 'absolute',
                  top: '50%',
                  left: '50%',
                  transform: 'translate(-50%, -50%)',
                  width: 'max(100%, 44px)',
                  height: 'max(100%, 44px)',
                },
                transition: `transform ${theme.tokens.motion.duration.fast}ms ${theme.tokens.motion.easing}, background-color ${theme.tokens.motion.duration.fast}ms ${theme.tokens.motion.easing}, opacity ${theme.tokens.motion.duration.fast}ms ${theme.tokens.motion.easing}`,
                '@media (hover: hover) and (pointer: fine)': {
                  '&:hover': {
                    backgroundColor: theme.tokens.surface.hover,
                  },
                },
                '&:active:not(:disabled)': { transform: theme.tokens.press.icon },
              }}
            >
              <MyLocationRoundedIcon sx={{ fontSize: 20 }} />
            </IconButton>
          </Tooltip>
          {!features.disableStatusCard && Object.keys(devices).length > 0 && (
            <Tooltip title="Center on vehicle">
              <IconButton
                aria-label="Center on vehicle"
                onClick={() => {
                  const list = Object.values(devices);
                  const preferred =
                    list.find((d) => d.name?.toLowerCase().includes('my passo')) || list[0];
                  if (preferred) dispatch(devicesActions.selectId(preferred.id));
                }}
                sx={{
                  position: 'fixed',
                  right: theme.spacing(1.75),
                  bottom: desktop
                    ? 24
                    : `calc(${theme.dimensions.floatingNavHeight + 14}px + ${theme.dimensions.floatingNavBottomCss})`,
                  zIndex: 5,
                  width: 40,
                  height: 40,
                  borderRadius: '999px',
                  backgroundColor: theme.tokens.surface.navGlass,
                  '--omp-btn-rest-bg': theme.tokens.surface.navGlass,
                  backdropFilter: theme.tokens.glass.chromeFilter,
                  WebkitBackdropFilter: theme.tokens.glass.chromeFilter,
                  border: 'none',
                  boxShadow: theme.tokens.shadow.floatingNav,
                  '@media (prefers-reduced-transparency: reduce)': {
                    backgroundColor: theme.tokens.surface.deck,
                    backdropFilter: 'none',
                    WebkitBackdropFilter: 'none',
                    boxShadow: theme.tokens.shadow.card,
                  },
                  '@media (prefers-contrast: more)': {
                    backgroundColor: theme.tokens.surface.deck,
                    backdropFilter: 'none',
                    WebkitBackdropFilter: 'none',
                    border: theme.tokens.glass.contrastBorder,
                  },
                  color: theme.tokens.text.secondary,
                  '&::after': {
                    content: '""',
                    position: 'absolute',
                    top: '50%',
                    left: '50%',
                    transform: 'translate(-50%, -50%)',
                    width: 'max(100%, 44px)',
                    height: 'max(100%, 44px)',
                  },
                  transition: `transform ${theme.tokens.motion.duration.fast}ms ${theme.tokens.motion.easing}, background-color ${theme.tokens.motion.duration.fast}ms ${theme.tokens.motion.easing}, opacity ${theme.tokens.motion.duration.fast}ms ${theme.tokens.motion.easing}`,
                  '@starting-style': {
                    opacity: 0,
                    transform: 'scale(0.95)',
                  },
                  '@media (hover: hover) and (pointer: fine)': {
                    '&:hover': {
                      backgroundColor: theme.tokens.surface.hover,
                    },
                  },
                  '&:active:not(:disabled)': { transform: theme.tokens.press.icon },
                }}
              >
                <DirectionsCarRoundedIcon sx={{ fontSize: 20 }} />
              </IconButton>
            </Tooltip>
          )}
        </>
      )}
    </div>
  );
};

export default MainPage;
