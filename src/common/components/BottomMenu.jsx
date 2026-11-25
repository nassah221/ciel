import { useDispatch, useSelector } from 'react-redux';
import { useNavigate, useLocation } from 'react-router-dom';
import { Paper, Box, useTheme } from '@mui/material';

import MapOutlinedIcon from '@material-symbols/svg-600/rounded/map.svg?react';
import MapFilledIcon from '@material-symbols/svg-600/rounded/map-fill.svg?react';
import ReportsOutlinedIcon from '@material-symbols/svg-600/rounded/description.svg?react';
import ReportsFilledIcon from '@material-symbols/svg-600/rounded/description-fill.svg?react';
import SettingsOutlinedIcon from '@material-symbols/svg-600/rounded/settings.svg?react';
import SettingsFilledIcon from '@material-symbols/svg-600/rounded/settings-fill.svg?react';
import AccountOutlinedIcon from '@material-symbols/svg-600/rounded/person.svg?react';
import AccountFilledIcon from '@material-symbols/svg-600/rounded/person-fill.svg?react';
import LogoutIcon from '@material-symbols/svg-600/rounded/logout.svg?react';

import { sessionActions } from '../../store';
import { useTranslation } from './LocalizationProvider';
import { useRestriction } from '../util/permissions';
import { nativePostMessage } from './NativeInterface';
import { cleanupCurrentSessionOnLogout } from '../util/linkedSessions';
import { getTotalPendingCount } from '../util/fuelLedger';

const ICON_STYLE = { width: 24, height: 24, display: 'block', fill: 'currentColor' };

const scrollActivePageToTop = () => {
  const reduced =
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const behavior = reduced ? 'auto' : 'smooth';
  const shell =
    document.querySelector('.page-scroll-shell') ||
    document.querySelector('[data-scroll-container="page"]');
  if (shell) {
    shell.scrollTo({ top: 0, behavior });
  }
};

