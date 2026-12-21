import { useEffect } from 'react';

/**
 * Single authoritative stacking ladder for floating map chrome, sheets, HUDs, and navbar.
 * Note `Z_LAYER.sheet (8) < Z_LAYER.nav (10)` guarantees sheets slide and fade cleanly behind
 * the floating BottomMenu pill without ever painting over it.
 */
export const Z_LAYER = {
  sidebar: 3,
  edgeFade: 4,
  mapChrome: 5,
  header: 6,
  hud: 7,
  sheet: 8,
  nav: 10,
};

/**
 * Publish ViewportStage layout and stacking tokens onto `:root` so floating overlays and
 * static stylesheets share one source of truth.
 */
export const syncViewportStageTokens = (theme) => {
  if (typeof document === 'undefined' || !theme?.dimensions) return;
  const root = document.documentElement.style;
  root.setProperty('--ciel-nav-h', `${theme.dimensions.floatingNavHeight}px`);
  root.setProperty('--ciel-nav-bottom', theme.dimensions.floatingNavBottomCss);
  root.setProperty('--ciel-sheet-bottom', theme.dimensions.floatingSheetBottomCss);
  root.setProperty('--ciel-z-edge-fade', String(Z_LAYER.edgeFade));
  root.setProperty('--ciel-z-map-chrome', String(Z_LAYER.mapChrome));
  root.setProperty('--ciel-z-header', String(Z_LAYER.header));
  root.setProperty('--ciel-z-hud', String(Z_LAYER.hud));
  root.setProperty('--ciel-z-sheet', String(Z_LAYER.sheet));
  root.setProperty('--ciel-z-nav', String(Z_LAYER.nav));
};

let stageSheetTargetEl = null;

/**
 * Register the floating map-controls container so live sheet drag/spring scrubs can
 * update its `transform` directly without mutating inherited `:root` CSS variables
 * on every animation frame.
 */
export const registerStageSheetTarget = (el) => {
  stageSheetTargetEl = el || null;
  return () => {
    if (stageSheetTargetEl === el) {
      stageSheetTargetEl = null;
    }
  };
};

/**
 * Update the live mobile bottom sheet clearance on `:root` (`--ciel-sheet-offset`),
 * allowing MapLocationControls and other map chrome to track the sheet declaratively via CSS.
 * When `live` is true (per-frame drag/spring scrub) and a target element is registered,
 * writes `transform` directly to that leaf node to avoid full-document `:root` style recalcs.
 */
export const setStageSheetHeight = (
  heightPx,
  {
    animated = false,
    durationMs = 180,
    easing = 'cubic-bezier(0.22, 1, 0.36, 1)',
    live = false,
  } = {},
) => {
  if (typeof document === 'undefined') return;
  const offset = heightPx > 0 ? `${(heightPx + 10).toFixed(2)}px` : '0px';
  if (live && stageSheetTargetEl) {
    stageSheetTargetEl.style.transition = 'none';
    stageSheetTargetEl.style.transform =
      heightPx > 0 ? `translate3d(0, -${offset}, 0)` : 'translate3d(0, 0px, 0)';
    return;
  }
  const root = document.documentElement.style;
  const transition = animated ? `${durationMs}ms ${easing}` : '0ms linear';
  root.setProperty('--ciel-sheet-offset', offset);
  root.setProperty('--ciel-sheet-transition', transition);
  if (stageSheetTargetEl) {
    stageSheetTargetEl.style.transform = '';
    stageSheetTargetEl.style.transition = '';
  }
};

/**
 * Keep a dialog or bottom-sheet paper positioned inside the active `window.visualViewport`
 * safe zone via compositor `translate`, gliding smoothly above the mobile IME keyboard.
 */
export const useVisualViewportIme = (paperRef, { enabled = false, resetKey = null } = {}) => {
  useEffect(() => {
    const paperEl = paperRef.current;
    const resetStyles = () => {
      if (paperEl) {
        paperEl.style.translate = '0px 0px';
        paperEl.style.maxHeight = '';
      }
    };
    if (!enabled || typeof window === 'undefined' || !window.visualViewport) {
      resetStyles();
      return undefined;
    }
    const vv = window.visualViewport;
    let rafId = 0;

    const syncViewport = () => {
      rafId = 0;
      const paper = paperRef.current;
      if (!paper) return;
      const layoutH = window.innerHeight || 0;
      const vvH = vv.height || layoutH;
      const vvTop = vv.offsetTop || 0;
      const paperH = paper.offsetHeight || 320;
      const baseTop = paper.offsetTop;
      const baseBottom = baseTop + paperH;
      const availTop = vvTop + 12;
      const availBottom = vvTop + vvH - 12;

      let rawShift = 0;
      if (baseBottom > availBottom + 4) {
        rawShift = availBottom - baseBottom;
      } else if (baseTop < availTop - 4) {
        rawShift = availTop - baseTop;
      }
      const minShift = availTop - baseTop;
      const shiftY = rawShift === 0 ? 0 : Math.round(Math.max(minShift, rawShift));
      paper.style.translate = shiftY ? `0px ${shiftY}px` : '0px 0px';
      paper.style.maxHeight = vvH - 24 < paperH ? `${Math.max(240, Math.round(vvH - 24))}px` : '';
    };

    const scheduleSync = () => {
      if (rafId) return;
      rafId = requestAnimationFrame(syncViewport);
    };

    scheduleSync();
    vv.addEventListener('resize', scheduleSync);
    vv.addEventListener('scroll', scheduleSync);
    return () => {
      if (rafId) cancelAnimationFrame(rafId);
      vv.removeEventListener('resize', scheduleSync);
      vv.removeEventListener('scroll', scheduleSync);
    };
  }, [paperRef, enabled, resetKey]);
};
