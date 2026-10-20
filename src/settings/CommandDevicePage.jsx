import { useParams } from 'react-router-dom';
import { Box, useTheme } from '@mui/material';
import PageLayout from '../common/components/PageLayout';
import SettingsMenu from './components/SettingsMenu';
import SinotrackCommandPanel from '../common/components/SinotrackCommandPanel';

const CommandDevicePage = () => {
  const { id } = useParams();
  const theme = useTheme();
  const isDark = theme.palette.mode === 'dark';

  return (
    <PageLayout menu={<SettingsMenu />} breadcrumbs={['settingsTitle', 'deviceCommand']}>
      <Box
        className="page-scroll-shell"
        sx={{
          backgroundColor: isDark ? '#0B0F17' : '#F8FAFC',
        }}
      >
        <Box className="page-card-stack">
          <SinotrackCommandPanel deviceId={id} initialSection="commands" />
        </Box>
      </Box>
    </PageLayout>
  );
};

export default CommandDevicePage;
