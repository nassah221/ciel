import { useEffect, useRef, useState } from 'react';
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
import ChevronLeftIcon from '@mui/icons-material/ChevronLeft';
import ChevronRightIcon from '@mui/icons-material/ChevronRight';
import MenuIcon from '@mui/icons-material/Menu';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { useTranslation } from './LocalizationProvider';
import BackIcon from './BackIcon';
import { useRestriction } from '../util/permissions';

// WCAG 2.5.5 / Material: minimum touch target.
const MIN_TAP_SIZE = 44;

const useStyles = makeStyles()((theme, { miniVariant }) => ({
  root: {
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
      easing: theme.transitions.easing.sharp,
      duration: theme.transitions.duration.enteringScreen,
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
    width: theme.dimensions.drawerWidthTablet,
    '@media print': {
      display: 'none',
    },
  },
  mobileToolbar: {
    zIndex: 1,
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
  },
}));

const PageTitle = ({ breadcrumbs }) => {
  const theme = useTheme();
  const t = useTranslation();

  const desktop = useMediaQuery(theme.breakpoints.up('md'));

  if (desktop) {
    return (
      <Typography variant="h6" noWrap>
        {t(breadcrumbs[0])}
      </Typography>
    );
  }
  return (
    <Breadcrumbs>
      {breadcrumbs.slice(0, -1).map((breadcrumb) => (
        <Typography variant="h6" color="inherit" key={breadcrumb}>
          {t(breadcrumb)}
        </Typography>
      ))}
      <Typography variant="h6" color="textPrimary">
        {t(breadcrumbs[breadcrumbs.length - 1])}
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
      label: 'Preferences',
      path: '/settings/preferences',
      match: (p) => p === '/settings/preferences',
    },
    ...(!limitCommands
      ? [
          {
            label: 'Tracker Control',
            path: '/settings/tracker-control',
            match: (p) => p === '/settings/tracker-control' || p.endsWith('/command'),
          },
        ]
      : []),
    {
      label: 'Notifications',
      path: '/settings/notifications',
      match: (p) => p.startsWith('/settings/notification'),
    },
    {
      label: 'Vehicles',
      path: '/settings/devices',
      match: (p) => p.startsWith('/settings/device') && !p.endsWith('/command'),
    },
    ...(userId
      ? [
          {
            label: 'Account',
            path: `/settings/user/${userId}`,
            match: (p) => p.startsWith('/settings/user'),
          },
        ]
      : []),
  ];
  const desktop = useMediaQuery(theme.breakpoints.up('md'));

  const [searchParams] = useSearchParams();

  const [openDrawer, setOpenDrawer] = useState(!desktop && searchParams.has('menu'));

  const toggleDrawer = () => setMiniVariant(!miniVariant);

  // --- Settings sub-tab strip -------------------------------------------
  // The strip is a horizontal scroller on narrow phones. Track which edges
  // still hide content so only those edges get a fade, and keep the active
  // tab scrolled into view when the route changes.
  const stripRef = useRef(null);
  const [stripEdges, setStripEdges] = useState({ start: false, end: false });

  useEffect(() => {
    const el = stripRef.current;
    if (!el) return undefined;
    const update = () => {
      const max = el.scrollWidth - el.clientWidth;
      setStripEdges({ start: el.scrollLeft > 2, end: max > 2 && el.scrollLeft < max - 2 });
    };
    update();
    el.addEventListener('scroll', update, { passive: true });
    const observer = new ResizeObserver(update);
    observer.observe(el);
    Array.from(el.children).forEach((child) => observer.observe(child));
    return () => {
      el.removeEventListener('scroll', update);
      observer.disconnect();
    };
  }, [isSettingsSection, desktop, settingsSubtabs.length]);

  useEffect(() => {
    const el = stripRef.current;
    if (!el) return;
    const active = el.querySelector('[data-active="true"]');
    if (!active) return;
    const stripRect = el.getBoundingClientRect();
    const activeRect = active.getBoundingClientRect();
    let delta = 0;
    if (activeRect.left < stripRect.left + 8) {
      delta = activeRect.left - stripRect.left - 8;
    } else if (activeRect.right > stripRect.right - 8) {
      delta = activeRect.right - stripRect.right + 8;
    }
    if (delta !== 0) {
      el.scrollBy({ left: delta, behavior: 'smooth' });
    }
  }, [location.pathname]);

  const stripMask = [
    stripEdges.start
      ? 'linear-gradient(to right, transparent 0, #000 28px)'
      : 'linear-gradient(to right, #000 0, #000 100%)',
    stripEdges.end
      ? 'linear-gradient(to right, #000 calc(100% - 32px), transparent 100%)'
      : 'linear-gradient(to right, #000 0, #000 100%)',
  ].join(', ');

  return (
    <div className={classes.root}>
      {desktop ? (
        <Drawer
          variant="permanent"
          className={classes.desktopDrawer}
          slotProps={{ paper: { className: classes.desktopDrawer } }}
        >
          <Toolbar>
            {!miniVariant && (
              <>
                <IconButton
                  color="inherit"
                  edge="start"
                  aria-label="Back to map"
                  title="Back to map"
                  sx={{ mr: 2, width: MIN_TAP_SIZE, height: MIN_TAP_SIZE }}
                  onClick={() => navigate('/')}
                >
                  <BackIcon />
                </IconButton>
                <PageTitle breadcrumbs={breadcrumbs} />
              </>
            )}
            <IconButton
              color="inherit"
              edge="start"
              aria-label={miniVariant ? 'Expand navigation drawer' : 'Collapse navigation drawer'}
              title={miniVariant ? 'Expand navigation drawer' : 'Collapse navigation drawer'}
              sx={{
                ml: miniVariant ? -2 : 'auto',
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
          <Divider />
          {menu}
        </Drawer>
      ) : (
        <Drawer
          variant="temporary"
          open={openDrawer}
          onClose={() => setOpenDrawer(false)}
          slotProps={{ paper: { className: classes.mobileDrawer } }}
        >
          {menu}
        </Drawer>
      )}
      {!desktop && (
        <AppBar className={classes.mobileToolbar} position="static" color="inherit">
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
              ref={stripRef}
              data-testid="settings-subtabs"
              sx={{
                display: 'flex',
                alignItems: 'center',
                gap: 1,
                overflowX: 'auto',
                overflowY: 'hidden',
                touchAction: 'pan-x',
                overscrollBehaviorX: 'contain',
                scrollPaddingInline: 16,
                px: 2,
                py: 1,
                borderBottom: `1px solid ${tok.hairline}`,
                '&::-webkit-scrollbar': { display: 'none' },
                // Edge fade: only the side that still has hidden content is
                // masked, so the strip visibly reads as scrollable.
                WebkitMaskImage: stripMask,
                maskImage: stripMask,
              }}
            >
              {settingsSubtabs.map((tab) => {
                const active = tab.match(location.pathname);
                return (
                  <Box
                    key={tab.path}
                    component="button"
                    type="button"
                    data-active={active ? 'true' : 'false'}
                    aria-current={active ? 'page' : undefined}
                    onClick={() => navigate(tab.path)}
                    sx={{
                      appearance: 'none',
                      cursor: 'pointer',
                      position: 'relative',
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      height: 34,
                      px: 1.75,
                      borderRadius: 999,
                      border: active
                        ? `1.5px solid ${tok.accent.text}`
                        : `1px solid ${tok.hairlineStrong}`,
                      backgroundColor: active ? tok.accent.soft : tok.surface.well,
                      color: active ? tok.accent.text : 'text.secondary',
                      fontFamily: 'inherit',
                      fontSize: '0.73rem',
                      fontWeight: active ? 800 : 600,
                      whiteSpace: 'nowrap',
                      flexShrink: 0,
                      transition: 'all 140ms ease',
                      '&::after': {
                        content: '""',
                        position: 'absolute',
                        left: 0,
                        right: 0,
                        top: '50%',
                        transform: 'translateY(-50%)',
                        height: MIN_TAP_SIZE,
                      },
                      '&:active': { transform: 'scale(0.95)' },
                    }}
                  >
                    {tab.label}
                  </Box>
                );
              })}
            </Box>
          )}
        </AppBar>
      )}
      <div className={classes.content}>{children}</div>
    </div>
  );
};

export default PageLayout;
