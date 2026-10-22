import { Box, Snackbar, IconButton, Typography, useTheme } from '@mui/material';
import RefreshRounded from '@mui/icons-material/RefreshRounded';
import SystemUpdateAltRounded from '@mui/icons-material/SystemUpdateAltRounded';
import { useSelector } from 'react-redux';
import { useRegisterSW } from 'virtual:pwa-register/react';
import { useTranslation } from './common/components/LocalizationProvider';

// Based on https://vite-pwa-org.netlify.app/frameworks/react.html
const UpdateController = () => {
  const theme = useTheme();
  const tok = theme.tokens;
  const t = useTranslation();

  const swUpdateInterval = useSelector(
    (state) => state.session.server.attributes.serviceWorkerUpdateInterval || 3600000,
  );

  const {
    needRefresh: [needRefresh],
    updateServiceWorker,
  } = useRegisterSW({
    onRegisteredSW(swUrl, swRegistration) {
      if (!swRegistration) {
        return;
      }

      swRegistration.update();

      if (swUpdateInterval > 0) {
        setInterval(async () => {
          if (!(!swRegistration.installing && navigator)) {
            return;
          }

          if ('connection' in navigator && !navigator.onLine) {
            return;
          }

          const newSW = await fetch(swUrl, {
            cache: 'no-store',
            headers: {
              cache: 'no-store',
              'cache-control': 'no-cache',
            },
          });

          if (newSW?.status === 200) {
            await swRegistration.update();
          }
        }, swUpdateInterval);
      }
    },
  });

  return (
    <Snackbar open={needRefresh} anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }}>
      <Box
        sx={{
          borderRadius: '12px',
          backgroundColor: tok.surface.deck,
          border: `1px solid ${tok.accent.border}`,
          boxShadow: tok.elevation.card,
          p: '6px 10px 6px 6px',
          display: 'flex',
          alignItems: 'center',
          gap: 1.25,
          minWidth: 260,
          maxWidth: 420,
        }}
      >
        <Box
          sx={{
            width: 32,
            height: 32,
            borderRadius: '8px',
            backgroundColor: tok.accent.soft,
            color: tok.accent.text,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            flexShrink: 0,
          }}
        >
          <SystemUpdateAltRounded sx={{ fontSize: 18 }} />
        </Box>
        <Typography sx={{ fontSize: '0.78rem', fontWeight: 700, flex: 1, minWidth: 0 }}>
          {t('settingsUpdateAvailable')}
        </Typography>
        <IconButton
          size="small"
          aria-label={t('settingsUpdateAvailable')}
          onClick={() => updateServiceWorker(true)}
          sx={{
            width: 28,
            height: 28,
            borderRadius: '8px',
            backgroundColor: tok.accent.soft,
            color: tok.accent.text,
          }}
        >
          <RefreshRounded sx={{ fontSize: 16 }} />
        </IconButton>
      </Box>
    </Snackbar>
  );
};

export default UpdateController;
