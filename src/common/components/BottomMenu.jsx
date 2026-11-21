import { useDispatch, useSelector } from 'react-redux';
import { useNavigate, useLocation } from 'react-router-dom';
import {
  Paper,
  Box,
  BottomNavigation,
  BottomNavigationAction,
  Badge,
  useTheme,
} from '@mui/material';

import DescriptionRoundedIcon from '@mui/icons-material/DescriptionRounded';
import SettingsRoundedIcon from '@mui/icons-material/SettingsRounded';
import MapRoundedIcon from '@mui/icons-material/MapRounded';
import PersonRoundedIcon from '@mui/icons-material/PersonRounded';
import ExitToAppRoundedIcon from '@mui/icons-material/ExitToAppRounded';

import { sessionActions } from '../../store';
import { useTranslation } from './LocalizationProvider';
import { useRestriction } from '../util/permissions';
import { nativePostMessage } from './NativeInterface';
import { cleanupCurrentSessionOnLogout } from '../util/linkedSessions';
import { getTotalPendingCount } from '../util/fuelLedger';

// Law 6: bottom-nav selection is tonal (accent.soft pill + accent.text label).
// The pill is a single shared element rendered by BottomMenu and travels between
// tab slots via transform (no padding/layout shift, one object instead of N).
const navActionSx = (tok) => ({
  position: 'relative',
  minWidth: 64,
  fontSize: '0.7rem',
  fontWeight: 600,
  fontVariantNumeric: 'tabular-nums',
  '& .MuiSvgIcon-root': {
    position: 'relative',
    zIndex: 1,
    padding: '3px 0',
    boxSizing: 'content-box',
  },
  '&.Mui-selected': {
    color: tok.accent.text,
  },
  '&.Mui-selected .MuiBottomNavigationAction-label': {
    fontWeight: 700,
  },
});

// BottomNavigation clones every direct child with `selected`/`showLabel`/`value`/
// `onChange`; a plain Box would forward `showLabel` to the DOM and React warns.
// This decorative slot drops the cloned props.
const PillSlot = ({ sx }) => <Box aria-hidden sx={sx} />;

const BottomMenu = () => {
  const theme = useTheme();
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
    if (location.pathname === `/settings/user/${user.id}`) {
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
    { value: 'map', label: t('mapTitle'), icon: <MapRoundedIcon sx={{ fontSize: 22 }} /> },
    ...(disableReports
      ? []
      : [
          {
            value: 'reports',
            label: t('reportTitle'),
            icon:
              totalPendingCount > 0 ? (
                <Badge
                  variant="dot"
                  data-testid="reports-nav-pending-badge"
                  sx={{
                    '& .MuiBadge-badge': {
                      backgroundColor: theme.tokens.amber.solid,
                      top: 4,
                      right: 2,
                    },
                  }}
                >
                  <DescriptionRoundedIcon sx={{ fontSize: 22 }} />
                </Badge>
              ) : (
                <DescriptionRoundedIcon sx={{ fontSize: 22 }} />
              ),
          },
        ]),
    ...(readonly
      ? [
          {
            value: 'logout',
            label: t('loginLogout'),
            icon: <ExitToAppRoundedIcon sx={{ fontSize: 22 }} />,
          },
        ]
      : [
          {
            value: 'settings',
            label: t('settingsTitle'),
            icon: <SettingsRoundedIcon sx={{ fontSize: 22 }} />,
          },
          {
            value: 'account',
            label: t('settingsUser'),
            icon: <PersonRoundedIcon sx={{ fontSize: 22 }} />,
          },
        ]),
  ];

  const selection = currentSelection();
  const activeIndex = tabs.findIndex((tab) => tab.value === selection);

  const handleLogout = async () => {
    await cleanupCurrentSessionOnLogout(user).catch(() => {});

    await fetch('api/session', { method: 'DELETE' });
    nativePostMessage('logout');
    navigate('/login');
    dispatch(sessionActions.updateUser(null));
  };

  const handleSelection = (event, value) => {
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
        navigate(`/settings/user/${user.id}`);
        break;
      case 'logout':
        handleLogout();
        break;
      default:
        break;
    }
  };

  return (
    <Paper
      square
      elevation={0}
      sx={{
        backgroundColor: theme.tokens.surface.deck,
        borderTop: `${theme.tokens.lineWidth} solid ${theme.tokens.hairline}`,
        paddingBottom: 'env(safe-area-inset-bottom)',
      }}
    >
      <BottomNavigation
        value={currentSelection()}
        onChange={handleSelection}
        showLabels
        sx={{ backgroundColor: 'transparent', position: 'relative' }}
      >
        <PillSlot
          sx={{
            position: 'absolute',
            top: 6,
            left: 0,
            width: `${100 / tabs.length}%`,
            height: 28,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            pointerEvents: 'none',
            opacity: activeIndex < 0 ? 0 : 1,
            transform: `translateX(${Math.max(activeIndex, 0) * 100}%)`,
            transition: `transform ${theme.tokens.motion.duration.base}ms ${theme.tokens.motion.easing}, opacity ${theme.tokens.motion.duration.fast}ms ${theme.tokens.motion.easing}`,
            '@supports (transition-timing-function: linear(0, 1))': {
              transition: `transform ${theme.tokens.motion.spring.standardDuration}ms ${theme.tokens.motion.spring.standard}, opacity ${theme.tokens.motion.duration.fast}ms ${theme.tokens.motion.easing}`,
            },
            '@media (prefers-reduced-motion: reduce)': {
              transitionProperty: 'opacity',
            },
          }}
        >
          <Box
            sx={{
              width: 54,
              height: 28,
              borderRadius: '999px',
              backgroundColor: theme.tokens.accent.soft,
            }}
          />
        </PillSlot>
        {tabs.map(({ value, label, icon }) => (
          <BottomNavigationAction
            key={value}
            label={label}
            icon={
              value === 'map' ? (
                <Badge color="error" variant="dot" overlap="circular" invisible={socket !== false}>
                  {icon}
                </Badge>
              ) : (
                icon
              )
            }
            value={value}
            sx={navActionSx(theme.tokens)}
          />
        ))}
      </BottomNavigation>
    </Paper>
  );
};

export default BottomMenu;
