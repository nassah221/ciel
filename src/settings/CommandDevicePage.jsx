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
        sx={{
          height: '100%',
          width: '100%',
          overflowY: 'auto',
          overflowX: 'hidden',
          boxSizing: 'border-box',
          backgroundColor: isDark ? '#0B0F17' : '#F8FAFC',
          px: { xs: 1.5, sm: 2.5 },
          py: 1.75,
          pb: 10,
        }}
      >
        <Box sx={{ maxWidth: 680, mx: 'auto', width: '100%', minWidth: 0 }}>
          <SinotrackCommandPanel deviceId={id} initialSection="commands" />
        </Box>
      </Box>
    </PageLayout>
  );
};

export default CommandDevicePage;
