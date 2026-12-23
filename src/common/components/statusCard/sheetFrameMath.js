import { rubberband } from '../../util/fluidPhysics.js';

/** Hermite smoothstep for seamless optical crossfade bands. */
export const smoothstep = (edge0, edge1, x) => {
  if (edge1 === edge0) return x >= edge1 ? 1 : 0;
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
};

/**
 * Pure single-scalar frame layout & crossfade calculation for DetentSheetShell.
 *
 * Every visual state (dismiss tug, collapsed peek, morphing, expanded, expandedFull,
 * and upward elastic float) is a continuous deterministic function of one scalar `rawH`
 * (in CSS px), eliminating dual morph/extra state machines, crossfade blank voids,
 * clip-path/backdrop-filter conflicts, and settle mode-switches.
 */
export const computeSheetFrame = (
  rawH,
  { peekH = 76, expH = 340, extraFullH = 0, hasExtraMetrics = false, dismissDrag = false } = {},
) => {
  const safePeek = Math.max(48, Number.isFinite(peekH) ? peekH : 76);
  const safeExp = Math.max(safePeek + 20, Number.isFinite(expH) ? expH : 340);
  const safeExtraFull =
    hasExtraMetrics && Number.isFinite(extraFullH) && extraFullH > 0 ? extraFullH : 0;
  const maxH = safeExp + safeExtraFull;
  const travel = Math.max(1, safeExp - safePeek);
  const h = Number.isFinite(rawH) ? rawH : safeExp;

  let visH;
  let extraH;
  let sheetY;
  let fadeOp;
  let p;
  let clearance;

  if (h < safePeek) {
    const downRaw = safePeek - h;
    sheetY = dismissDrag ? downRaw : rubberband(downRaw, 140, 0.45);
    fadeOp = dismissDrag ? Math.max(0.18, 1 - Math.max(0, sheetY - 8) / 96) : 1;
    visH = safePeek;
    extraH = 0;
    p = 0;
    clearance = Math.max(0, safePeek - sheetY);
  } else if (h <= safeExp) {
    sheetY = 0;
    fadeOp = 1;
    visH = h;
    extraH = 0;
    p = (h - safePeek) / travel;
    clearance = h;
  } else if (h <= maxH) {
    sheetY = 0;
    fadeOp = 1;
    visH = h;
    extraH = h - safeExp;
    p = 1;
    clearance = h;
  } else {
    const overPx = rubberband(h - maxH, 140, 0.38);
    sheetY = -overPx;
    fadeOp = 1;
    visH = maxH;
    extraH = safeExtraFull;
    p = 1;
    clearance = maxH + overPx;
  }

  // Optically balanced constant-presence crossfade around p ≈ 0.30 (~160px visible height)
  // so peek + expanded luminance never dips into a blank glass void.
  const peekOp = 1 - smoothstep(0.08, 0.44, p);
  const expOp = smoothstep(0.16, 0.58, p);
  const fogOp = smoothstep(0.24, 0.84, p);
  const extraOp = safeExtraFull > 0 ? Math.min(1, extraH / Math.max(1, safeExtraFull * 0.65)) : 0;

  return {
    visH,
    extraH,
    sheetY,
    fadeOp,
    p,
    clearance,
    peekOp,
    expOp,
    fogOp,
    extraOp,
  };
};
