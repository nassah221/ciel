import { useState } from 'react';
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
  const isDark = theme.palette.mode === 'dark';
  const isSettingsSection = breadcrumbs?.[0] === 'settingsTitle';

  const settingsSubtabs = [
    { label: 'Preferences', path: '/settings/preferences', match: (p) => p === '/settings/preferences' },
    { label: 'Notifications', path: '/settings/notifications', match: (p) => p.startsWith('/settings/notification') },
    {
      label: 'Tracker Control',
      path: '/settings/tracker-control',
      match: (p) => p === '/settings/tracker-control' || p.endsWith('/command'),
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
                  sx={{ mr: 2 }}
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
              sx={{ ml: miniVariant ? -2 : 'auto' }}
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
              sx={{ mr: 2 }}
              onClick={() => setOpenDrawer(true)}
            >
              <MenuIcon />
            </IconButton>
            <PageTitle breadcrumbs={breadcrumbs} />
          </Toolbar>
          {isSettingsSection && (
            <Box
              sx={{
                display: 'flex',
                alignItems: 'center',
                gap: 0.65,
                overflowX: 'auto',
                overflowY: 'hidden',
                touchAction: 'pan-x',
                overscrollBehaviorX: 'contain',
                px: 1.5,
                pb: 1,
                borderBottom: `1px solid ${
                  isDark ? 'rgba(148, 163, 184, 0.14)' : 'rgba(15, 23, 42, 0.08)'
                }`,
                '&::-webkit-scrollbar': { display: 'none' },
              }}
            >
              {settingsSubtabs.map((tab) => {
                const active = tab.match(location.pathname);
                return (
                  <Box
                    key={tab.path}
                    component="button"
                    type="button"
                    onClick={() => navigate(tab.path)}
                    sx={{
                      appearance: 'none',
                      cursor: 'pointer',
                      height: 29,
                      px: 1.35,
                      borderRadius: 999,
                      border: active
                        ? '1.5px solid #38BDF8'
                        : `1px solid ${
                            isDark ? 'rgba(148, 163, 184, 0.16)' : 'rgba(15, 23, 42, 0.1)'
                          }`,
                      backgroundColor: active
                        ? 'rgba(56, 189, 248, 0.16)'
                        : isDark
                          ? '#161F2E'
                          : '#F3F6FA',
                      color: active ? '#38BDF8' : 'text.secondary',
                      fontFamily: 'inherit',
                      fontSize: '0.73rem',
                      fontWeight: active ? 800 : 600,
                      whiteSpace: 'nowrap',
                      flexShrink: 0,
                      transition: 'all 140ms ease',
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
