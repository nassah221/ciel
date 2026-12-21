const FLOATING_NAV_HEIGHT = 58;
const FLOATING_NAV_MARGIN_BOTTOM = 8;
const FLOATING_NAV_SHEET_GAP = 10;
const FLOATING_NAV_BOTTOM_CSS = 'max(8px, calc(env(safe-area-inset-bottom, 0px) - 12px))';

export default {
  sidebarWidth: '28%',
  sidebarWidthTablet: '52px',
  drawerWidthDesktop: '360px',
  drawerWidthTablet: '320px',
  drawerHeightPhone: '250px',
  filterFormWidth: '160px',
  eventsDrawerWidth: '320px',
  bottomBarHeight: 64,
  floatingNavHeight: FLOATING_NAV_HEIGHT,
  floatingNavMarginBottom: FLOATING_NAV_MARGIN_BOTTOM,
  floatingNavSheetGap: FLOATING_NAV_SHEET_GAP,
  floatingNavClearance: FLOATING_NAV_HEIGHT + FLOATING_NAV_MARGIN_BOTTOM,
  floatingSheetBottom: FLOATING_NAV_HEIGHT + FLOATING_NAV_MARGIN_BOTTOM + FLOATING_NAV_SHEET_GAP,
  floatingNavBottomCss: FLOATING_NAV_BOTTOM_CSS,
  floatingSheetBottomCss: `calc(${FLOATING_NAV_HEIGHT + FLOATING_NAV_SHEET_GAP}px + ${FLOATING_NAV_BOTTOM_CSS})`,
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
   * Published onto `:root` via `syncThemeCssVars` (`--ciel-ctrl-size`,
   * `--ciel-ctrl-radius`, `--ciel-ctrl-pill-radius`) so `public/styles.css`
   * inherits these values dynamically instead of hardcoding driftable copies.
   *
   * - `mapControlSize` — 44×44 touch target for every MapLibre control.
   * - `mapControlRadius` — the 12px control-shell tier.
   * - `mapControlPillRadius` — the 999px standalone-pill tier (attribution
   *   and scale pills).
   */
  mapControlSize: '44px',
  mapControlRadius: '999px',
  mapControlPillRadius: '999px',
};
