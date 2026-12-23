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
let lastSheetHeightPx = 0;
let sheetCameraSyncFn = null;
let sheetInteracting = false;
const sheetInteractingListeners = new Set();

/**
 * Broadcast active StatusCard drag/spring state so map backdrop animations (CSS radar
 * pulse rings, live marker rAF interpolation) pause cleanly while glass is in motion.
 */
export const setSheetInteracting = (active) => {
  const next = Boolean(active);
  if (sheetInteracting === next) return;
  sheetInteracting = next;
  for (const fn of sheetInteractingListeners) {
    fn(next);
  }
};

export const isSheetInteracting = () => sheetInteracting;

export const subscribeSheetInteracting = (fn) => {
  if (typeof fn !== 'function') return () => {};
  sheetInteractingListeners.add(fn);
  return () => {
    sheetInteractingListeners.delete(fn);
  };
};

/**
 * Register an imperative map camera sync callback so sheet expand/collapse can start
 * a spring-matched camera glide on Frame 0 without waiting for a synchronous Redux render.
 */
export const registerSheetCameraSync = (fn) => {
  sheetCameraSyncFn = typeof fn === 'function' ? fn : null;
  return () => {
    if (sheetCameraSyncFn === fn) {
      sheetCameraSyncFn = null;
    }
  };
};

/**
 * Notify the registered map camera controller of a sheet detent transition immediately.
 */
export const notifySheetDetentChange = (isCollapsed) => {
  sheetCameraSyncFn?.(Boolean(isCollapsed));
};

/**
 * Return the registered floating map-controls container so off-main-thread WAAPI
 * sheet morphs can animate it in lockstep on the compositor.
 */
export const getStageSheetTarget = () => stageSheetTargetEl;

/**
 * Compute the `translate3d` value for a given bottom sheet height.
 */
export const buildStageSheetTransform = (heightPx) =>
  heightPx > 0 ? `translate3d(0, -${(heightPx + 10).toFixed(2)}px, 0)` : 'translate3d(0, 0px, 0)';

/**
 * Register the floating map-controls container so sheet drag, spring, and settle
 * updates write `transform` directly to this leaf node without mutating inherited
 * `:root` CSS variables (which would otherwise force a full-document style recalc).
 */
export const registerStageSheetTarget = (el) => {
  stageSheetTargetEl = el || null;
  if (stageSheetTargetEl) {
    stageSheetTargetEl.style.transition = 'none';
    stageSheetTargetEl.style.transform = buildStageSheetTransform(lastSheetHeightPx);
  }
  return () => {
    if (stageSheetTargetEl === el) {
      stageSheetTargetEl = null;
    }
  };
};

/**
 * Update the live mobile bottom sheet clearance.
 * Writes `transform` directly to the registered `MapLocationControls` leaf node whenever
 * present so collapse/expand settles never trigger a `:root` CSS variable style recalc.
 * Falls back to `:root` (`--ciel-sheet-offset`) only when no target element is mounted.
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
  const safeHeight = Number.isFinite(heightPx) && heightPx > 0 ? heightPx : 0;
  lastSheetHeightPx = safeHeight;
  if (stageSheetTargetEl) {
    stageSheetTargetEl.style.transition =
      !live && animated ? `transform ${durationMs}ms ${easing}` : 'none';
    stageSheetTargetEl.style.transform = buildStageSheetTransform(safeHeight);
    return;
  }
  const offset = safeHeight > 0 ? `${(safeHeight + 10).toFixed(2)}px` : '0px';
  const root = document.documentElement.style;
  const transition = animated ? `${durationMs}ms ${easing}` : '0ms linear';
  root.setProperty('--ciel-sheet-offset', offset);
  root.setProperty('--ciel-sheet-transition', transition);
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
