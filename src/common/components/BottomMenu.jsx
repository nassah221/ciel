import { useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { useNavigate, useLocation } from 'react-router-dom';
import {
  Paper,
  BottomNavigation,
  BottomNavigationAction,
  Menu,
  MenuItem,
  Typography,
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

// Law 6: bottom-nav selection is tonal (accent.soft fill + accent.text label),
// never a solid brand fill. One easing curve, one duration.
const navActionSx = (tok) => ({
  minWidth: 64,
  fontSize: '0.7rem',
  fontWeight: 600,
  fontVariantNumeric: 'tabular-nums',
  '&.Mui-selected': {
    color: tok.accent.text,
  },
  '&.Mui-selected .MuiSvgIcon-root': {
    backgroundColor: tok.accent.soft,
    borderRadius: '999px',
    padding: '3px 16px',
    boxSizing: 'content-box',
    transition: `background-color ${tok.motion.duration.swap}ms ${tok.motion.easing}`,
  },
  '&.Mui-selected .MuiBottomNavigationAction-label': {
    fontWeight: 700,
  },
});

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

  const [anchorEl, setAnchorEl] = useState(null);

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

  const handleAccount = () => {
    setAnchorEl(null);
    navigate(`/settings/user/${user.id}`);
  };

  const handleLogout = async () => {
    setAnchorEl(null);

    await cleanupCurrentSessionOnLogout(user).catch(() => {});

    await fetch('/api/session', { method: 'DELETE' });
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
      }}
    >
      <BottomNavigation
        value={currentSelection()}
        onChange={handleSelection}
        showLabels
        sx={{ backgroundColor: 'transparent' }}
      >
        <BottomNavigationAction
          label={t('mapTitle')}
          icon={
            <Badge color="error" variant="dot" overlap="circular" invisible={socket !== false}>
              <MapRoundedIcon sx={{ fontSize: 22 }} />
            </Badge>
          }
          value="map"
          sx={navActionSx(theme.tokens)}
        />
        {!disableReports && (
          <BottomNavigationAction
            label={t('reportTitle')}
            icon={<DescriptionRoundedIcon sx={{ fontSize: 22 }} />}
            value="reports"
            sx={navActionSx(theme.tokens)}
          />
        )}
        {!readonly && (
          <BottomNavigationAction
            label={t('settingsTitle')}
            icon={<SettingsRoundedIcon sx={{ fontSize: 22 }} />}
            value="settings"
            sx={navActionSx(theme.tokens)}
          />
        )}
        {readonly ? (
          <BottomNavigationAction
            label={t('loginLogout')}
            icon={<ExitToAppRoundedIcon sx={{ fontSize: 22 }} />}
            value="logout"
            sx={navActionSx(theme.tokens)}
          />
        ) : (
          <BottomNavigationAction
            label={t('settingsUser')}
            icon={<PersonRoundedIcon sx={{ fontSize: 22 }} />}
            value="account"
            sx={navActionSx(theme.tokens)}
          />
        )}
      </BottomNavigation>
      <Menu anchorEl={anchorEl} open={Boolean(anchorEl)} onClose={() => setAnchorEl(null)}>
        <MenuItem onClick={handleAccount}>
          <Typography color="textPrimary">{t('settingsUser')}</Typography>
        </MenuItem>
        <MenuItem onClick={handleLogout}>
          <Typography color="error">{t('loginLogout')}</Typography>
        </MenuItem>
      </Menu>
    </Paper>
  );
};

export default BottomMenu;
