/**
 * Apple Designing Fluid Interfaces physics utilities for web gesture surfaces.
 *
 * Provides momentum projection, asymptotic rubber-banding, and an interruptible
 * damped-harmonic spring solver driven by requestAnimationFrame so gestures hand
 * off live pointer velocity seamlessly with zero jump.
 */

export const prefersReducedMotion = () =>
  typeof window !== 'undefined' &&
  typeof window.matchMedia === 'function' &&
  window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/**
 * Exponential-decay momentum projection (Apple WWDC Designing Fluid Interfaces).
 * Projects resting offset from release velocity in px/s.
 */
export const project = (velocityPxPerSec, decelerationRate = 0.998) => {
  if (!Number.isFinite(velocityPxPerSec) || decelerationRate <= 0 || decelerationRate >= 1) {
    return 0;
  }
  return ((velocityPxPerSec / 1000) * decelerationRate) / (1 - decelerationRate);
};

/**
 * Progressive boundary resistance (Apple rubber-band formula).
 */
export const rubberband = (overshoot, dimension = 240, constant = 0.55) => {
  if (!overshoot || !Number.isFinite(overshoot) || dimension <= 0) return 0;
  return (overshoot * dimension * constant) / (dimension + constant * Math.abs(overshoot));
};

/**
 * Interruptible spring solver (dampingRatio + response in seconds).
 * Returns a cancel function; settles immediately under prefers-reduced-motion.
 */
export const animateSpring = ({
  from,
  to,
  velocity = 0,
  dampingRatio = 1.0,
  response = 0.34,
  precision = 0.35,
  velocityPrecision = 4,
  onUpdate,
  onComplete,
}) => {
  if (
    prefersReducedMotion() ||
    typeof requestAnimationFrame === 'undefined' ||
    !Number.isFinite(from) ||
    !Number.isFinite(to) ||
    response <= 0
  ) {
    onUpdate?.(to);
    onComplete?.();
    return () => {};
  }

  const omega = (2 * Math.PI) / response;
  let x = from;
  let v = Number.isFinite(velocity) ? velocity : 0;
  let lastT = performance.now();
  let rafId = 0;
  let cancelled = false;

  const step = (now) => {
    if (cancelled) return;
    const dt = Math.min(0.032, Math.max(0.001, (now - lastT) / 1000));
    lastT = now;

    // 2 substeps per frame keep high-stiffness springs unconditionally stable.
    const h = dt / 2;
    for (let i = 0; i < 2; i += 1) {
      const displacement = x - to;
      const acceleration = -omega * omega * displacement - 2 * dampingRatio * omega * v;
      v += acceleration * h;
      x += v * h;
    }

    onUpdate?.(x);

    if (Math.abs(x - to) < precision && Math.abs(v) < velocityPrecision) {
      onUpdate?.(to);
      onComplete?.();
      return;
    }

    rafId = requestAnimationFrame(step);
  };

  rafId = requestAnimationFrame(step);

  return () => {
    cancelled = true;
    if (rafId && typeof cancelAnimationFrame !== 'undefined') {
      cancelAnimationFrame(rafId);
    }
  };
};
