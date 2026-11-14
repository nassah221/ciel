import { Box, useTheme } from '@mui/material';
import PageLayout from '../common/components/PageLayout';
import SettingsMenu from './components/SettingsMenu';
import SinotrackCommandPanel from '../common/components/SinotrackCommandPanel';
import SavedZonesCard from '../common/components/SavedZonesCard';

const NotificationsPage = () => {
  const theme = useTheme();

  return (
    <PageLayout menu={<SettingsMenu />} breadcrumbs={['settingsTitle', 'sharedNotifications']}>
      <Box
        className="page-scroll-shell"
        sx={{
          backgroundColor: theme.tokens.surface.page,
        }}
      >
        <Box className="page-card-stack">
          <SavedZonesCard />
          <SinotrackCommandPanel initialSection="notifications" />
        </Box>
      </Box>
    </PageLayout>
  );
};

export default NotificationsPage;
