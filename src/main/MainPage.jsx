import { lazy, Suspense, useState, useCallback, useEffect, useRef } from 'react';
import { Paper, IconButton, Tooltip } from '@mui/material';
import PlaceRoundedIcon from '@mui/icons-material/PlaceRounded';
import { makeStyles } from 'tss-react/mui';
import { useTheme } from '@mui/material/styles';
import useMediaQuery from '@mui/material/useMediaQuery';
import { useDispatch, useSelector } from 'react-redux';
import DeviceList from './DeviceList';
import BottomMenu from '../common/components/BottomMenu';
import StatusCard from '../common/components/StatusCard';
import { devicesActions } from '../store';
import usePersistedState from '../common/util/usePersistedState';
import EventsDrawer from './EventsDrawer';
import useFilter from './useFilter';
import MainToolbar from './MainToolbar';
import { useAttributePreference } from '../common/util/preferences';
import dayjs from 'dayjs';
import { prefetchReportFast } from '../common/util/reportCache';

const MainMap = lazy(() => import('./MainMap'));

const useStyles = makeStyles()((theme, { devicesOpen }) => {
  const isDark = theme.palette.mode === 'dark';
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
            borderRadius: 24,
            overflow: 'hidden',
            border: `1px solid ${theme.palette.divider}`,
            boxShadow: isDark
              ? '0 22px 48px -12px rgba(0, 0, 0, 0.68)'
              : '0 20px 44px -12px rgba(15, 23, 42, 0.16)',
            backgroundColor: theme.palette.background.paper,
            transition: 'all 260ms cubic-bezier(0.2, 0, 0, 1)',
          }
        : {
            position: 'fixed',
            left: 0,
            top: 0,
            width: theme.dimensions.drawerWidthDesktop,
            margin: theme.spacing(1.5),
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
      pointerEvents: 'auto',
      zIndex: 6,
      transition: 'all 240ms cubic-bezier(0.2, 0, 0, 1)',
      [theme.breakpoints.up('md')]: devicesOpen
        ? {
            borderBottom: `1px solid ${theme.palette.divider}`,
            backgroundColor: theme.palette.background.paper,
          }
        : {
            backgroundColor: 'transparent',
            border: 'none',
            boxShadow: 'none',
          },
      [theme.breakpoints.down('md')]: devicesOpen
        ? {
            borderBottom: `1px solid ${theme.palette.divider}`,
            backgroundColor: theme.palette.background.paper,
          }
        : {
            position: 'fixed',
            top: theme.spacing(0.5),
            left: 0,
            right: 0,
            border: 'none',
            boxShadow: 'none',
            backgroundColor: 'transparent',
          },
    },
    footer: {
      pointerEvents: devicesOpen ? 'auto' : 'none',
      zIndex: 5,
      opacity: devicesOpen ? 1 : 0,
      transition: 'opacity 220ms cubic-bezier(0.2, 0, 0, 1)',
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
      opacity: devicesOpen ? 1 : 0,
      transform: devicesOpen ? 'translateY(0) scale(1)' : 'translateY(-14px) scale(0.985)',
      visibility: devicesOpen ? 'visible' : 'hidden',
      transition:
        'opacity 240ms cubic-bezier(0.2, 0, 0, 1), transform 260ms cubic-bezier(0.2, 0, 0, 1), visibility 260ms',
      [theme.breakpoints.down('md')]: {
        paddingTop: 0,
      },
    },
  };
});

const MainPage = () => {
  const dispatch = useDispatch();
  const theme = useTheme();

  const desktop = useMediaQuery(theme.breakpoints.up('md'));

  const mapOnSelect = useAttributePreference('mapOnSelect', true);

  const selectedDeviceId = useSelector((state) => state.devices.selectedId);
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

  const [devicesOpen, setDevicesOpen] = useState(desktop);
  const [eventsOpen, setEventsOpen] = useState(false);

  const { classes } = useStyles({ devicesOpen });

  const onEventsClick = useCallback(() => setEventsOpen(true), [setEventsOpen]);

  // Auto-select the primary vehicle on initial load so the user's car is immediately active
  const autoSelected = useRef(false);
  useEffect(() => {
    if (!autoSelected.current && !selectedDeviceId) {
      const list = Object.values(devices);
      if (list.length > 0) {
        autoSelected.current = true;
        const preferred = list.find((d) => d.name?.toLowerCase().includes('my passo')) || list[0];
        dispatch(devicesActions.selectId(preferred.id));
      }
    }
  }, [devices, selectedDeviceId, dispatch]);

  useEffect(() => {
    if (!desktop && mapOnSelect && selectedDeviceId) {
      setDevicesOpen(false);
    }
  }, [desktop, mapOnSelect, selectedDeviceId]);

  // Pre-warm default 7d & today reports in the background so tapping Reports is instant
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
      prefetchReportFast(
        selectedDeviceId,
        'today',
        now.startOf('day').toISOString(),
        now.toISOString(),
      );
    }, 1200);
    return () => clearTimeout(timer);
  }, [selectedDeviceId]);

  useFilter(
    keyword,
    filter,
    filterSort,
    filterMap,
    positions,
    setFilteredDevices,
    setFilteredPositions,
  );

  return (
    <div className={classes.root}>
      {desktop && (
        <Suspense fallback={null}>
          <MainMap
            filteredPositions={filteredPositions}
            selectedPosition={selectedPosition}
            onEventsClick={onEventsClick}
          />
        </Suspense>
      )}
      <div className={classes.sidebar}>
        <Paper square={devicesOpen || desktop} elevation={0} className={classes.header}>
          <MainToolbar
            filteredDevices={filteredDevices}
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
          />
        </Paper>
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
          <Paper square elevation={0} className={classes.contentList}>
            <DeviceList devices={filteredDevices} />
          </Paper>
        </div>
        {desktop && devicesOpen && (
          <div className={classes.footer}>
            <BottomMenu />
          </div>
        )}
      </div>
      <EventsDrawer open={eventsOpen} onClose={() => setEventsOpen(false)} />
      {selectedDeviceId ? (
        <StatusCard
          deviceId={selectedDeviceId}
          position={selectedPosition}
          onClose={() => dispatch(devicesActions.selectId(null))}
          desktopPadding={theme.dimensions.drawerWidthDesktop}
        />
      ) : (
        Object.keys(devices).length > 0 && (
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
                right: 16,
                bottom: desktop ? 24 : 72,
                zIndex: 5,
                width: 46,
                height: 46,
                borderRadius: '16px',
                bgcolor: 'background.paper',
                border: 1,
                borderColor: 'divider',
                boxShadow: 6,
              }}
            >
              <PlaceRoundedIcon sx={{ fontSize: 22 }} />
            </IconButton>
          </Tooltip>
        )
      )}
    </div>
  );
};

export default MainPage;
