import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useDispatch, useSelector } from 'react-redux';
import { useMediaQuery, useTheme } from '@mui/material';
import { makeStyles } from 'tss-react/mui';
import BottomMenu from './common/components/BottomMenu';
import SocketController from './SocketController';
import CachingController from './CachingController';
import { useCatch, useAsyncTask } from './reactHelper';
import { sessionActions } from './store';
import UpdateController from './UpdateController';
import MotionController from './main/MotionController';
import TermsDialog from './common/components/TermsDialog';
import Loader from './common/components/Loader';
import useFeatures from './common/util/useFeatures';
import fetchOrThrow from './common/util/fetchOrThrow';
import { nativePostMessage } from './common/components/NativeInterface';
import { Z_LAYER } from './common/util/viewportStage';
import { prefetchPrimaryTabsOnIdle } from './common/util/routePrefetch';
import {
  getLocalSessionId,
  isSessionRevoked,
  parseLinkedSessions,
  registerCurrentSession,
} from './common/util/linkedSessions';

const DevDataModeToggle =
  import.meta.env.VITE_MOCK_API === '1'
    ? lazy(() => import('./common/components/DevDataModeToggle'))
    : null;

const useStyles = makeStyles()((theme) => ({
  page: {
    flexGrow: 1,
    overflow: 'auto',
  },
  menu: {
    position: 'fixed',
    left: 0,
    right: 0,
    bottom: theme.dimensions.floatingNavBottomCss,
    zIndex: Z_LAYER.nav,
    display: 'flex',
    justifyContent: 'center',
    pointerEvents: 'none',
    padding: '0 12px',
    '@media print': {
      display: 'none',
    },
  },
  edgeFade: {
    position: 'fixed',
    left: 0,
    right: 0,
    bottom: 0,
    height: `calc(44px + ${theme.dimensions.floatingNavBottomCss})`,
    background: theme.tokens.surface.edgeFade,
    pointerEvents: 'none',
    zIndex: Z_LAYER.edgeFade,
    '@media print': {
      display: 'none',
    },
  },
}));

const App = () => {
  const { classes } = useStyles();
  const theme = useTheme();
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const location = useLocation();

  const features = useFeatures();

  const desktop = useMediaQuery(theme.breakpoints.up('md'));

  const newServer = useSelector((state) => state.session.server.newServer);
  const termsUrl = useSelector((state) => state.session.server.attributes.termsUrl);
  const user = useSelector((state) => state.session.user);

  const topTab = location.pathname.startsWith('/settings')
    ? 'settings'
    : location.pathname.startsWith('/reports')
      ? 'trips'
      : location.pathname.startsWith('/garage')
        ? 'garage'
        : location.pathname === '/'
          ? 'map'
          : 'other';

  const pageRef = useRef(null);
  const prevTabRef = useRef(null);
  const [mapFadeActive, setMapFadeActive] = useState(false);

  useEffect(() => {
    if (user) {
      prefetchPrimaryTabsOnIdle();
    }
  }, [user]);

  useEffect(() => {
    pageRef.current?.scrollTo(0, 0);
    if (typeof window !== 'undefined') {
      window.scrollTo(0, 0);
    }
  }, [location.pathname]);

  useEffect(() => {
    if (prevTabRef.current !== null && prevTabRef.current !== 'map' && topTab === 'map') {
      setMapFadeActive(true);
    } else if (topTab !== 'map') {
      setMapFadeActive(false);
    }
    prevTabRef.current = topTab;
  }, [topTab]);

  const acceptTerms = useCatch(async () => {
    const response = await fetchOrThrow(`api/users/${user.id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...user, attributes: { ...user.attributes, termsAccepted: true } }),
    });
    dispatch(sessionActions.updateUser(await response.json()));
  });

  useAsyncTask(
    async ({ signal }) => {
      if (!user) {
        const response = await fetch('api/session', { signal });
        if (response.ok) {
          const fetched = await response.json();
          if (isSessionRevoked(fetched)) {
            await fetch('api/session', { method: 'DELETE' }).catch(() => {});
            nativePostMessage('logout');
            dispatch(sessionActions.updateUser(null));
            navigate('/login', { replace: true });
            return null;
          }
          const myId = getLocalSessionId(fetched.id);
          if (!myId || !parseLinkedSessions(fetched).some((session) => session.id === myId)) {
            const synced = await registerCurrentSession(fetched).catch(() => fetched);
            dispatch(sessionActions.updateUser(synced));
          } else {
            dispatch(sessionActions.updateUser(fetched));
          }
        } else {
          window.sessionStorage.setItem('postLogin', location.pathname + location.search);
          navigate(newServer ? '/register' : '/login', { replace: true });
        }
      }
      return null;
    },
    [user, dispatch, navigate, newServer, location.pathname, location.search],
  );

  if (user == null) {
    return <Loader />;
  }
  if (termsUrl && !user.attributes.termsAccepted) {
    return <TermsDialog open onCancel={() => navigate('/login')} onAccept={() => acceptTerms()} />;
  }
  return (
    <>
      <SocketController />
      <CachingController />
      <UpdateController />
      <MotionController />
      <div
        ref={pageRef}
        className={classes.page}
        style={
          mapFadeActive
            ? { animation: `navFadeMap 180ms ${theme.tokens.motion.easing}` }
            : undefined
        }
        onAnimationEnd={() => setMapFadeActive(false)}
      >
        <Outlet />
      </div>
      {DevDataModeToggle && (
        <Suspense fallback={null}>
          <DevDataModeToggle />
        </Suspense>
      )}
      {!desktop && !features.disableTabs && (
        <>
          <div className={classes.edgeFade} aria-hidden="true" />
          <div className={classes.menu} data-testid="bottom-menu-nav">
            <BottomMenu variant="floating-pill" />
          </div>
        </>
      )}
    </>
  );
};

export default App;
