import { Divider, List } from '@mui/material';
import TuneIcon from '@mui/icons-material/Tune';
import NotificationsIcon from '@mui/icons-material/Notifications';
import RouterRoundedIcon from '@mui/icons-material/RouterRounded';
import DirectionsCarRoundedIcon from '@mui/icons-material/DirectionsCarRounded';
import PersonIcon from '@mui/icons-material/Person';
import PlaceRoundedIcon from '@mui/icons-material/PlaceRounded';
import SettingsIcon from '@mui/icons-material/Settings';
import SettingsRemoteRoundedIcon from '@mui/icons-material/SettingsRemoteRounded';
import { useLocation } from 'react-router-dom';
import { useSelector } from 'react-redux';
import { useTranslation } from '../../common/components/LocalizationProvider';
import { useAdministrator, useRestriction } from '../../common/util/permissions';
import MenuItem from '../../common/components/MenuItem';

const SettingsMenu = () => {
  const t = useTranslation();
  const location = useLocation();

  const readonly = useRestriction('readonly');
  const limitCommands = useRestriction('limitCommands');
  const admin = useAdministrator();
  const userId = useSelector((state) => state.session.user.id);

  return (
    <>
      <List>
        <MenuItem
          title="General"
          link="/settings/preferences"
          icon={<TuneIcon />}
          selected={location.pathname === '/settings/preferences'}
        />
        {!readonly && !limitCommands && (
          <MenuItem
            title="Tracker Control"
            link="/settings/tracker-control"
            icon={<SettingsRemoteRoundedIcon />}
            selected={
              location.pathname === '/settings/tracker-control' ||
              location.pathname.endsWith('/command')
            }
          />
        )}
        {!readonly && (
          <MenuItem
            title="Alerts"
            link="/settings/notifications"
            icon={<NotificationsIcon />}
            selected={location.pathname.startsWith('/settings/notification')}
          />
        )}
        {!readonly && (
          <MenuItem
            title="Saved Zones"
            link="/geofences"
            icon={<PlaceRoundedIcon />}
            selected={
              location.pathname === '/geofences' ||
              location.pathname.startsWith('/settings/geofence')
            }
          />
        )}
        {!readonly && (
          <MenuItem
            title="Vehicles"
            link="/settings/devices"
            icon={<DirectionsCarRoundedIcon />}
            selected={
              location.pathname.startsWith('/settings/device') &&
              !location.pathname.endsWith('/command')
            }
          />
        )}
        {!readonly && (
          <MenuItem
            title="Account"
            link={`/settings/user/${userId}`}
            icon={<PersonIcon />}
            selected={location.pathname === `/settings/user/${userId}`}
          />
        )}
      </List>
      {admin && (
        <>
          <Divider />
          <List>
            <MenuItem
              title={t('settingsProtocols')}
              link="/settings/protocols"
              icon={<RouterRoundedIcon />}
              selected={location.pathname === '/settings/protocols'}
            />
            <MenuItem
              title={t('settingsServer')}
              link="/settings/server"
              icon={<SettingsIcon />}
              selected={location.pathname === '/settings/server'}
            />
          </List>
        </>
      )}
    </>
  );
};

export default SettingsMenu;
