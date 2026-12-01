import { useDispatch, useSelector } from 'react-redux';
import { useEffect, useState } from 'react';
import { Workbox } from 'workbox-window';
import { messagesActions } from './store';
import { useTranslation } from './common/components/LocalizationProvider';
import { registerToastAction } from './common/util/toastActions';

const UpdateController = () => {
  const dispatch = useDispatch();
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

  useEffect(() => {
    if (!waitingWorker) return;
    const actionId = registerToastAction(() => waitingWorker.messageSkipWaiting());
    dispatch(
      messagesActions.push({
        id: 'pwa-update',
        message: t('settingsUpdateAvailable'),
        severity: 'info',
        iconHint: 'update',
        duration: null,
        actionId,
        actionLabel: 'Reload',
      }),
    );
  }, [waitingWorker, dispatch, t]);

  return null;
};

export default UpdateController;
