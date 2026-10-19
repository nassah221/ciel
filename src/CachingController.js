import { useDispatch, useSelector } from 'react-redux';
import {
  geofencesActions,
  groupsActions,
  driversActions,
  maintenancesActions,
  calendarsActions,
} from './store';
import { useAsyncTask } from './reactHelper';
import fetchOrThrow from './common/util/fetchOrThrow';

const CachingController = () => {
  const authenticated = useSelector((state) => !!state.session.user);
  const dispatch = useDispatch();

  useAsyncTask(
    async ({ signal }) => {
      if (authenticated) {
        const response = await fetchOrThrow('/api/geofences', { signal });
        dispatch(geofencesActions.refresh(await response.json()));
      }
    },
    [authenticated, dispatch],
  );

  useAsyncTask(
    async ({ signal }) => {
      if (!authenticated) return;
      await new Promise((resolve) => {
        const timer = setTimeout(resolve, 3500);
        signal?.addEventListener('abort', () => clearTimeout(timer), { once: true });
      });
      if (signal?.aborted) return;
      const [groupsRes, driversRes, maintRes, calRes] = await Promise.all([
        fetch('/api/groups', { signal }).catch(() => null),
        fetch('/api/drivers', { signal }).catch(() => null),
        fetch('/api/maintenance', { signal }).catch(() => null),
        fetch('/api/calendars', { signal }).catch(() => null),
      ]);
      if (groupsRes?.ok) dispatch(groupsActions.refresh(await groupsRes.json()));
      if (driversRes?.ok) dispatch(driversActions.refresh(await driversRes.json()));
      if (maintRes?.ok) dispatch(maintenancesActions.refresh(await maintRes.json()));
      if (calRes?.ok) dispatch(calendarsActions.refresh(await calRes.json()));
    },
    [authenticated, dispatch],
  );
  return null;
};

export default CachingController;
