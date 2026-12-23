/**
 * Apple Designing Fluid Interfaces physics utilities for web gesture surfaces.
 *
 * Provides momentum projection, asymptotic rubber-banding, an interruptible
 * damped-harmonic spring solver driven by requestAnimationFrame, and a WAAPI
 * compositor-thread spring driver for busy main-thread transitions.
 */

export const prefersReducedMotion = () =>
  typeof window !== 'undefined' &&
  typeof window.matchMedia === 'function' &&
  window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/**
 * Read the live computed translateX offset (in px) from an element's transform
 * matrix so mid-flight WAAPI animations can be interrupted with zero jump.
 */
export const readTranslateX = (element) => {
  if (!element || typeof getComputedStyle !== 'function') return 0;
  try {
    const transform = getComputedStyle(element).transform;
    if (!transform || transform === 'none') return 0;
    if (typeof DOMMatrixReadOnly !== 'undefined') {
      const matrix = new DOMMatrixReadOnly(transform);
      return Number.isFinite(matrix.m41) ? matrix.m41 : 0;
    }
    const matrix3dMatch = transform.match(/^matrix3d\(([^)]+)\)$/);
    if (matrix3dMatch) {
      const parts = matrix3dMatch[1].split(',').map((s) => Number.parseFloat(s.trim()));
      return Number.isFinite(parts[12]) ? parts[12] : 0;
    }
    const matrixMatch = transform.match(/^matrix\(([^)]+)\)$/);
    if (matrixMatch) {
      const parts = matrixMatch[1].split(',').map((s) => Number.parseFloat(s.trim()));
      return Number.isFinite(parts[4]) ? parts[4] : 0;
    }
    const translateMatch = transform.match(/translate(?:3d|X)\(\s*([-\d.]+)px/);
    if (translateMatch) {
      const val = Number.parseFloat(translateMatch[1]);
      return Number.isFinite(val) ? val : 0;
    }
  } catch {
    return 0;
  }
  return 0;
};

/**
 * Read the live computed vertical scale factor (`matrix.d`) from an element's
 * transform matrix so interrupted drag-releases interpolate scale smoothly.
 */
