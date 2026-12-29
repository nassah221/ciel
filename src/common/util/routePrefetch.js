export const loadGaragePage = () => import('../../other/GaragePage');
export const loadCombinedReportPage = () => import('../../reports/CombinedReportPage');
export const loadReplayPage = () => import('../../other/ReplayPage');
export const loadPositionPage = () => import('../../other/PositionPage');
export const loadPreferencesPage = () => import('../../settings/PreferencesPage');
export const loadCommandDevicePage = () => import('../../settings/CommandDevicePage');
export const loadNotificationsPage = () => import('../../settings/NotificationsPage');
export const loadDevicesPage = () => import('../../settings/DevicesPage');
export const loadDevicePage = () => import('../../settings/DevicePage');
export const loadUserPage = () => import('../../settings/UserPage');

let idlePrefetched = false;

export const prefetchPrimaryTabsOnIdle = () => {
  if (idlePrefetched || typeof window === 'undefined') return;
  idlePrefetched = true;
  const run = () => {
    loadGaragePage().catch(() => {});
    loadCombinedReportPage().catch(() => {});
  };
  if (typeof window.requestIdleCallback === 'function') {
    window.requestIdleCallback(run, { timeout: 4500 });
  } else {
    window.setTimeout(run, 3200);
  }
};
