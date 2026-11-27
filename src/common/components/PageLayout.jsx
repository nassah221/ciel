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
import ChevronLeftIcon from '@mui/icons-material/ChevronLeftRounded';
import ChevronRightIcon from '@mui/icons-material/ChevronRightRounded';
import MenuIcon from '@mui/icons-material/MenuRounded';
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
      easing: theme.tokens.motion.easing,
      duration: theme.tokens.motion.duration.modal,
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
    bottom: 'calc(14px + env(safe-area-inset-bottom, 0px))',
    height: 'auto',
    width: `min(${theme.dimensions.drawerWidthTablet}, calc(100vw - 24px))`,
    borderRadius: 24,
    backgroundColor: theme.tokens.surface.sheetGlass,
    backgroundImage: 'none',
    backdropFilter: 'blur(24px) saturate(180%)',
    WebkitBackdropFilter: 'blur(24px) saturate(180%)',
    '@media (prefers-reduced-transparency: reduce)': {
      backgroundColor: theme.tokens.surface.deck,
      backdropFilter: 'none',
      WebkitBackdropFilter: 'none',
    },
    boxShadow: theme.tokens.shadow.modal,
    border: 'none',
    overflow: 'hidden',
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
    '&:has(> * > .page-scroll-shell)': {
      overflowY: 'hidden',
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

  useEffect(() => {
    contentRef.current?.scrollTo(0, 0);
  }, [location.pathname]);

  const toggleDrawer = () => setMiniVariant(!miniVariant);

  // --- Settings sub-tab strip -------------------------------------------
  // A fixed five-column grid keeps every pill inside the mobile viewport;
  // there is nothing to scroll, so no edge-fade tracking is needed.
  return (
    <div className={classes.root}>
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
              data-testid="settings-subtabs"
              sx={{
                px: 'var(--page-pad-x, 14px)',
                py: 1,
                borderBottom: `${tok.lineWidth} solid ${tok.hairline}`,
              }}
            >
              <Box
                role="tablist"
                aria-label="Settings sections"
                sx={{
                  position: 'relative',
                  display: 'grid',
                  gridTemplateColumns: `repeat(${settingsSubtabs.length}, minmax(0, 1fr))`,
                  alignItems: 'center',
                  p: '4px',
                  borderRadius: '14px',
                  backgroundColor: tok.surface.well,
                }}
              >
                <Box
                  aria-hidden="true"
                  sx={{
                    position: 'absolute',
                    top: 4,
                    bottom: 4,
                    left: 4,
                    width: `calc((100% - 8px) / ${settingsSubtabs.length})`,
                    borderRadius: '10px',
                    backgroundColor: tok.accent.soft,
                    boxShadow: tok.shadow.badge,
                    opacity: activeSubIndex < 0 ? 0 : 1,
                    transform: `translateX(${Math.max(activeSubIndex, 0) * 100}%)`,
                    transition: `transform ${tok.motion.duration.base}ms ${tok.motion.easing}, opacity ${tok.motion.duration.fast}ms ${tok.motion.easing}`,
                    '@supports (transition-timing-function: linear(0, 1))': {
                      transition: `transform ${tok.motion.spring.standardDuration}ms ${tok.motion.spring.standard}, opacity ${tok.motion.duration.fast}ms ${tok.motion.easing}`,
                    },
                    pointerEvents: 'none',
                  }}
                />
                {settingsSubtabs.map((tab) => {
                  const active = tab.match(location.pathname);
                  return (
                    <Box
                      key={tab.path}
                      component="button"
                      type="button"
                      role="tab"
                      aria-selected={active}
                      data-active={active ? 'true' : 'false'}
                      aria-current={active ? 'page' : undefined}
                      aria-label={tab.label}
                      title={tab.label}
                      onClick={() => navigate(tab.path)}
                      sx={{
                        appearance: 'none',
                        cursor: 'pointer',
                        position: 'relative',
                        zIndex: 1,
                        display: 'inline-flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        height: 34,
                        px: 0.5,
                        minWidth: 0,
                        borderRadius: '10px',
                        border: 'none',
                        backgroundColor: 'transparent',
                        color: active ? tok.accent.text : tok.text.secondary,
                        fontFamily: 'inherit',
                        fontSize: '0.74rem',
                        fontWeight: active ? 800 : 600,
                        textAlign: 'center',
                        whiteSpace: 'nowrap',
                        transition: `color ${tok.motion.duration.fast}ms ${tok.motion.easing}, transform ${tok.motion.duration.fast}ms ${tok.motion.easing}`,
                        '@media (hover: hover) and (pointer: fine)': {
                          '&:hover': {
                            color: active ? tok.accent.text : tok.text.primary,
                          },
                        },
                        '&::after': {
                          content: '""',
                          position: 'absolute',
                          left: 0,
                          right: 0,
                          top: '50%',
                          transform: 'translateY(-50%)',
                          height: MIN_TAP_SIZE,
                        },
                        '&:active': { transform: tok.press.button },
                      }}
                    >
                      <Box
                        component="span"
                        sx={{
                          display: 'block',
                          minWidth: 0,
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          whiteSpace: 'nowrap',
                        }}
                      >
                        {tab.shortLabel}
                      </Box>
                    </Box>
                  );
                })}
              </Box>
            </Box>
          )}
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
