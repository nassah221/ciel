import { useParams } from 'react-router-dom';
import { Box, useTheme } from '@mui/material';
import PageLayout from '../common/components/PageLayout';
import SettingsMenu from './components/SettingsMenu';
import TrackerCommandPanel from '../common/components/TrackerCommandPanel';

const CommandDevicePage = () => {
  const { id } = useParams();
  const theme = useTheme();

  return (
    <PageLayout menu={<SettingsMenu />} breadcrumbs={['settingsTitle', 'Tracker Control']}>
      <Box
        className="page-scroll-shell"
        sx={{
          backgroundColor: theme.tokens.surface.page,
        }}
      >
        <Box className="page-card-stack">
          <TrackerCommandPanel deviceId={id} initialSection="commands" />
        </Box>
      </Box>
    </PageLayout>
  );
};

export default CommandDevicePage;
