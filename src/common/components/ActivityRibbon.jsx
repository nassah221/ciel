import { useMemo, useState } from 'react';
import { Box, Typography, useTheme } from '@mui/material';

import { distanceFromMeters, speedFromKnots } from '../util/converter';

const formatTimeShort = (msOrIso, timeZone = 'Asia/Karachi') => {
  try {
    return new Intl.DateTimeFormat('en-US', {
      timeZone,
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).format(new Date(msOrIso));
  } catch {
    return '';
  }
};

const getDayStartMs = (timeZone = 'Asia/Karachi') => {
  try {
    const now = new Date();
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
    }).formatToParts(now);
    const mapParts = Object.fromEntries(parts.map((p) => [p.type, p.value]));
    const h = Number(mapParts.hour || 0) % 24;
    const m = Number(mapParts.minute || 0);
    const s = Number(mapParts.second || 0);
    return now.getTime() - ((h * 60 + m) * 60 + s) * 1000 - now.getMilliseconds();
  } catch {
    const d = new Date();
    d.setHours(0, 0, 0, 0);
    return d.getTime();
  }
};

const ActivityRibbon = ({
  segments = [],
  totalTodayKm = 0,
  distUnit = 'km',
  distUnitStr = 'km',
  speedUnit = 'kmh',
  speedUnitStr = 'km/h',
  userTimezone = 'Asia/Karachi',
  bare = false,
}) => {
  const theme = useTheme();
  const tok = theme.tokens;
  const ease = tok.motion.easing;
  const fast = tok.motion.duration.fast;
  const [selectedIdx, setSelectedIdx] = useState(null);

  const { dayStartMs, nowMs, spanMs, bars } = useMemo(() => {
    const now = Date.now();
    const start = getDayStartMs(userTimezone);
    const span = Math.max(60 * 60 * 1000, now - start);
    const computed = segments
      .map((trip, idx) => {
        const sMs = new Date(trip.startTime).getTime();
        const eMs = Math.max(sMs + 60000, new Date(trip.endTime || now).getTime());
        if (!Number.isFinite(sMs) || !Number.isFinite(eMs) || eMs <= start) return null;
        const clampedStart = Math.max(start, sMs);
        const clampedEnd = Math.min(now, eMs);
        const leftPct = ((clampedStart - start) / span) * 100;
        const widthPct = Math.max(0.8, ((clampedEnd - clampedStart) / span) * 100);
        const km = distanceFromMeters(trip.distance || 0, distUnit);
        const topSpd =
          trip.maxSpeed > 0 ? Math.round(speedFromKnots(trip.maxSpeed, speedUnit)) : null;
        const label = `${formatTimeShort(clampedStart, userTimezone)}–${formatTimeShort(
          clampedEnd,
          userTimezone,
        )} · ${km.toFixed(1)} ${distUnitStr}${topSpd ? ` · Top ${topSpd} ${speedUnitStr}` : ''}`;
        return {
          idx,
          leftPct: Math.min(97, Math.max(0, leftPct)),
          widthPct: Math.min(100 - leftPct, widthPct),
          label,
        };
      })
      .filter(Boolean);
    return { dayStartMs: start, nowMs: now, spanMs: span, bars: computed };
  }, [segments, userTimezone, distUnit, distUnitStr, speedUnit, speedUnitStr]);

  if (bars.length === 0) return null;

  const activeBar = selectedIdx != null ? bars.find((b) => b.idx === selectedIdx) : null;
  const defaultSummary = `${bars.length} ${
    bars.length === 1 ? 'trip' : 'trips'
  } · ${Number(totalTodayKm || 0).toFixed(1)} ${distUnitStr}`;
  const midLabel = formatTimeShort(dayStartMs + spanMs / 2, userTimezone);
  const nowLabel = formatTimeShort(nowMs, userTimezone);

  return (
    <Box
      data-testid="activity-ribbon"
      className="no-drag"
      sx={
        bare
          ? {
              mt: 0.75,
              mb: 0,
              pt: 1,
              pb: 0.25,
              borderTop: `${tok.lineWidth} solid ${tok.surface.glassDivider}`,
            }
          : {
              mb: 1,
              px: 1.35,
              py: 0.9,
              borderRadius: '12px',
              backgroundColor: tok.surface.glassWell,
              boxShadow: tok.shadow.glassWell,
            }
      }
    >
      <Box
        sx={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 1,
          mb: '6px',
          minWidth: 0,
        }}
      >
        <Typography
          sx={{
            fontSize: '0.72rem',
            fontWeight: 700,
            color: tok.text.primary,
            whiteSpace: 'nowrap',
            flexShrink: 0,
          }}
        >
          Today
        </Typography>
        <Typography
          data-testid="activity-ribbon-readout"
          sx={{
            fontFamily: tok.font?.mono,
            fontSize: '0.67rem',
            fontWeight: activeBar ? 600 : 500,
            color: activeBar ? tok.accent.onGlassText : tok.text.onGlassSecondary,
            fontVariantNumeric: 'tabular-nums',
            whiteSpace: 'nowrap',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            minWidth: 0,
            textAlign: 'right',
          }}
        >
          {activeBar ? activeBar.label : defaultSummary}
        </Typography>
      </Box>

      <Box
        sx={{
          position: 'relative',
          height: 7,
          borderRadius: '999px',
          backgroundColor: tok.surface.well,
          boxShadow: tok.shadow.glassWell,
          overflow: 'visible',
        }}
      >
        {bars.map((bar, i) => {
          const isSel = selectedIdx === bar.idx;
          const baseColor = i % 2 === 0 ? tok.accent.solid : tok.emerald.solid;
          return (
            <Box
              key={bar.idx}
              component="button"
              type="button"
              className="no-drag"
              data-testid="activity-ribbon-seg"
              aria-label={bar.label}
              aria-pressed={isSel}
              onClick={(e) => {
                e.stopPropagation();
                setSelectedIdx((prev) => (prev === bar.idx ? null : bar.idx));
              }}
              sx={{
                position: 'absolute',
                top: 0,
                bottom: 0,
                left: `${bar.leftPct.toFixed(2)}%`,
                width: `max(7px, ${bar.widthPct.toFixed(2)}%)`,
                minWidth: 0,
                border: 'none',
                padding: 0,
                margin: 0,
                borderRadius: '999px',
                backgroundColor: baseColor,
                opacity: selectedIdx != null && !isSel ? 0.55 : 1,
                transform: isSel ? 'scaleY(1.3)' : 'scaleY(1)',
                cursor: 'pointer',
                transition: `transform ${fast}ms ${ease}, opacity ${fast}ms ${ease}`,
                '&::after': {
                  content: '""',
                  position: 'absolute',
                  left: -4,
                  right: -4,
                  top: '50%',
                  transform: 'translateY(-50%)',
                  height: 44,
                },
                '&:active': {
                  transform: 'scaleY(1.35)',
                },
              }}
            />
          );
        })}
      </Box>

      <Box
        sx={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          mt: '4px',
          fontFamily: tok.font?.mono,
          fontSize: '0.62rem',
          fontWeight: 500,
          color: tok.text.onGlassSecondary,
          opacity: 0.85,
          fontVariantNumeric: 'tabular-nums',
        }}
      >
        <span>00:00</span>
        <span>{midLabel}</span>
        <span>{nowLabel || 'Now'}</span>
      </Box>
    </Box>
  );
};

export default ActivityRibbon;
