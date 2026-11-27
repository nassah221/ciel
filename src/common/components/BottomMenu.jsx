import { useDispatch, useSelector } from 'react-redux';
import { useNavigate, useLocation } from 'react-router-dom';
import { Paper, Box, useTheme } from '@mui/material';

import MapOutlinedIcon from '@material-symbols/svg-600/rounded/map.svg?react';
import MapFilledIcon from '@material-symbols/svg-600/rounded/map-fill.svg?react';
import ReportsOutlinedIcon from '@material-symbols/svg-600/rounded/description.svg?react';
import ReportsFilledIcon from '@material-symbols/svg-600/rounded/description-fill.svg?react';
import SettingsOutlinedIcon from '@material-symbols/svg-600/rounded/settings.svg?react';
import SettingsFilledIcon from '@material-symbols/svg-600/rounded/settings-fill.svg?react';
import LogoutIcon from '@material-symbols/svg-600/rounded/logout.svg?react';

import { sessionActions } from '../../store';
import { useTranslation } from './LocalizationProvider';
import { useRestriction } from '../util/permissions';
import { nativePostMessage } from './NativeInterface';
import { cleanupCurrentSessionOnLogout } from '../util/linkedSessions';
import { getTotalPendingCount } from '../util/fuelLedger';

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

// Material 3 Expressive NavigationBar:
// - 'docked': 64px edge-to-edge bar inside the desktop expanded sidebar
// - 'floating-pill': 64px centered mobile stadium capsule (vertical icon + label)
// - 'floating-horizontal': 52px compact desktop capsule (horizontal icon + label)
const BottomMenu = ({ floating = false, variant }) => {
  const theme = useTheme();
  const tok = theme.tokens;
  const navigate = useNavigate();
  const location = useLocation();
  const dispatch = useDispatch();
  const t = useTranslation();

  const resolvedVariant = variant || (floating ? 'floating-horizontal' : 'docked');
  const isDocked = resolvedVariant === 'docked';
  const isHorizontal = resolvedVariant === 'floating-horizontal';

  const readonly = useRestriction('readonly');
  const disableReports = useRestriction('disableReports');
  const devices = useSelector((state) => state.devices.items);
  const user = useSelector((state) => state.session.user);
  const socket = useSelector((state) => state.session.socket);
  const selectedDeviceId = useSelector((state) => state.devices.selectedId);
  const totalPendingCount = getTotalPendingCount(devices);

  const currentSelection = () => {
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
      case 'logout':
        handleLogout();
        break;
      default:
        break;
    }
  };

  const badgeRingColor = isDocked ? tok.surface.deck : tok.surface.raised;
  const isFloatingPill = resolvedVariant === 'floating-pill';
  const iconSize = isHorizontal ? 20 : isFloatingPill ? 22 : 24;
  const iconGlyphStyle = {
    width: iconSize,
    height: iconSize,
    display: 'block',
    fill: 'currentColor',
  };

  const glassSurfaceSx = {
    pointerEvents: 'auto',
    borderRadius: '999px',
    backgroundColor: tok.surface.navGlass,
    backdropFilter: 'blur(28px) saturate(190%)',
    WebkitBackdropFilter: 'blur(28px) saturate(190%)',
    border: 'none',
    boxShadow: tok.shadow.floatingNav,
    overflow: 'hidden',
    padding: '4px',
    '@media (prefers-reduced-transparency: reduce)': {
      backgroundColor: tok.surface.deck,
      backdropFilter: 'none',
      WebkitBackdropFilter: 'none',
      boxShadow: tok.shadow.modal,
    },
  };

  const paperSxByVariant = {
    docked: {
      backgroundColor: tok.surface.deck,
      boxShadow: `inset 0 ${tok.lineWidth} 0 0 ${tok.hairline}`,
      paddingBottom: 'env(safe-area-inset-bottom)',
    },
    'floating-pill': {
      ...glassSurfaceSx,
      width: `min(calc(100vw - 24px), ${theme.dimensions.mobileFloatingMaxWidth}px)`,
    },
    'floating-horizontal': {
      ...glassSurfaceSx,
      width: 'fit-content',
    },
  };

  const activeIndex = tabs.findIndex((tab) => tab.value === selection);
  const pillTransition = `transform ${tok.motion.duration.base}ms ${tok.motion.easing}`;
  const springPillTransition = `transform ${tok.motion.spring.standardDuration}ms ${tok.motion.spring.standard}`;

  return (
    <Paper
      component="nav"
      aria-label="Main navigation"
      square={isDocked}
      elevation={0}
      sx={paperSxByVariant[resolvedVariant]}
    >
      <Box
        sx={
          isHorizontal
            ? {
                position: 'relative',
                display: 'flex',
                alignItems: 'center',
                gap: '4px',
                height: theme.dimensions.desktopFloatingNavHeight - 8,
              }
            : {
                position: 'relative',
                display: 'grid',
                gridTemplateColumns: `repeat(${tabs.length}, minmax(0, 1fr))`,
                height: isFloatingPill
                  ? theme.dimensions.floatingNavHeight - 8
                  : theme.dimensions.bottomBarHeight,
                alignItems: 'stretch',
              }
        }
      >
        {isFloatingPill && activeIndex >= 0 && (
          <Box
            aria-hidden="true"
            className="m3-nav-sliding-pill"
            sx={{
              position: 'absolute',
              inset: 0,
              width: `calc(100% / ${tabs.length})`,
              borderRadius: '999px',
              backgroundColor: tok.surface.navPill,
              boxShadow: tok.shadow.navPill,
              pointerEvents: 'none',
              transform: `translateX(${activeIndex * 100}%)`,
              transition: pillTransition,
              '@supports (transition-timing-function: linear(0, 1))': {
                transition: springPillTransition,
              },
              '@media (prefers-reduced-motion: reduce)': {
                transition: 'none',
              },
            }}
          />
        )}
        {tabs.map(({ value, label, OutlinedIcon, FilledIcon, dot }) => {
          const active = selection === value;
          const hoverScrimEl = (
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
          );
          const activePillEl = (
            <Box
              aria-hidden="true"
              className="m3-nav-pill"
              sx={{
                position: 'absolute',
                inset: 0,
                borderRadius: '999px',
                backgroundColor: isHorizontal ? tok.surface.navPill : tok.accent.soft,
                ...(isHorizontal && active ? { boxShadow: tok.shadow.navPill } : {}),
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
          );
          const iconSlotEl = (
            <Box
              className="m3-nav-icon-slot"
              sx={{
                position: 'relative',
                width: iconSize,
                height: iconSize,
                color: active ? tok.accent.text : tok.text.secondary,
                transition: `color ${tok.motion.duration.fast}ms ${tok.motion.easing}`,
                flexShrink: 0,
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
                  '@media (prefers-reduced-motion: reduce)': {
                    transform: 'none',
                  },
                }}
              >
                <OutlinedIcon aria-hidden="true" style={iconGlyphStyle} />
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
                  '@media (prefers-reduced-motion: reduce)': {
                    transform: 'none',
                  },
                }}
              >
                <FilledIcon aria-hidden="true" style={iconGlyphStyle} />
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
          );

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
                zIndex: 1,
                height: isHorizontal ? theme.dimensions.desktopFloatingNavHeight - 8 : '100%',
                minWidth: 0,
                border: 'none',
                borderRadius: isDocked ? 0 : '999px',
                background: 'transparent',
                cursor: 'pointer',
                padding: isHorizontal ? '0 16px' : isFloatingPill ? 0 : '6px 0',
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
              {(isHorizontal || isFloatingPill) && hoverScrimEl}
              {isHorizontal && activePillEl}
              <Box
                className="m3-nav-inner"
                sx={{
                  position: 'relative',
                  display: 'flex',
                  flexDirection: isHorizontal ? 'row' : 'column',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: isHorizontal ? '8px' : isFloatingPill ? '2px' : '4px',
                  width: isHorizontal ? 'auto' : '100%',
                  transition: `transform ${tok.motion.duration.fast}ms ${tok.motion.easing}`,
                }}
              >
                {isHorizontal || isFloatingPill ? (
                  iconSlotEl
                ) : (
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
                    {hoverScrimEl}
                    {activePillEl}
                    {iconSlotEl}
                  </Box>
                )}

                <Box
                  component="span"
                  className="m3-nav-label"
                  sx={{
                    fontSize: isHorizontal ? '0.8125rem' : isFloatingPill ? '0.6875rem' : '0.75rem',
                    lineHeight: isHorizontal ? '18px' : isFloatingPill ? '13px' : '16px',
                    letterSpacing: isFloatingPill ? '0.02em' : '0.01em',
                    fontWeight: active ? (isFloatingPill ? 650 : 700) : 500,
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
