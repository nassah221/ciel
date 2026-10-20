import { Box, useTheme } from '@mui/material';
import PageLayout from '../common/components/PageLayout';
import SettingsMenu from './components/SettingsMenu';
import SinotrackCommandPanel from '../common/components/SinotrackCommandPanel';

const NotificationsPage = () => {
  const theme = useTheme();
  const isDark = theme.palette.mode === 'dark';

  return (
    <PageLayout menu={<SettingsMenu />} breadcrumbs={['settingsTitle', 'sharedNotifications']}>
      <Box
        className="page-scroll-shell"
        sx={{
          backgroundColor: isDark ? '#0B0F17' : '#F8FAFC',
        }}
      >
        <Box className="page-card-stack">
          <SinotrackCommandPanel initialSection="notifications" />
        </Box>
      </Box>
    </PageLayout>
  );
};

export default NotificationsPage;
