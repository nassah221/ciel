import NumberFlow from '@number-flow/react';

const TRANSFORM_TIMING = {
  duration: 320,
  easing: 'cubic-bezier(0.23, 1, 0.32, 1)',
};

const SPIN_TIMING = {
  duration: 320,
  easing: 'cubic-bezier(0.23, 1, 0.32, 1)',
};

const OPACITY_TIMING = {
  duration: 180,
  easing: 'ease-out',
};

/**
 * Animated telemetry numeral powered by NumberFlow.
 * Keeps tabular-nums alignment, respects prefers-reduced-motion automatically,
 * and leaves unit spans outside the component to preserve Law 8 spacing.
 */
const TelemetryNumber = ({
  value,
  format,
  prefix,
  suffix,
  animated = true,
  fallback = '—',
  className,
  style,
}) => {
  const numeric = value == null ? NaN : Number(value);
  if (!Number.isFinite(numeric)) {
    return fallback;
  }

  return (
    <NumberFlow
      value={numeric}
      format={format}
      prefix={prefix}
      suffix={suffix}
      animated={animated}
      respectMotionPreference
      transformTiming={TRANSFORM_TIMING}
      spinTiming={SPIN_TIMING}
      opacityTiming={OPACITY_TIMING}
      className={className}
      style={{ fontVariantNumeric: 'tabular-nums', ...style }}
    />
  );
};

export default TelemetryNumber;
