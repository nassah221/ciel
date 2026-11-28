import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useSelector } from 'react-redux';
import {
  Box,
  AppBar,
  Breadcrumbs,
  Divider,
  Drawer,
  IconButton,
  Toolbar,
  Typography,
  useMediaQuery,
  useTheme,
} from '@mui/material';
import { makeStyles } from 'tss-react/mui';
import ChevronLeftIcon from '@mui/icons-material/ChevronLeftRounded';
import ChevronRightIcon from '@mui/icons-material/ChevronRightRounded';
import MenuIcon from '@mui/icons-material/MenuRounded';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { useTranslation } from './LocalizationProvider';
import BackIcon from './BackIcon';
import { useRestriction } from '../util/permissions';
import LiquidSegmentedBar from './LiquidSegmentedBar';

// WCAG 2.5.5 / Material: minimum touch target.
const MIN_TAP_SIZE = 44;

const useStyles = makeStyles()((theme, { miniVariant }) => ({
  root: {
    position: 'relative',
    height: '100%',
    width: '100%',
    maxWidth: '100vw',
    overflowX: 'hidden',
    display: 'flex',
    [theme.breakpoints.down('md')]: {
      flexDirection: 'column',
    },
  },
  desktopDrawer: {
    width: miniVariant ? theme.spacing(7) : theme.dimensions.drawerWidthDesktop,
    overflowX: 'hidden',
    transition: theme.transitions.create('width', {
      easing: theme.tokens.motion.easing,
      duration: theme.tokens.motion.duration.base,
    }),
    ...(miniVariant && {
      '& .MuiListItemButton-root': {
        minHeight: 48,
      },
      '& .MuiListItemText-root': {
        display: 'none',
      },
    }),
    '@media print': {
      display: 'none',
    },
  },
  mobileDrawer: {
    top: 12,
    left: 12,
    bottom: theme.dimensions.floatingNavBottomCss,
    height: 'auto',
    width: `min(${theme.dimensions.drawerWidthTablet}, calc(100vw - 24px))`,
    borderRadius: 24,
    backgroundColor: theme.tokens.surface.sheetGlass,
    backgroundImage: 'none',
    backdropFilter: theme.tokens.glass.sheetFilter,
    WebkitBackdropFilter: theme.tokens.glass.sheetFilter,
    boxShadow: theme.tokens.shadow.glassSheet,
    border: 'none',
    overflow: 'hidden',
    '@media (prefers-reduced-transparency: reduce)': {
      backgroundColor: theme.tokens.surface.deck,
      backdropFilter: 'none',
      WebkitBackdropFilter: 'none',
    },
    '@media (prefers-contrast: more)': {
      backgroundColor: theme.tokens.surface.deck,
      backdropFilter: 'none',
      WebkitBackdropFilter: 'none',
      border: theme.tokens.glass.contrastBorder,
    },
    '@media print': {
      display: 'none',
    },
  },
  mobileToolbar: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    zIndex: 8,
    backgroundColor: theme.tokens.surface.headerGlass,
    backgroundImage: 'none',
    backdropFilter: theme.tokens.glass.chromeFilter,
    WebkitBackdropFilter: theme.tokens.glass.chromeFilter,
    boxShadow: 'none',
    border: 'none',
    '@media (prefers-reduced-transparency: reduce)': {
      backgroundColor: theme.tokens.surface.deck,
      backdropFilter: 'none',
      WebkitBackdropFilter: 'none',
    },
    '@media (prefers-contrast: more)': {
      backgroundColor: theme.tokens.surface.deck,
      backdropFilter: 'none',
      WebkitBackdropFilter: 'none',
      borderBottom: theme.tokens.glass.contrastBorder,
    },
    '@media print': {
      display: 'none',
    },
  },
  content: {
    flexGrow: 1,
    minWidth: 0,
    width: '100%',
    maxWidth: '100%',
    alignItems: 'stretch',
    display: 'flex',
    flexDirection: 'column',
    overflowY: 'auto',
    overflowX: 'hidden',
    '&:has(> * > .page-scroll-shell)': {
      overflowY: 'hidden',
    },
    '&:not(:has(> * > .page-scroll-shell))': {
      paddingTop: 'var(--page-header-inset, 0px)',
    },
  },
}));

