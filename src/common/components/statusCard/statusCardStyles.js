import dayjs from 'dayjs';
import { makeStyles } from 'tss-react/mui';
import { Z_LAYER } from '../../util/viewportStage';
import { glassSurfaceSx } from '../GlassSurface';

/** Milliseconds elapsed since an ISO timestamp (Infinity when missing). */
export const msSince = (time) => (time ? Date.now() - new Date(time).getTime() : Infinity);

export { smoothstep } from './sheetFrameMath';

export const formatDurationShort = (sinceTime) => {
  if (!sinceTime) return '';
  const totalSec = Math.max(0, Math.floor((Date.now() - new Date(sinceTime).getTime()) / 1000));
  if (totalSec < 60) return '<1m';
  const totalMin = Math.floor(totalSec / 60);
  if (totalMin < 60) return `${totalMin}m`;
  const totalHr = Math.floor(totalMin / 60);
  const remMin = totalMin % 60;
  if (totalHr < 24) {
    return remMin > 0 ? `${totalHr}h ${remMin}m` : `${totalHr}h`;
  }
  const days = Math.floor(totalHr / 24);
  const remHr = totalHr % 24;
  return remHr > 0 ? `${days}d ${remHr}h` : `${days}d`;
};

export const getCompassCardinal = (course) => {
  const dirs = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
  let norm = ((Number(course) || 0) + 22.5) % 360;
  if (norm < 0) norm += 360;
  return dirs[Math.floor(norm / 45)];
};

export const CARDINAL_WORDS = {
  N: 'North',
  NE: 'North-East',
  E: 'East',
  SE: 'South-East',
  S: 'South',
  SW: 'South-West',
  W: 'West',
  NW: 'North-West',
};

export const getStartOfDayISO = (timeZone = 'Asia/Karachi') => {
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
    const elapsedMs = ((h * 60 + m) * 60 + s) * 1000 + now.getMilliseconds();
    return new Date(now.getTime() - elapsedMs).toISOString();
  } catch {
    return dayjs().startOf('day').toISOString();
  }
};

// SWR cache for today's trips so reopening StatusCard or switching back to a vehicle
// renders ActivityRibbon on frame 0 with zero layout shift.
export const todayTripsCache = new Map();

export const getTodayTripsCacheKey = (devId, tz = 'Asia/Karachi') => {
  if (!devId) return '';
  try {
    const dayKey = new Intl.DateTimeFormat('en-CA', {
      timeZone: tz,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date());
    return `${devId}|${dayKey}`;
  } catch {
    return `${devId}|${dayjs().format('YYYY-MM-DD')}`;
  }
};

export const formatTimestampNice = (time, timeZone = 'Asia/Karachi') => {
  if (!time) return '—';
  try {
    const dt = new Date(time);
    const now = new Date();
    const dayFmt = new Intl.DateTimeFormat('en-CA', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    });
    const timeFmt = new Intl.DateTimeFormat('en-US', {
      timeZone,
      hour: 'numeric',
      minute: '2-digit',
      hour12: true,
    });
    const dStr = dayFmt.format(dt);
    const todayStr = dayFmt.format(now);
    const yestStr = dayFmt.format(new Date(now.getTime() - 86400000));
    if (dStr === todayStr) return `Today, ${timeFmt.format(dt)}`;
    if (dStr === yestStr) return `Yesterday, ${timeFmt.format(dt)}`;
    const fullFmt = new Intl.DateTimeFormat('en-US', {
      timeZone,
      month: 'short',
      day: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
      hour12: true,
    });
    return fullFmt.format(dt);
  } catch {
    return dayjs(time).format('MMM D, h:mm A');
  }
};

