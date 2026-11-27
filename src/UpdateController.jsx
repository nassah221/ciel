import { Box, Snackbar, IconButton, Typography, useTheme } from '@mui/material';
import RefreshRounded from '@mui/icons-material/RefreshRounded';
import SystemUpdateAltRounded from '@mui/icons-material/SystemUpdateAltRounded';
import { useSelector } from 'react-redux';
import { useEffect, useState } from 'react';
import { Workbox } from 'workbox-window';
import { useTranslation } from './common/components/LocalizationProvider';

const UpdateController = () => {
  const theme = useTheme();
  const tok = theme.tokens;
  const t = useTranslation();

  const updateInterval = useSelector(
    (state) => state.session.server.attributes.serviceWorkerUpdateInterval || 3600000,
  );

  const [waitingWorker, setWaitingWorker] = useState(null);

  useEffect(() => {
    if (!import.meta.env.PROD || !('serviceWorker' in navigator)) {
      return undefined;
    }

    const url = new URL('sw.js', document.baseURI).href;
    const workbox = new Workbox(url, { scope: document.baseURI });
    const onWaiting = () => setWaitingWorker(workbox);
    const onControlling = (event) => {
      if (event.isUpdate) window.location.reload();
    };
    workbox.addEventListener('waiting', onWaiting);
    workbox.addEventListener('controlling', onControlling);

    let interval;
    let disposed = false;
    workbox
      .register({ immediate: true })
      .then((registration) => {
        if (!disposed && registration) {
          interval = setInterval(async () => {
            if (!registration.installing && navigator.onLine) {
              const response = await fetch(url, { cache: 'no-store' });
              if (response.ok) {
                await registration.update();
              }
            }
          }, updateInterval);
        }
      })
      .catch(console.error);

    return () => {
      disposed = true;
      clearInterval(interval);
      workbox.removeEventListener('waiting', onWaiting);
      workbox.removeEventListener('controlling', onControlling);
    };
  }, [updateInterval]);

  return (
    <Snackbar
      open={Boolean(waitingWorker)}
      anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }}
    >
      <Box
        sx={{
          borderRadius: '12px',
          backgroundColor: tok.surface.sheetGlass,
          backdropFilter: tok.glass.sheetFilter,
          WebkitBackdropFilter: tok.glass.sheetFilter,
          border: 'none',
          boxShadow: tok.shadow.glassSheet,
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
          onClick={() => waitingWorker?.messageSkipWaiting()}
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