export const readScaleY = (element) => {
  if (!element || typeof getComputedStyle !== 'function') return 1;
  try {
    const transform = getComputedStyle(element).transform;
    if (!transform || transform === 'none') return 1;
    if (typeof DOMMatrixReadOnly !== 'undefined') {
      const matrix = new DOMMatrixReadOnly(transform);
      return Number.isFinite(matrix.d) && matrix.d > 0 ? matrix.d : 1;
    }
    const matrix3dMatch = transform.match(/^matrix3d\(([^)]+)\)$/);
    if (matrix3dMatch) {
      const parts = matrix3dMatch[1].split(',').map((s) => Number.parseFloat(s.trim()));
      return Number.isFinite(parts[5]) && parts[5] > 0 ? parts[5] : 1;
    }
    const matrixMatch = transform.match(/^matrix\(([^)]+)\)$/);
    if (matrixMatch) {
      const parts = matrixMatch[1].split(',').map((s) => Number.parseFloat(s.trim()));
      return Number.isFinite(parts[3]) && parts[3] > 0 ? parts[3] : 1;
    }
  } catch {
    return 1;
  }
  return 1;
};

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
  dampingRatio = 0.94,
  response = 0.22,
  precision = 0.5,
  velocityPrecision = 8,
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
    onUpdate?.(to, 0);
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

    onUpdate?.(x, v);

    if (Math.abs(x - to) < precision && Math.abs(v) < velocityPrecision) {
      onUpdate?.(to, 0);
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

/**
 * Pre-simulate a damped-harmonic spring curve into evenly spaced value samples
 * for off-main-thread WAAPI compositor keyframes.
 */
export const sampleSpringCurve = ({
  from,
  to,
  velocity = 0,
  dampingRatio = 0.88,
  response = 0.19,
  precision = 0.5,
  velocityPrecision = 8,
  maxDurationSec = 0.55,
  targetKeyframes = 28,
} = {}) => {
  if (
    !Number.isFinite(from) ||
    !Number.isFinite(to) ||
    response <= 0 ||
    (Math.abs(to - from) < precision && Math.abs(velocity) < velocityPrecision)
  ) {
    return { values: [to], totalMs: 0 };
  }

  const omega = (2 * Math.PI) / response;
  const stepSec = 1 / 120;
  const maxSteps = Math.round(maxDurationSec / stepSec);
  let x = from;
  let v = Number.isFinite(velocity) ? velocity : 0;
  const samples = [x];

  for (let s = 0; s < maxSteps; s += 1) {
    // 2 substeps per 1/120s step keep high-stiffness springs unconditionally stable.
    const h = stepSec / 2;
    for (let i = 0; i < 2; i += 1) {
      const displacement = x - to;
      const acceleration = -omega * omega * displacement - 2 * dampingRatio * omega * v;
      v += acceleration * h;
      x += v * h;
    }
    samples.push(x);
    if (Math.abs(x - to) < precision && Math.abs(v) < velocityPrecision) {
      break;
    }
  }

  const totalMs = Math.max(16, Math.round((samples.length - 1) * stepSec * 1000));
  const count = samples.length <= 2 ? 2 : Math.min(targetKeyframes, samples.length);
  const values = [];
  for (let k = 0; k < count; k += 1) {
    if (k === count - 1) {
      values.push(to);
    } else if (k === 0) {
      values.push(from);
    } else {
      const idx = Math.round((k / (count - 1)) * (samples.length - 1));
      values.push(samples[idx]);
    }
  }
  return { values, totalMs };
};

/**
 * Off-main-thread WAAPI spring driver.
 * Pre-simulates the exact damped-harmonic spring curve into ~28 evenly spaced
 * transform keyframes and runs on the compositor thread so transitions stay
 * 60/120fps even while React mounts heavy routes.
 */
export const animateSpringWAAPI = (
  element,
  {
    from,
    to,
    velocity = 0,
    dampingRatio = 0.88,
    response = 0.19,
    precision = 0.5,
    velocityPrecision = 8,
    buildTransform = (x) => `translate3d(${x}px, 0, 0)`,
    onComplete,
  } = {},
) => {
  if (
    prefersReducedMotion() ||
    !element ||
    typeof element.animate !== 'function' ||
    !Number.isFinite(from) ||
    !Number.isFinite(to) ||
    response <= 0 ||
    (Math.abs(to - from) < 0.25 && Math.abs(velocity) < 5)
  ) {
    if (element) {
      element.style.transform = buildTransform(to);
    }
    onComplete?.();
    return () => {};
  }

  const { values, totalMs } = sampleSpringCurve({
    from,
    to,
    velocity,
    dampingRatio,
    response,
    precision,
    velocityPrecision,
    maxDurationSec: 0.45,
    targetKeyframes: 28,
  });
  const keyframes = values.map((val) => ({ transform: buildTransform(val) }));

  const anim = element.animate(keyframes, {
    duration: totalMs,
    easing: 'linear',
    fill: 'forwards',
  });

  let cancelled = false;
  let finished = false;

  Promise.resolve(anim?.finished).then(
    () => {
      if (cancelled) return;
      finished = true;
      element.style.transform = buildTransform(to);
      try {
        anim.cancel();
      } catch {
        // Ignore if animation is already cancelled
      }
      onComplete?.();
    },
    () => {},
  );

  return () => {
    if (cancelled || finished) return;
    cancelled = true;
    try {
      const computed = getComputedStyle(element).transform;
      if (computed && computed !== 'none') {
        element.style.transform = computed;
      }
    } catch {
      // Ignore if element is detached
    }
    try {
      anim.cancel();
    } catch {
      // Ignore if animation is already cancelled
    }
  };
};
