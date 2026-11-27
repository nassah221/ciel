export default {
  sidebarWidth: '28%',
  sidebarWidthTablet: '52px',
  drawerWidthDesktop: '360px',
  drawerWidthTablet: '320px',
  drawerHeightPhone: '250px',
  filterFormWidth: '160px',
  eventsDrawerWidth: '320px',
  bottomBarHeight: 64,
  floatingNavHeight: 58,
  floatingNavMarginBottom: 14,
  floatingNavSheetGap: 10,
  floatingNavClearance: 72,
  floatingSheetBottom: 82,
  mobileFloatingMaxWidth: 420,
  desktopFloatingNavHeight: 52,
  desktopFloatingNavWidth: 300,
  popupMapOffset: 300,
  popupMaxWidth: 288,
  popupImageHeight: 144,
  cardContentMaxHeight: '40vh',
  qrCodeSize: 192,

  /**
   * Map control geometry (Law 1 ladder + §2.1 touch targets).
   *
   * `public/styles.css` hardcodes the same numbers because a static
   * stylesheet cannot read the JS theme — keep the two in sync.
   *
   * - `mapControlSize` — 44×44 touch target for every MapLibre control.
   * - `mapControlRadius` — the 12px control-shell tier.
   * - `mapControlPillRadius` — the 999px standalone-pill tier (attribution
   *   and scale pills).
   */
  mapControlSize: '44px',
  mapControlRadius: '12px',
  mapControlPillRadius: '999px',
};
