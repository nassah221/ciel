import { prefersReducedMotion } from './fluidPhysics';

const PATTERNS = {
  selection: 6,
  snap: 10,
  confirm: [10, 22, 14],
};

/**
 * Fires subtle causal haptic feedback synchronized with visual state snaps.
 * Silently no-ops when unsupported or when reduced motion is preferred.
 */
export const triggerHaptic = (kind = 'selection') => {
  if (prefersReducedMotion()) return;
  if (typeof navigator === 'undefined' || typeof navigator.vibrate !== 'function') return;
  const pattern = PATTERNS[kind] ?? PATTERNS.selection;
  try {
    navigator.vibrate(pattern);
  } catch {
    return;
  }
};
