import { useId, useMemo, useRef } from 'react';
import { Box, Typography, useTheme } from '@mui/material';

import { speedFromKnots } from '../common/util/converter';

const SVG_HEIGHT = 34;
const MAX_SAMPLES = 110;

const buildSmoothSvgPaths = (pts) => {
  if (pts.length === 0) return { line: '', area: '' };
  if (pts.length === 1) {
    const line = `M ${pts[0].x.toFixed(2)} ${pts[0].y.toFixed(2)} L 100 ${pts[0].y.toFixed(2)}`;
    return {
      line,
      area: `${line} L 100 ${SVG_HEIGHT} L 0 ${SVG_HEIGHT} Z`,
    };
  }

  let line = `M ${pts[0].x.toFixed(2)} ${pts[0].y.toFixed(2)}`;
  for (let i = 1; i < pts.length; i += 1) {
    const prev = pts[i - 1];
    const curr = pts[i];
    const midX = ((prev.x + curr.x) / 2).toFixed(2);
    const midY = ((prev.y + curr.y) / 2).toFixed(2);
    line += ` Q ${prev.x.toFixed(2)} ${prev.y.toFixed(2)} ${midX} ${midY}`;
  }
  const last = pts[pts.length - 1];
  line += ` L ${last.x.toFixed(2)} ${last.y.toFixed(2)}`;
  const area = `${line} L ${last.x.toFixed(2)} ${SVG_HEIGHT} L ${pts[0].x.toFixed(2)} ${SVG_HEIGHT} Z`;
  return { line, area };
};