// Material 3 Expressive ShortNavigationBar:
// 64px height, 56x32 center-out blooming tonal indicator (expressiveFast spring),
// and 24px Material Symbols Rounded transitioning outlined (FILL=0) -> filled (FILL=1).
const BottomMenu = ({ floating = false }) => {
  const theme = useTheme();
  const tok = theme.tokens;
  const navigate = useNavigate();
  const location = useLocation();
  const dispatch = useDispatch();
  const t = useTranslation();

  const readonly = useRestriction('readonly');
  const disableReports = useRestriction('disableReports');
  const devices = useSelector((state) => state.devices.items);
  const user = useSelector((state) => state.session.user);
  const socket = useSelector((state) => state.session.socket);
  const selectedDeviceId = useSelector((state) => state.devices.selectedId);
  const totalPendingCount = getTotalPendingCount(devices);

  const currentSelection = () => {
    if (user && location.pathname === `/settings/user/${user.id}`) {
      return 'account';
    }
    if (location.pathname.startsWith('/settings')) {
      return 'settings';
    }
    if (location.pathname.startsWith('/reports')) {
      return 'reports';
    }
    if (location.pathname === '/') {
      return 'map';
    }
    return null;
  };

  const tabs = [
    {
      value: 'map',
      label: t('mapTitle'),
      OutlinedIcon: MapOutlinedIcon,
      FilledIcon: MapFilledIcon,
      dot: socket === false ? { color: tok.crimson.solid, srText: 'disconnected' } : null,
    },
    ...(disableReports
      ? []
      : [
          {
            value: 'reports',
            label: t('reportTitle'),
            OutlinedIcon: ReportsOutlinedIcon,
            FilledIcon: ReportsFilledIcon,
            dot:
              totalPendingCount > 0
                ? {
                    color: tok.amber.solid,
                    testId: 'reports-nav-pending-badge',
                    srText: `${totalPendingCount} unlogged ${totalPendingCount === 1 ? 'refuel' : 'refuels'}`,
                  }
                : null,
          },
        ]),
    ...(readonly
      ? [
          {
            value: 'logout',
            label: t('loginLogout'),
            OutlinedIcon: LogoutIcon,
            FilledIcon: LogoutIcon,
            dot: null,
          },
        ]
      : [
          {
            value: 'settings',
            label: t('settingsTitle'),
            OutlinedIcon: SettingsOutlinedIcon,
            FilledIcon: SettingsFilledIcon,
            dot: null,
          },
          {
            value: 'account',
            label: t('settingsUser'),
            OutlinedIcon: AccountOutlinedIcon,
            FilledIcon: AccountFilledIcon,
            dot: null,
          },
        ]),
  ];

  const selection = currentSelection();

  const handleLogout = async () => {
    await cleanupCurrentSessionOnLogout(user).catch(() => {});

    await fetch('api/session', { method: 'DELETE' });
    nativePostMessage('logout');
    navigate('/login');
    dispatch(sessionActions.updateUser(null));
  };

  const handleSelection = (value) => {
    if (value === selection) {
      if (value === 'map') {
        window.dispatchEvent(new CustomEvent('traccar-nav-retap-map'));
        return;
      }
      if (value === 'settings' && location.pathname !== '/settings/preferences') {
        navigate('/settings/preferences');
        return;
      }
      scrollActivePageToTop();
      return;
    }

    switch (value) {
      case 'map':
        navigate('/');
        break;
      case 'reports': {
        const id = selectedDeviceId ?? Object.keys(devices)[0];
        if (id != null) {
          navigate(`/reports/combined?deviceId=${id}`);
        } else {
          navigate('/reports/combined');
        }
        break;
      }
      case 'settings':
        navigate('/settings/preferences');
        break;
      case 'account':
        if (user) {
          navigate(`/settings/user/${user.id}`);
        }
        break;
      case 'logout':
        handleLogout();
        break;
      default:
        break;
    }
  };

  const badgeRingColor = floating ? tok.surface.raised : tok.surface.deck;

  return (
    <Paper
      component="nav"
      aria-label="Main navigation"
      square={!floating}
      elevation={0}
      sx={
        floating
          ? {
              borderRadius: '16px',
              backgroundColor: tok.surface.glass,
              backdropFilter: 'blur(12px)',
              border: 'none',
              boxShadow: tok.shadow.card,
              overflow: 'hidden',
            }
          : {
              backgroundColor: tok.surface.deck,
              boxShadow: `inset 0 ${tok.lineWidth} 0 0 ${tok.hairline}`,
              paddingBottom: 'env(safe-area-inset-bottom)',
            }
      }
    >
      <Box
        sx={{
          display: 'grid',
          gridTemplateColumns: `repeat(${tabs.length}, minmax(0, 1fr))`,
          height: theme.dimensions.bottomBarHeight,
          alignItems: 'stretch',
        }}
      >
        {tabs.map(({ value, label, OutlinedIcon, FilledIcon, dot }) => {
          const active = selection === value;
          return (
            <Box
              key={value}
              component="button"
              type="button"
              className="m3-nav-item"
              data-active={active ? 'true' : 'false'}
              aria-current={active ? 'page' : undefined}
              onClick={() => handleSelection(value)}
              sx={{
                appearance: 'none',
                position: 'relative',
                height: '100%',
                minWidth: 0,
                border: 'none',
                background: 'transparent',
                cursor: 'pointer',
                padding: '6px 0',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontFamily: 'inherit',
                WebkitTapHighlightColor: 'transparent',
                touchAction: 'manipulation',
                '&:active .m3-nav-inner': {
                  transform: tok.press.button,
                },
                '@media (hover: hover) and (pointer: fine)': {
                  '&:hover .m3-nav-hover-scrim': {
                    opacity: active ? 0 : 1,
                  },
                  '&:hover .m3-nav-label': {
                    color: active ? tok.accent.text : tok.text.primary,
                  },
                  '&:hover .m3-nav-icon-slot': {
                    color: active ? tok.accent.text : tok.text.primary,
                  },
                },
              }}
            >
              <Box
                className="m3-nav-inner"
                sx={{
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '4px',
                  width: '100%',
                  transition: `transform ${tok.motion.duration.fast}ms ${tok.motion.easing}`,
                }}
              >
                {/* 56x32 M3 Expressive Active Indicator + 24px Icon Slot */}
                <Box
                  sx={{
                    position: 'relative',
                    width: 56,
                    height: 32,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    flexShrink: 0,
                  }}
                >
                  {/* Pointer-hover tint on inactive items */}
                  <Box
                    aria-hidden="true"
                    className="m3-nav-hover-scrim"
                    sx={{
                      position: 'absolute',
                      inset: 0,
                      borderRadius: '999px',
                      backgroundColor: tok.surface.hoverSoft,
                      opacity: 0,
                      pointerEvents: 'none',
                      transition: `opacity ${tok.motion.duration.fast}ms ${tok.motion.easing}`,
                    }}
                  />
                  {/* Center-out blooming active capsule */}
                  <Box
                    aria-hidden="true"
                    className="m3-nav-pill"
                    sx={{
                      position: 'absolute',
                      inset: 0,
                      borderRadius: '999px',
                      backgroundColor: tok.accent.soft,
                      pointerEvents: 'none',
                      opacity: active ? 1 : 0,
                      transform: active ? 'scaleX(1)' : 'scaleX(0.35)',
                      transition: active
                        ? `transform ${tok.motion.duration.base}ms ${tok.motion.easing}, opacity ${tok.motion.duration.fast}ms ${tok.motion.easing}`
                        : `transform ${tok.motion.duration.exit}ms ${tok.motion.easing}, opacity ${tok.motion.duration.exit}ms ${tok.motion.easing}`,
                      ...(active && {
                        '@supports (transition-timing-function: linear(0, 1))': {
                          transition: `transform ${tok.motion.spring.expressiveFastDuration}ms ${tok.motion.spring.expressiveFast}, opacity ${tok.motion.duration.fast}ms ${tok.motion.easing}`,
                        },
                      }),
                    }}
                  />
                  <Box
                    className="m3-nav-icon-slot"
                    sx={{
                      position: 'relative',
                      width: 24,
                      height: 24,
                      color: active ? tok.accent.text : tok.text.secondary,
                      transition: `color ${tok.motion.duration.fast}ms ${tok.motion.easing}`,
                    }}
                  >
                    <Box
                      component="span"
                      className="m3-nav-icon-out"
                      sx={{
                        position: 'absolute',
                        inset: 0,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        opacity: active ? 0 : 1,
                        transform: active ? 'scale(0.92)' : 'scale(1)',
                        transition: `opacity ${tok.motion.duration.exit}ms ${tok.motion.easing}, transform ${tok.motion.duration.fast}ms ${tok.motion.easing}`,
                      }}
                    >
                      <OutlinedIcon aria-hidden="true" style={ICON_STYLE} />
                    </Box>
                    <Box
                      component="span"
                      className="m3-nav-icon-fill"
                      sx={{
                        position: 'absolute',
                        inset: 0,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        opacity: active ? 1 : 0,
                        transform: active ? 'scale(1)' : 'scale(0.84)',
                        transition: active
                          ? `opacity 160ms ${tok.motion.easing}, transform ${tok.motion.duration.base}ms ${tok.motion.easing}`
                          : `opacity ${tok.motion.duration.exit}ms ${tok.motion.easing}, transform ${tok.motion.duration.fast}ms ${tok.motion.easing}`,
                        ...(active && {
                          '@supports (transition-timing-function: linear(0, 1))': {
                            transition: `opacity 160ms ${tok.motion.easing}, transform ${tok.motion.spring.expressiveFastDuration}ms ${tok.motion.spring.expressiveFast}`,
                          },
                        }),
                      }}
                    >
                      <FilledIcon aria-hidden="true" style={ICON_STYLE} />
                    </Box>
                    {dot && (
                      <Box
                        component="span"
                        data-testid={dot.testId}
                        aria-hidden="true"
                        sx={{
                          position: 'absolute',
                          top: -1,
                          right: -3,
                          width: 7,
                          height: 7,
                          borderRadius: '50%',
                          backgroundColor: dot.color,
                          boxShadow: `0 0 0 2px ${badgeRingColor}`,
                          pointerEvents: 'none',
                        }}
                      />
                    )}
                  </Box>
                </Box>

                <Box
                  component="span"
                  className="m3-nav-label"
                  sx={{
                    fontSize: '0.75rem',
                    lineHeight: '16px',
                    letterSpacing: '0.01em',
                    fontWeight: active ? 700 : 500,
                    color: active ? tok.accent.text : tok.text.secondary,
                    whiteSpace: 'nowrap',
                    transition: `color ${tok.motion.duration.fast}ms ${tok.motion.easing}`,
                  }}
                >
                  {label}
                  {dot?.srText && (
                    <Box
                      component="span"
                      sx={{
                        position: 'absolute',
                        width: 1,
                        height: 1,
                        padding: 0,
                        margin: -1,
                        overflow: 'hidden',
                        clip: 'rect(0, 0, 0, 0)',
                        whiteSpace: 'nowrap',
                        border: 0,
                      }}
                    >
                      {`, ${dot.srText}`}
                    </Box>
                  )}
                </Box>
              </Box>
            </Box>
          );
        })}
      </Box>
    </Paper>
  );
};

export default BottomMenu;