const PageTitle = ({ breadcrumbs }) => {
  const theme = useTheme();
  const t = useTranslation();

  const desktop = useMediaQuery(theme.breakpoints.up('md'));

  if (desktop) {
    return (
      <Typography variant="h6" noWrap>
        {t(breadcrumbs[0]) || breadcrumbs[0]}
      </Typography>
    );
  }
  return (
    <Breadcrumbs>
      {breadcrumbs.slice(0, -1).map((breadcrumb) => (
        <Typography variant="h6" color="inherit" key={breadcrumb}>
          {t(breadcrumb) || breadcrumb}
        </Typography>
      ))}
      <Typography variant="h6" color="textPrimary">
        {t(breadcrumbs[breadcrumbs.length - 1]) || breadcrumbs[breadcrumbs.length - 1]}
      </Typography>
    </Breadcrumbs>
  );
};

const PageLayout = ({ menu, breadcrumbs, children }) => {
  const [miniVariant, setMiniVariant] = useState(false);
  const { classes } = useStyles({ miniVariant });
  const theme = useTheme();
  const navigate = useNavigate();

  const location = useLocation();
  const userId = useSelector((state) => state.session.user?.id);
  const tok = theme.tokens;
  const isSettingsSection = breadcrumbs?.[0] === 'settingsTitle';
  const limitCommands = useRestriction('limitCommands');

  const settingsSubtabs = [
    {
      label: 'General',
      shortLabel: 'General',
      path: '/settings/preferences',
      match: (p) => p === '/settings/preferences',
    },
    ...(!limitCommands
      ? [
          {
            label: 'Tracker Control',
            shortLabel: 'Tracker',
            path: '/settings/tracker-control',
            match: (p) => p === '/settings/tracker-control' || p.endsWith('/command'),
          },
        ]
      : []),
    {
      label: 'Alerts',
      shortLabel: 'Alerts',
      path: '/settings/notifications',
      match: (p) => p.startsWith('/settings/notification'),
    },
    {
      label: 'Vehicles',
      shortLabel: 'Vehicles',
      path: '/settings/devices',
      match: (p) => p.startsWith('/settings/device') && !p.endsWith('/command'),
    },
    ...(userId
      ? [
          {
            label: 'Account',
            shortLabel: 'Account',
            path: `/settings/user/${userId}`,
            match: (p) => p.startsWith('/settings/user'),
          },
        ]
      : []),
  ];
  const desktop = useMediaQuery(theme.breakpoints.up('md'));
  const activeSubIndex = settingsSubtabs.findIndex((tab) => tab.match(location.pathname));

  const [searchParams] = useSearchParams();

  const [openDrawer, setOpenDrawer] = useState(!desktop && searchParams.has('menu'));
  const contentRef = useRef(null);
  const headerRef = useRef(null);
  const [headerHeight, setHeaderHeight] = useState(() => (isSettingsSection ? 108 : 56));

  useLayoutEffect(() => {
    if (desktop) {
      setHeaderHeight(0);
      return undefined;
    }
    const el = headerRef.current;
    if (!el) return undefined;
    const measure = () => setHeaderHeight(el.offsetHeight);
    measure();
    if (typeof ResizeObserver === 'undefined') return undefined;
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [desktop, isSettingsSection]);

  useEffect(() => {
    contentRef.current?.scrollTo(0, 0);
  }, [location.pathname]);

  const toggleDrawer = () => setMiniVariant(!miniVariant);

  // --- Settings sub-tab strip -------------------------------------------
  // A fixed five-column grid keeps every pill inside the mobile viewport;
  // there is nothing to scroll, so no edge-fade tracking is needed.
  return (
    <div
      className={classes.root}
      style={{ '--page-header-inset': !desktop ? `${headerHeight}px` : '0px' }}
    >
      {desktop ? (
        <Drawer
          variant="permanent"
          className={classes.desktopDrawer}
          slotProps={{ paper: { className: classes.desktopDrawer } }}
        >
          <Toolbar disableGutters sx={{ px: 2 }}>
            {!miniVariant && (
              <>
                <IconButton
                  color="inherit"
                  aria-label="Back to map"
                  title="Back to map"
                  sx={{ ml: '-10px', mr: '2px', width: MIN_TAP_SIZE, height: MIN_TAP_SIZE }}
                  onClick={() => navigate('/')}
                >
                  <BackIcon />
                </IconButton>
                <PageTitle breadcrumbs={breadcrumbs} />
              </>
            )}
            <IconButton
              color="inherit"
              aria-label={miniVariant ? 'Expand navigation drawer' : 'Collapse navigation drawer'}
              title={miniVariant ? 'Expand navigation drawer' : 'Collapse navigation drawer'}
              sx={{
                ml: miniVariant ? '-10px' : 'auto',
                mr: miniVariant ? undefined : '-10px',
                width: MIN_TAP_SIZE,
                height: MIN_TAP_SIZE,
              }}
              onClick={toggleDrawer}
            >
              {miniVariant !== (theme.direction === 'rtl') ? (
                <ChevronRightIcon />
              ) : (
                <ChevronLeftIcon />
              )}
            </IconButton>
          </Toolbar>
          <Divider sx={{ borderColor: tok.hairline, borderBottomWidth: tok.lineWidth }} />
          {menu}
        </Drawer>
      ) : (
        <Drawer
          variant="temporary"
          open={openDrawer}
          onClose={() => setOpenDrawer(false)}
          transitionDuration={{ enter: tok.motion.duration.modal, exit: tok.motion.duration.swap }}
          slotProps={{
            paper: { className: classes.mobileDrawer },
            transition: {
              onEnter: (node) => {
                node.style.willChange = 'transform';
              },
              onEntered: (node) => {
                node.style.willChange = 'auto';
              },
              onExit: (node) => {
                node.style.willChange = 'transform';
              },
              onExited: (node) => {
                node.style.willChange = 'auto';
              },
            },
          }}
        >
          {menu}
        </Drawer>
      )}
      {!desktop && (
        <AppBar
          ref={headerRef}
          className={classes.mobileToolbar}
          position="absolute"
          color="inherit"
          elevation={0}
        >
          <Toolbar>
            <IconButton
              color="inherit"
              edge="start"
              aria-label="Open navigation menu"
              title="Open navigation menu"
              sx={{ mr: 2, width: MIN_TAP_SIZE, height: MIN_TAP_SIZE }}
              onClick={() => setOpenDrawer(true)}
            >
              <MenuIcon />
            </IconButton>
            <PageTitle breadcrumbs={breadcrumbs} />
          </Toolbar>
          {isSettingsSection && (
            <Box
              data-testid="settings-subtabs"
              sx={{
                px: 'var(--page-pad-x, 14px)',
                pt: 0.25,
                pb: 1.25,
              }}
            >
              <LiquidSegmentedBar
                items={settingsSubtabs}
                activeIndex={activeSubIndex}
                onSelect={(tab) => navigate(tab.path)}
                ariaLabel="Settings sections"
                height={34}
                fontSize="0.74rem"
                isNav
              />
            </Box>
          )}
          <Box
            aria-hidden="true"
            sx={{
              position: 'absolute',
              left: 0,
              right: 0,
              bottom: -14,
              height: 14,
              background: tok.surface.headerEdgeFade,
              pointerEvents: 'none',
            }}
          />
        </AppBar>
      )}
      <div ref={contentRef} className={classes.content} data-scroll-container="page">
        <Box
          key={location.pathname}
          sx={{
            flex: 1,
            display: 'flex',
            flexDirection: 'column',
            minHeight: 0,
            animation: `navFadeThrough ${tok.motion.duration.swap}ms ${tok.motion.easing}`,
            '@media (prefers-reduced-motion: reduce)': {
              animation: `navFadeMap ${tok.motion.duration.fast}ms ease`,
            },
          }}
        >
          {children}
        </Box>
      </div>
    </div>
  );
};

export default PageLayout;