const ReplaySpeedProfile = ({
  positions = [],
  parkedChapters = [],
  index = 0,
  onScrubStart,
  onScrubChange,
  onScrubEnd,
  speedUnit,
  speedUnitStr = 'km/h',
}) => {
  const theme = useTheme();
  const tok = theme.tokens;
  const gradId = useId();
  const trackRef = useRef(null);
  const draggingRef = useRef(false);

  const maxIndex = Math.max(positions.length - 1, 1);

  const { samples, maxScale, peakSpeed, linePath, areaPath } = useMemo(() => {
    if (positions.length < 2) {
      return { samples: [], maxScale: 1, peakSpeed: 0, linePath: '', areaPath: '' };
    }

    const speeds = positions.map((p) => Math.max(0, speedFromKnots(p.speed || 0, speedUnit)));
    const peak = speeds.reduce((acc, s) => (s > acc ? s : acc), 0);
    const scale = Math.max(20, peak * 1.12);

    const count = Math.min(MAX_SAMPLES, positions.length);
    const pts = [];
    for (let i = 0; i < count; i += 1) {
      const centerIdx = Math.round((i / Math.max(count - 1, 1)) * maxIndex);
      const prevMid = i === 0 ? 0 : Math.floor(((i - 0.5) / Math.max(count - 1, 1)) * maxIndex);
      const nextMid =
        i === count - 1 ? maxIndex : Math.ceil(((i + 0.5) / Math.max(count - 1, 1)) * maxIndex);
      let bucketMax = 0;
      for (let j = prevMid; j <= nextMid; j += 1) {
        if (speeds[j] > bucketMax) bucketMax = speeds[j];
      }
      const x = (centerIdx / maxIndex) * 100;
      const y = SVG_HEIGHT - 2 - (bucketMax / scale) * (SVG_HEIGHT - 6);
      pts.push({ x, y: Math.max(3, Math.min(SVG_HEIGHT - 2, y)) });
    }

    const { line, area } = buildSmoothSvgPaths(pts);
    return {
      samples: speeds,
      maxScale: scale,
      peakSpeed: Math.round(peak),
      linePath: line,
      areaPath: area,
    };
  }, [positions, maxIndex, speedUnit]);

  if (positions.length < 3) return null;

  const clampedIdx = Math.min(Math.max(index, 0), maxIndex);
  const cursorPct = (clampedIdx / maxIndex) * 100;
  const currentSpd = samples[clampedIdx] || 0;
  const cursorY = Math.max(
    3,
    Math.min(SVG_HEIGHT - 2, SVG_HEIGHT - 2 - (currentSpd / maxScale) * (SVG_HEIGHT - 6)),
  );
  const cursorTopPct = (cursorY / SVG_HEIGHT) * 100;

  const idxFromClientX = (clientX) => {
    const rect = trackRef.current?.getBoundingClientRect();
    if (!rect || rect.width <= 0) return clampedIdx;
    const ratio = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
    return Math.round(ratio * maxIndex);
  };

  const handlePointerDown = (e) => {
    if (e.button && e.button !== 0) return;
    draggingRef.current = true;
    e.currentTarget.setPointerCapture?.(e.pointerId);
    onScrubStart?.();
    onScrubChange?.(idxFromClientX(e.clientX));
  };

  const handlePointerMove = (e) => {
    if (!draggingRef.current) return;
    onScrubChange?.(idxFromClientX(e.clientX));
  };

  const handlePointerUp = () => {
    if (!draggingRef.current) return;
    draggingRef.current = false;
    onScrubEnd?.();
  };

  return (
    <Box
      data-testid="replay-speed-profile"
      sx={{
        mx: '4px',
        mb: 0.25,
        display: 'flex',
        flexDirection: 'column',
        gap: '3px',
      }}
    >
      <Box
        sx={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          px: 0.25,
        }}
      >
        <Typography
          sx={{
            fontSize: '0.66rem',
            fontWeight: 700,
            color: tok.text.secondary,
            letterSpacing: '0.01em',
          }}
        >
          Speed Profile
        </Typography>
        <Typography
          sx={{
            fontFamily: tok.font?.mono,
            fontSize: '0.66rem',
            fontWeight: 600,
            color: tok.text.secondary,
            fontVariantNumeric: 'tabular-nums',
          }}
        >
          {`Peak ${peakSpeed} ${speedUnitStr}`}
        </Typography>
      </Box>

      <Box
        ref={trackRef}
        role="slider"
        aria-label="Replay speed profile scrubber"
        aria-valuemin={0}
        aria-valuemax={maxIndex}
        aria-valuenow={clampedIdx}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        sx={{
          position: 'relative',
          height: SVG_HEIGHT,
          width: '100%',
          borderRadius: '8px',
          backgroundColor: tok.surface.well,
          overflow: 'hidden',
          cursor: 'ew-resize',
          touchAction: 'none',
          userSelect: 'none',
        }}
      >
        <svg
          width="100%"
          height={SVG_HEIGHT}
          viewBox={`0 0 100 ${SVG_HEIGHT}`}
          preserveAspectRatio="none"
          style={{ display: 'block', width: '100%', height: '100%', pointerEvents: 'none' }}
        >
          <defs>
            <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={tok.accent.solid} stopOpacity={0.3} />
              <stop offset="100%" stopColor={tok.accent.solid} stopOpacity={0.02} />
            </linearGradient>
          </defs>

          {parkedChapters.map((ch) => {
            const x = (ch.startIdx / maxIndex) * 100;
            const w = Math.max(0.5, ((ch.endIdx - ch.startIdx) / maxIndex) * 100);
            return (
              <rect
                key={`park-${ch.startIdx}`}
                x={x}
                y={0}
                width={w}
                height={SVG_HEIGHT}
                fill={tok.amber.fill}
                opacity={0.14}
              />
            );
          })}

          {areaPath && <path d={areaPath} fill={`url(#${gradId})`} />}
          {linePath && (
            <path
              d={linePath}
              fill="none"
              stroke={tok.accent.solid}
              strokeWidth={1.75}
              strokeLinecap="round"
              strokeLinejoin="round"
              vectorEffect="non-scaling-stroke"
            />
          )}
        </svg>

        <Box
          sx={{
            position: 'absolute',
            top: 0,
            bottom: 0,
            left: `${cursorPct}%`,
            width: '1.5px',
            transform: 'translateX(-50%)',
            backgroundColor: tok.accent.solid,
            opacity: 0.45,
            pointerEvents: 'none',
          }}
        />
        <Box
          sx={{
            position: 'absolute',
            left: `${cursorPct}%`,
            top: `${cursorTopPct}%`,
            width: 8,
            height: 8,
            borderRadius: '50%',
            backgroundColor: tok.accent.solid,
            border: `1.5px solid ${tok.surface.deck}`,
            transform: 'translate(-50%, -50%)',
            pointerEvents: 'none',
            boxShadow: tok.shadow.control,
          }}
        />
      </Box>
    </Box>
  );
};

export default ReplaySpeedProfile;
