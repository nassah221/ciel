import { useMemo, useState } from 'react';
import { Box, Typography, useTheme } from '@mui/material';

import { distanceFromMeters, speedFromKnots } from '../util/converter';

const formatTimeShort = (msOrIso, timeZone = 'Asia/Karachi') => {
  try {
    return new Intl.DateTimeFormat('en-US', {
      timeZone,
      hour: 'numeric',
      minute: '2-digit',
      hour12: true,
    }).format(new Date(msOrIso));
  } catch {
    return '';
  }
};

const formatDriveDuration = (ms) => {
  const totalMin = Math.max(1, Math.round(ms / 60000));
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  if (h === 0) return `${m}m`;
  return m === 0 ? `${h}h` : `${h}h ${m}m`;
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
  loading = false,
  headlightOn = false,
  brakeOn = false,
}) => {
  const theme = useTheme();
  const darkMode = theme.palette.mode === 'dark';
  const tok = theme.tokens;
  const ease = tok.motion.easing;
  const fast = tok.motion.duration.fast;
  const [selectedIdx, setSelectedIdx] = useState(null);

  const { firstStartMs, lastEndMs, totalDriveMs, bars } = useMemo(() => {
    const now = Date.now();
    const sorted = segments
      .map((trip, idx) => {
        const sMs = new Date(trip.startTime).getTime();
        const eMs = Math.max(sMs + 60000, new Date(trip.endTime || now).getTime());
        if (!Number.isFinite(sMs) || !Number.isFinite(eMs)) return null;
        return { trip, idx, sMs, eMs };
      })
      .filter(Boolean)
      .sort((a, b) => a.sMs - b.sMs);

    const computed = sorted.map(({ trip, idx, sMs, eMs }) => {
      const durationMs = Math.max(60000, eMs - sMs);
      const km = distanceFromMeters(trip.distance || 0, distUnit);
      const topSpd =
        trip.maxSpeed > 0 ? Math.round(speedFromKnots(trip.maxSpeed, speedUnit)) : null;
      const weight = Math.max(0.5, km > 0 ? km : Math.max(1, durationMs / 60000) / 10);
      const label = `${formatTimeShort(sMs, userTimezone)}–${formatTimeShort(
        eMs,
        userTimezone,
      )} · ${km.toFixed(1)} ${distUnitStr}${topSpd ? ` · Top ${topSpd} ${speedUnitStr}` : ''}`;
      return { idx, sMs, eMs, durationMs, weight, label };
    });

    const firstStart = computed.length ? computed[0].sMs : now;
    const lastEnd = computed.length ? Math.max(...computed.map((b) => b.eMs)) : now;
    const driveTotal = computed.reduce((sum, b) => sum + b.durationMs, 0);
    return {
      firstStartMs: firstStart,
      lastEndMs: lastEnd,
      totalDriveMs: driveTotal,
      bars: computed,
    };
  }, [segments, userTimezone, distUnit, distUnitStr, speedUnit, speedUnitStr]);

  const hasBars = bars.length > 0;
  const activeBar = selectedIdx != null ? bars.find((b) => b.idx === selectedIdx) : null;
  const defaultSummary = hasBars
    ? `${bars.length} ${bars.length === 1 ? 'trip' : 'trips'} · ${Number(totalTodayKm || 0).toFixed(1)} ${distUnitStr}`
    : loading
      ? '—'
      : 'No trips today';
  const firstLabel = hasBars ? formatTimeShort(firstStartMs, userTimezone) : '';
  const lastLabel = hasBars ? formatTimeShort(lastEndMs, userTimezone) : '';

  return (
    <Box
      data-testid="activity-ribbon"
      className="no-drag"
      sx={
        bare
          ? {
              position: 'relative',
              mt: 0.25,
              mb: 0,
              pt: 0.75,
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
      {bare && (
        <Box
          aria-hidden="true"
          data-testid="today-divider-headlight-glint"
          sx={{
            position: 'absolute',
            top: '-0.5px',
            left: '4%',
            width: '58%',
            height: '1px',
            pointerEvents: 'none',
            background: darkMode
              ? 'linear-gradient(90deg, transparent 0%, rgba(147, 197, 253, 0.15) 26%, rgba(186, 220, 255, 0.28) 62%, rgba(147, 197, 253, 0.11) 84%, transparent 100%)'
              : 'linear-gradient(90deg, transparent 0%, rgba(59, 130, 246, 0.12) 26%, rgba(37, 99, 235, 0.24) 62%, rgba(96, 165, 250, 0.09) 84%, transparent 100%)',
            opacity: headlightOn ? 0.92 : 0,
            transition: `opacity ${headlightOn ? 340 : 180}ms ${ease}`,
          }}
        />
      )}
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
            flex: 1,
            fontSize: '0.67rem',
            fontWeight: activeBar ? 600 : 500,
            color: activeBar ? tok.accent.onGlassText : tok.text.onGlassSecondary,
            fontVariantNumeric: 'tabular-nums',
            whiteSpace: 'nowrap',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            minWidth: 0,
            textAlign: 'right',
            transition: `color ${fast}ms ${ease}, opacity ${fast}ms ${ease}`,
          }}
        >
          {activeBar ? activeBar.label : defaultSummary}
        </Typography>
      </Box>

      <Box
        sx={{
          position: 'relative',
          display: 'flex',
          alignItems: 'center',
          gap: '4px',
          height: 9,
          p: '2px',
          borderRadius: '999px',
          backgroundColor: tok.surface.glassWell,
          boxShadow: tok.shadow.glassWell,
          overflow: 'visible',
        }}
      >
        {/* Ray-traced specular catchlights on the recessed scrubber trough:
            far-left cap & top-left lip catch the diagonal headlamp cone; far-right tip catches brake ruby */}
        {bare && (
          <Box
            aria-hidden="true"
            data-testid="scrubber-lamp-glint"
            sx={{
              position: 'absolute',
              inset: 0,
              borderRadius: 'inherit',
              overflow: 'hidden',
              pointerEvents: 'none',
              zIndex: 2,
            }}
          >
            {/* Far-left headlamp rim + color-blended Sky Azure trough glow (zero maskImage, zero boxShadow, zero idle GPU layer) */}
            <Box
              sx={{
                position: 'absolute',
                top: 0,
                bottom: 0,
                left: 0,
                width: '44%',
                borderRadius: '999px 0 0 999px',
                opacity: headlightOn ? 0.92 : 0,
                transition: `opacity ${headlightOn ? 340 : 180}ms ${ease}`,
                backgroundImage: darkMode
                  ? 'linear-gradient(90deg, rgba(165, 212, 255, 0.36) 0%, rgba(165, 212, 255, 0.22) 28%, transparent 78%), radial-gradient(ellipse 84% 145% at 16% 35%, rgba(125, 188, 255, 0.24) 0%, rgba(96, 165, 250, 0.09) 54%, transparent 100%)'
                  : 'linear-gradient(90deg, rgba(37, 99, 235, 0.26) 0%, rgba(37, 99, 235, 0.14) 28%, transparent 78%), radial-gradient(ellipse 84% 145% at 16% 35%, rgba(37, 99, 235, 0.16) 0%, rgba(59, 130, 246, 0.05) 54%, transparent 100%)',
                backgroundSize: '100% 1px, 100% 100%',
                backgroundPosition: '0 0, 0 0',
                backgroundRepeat: 'no-repeat',
              }}
            />
            {/* Far-right brake tip: warm ruby specular highlight (zero maskImage, zero boxShadow, zero idle GPU layer) */}
            <Box
              sx={{
                position: 'absolute',
                top: 0,
                bottom: 0,
                right: 0,
                width: '24%',
                borderRadius: '0 999px 999px 0',
                opacity: brakeOn ? 0.92 : 0,
                transition: `opacity ${brakeOn ? 240 : 150}ms ${ease}`,
                backgroundImage: darkMode
                  ? 'linear-gradient(270deg, rgba(255, 118, 152, 0.34) 0%, rgba(255, 118, 152, 0.16) 36%, transparent 86%), radial-gradient(ellipse 96% 150% at 86% 42%, rgba(255, 88, 124, 0.34) 0%, rgba(214, 96, 178, 0.18) 54%, transparent 100%)'
                  : 'linear-gradient(270deg, rgba(220, 38, 88, 0.24) 0%, rgba(220, 38, 88, 0.12) 36%, transparent 86%), radial-gradient(ellipse 96% 150% at 86% 42%, rgba(225, 45, 92, 0.24) 0%, rgba(168, 85, 198, 0.10) 54%, transparent 100%)',
                backgroundSize: '100% 1px, 100% 100%',
                backgroundPosition: '0 0, 0 0',
                backgroundRepeat: 'no-repeat',
              }}
            />
          </Box>
        )}
        {bars.map((bar, i) => {
          const isSel = selectedIdx === bar.idx;
          const isLatest = i === bars.length - 1;
          const fillBg =
            isLatest || isSel ? tok.surface.momentumFillActive : tok.surface.momentumFill;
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
                position: 'relative',
                height: '100%',
                flex: `${bar.weight.toFixed(2)} 1 0px`,
                minWidth: bars.length <= 5 ? '28px' : '18px',
                border: 'none',
                padding: 0,
                margin: 0,
                borderRadius: '999px',
                background: fillBg,
                opacity: selectedIdx != null && !isSel ? 0.34 : isSel ? 1 : isLatest ? 0.94 : 0.68,
                transform: isSel ? 'scaleY(1.24)' : 'scaleY(1)',
                cursor: 'pointer',
                transition: `transform ${fast}ms ${ease}, opacity ${fast}ms ${ease}`,
                '&::after': {
                  content: '""',
                  position: 'absolute',
                  left: -2,
                  right: -2,
                  top: '50%',
                  transform: 'translateY(-50%)',
                  height: 44,
                },
                '&:active': {
                  transform: 'scaleY(1.28)',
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
          gap: '6px',
          mt: '5px',
          fontSize: '0.62rem',
          fontWeight: 500,
          color: tok.text.onGlassSecondary,
          opacity: 0.85,
          fontVariantNumeric: 'tabular-nums',
        }}
      >
        <span style={{ whiteSpace: 'nowrap' }}>
          {hasBars ? (bars.length === 1 ? firstLabel : `First ${firstLabel}`) : '\u00A0'}
        </span>
        <span style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
          {hasBars
            ? `${formatDriveDuration(totalDriveMs)} driving`
            : loading
              ? '\u00A0'
              : '0m driving'}
        </span>
        <span style={{ whiteSpace: 'nowrap' }}>
          {hasBars ? (bars.length === 1 ? lastLabel : `Last ${lastLabel}`) : '\u00A0'}
        </span>
      </Box>
    </Box>
  );
};

export default ActivityRibbon;