export const useStatusCardStyles = makeStyles()((theme, { desktopPadding, desktopMinLeft }) => {
  const t = theme.tokens;
  const isDark = theme.palette.mode === 'dark';
  const cardInnerRim = isDark
    ? 'inset 0 0 0 1px rgba(255, 255, 255, 0.09), inset 0 1px 0 0 rgba(255, 255, 255, 0.13), inset 0 18px 34px -22px rgba(255, 255, 255, 0.065)'
    : 'inset 0 0 0 1px rgba(11, 17, 30, 0.08), inset 0 1px 0 0 rgba(255, 255, 255, 0.85)';
  const cardBottomRim = isDark
    ? 'inset 0 0 0 1px rgba(255, 255, 255, 0.09)'
    : 'inset 0 0 0 1px rgba(11, 17, 30, 0.08)';
  const cardOuterDrop = isDark
    ? '0 18px 42px -10px rgba(0, 0, 0, 0.74), 0 2px 6px 0 rgba(0, 0, 0, 0.36)'
    : '0 14px 34px -8px rgba(11, 17, 30, 0.15), 0 2px 6px 0 rgba(11, 17, 30, 0.05)';
  const desktopCardWidth = 'clamp(368px, 32vw, 424px)';
  const motion = {
    easing: t.motion.easing,
    fast: t.motion.duration.fast,
    base: t.motion.duration.base,
    slow: t.motion.duration.slow,
  };
  return {
    root: {
      pointerEvents: 'none',
      position: 'fixed',
      zIndex: Z_LAYER.sheet,
      [theme.breakpoints.up('md')]: {
        left: `max(calc(50% + ${desktopPadding} / 2), calc(${desktopMinLeft} + ${desktopCardWidth} / 2))`,
        bottom: theme.spacing(2),
        transform: 'translateX(-50%)',
        maxWidth: '96vw',
      },
      [theme.breakpoints.down('md')]: {
        left: 12,
        right: 12,
        marginLeft: 'auto',
        marginRight: 'auto',
        maxWidth: theme.dimensions.mobileFloatingMaxWidth,
        bottom: theme.dimensions.floatingSheetBottomCss,
        width: 'auto',
      },
    },
    // Non-overlapping scissor-partitioned outer drop shadow (plane at y = H - 24px):
    // upper half translates via subpixel GPU translate3d, lower half stays fixed at bottom,
    // eliminating per-frame 42px box-shadow blur repaints and scaleY corner distortion.
    cardOuterShadow: {
      position: 'absolute',
      inset: 0,
      pointerEvents: 'none',
      zIndex: 0,
      contain: 'layout style',
    },
    upperShadowClip: {
      position: 'absolute',
      left: -64,
      right: -64,
      top: -48,
      bottom: 24,
      overflow: 'hidden',
      pointerEvents: 'none',
      contain: 'layout style paint',
    },
    upperShadowMover: {
      position: 'absolute',
      left: 64,
      right: 64,
      top: 48,
      height: 'calc(100% + 48px)',
      borderRadius: 24,
      boxShadow: cardOuterDrop,
      '@media (prefers-reduced-transparency: reduce)': {
        boxShadow: t.shadow.modal,
      },
      '@media (prefers-contrast: more)': {
        boxShadow: 'none',
      },
    },
    lowerShadowClip: {
      position: 'absolute',
      left: -64,
      right: -64,
      bottom: -72,
      height: 96,
      overflow: 'hidden',
      pointerEvents: 'none',
      contain: 'layout style paint',
    },
    lowerShadowFixed: {
      position: 'absolute',
      left: 64,
      right: 64,
      bottom: 72,
      height: 120,
      borderRadius: 24,
      boxShadow: cardOuterDrop,
      '@media (prefers-reduced-transparency: reduce)': {
        boxShadow: t.shadow.modal,
      },
      '@media (prefers-contrast: more)': {
        boxShadow: 'none',
      },
    },
    // Hardware-clipped viewport for `glassPlate`: clips the GPU-translated backdrop blur
    // to 24px bottom corners without creating a Backdrop Root or mutating layout `top`.
    glassClip: {
      position: 'absolute',
      inset: 0,
      borderRadius: 24,
      overflow: 'hidden',
      pointerEvents: 'none',
      zIndex: 1,
    },
    // Pure drawsContent=NO Backdrop Root leaf: zero children, zero box-shadow, zero gradient
    // background-image, permanently GPU-promoted so expand/collapse moves purely via
    // subpixel translate3d with zero layout, zero FBO resize, and zero frost flash.
    glassPlate: {
      position: 'absolute',
      inset: 0,
      borderRadius: '24px 24px 0 0',
      pointerEvents: 'none',
      transform: 'translate3d(0, 0px, 0)',
      willChange: 'transform',
      ...glassSurfaceSx(t, 'sheet', {
        sheen: false,
        shadow: 'none',
        reducedShadow: 'none',
      }),
    },
    card: {
      position: 'relative',
      zIndex: 2,
      pointerEvents: 'auto',
      overflow: 'hidden',
      borderRadius: 24,
      contain: 'layout style paint',
      backgroundColor: 'transparent',
      backgroundImage: 'none',
      boxShadow: 'none',
      touchAction: 'none',
      userSelect: 'none',
      '& button, & a': {
        touchAction: 'none',
      },
      '&[data-sheet-morphing="true"] > [data-sheet-mover="true"] > [aria-hidden="true"] [data-ambient-anim="true"], &[data-sheet-collapsed="true"] > [data-sheet-mover="true"] > [aria-hidden="true"] [data-fog-interior="true"] [data-ambient-anim="true"]':
        {
          animationPlayState: 'paused !important',
        },
      '&[data-sheet-dragging="true"] [data-sheet-slot="true"]': {
        pointerEvents: 'none !important',
      },
      [theme.breakpoints.up('md')]: {
        width: desktopCardWidth,
        maxWidth: '94vw',
      },
      [theme.breakpoints.down('md')]: {
        width: '100%',
        maxHeight: 'calc(100dvh - 168px)',
      },
    },
    // Fixed-height subpixel GPU mover inside stationary 24px rounded viewport `cardRef`.
    cardMover: {
      position: 'relative',
      width: '100%',
      height: '100%',
      borderRadius: '24px 24px 0 0',
      overflow: 'hidden',
      pointerEvents: 'auto',
    },
    // Specular surface sheen rides `cardMover` via GPU translate3d with zero per-frame repaint.
    sheenMover: {
      position: 'absolute',
      inset: 0,
      pointerEvents: 'none',
      zIndex: 0,
      backgroundImage: t.surface.glassSheen,
      backgroundSize: '100% 100%',
      backgroundPosition: 'top left',
      backgroundRepeat: 'no-repeat',
      '@media (prefers-reduced-transparency: reduce)': {
        backgroundImage: 'none',
      },
      '@media (prefers-contrast: more)': {
        backgroundImage: 'none',
      },
    },
    // Scissor-partitioned 1px inner specular rim (plane at y = H - 24px): zero inset shadow repaint.
    upperRimClip: {
      position: 'absolute',
      left: 0,
      right: 0,
      top: 0,
      bottom: 24,
      overflow: 'hidden',
      pointerEvents: 'none',
      zIndex: 6,
      contain: 'layout style paint',
    },
    upperRimMover: {
      position: 'absolute',
      left: 0,
      right: 0,
      top: 0,
      height: 'calc(100% + 24px)',
      borderRadius: '24px 24px 0 0',
      boxShadow: cardInnerRim,
      '@media (prefers-contrast: more)': {
        boxShadow: 'none',
      },
    },
    lowerRimClip: {
      position: 'absolute',
      left: 0,
      right: 0,
      bottom: 0,
      height: 24,
      overflow: 'hidden',
      pointerEvents: 'none',
      zIndex: 6,
      contain: 'layout style paint',
    },
    lowerRimFixed: {
      position: 'absolute',
      left: 0,
      right: 0,
      bottom: 0,
      height: 48,
      borderRadius: '0 0 24px 24px',
      boxShadow: cardBottomRim,
      '@media (prefers-contrast: more)': {
        boxShadow: 'none',
      },
    },
    // Intrinsic content stage decoupled from cardRef's animated height so LayoutNG/WebKit
    // skips re-laying out ~180 card descendants during expand/collapse.
    stage: {
      position: 'relative',
      display: 'block',
      width: '100%',
      height: 'auto',
      containerType: 'inline-size',
      contain: 'layout style',
    },
    sheetHandleWrap: {
      position: 'relative',
      zIndex: 4,
      appearance: 'none',
      border: 'none',
      background: 'transparent',
      width: '100%',
      minHeight: 18,
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      paddingTop: 7,
      paddingBottom: 5,
      touchAction: 'none',
      cursor: 'grab',
      '&::after': {
        content: '""',
        position: 'absolute',
        left: '16%',
        right: '16%',
        top: 0,
        bottom: -14,
      },
      '&:active': {
        cursor: 'grabbing',
      },
      [theme.breakpoints.up('md')]: {
        display: 'none',
      },
    },
    sheetHandle: {
      width: 36,
      height: 5,
      borderRadius: 999,
      backgroundColor: t.surface.handle,
      boxShadow: t.shadow.control,
      cursor: 'grab',
      '&:active': {
        cursor: 'grabbing',
        transform: t.press.icon,
      },
    },
    media: {
      height: theme.dimensions.popupImageHeight,
      overflow: 'hidden',
      borderTopLeftRadius: 16,
      borderTopRightRadius: 16,
      display: 'flex',
      flexDirection: 'column',
      justifyContent: 'flex-end',
    },
    header: {
      position: 'relative',
      zIndex: 2,
      display: 'flex',
      flexDirection: 'column',
      gap: 'clamp(2px, 0.8cqi, 4px)',
      padding: '2px clamp(12px, 3.8cqi, 16px) 6px',
      [theme.breakpoints.up('md')]: {
        paddingTop: 12,
      },
      touchAction: 'none',
      cursor: 'grab',
      '&:active': {
        cursor: 'grabbing',
      },
    },
    headerIconBtn: {
      position: 'relative',
      width: 28,
      height: 28,
      borderRadius: 999,
      '&::after': {
        content: '""',
        position: 'absolute',
        top: '50%',
        left: '50%',
        transform: 'translate(-50%, -50%)',
        width: 'max(100%, 44px)',
        height: 'max(100%, 44px)',
      },
      border: 'none',
      color: t.text.onGlassSecondary,
      backgroundColor: t.surface.glassControl,
      '--omp-btn-rest-bg': t.surface.glassControl,
      boxShadow: t.shadow.glassControl,
      transition: `transform ${motion.fast}ms ${motion.easing}, background-color ${motion.fast}ms ${motion.easing}, color ${motion.fast}ms ${motion.easing}`,
      '@media (hover: hover)': {
        '&:hover': {
          backgroundColor: t.surface.glassControlHover,
        },
      },
      '&:active:not(:disabled):not(.Mui-disabled)': {
        transform: t.press.icon,
      },
    },
    addressRow: {
      display: 'flex',
      alignItems: 'center',
      gap: 6,
      minWidth: 0,
      width: '100%',
      minHeight: 24,
      paddingTop: 4,
      paddingBottom: 4,
    },
    addressText: {
      minWidth: 0,
      flex: 1,
    },
    metaRow: {
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'space-between',
      width: '100%',
      gap: 8,
    },
    content: {
      padding: '0 clamp(12px, 3.8cqi, 16px) 6px',
      '&:last-child': {
        paddingBottom: '6px',
      },
    },
    stateDetailBox: {
      marginTop: 4,
      marginBottom: 8,
      padding: theme.spacing(1, 1.5),
      borderRadius: 12,
      backgroundColor: t.surface.glassWell,
      boxShadow: t.shadow.glassWell,
      border: 'none',
      display: 'flex',
      flexDirection: 'column',
      gap: 4,
    },
    stateDetailRow: {
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: theme.spacing(1),
      fontSize: '0.75rem',
      lineHeight: 1.3,
    },
    stateDetailLabel: {
      color: t.text.onGlassSecondary,
      fontWeight: 600,
      display: 'inline-flex',
      alignItems: 'center',
      gap: 8,
      flexShrink: 0,
    },
    stateDetailValue: {
      color: t.text.primary,
      fontWeight: 700,
      fontVariantNumeric: 'tabular-nums',
      textAlign: 'right',
      overflow: 'hidden',
      textOverflow: 'ellipsis',
      whiteSpace: 'nowrap',
    },
    instrumentGrid: {
      display: 'grid',
      gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
    },
    coreGridTouch: {
      touchAction: 'none',
    },
    extraWrapOuter: {
      overflow: 'hidden',
      height: 0,
      opacity: 0,
    },
    extraGridWrap: {
      borderTop: `${t.lineWidth} solid ${t.surface.glassDivider}`,
      maxHeight: '34vh',
      overflowY: 'auto',
      touchAction: 'pan-y',
      overscrollBehavior: 'contain',
    },
    instrumentCell: {
      padding: 'clamp(8px, 2.9cqi, 14px) clamp(8px, 3.3cqi, 16px)',
      minWidth: 0,
      overflow: 'hidden',
      display: 'flex',
      flexDirection: 'column',
      justifyContent: 'center',
      position: 'relative',
    },
    cellBorderRight: {
      borderRight: `${t.lineWidth} solid ${t.surface.glassDivider}`,
    },
    cellBorderTop: {
      borderTop: `${t.lineWidth} solid ${t.surface.glassDivider}`,
    },
    metricLabel: {
      fontSize: 'clamp(0.66rem, 2.8cqi, 0.74rem)',
      fontWeight: 600,
      color: t.text.onGlassSecondary,
      letterSpacing: '0.01em',
      lineHeight: 1.15,
      marginBottom: 'clamp(1px, 0.4cqi, 3px)',
      whiteSpace: 'nowrap',
      overflow: 'hidden',
      textOverflow: 'ellipsis',
    },
    cellValueRow: {
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 'clamp(4px, 1.5cqi, 8px)',
      minWidth: 0,
    },
    metricPrimary: {
      fontFamily: t.font?.sans || theme.typography.fontFamily,
      fontSize: 'clamp(0.76rem, 4.3cqi, 1.32rem)',
      fontWeight: 800,
      fontVariantNumeric: 'tabular-nums',
      letterSpacing: '-0.025em',
      lineHeight: 1.1,
      color: t.text.primary,
      whiteSpace: 'nowrap',
      overflow: 'hidden',
      textOverflow: 'ellipsis',
      minWidth: 0,
    },
    metricUnit: {
      fontFamily: theme.typography.fontFamily,
      fontSize: 'clamp(0.69rem, 2.9cqi, 0.8rem)',
      fontWeight: 600,
      color: t.text.onGlassSecondary,
      marginLeft: 0,
      letterSpacing: 0,
    },
    cellBadge: {
      display: 'inline-flex',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 4,
      height: 'clamp(17px, 5.1cqi, 23px)',
      padding: '0 clamp(4.5px, 1.8cqi, 9px)',
      borderRadius: 999,
      fontSize: 'clamp(0.66rem, 2.55cqi, 0.7rem)',
      fontWeight: 700,
      fontVariantNumeric: 'tabular-nums',
      lineHeight: 1,
      whiteSpace: 'nowrap',
      flexShrink: 0,
      border: 'none',
      boxShadow: t.shadow.badge,
      backgroundColor: t.surface.subtle,
      color: t.text.primary,
    },
    cellSubLabel: {
      marginTop: 'clamp(4px, 1.5cqi, 7px)',
      fontSize: 'clamp(0.69rem, 2.65cqi, 0.72rem)',
      fontWeight: 500,
      color: t.text.onGlassSecondary,
      opacity: 0.86,
      fontVariantNumeric: 'tabular-nums',
      lineHeight: 1.25,
      whiteSpace: 'normal',
      overflowWrap: 'break-word',
    },
  };
});
