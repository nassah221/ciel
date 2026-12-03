import { useCallback, useEffect, useRef, useState } from 'react';
import dayjs from 'dayjs';
import { Box, useTheme } from '@mui/material';
import CloseRoundedIcon from '@mui/icons-material/CloseRounded';
import LocalGasStationRoundedIcon from '@mui/icons-material/LocalGasStationRounded';

const SWIPE_DISTANCE_PX = 72;
const SWIPE_FLICK_MIN_PX = 18;
const SWIPE_VELOCITY_THRESHOLD = 0.11;

const prefersReducedMotion = () =>
  typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;

/**
 * Dismissible Pending Refuel banner inside StatusCard.
 *
 * Supports both a dedicated × button and momentum-based horizontal swipe-to-dismiss
 * (`velocity > 0.11` or `|dx| >= 72px`), yielding vertical drags to StatusCard's
 * sheet-detent gesture and collapsing cleanly with `grid-template-rows: 1fr -> 0fr`.
 */
const PendingRefuelBanner = ({
  pendingRefuels = [],
  onLog,
  onDismiss,
  floating = false,
  flush = false,
}) => {
  const theme = useTheme();
  const tok = theme.tokens;
  const ease = tok.motion.easing;
  const fast = tok.motion.duration.fast;
  const dismissMs = tok.motion.duration.dismiss;
  const swapMs = tok.motion.duration.swap;
  const baseMs = tok.motion.duration.base;

  const latestItem = pendingRefuels[0] || null;
  const [renderedItem, setRenderedItem] = useState(latestItem);
  const visible = Boolean(latestItem);

  const bannerRef = useRef(null);
  const backdropRef = useRef(null);
  const dismissingRef = useRef(false);
  const dismissTimersRef = useRef({ end: null, collapse: null });
  const dragRef = useRef({
    active: false,
    locked: false,
    touchId: null,
    startX: 0,
    startY: 0,
    dx: 0,
    samples: [],
  });
  const mouseCleanupRef = useRef(null);

  const latestId = latestItem?.id || null;

  useEffect(() => {
    const timers = dismissTimersRef.current;
    clearTimeout(timers.collapse);
    if (latestId) {
      setRenderedItem(latestItem);
      return undefined;
    }
    timers.collapse = setTimeout(() => {
      setRenderedItem(null);
    }, baseMs + 20);
    return () => clearTimeout(timers.collapse);
  }, [latestId, latestItem, baseMs]);

  useEffect(() => {
    dismissingRef.current = false;
    const el = bannerRef.current;
    const backdrop = backdropRef.current;
    if (backdrop) backdrop.style.opacity = '0';
    if (!el) return undefined;
    if (!latestId) {
      el.style.transition = '';
      el.style.transform = '';
      el.style.opacity = '';
      el.style.willChange = 'auto';
      return undefined;
    }
    const reduced = prefersReducedMotion();
    el.style.transition = 'none';
    el.style.opacity = '0';
    el.style.transform = reduced ? 'none' : 'translateY(4px)';
    el.style.willChange = 'transform, opacity';
    const rafId = requestAnimationFrame(() => {
      if (!bannerRef.current) return;
      bannerRef.current.style.transition = reduced
        ? `opacity ${swapMs}ms ${ease}`
        : `transform ${swapMs}ms ${ease}, opacity ${swapMs}ms ${ease}`;
      bannerRef.current.style.transform = 'translateX(0px) translateY(0px)';
      bannerRef.current.style.opacity = '1';
      bannerRef.current.style.willChange = 'auto';
    });
    return () => cancelAnimationFrame(rafId);
  }, [latestId, ease, swapMs]);

  useEffect(() => {
    const timers = dismissTimersRef.current;
    return () => {
      clearTimeout(timers.end);
      clearTimeout(timers.collapse);
      mouseCleanupRef.current?.();
    };
  }, []);

  const performDismiss = useCallback(
    (item, direction = 1, viaTap = false) => {
      if (!item || dismissingRef.current) return;
      dismissingRef.current = true;
      const el = bannerRef.current;
      const backdrop = backdropRef.current;
      if (!el) {
        dismissingRef.current = false;
        onDismiss?.(item);
        return;
      }

      const reduced = prefersReducedMotion();
      el.style.willChange = 'transform, opacity';
      if (reduced) {
        el.style.transition = `opacity ${dismissMs}ms ${ease}`;
        el.style.opacity = '0';
      } else {
        el.style.transition = `transform ${dismissMs}ms ${ease}, opacity ${dismissMs}ms ${ease}`;
        el.style.transform = viaTap
          ? 'translateX(14px) scale(0.98)'
          : `translateX(${direction * 110}%)`;
        el.style.opacity = '0';
      }
      if (backdrop) {
        backdrop.style.transition = `opacity ${dismissMs}ms ${ease}`;
        backdrop.style.opacity = viaTap ? '0' : '1';
      }

      let done = false;
      const finish = () => {
        if (done) return;
        done = true;
        clearTimeout(dismissTimersRef.current.end);
        el.removeEventListener('transitionend', onEnd);
        el.style.willChange = 'auto';
        dismissingRef.current = false;
        onDismiss?.(item);
      };
      const onEnd = (ev) => {
        if (
          ev.target === el &&
          (ev.propertyName === 'transform' || ev.propertyName === 'opacity')
        ) {
          finish();
        }
      };
      el.addEventListener('transitionend', onEnd);
      dismissTimersRef.current.end = setTimeout(finish, dismissMs + 25);
    },
    [dismissMs, ease, onDismiss],
  );

  const snapBack = useCallback(() => {
    const el = bannerRef.current;
    const backdrop = backdropRef.current;
    if (el) {
      el.style.transition = `transform ${swapMs}ms ${ease}, opacity ${swapMs}ms ${ease}`;
      el.style.transform = 'translateX(0px)';
      el.style.opacity = '1';
      el.style.willChange = 'auto';
    }
    if (backdrop) {
      backdrop.style.transition = `opacity ${swapMs}ms ${ease}`;
      backdrop.style.opacity = '0';
    }
  }, [ease, swapMs]);

  const recordSample = (x) => {
    const now = performance.now();
    const samples = dragRef.current.samples;
    samples.push({ x, t: now });
    while (samples.length > 1 && now - samples[0].t > 100) samples.shift();
  };

  const applyDragVisuals = (dx) => {
    const el = bannerRef.current;
    const backdrop = backdropRef.current;
    if (el) {
      el.style.transform = `translateX(${dx.toFixed(1)}px)`;
      el.style.opacity = String(Math.max(0.35, 1 - Math.abs(dx) / 220));
    }
    if (backdrop) {
      backdrop.style.transition = 'none';
      backdrop.style.opacity = String(Math.min(1, Math.abs(dx) / 60));
    }
  };

  const evaluateRelease = () => {
    const st = dragRef.current;
    const samples = st.samples;
    const first = samples[0];
    const last = samples[samples.length - 1];
    const dt = first && last ? Math.max(1, last.t - first.t) : 1;
    const dxWin = first && last ? last.x - first.x : st.dx;
    const velocity = Math.abs(dxWin) / dt;
    const shouldDismiss =
      Math.abs(st.dx) >= SWIPE_DISTANCE_PX ||
      (Math.abs(st.dx) > SWIPE_FLICK_MIN_PX && velocity > SWIPE_VELOCITY_THRESHOLD);
    if (shouldDismiss && renderedItem) {
      performDismiss(renderedItem, st.dx >= 0 ? 1 : -1, false);
    } else {
      snapBack();
    }
  };

  const handleTouchStart = (e) => {
    if (dismissingRef.current || e.touches?.length !== 1) return;
    if (e.target?.closest?.('button')) return;
    const touch = e.touches[0];
    dragRef.current = {
      active: true,
      locked: false,
      touchId: touch.identifier,
      startX: touch.clientX,
      startY: touch.clientY,
      dx: 0,
      samples: [{ x: touch.clientX, t: performance.now() }],
    };
  };

  const handleTouchMove = (e) => {
    const st = dragRef.current;
    if (!st.active || st.touchId == null) return;
    const touch = Array.from(e.touches || []).find((item) => item.identifier === st.touchId);
    if (!touch) return;
    const dx = touch.clientX - st.startX;
    const dy = touch.clientY - st.startY;

    if (!st.locked) {
      if (Math.abs(dy) >= 6 && Math.abs(dy) > Math.abs(dx)) {
        st.active = false;
        st.touchId = null;
        return;
      }
      if (Math.abs(dx) >= 8 && Math.abs(dx) > Math.abs(dy) * 1.2) {
        st.locked = true;
        if (bannerRef.current) {
          bannerRef.current.style.transition = 'none';
          bannerRef.current.style.willChange = 'transform, opacity';
        }
      } else {
        return;
      }
    }

    e.stopPropagation();
    st.dx = dx;
    recordSample(touch.clientX);
    applyDragVisuals(dx);
  };

  const handleTouchEnd = (e) => {
    const st = dragRef.current;
    if (!st.active) return;
    const touch = Array.from(e.changedTouches || []).find((item) => item.identifier === st.touchId);
    if (!touch) return;
    const wasLocked = st.locked;
    st.active = false;
    st.locked = false;
    st.touchId = null;
    if (!wasLocked) return;
    e.stopPropagation();
    evaluateRelease();
  };

  const handleTouchCancel = () => {
    const st = dragRef.current;
    if (!st.active) return;
    const wasLocked = st.locked;
    st.active = false;
    st.locked = false;
    st.touchId = null;
    if (wasLocked) snapBack();
  };

  const handleMouseDown = (e) => {
    if (e.button !== 0 || dismissingRef.current || e.target?.closest?.('button')) return;
    e.stopPropagation();
    dragRef.current = {
      active: true,
      locked: false,
      touchId: null,
      startX: e.clientX,
      startY: e.clientY,
      dx: 0,
      samples: [{ x: e.clientX, t: performance.now() }],
    };

    const onMove = (ev) => {
      const st = dragRef.current;
      if (!st.active) return;
      const dx = ev.clientX - st.startX;
      if (!st.locked) {
        if (Math.abs(dx) < 6) return;
        st.locked = true;
        if (bannerRef.current) {
          bannerRef.current.style.transition = 'none';
          bannerRef.current.style.willChange = 'transform, opacity';
        }
      }
      st.dx = dx;
      recordSample(ev.clientX);
      applyDragVisuals(dx);
    };

    const cleanup = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
      mouseCleanupRef.current = null;
    };

    const onUp = () => {
      cleanup();
      const st = dragRef.current;
      if (!st.active) return;
      const wasLocked = st.locked;
      st.active = false;
      st.locked = false;
      if (wasLocked) evaluateRelease();
    };

    mouseCleanupRef.current?.();
    mouseCleanupRef.current = cleanup;
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  if (!renderedItem) return null;

  return (
    <Box
      sx={{
        display: 'grid',
        gridTemplateRows: visible ? '1fr' : '0fr',
        mt: flush && visible ? { xs: 0, md: 1.5 } : 0,
        mb: visible ? (floating ? '8px' : flush ? 1 : 1) : 0,
        mx: flush ? 'clamp(10px, 3.6cqi, 14px)' : 0,
        mr: floating ? { xs: '48px', md: '56px' } : flush ? 'clamp(10px, 3.6cqi, 14px)' : 0,
        pointerEvents: visible ? 'auto' : 'none',
        transition: `grid-template-rows ${baseMs}ms ${ease}, margin-bottom ${baseMs}ms ${ease}`,
      }}
    >
      <Box sx={{ overflow: 'hidden', minHeight: 0 }}>
        <Box
          sx={{
            position: 'relative',
            borderRadius: floating ? '999px' : flush ? '14px' : '10px',
            overflow: 'hidden',
          }}
        >
          <Box
            ref={backdropRef}
            aria-hidden="true"
            sx={{
              position: 'absolute',
              inset: 0,
              px: 1.5,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              backgroundColor: tok.crimson.soft,
              color: tok.crimson.text,
              fontSize: '0.72rem',
              fontWeight: 700,
              opacity: 0,
              pointerEvents: 'none',
            }}
          >
            <span>✕ Dismiss</span>
            <span>Dismiss ✕</span>
          </Box>

          <Box
            ref={bannerRef}
            data-testid="pending-refuel-banner"
            onTouchStart={handleTouchStart}
            onTouchMove={handleTouchMove}
            onTouchEnd={handleTouchEnd}
            onTouchCancel={handleTouchCancel}
            onMouseDown={handleMouseDown}
            sx={
              floating
                ? {
                    position: 'relative',
                    px: 1.25,
                    py: 0.5,
                    borderRadius: '999px',
                    backgroundColor: tok.surface.glass,
                    backdropFilter: tok.glass.chromeFilter,
                    WebkitBackdropFilter: tok.glass.chromeFilter,
                    border: `1px solid ${tok.amber.border}`,
                    boxShadow: tok.shadow.floatingNav,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 0.75,
                    touchAction: 'pan-y',
                    cursor: 'grab',
                    userSelect: 'none',
                    '&:active': { cursor: 'grabbing' },
                  }
                : flush
                  ? {
                      position: 'relative',
                      px: 1.25,
                      py: 0.75,
                      borderRadius: '14px',
                      backgroundColor: tok.amber.soft,
                      backgroundImage: tok.surface.glassSheen,
                      border: `1px solid ${tok.amber.border}`,
                      boxShadow: tok.shadow.badge,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 0.75,
                      touchAction: 'pan-y',
                      cursor: 'grab',
                      userSelect: 'none',
                      '&:active': { cursor: 'grabbing' },
                    }
                  : {
                      position: 'relative',
                      px: 1.25,
                      py: 0.85,
                      borderRadius: '10px',
                      backgroundColor: tok.amber.soft,
                      boxShadow: tok.shadow.badge,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 1,
                      touchAction: 'pan-y',
                      cursor: 'grab',
                      userSelect: 'none',
                      '&:active': { cursor: 'grabbing' },
                    }
            }
          >
            <LocalGasStationRoundedIcon
              sx={{
                fontSize: floating || flush ? 15 : 17,
                color: tok.amber.text,
                flexShrink: 0,
              }}
            />
            <Box sx={{ minWidth: 0, flex: 1 }}>
              {floating || flush ? (
                <Box
                  sx={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '6px',
                    minWidth: 0,
                    lineHeight: 1.2,
                  }}
                >
                  <Box
                    component="span"
                    dir="auto"
                    sx={{
                      fontSize: '0.72rem',
                      fontWeight: 700,
                      color: tok.text.primary,
                      whiteSpace: 'nowrap',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      minWidth: 0,
                    }}
                  >
                    {flush
                      ? `Refuel · ${renderedItem.stationName || 'Fuel Stop'}`
                      : renderedItem.stationName || 'Fuel Stop'}
                  </Box>
                  {Number.isFinite(Number(renderedItem.distanceSinceLastKm)) &&
                    Number(renderedItem.distanceSinceLastKm) > 0 && (
                      <Box
                        component="span"
                        sx={{
                          fontFamily: tok.font?.mono,
                          fontSize: '0.68rem',
                          fontWeight: 600,
                          color: tok.amber.text,
                          whiteSpace: 'nowrap',
                          flexShrink: 0,
                        }}
                      >
                        {`+${Math.round(Number(renderedItem.distanceSinceLastKm)).toLocaleString()} km`}
                      </Box>
                    )}
                </Box>
              ) : (
                <>
                  <Box
                    sx={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '4px',
                      minWidth: 0,
                      fontSize: '0.76rem',
                      fontWeight: 800,
                      lineHeight: 1.2,
                      color: tok.text.primary,
                    }}
                  >
                    <Box
                      component="span"
                      dir="auto"
                      title={renderedItem.stationName || 'Fuel Stop'}
                      sx={{
                        minWidth: 0,
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      {renderedItem.stationName || 'Fuel Stop'}
                    </Box>
                    <Box component="span" sx={{ flexShrink: 0, whiteSpace: 'nowrap' }}>
                      {` · ${dayjs(renderedItem.detectedAt).format('h:mm A')}`}
                    </Box>
                  </Box>
                  <Box
                    sx={{
                      fontSize: '0.68rem',
                      fontWeight: 600,
                      lineHeight: 1.25,
                      mt: '2px',
                      color: tok.text.onGlassSecondary,
                      fontVariantNumeric: 'tabular-nums',
                      whiteSpace: 'nowrap',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                    }}
                  >
                    Unlogged refuel
                    {Number.isFinite(Number(renderedItem.distanceSinceLastKm)) &&
                    Number(renderedItem.distanceSinceLastKm) > 0
                      ? ` · +${Math.round(Number(renderedItem.distanceSinceLastKm)).toLocaleString()} km`
                      : ''}
                    {pendingRefuels.length > 1 ? ` (+${pendingRefuels.length - 1} more)` : ''}
                  </Box>
                </>
              )}
            </Box>

            <Box sx={{ display: 'flex', alignItems: 'center', gap: '6px', flexShrink: 0 }}>
              <Box
                component="button"
                type="button"
                data-testid="pending-refuel-log-btn"
                onClick={() => onLog?.(renderedItem)}
                sx={{
                  position: 'relative',
                  height: floating || flush ? 24 : 28,
                  px: floating || flush ? 1.25 : 1.5,
                  borderRadius: '999px',
                  border: 'none',
                  backgroundColor: floating || flush ? tok.amber.solid : tok.surface.glassControl,
                  color: floating || flush ? tok.amber.onSolid : tok.text.primary,
                  boxShadow: floating || flush ? tok.shadow.button : tok.shadow.glassControl,
                  fontFamily: 'inherit',
                  fontSize: '0.72rem',
                  fontWeight: 700,
                  cursor: 'pointer',
                  flexShrink: 0,
                  transition: `background-color ${fast}ms ${ease}, transform ${fast}ms ${ease}`,
                  '&::after': {
                    content: '""',
                    position: 'absolute',
                    left: 0,
                    right: 0,
                    top: '50%',
                    transform: 'translateY(-50%)',
                    height: 'max(100%, 44px)',
                  },
                  '@media (hover: hover) and (pointer: fine)': {
                    '&:hover': {
                      backgroundColor: tok.surface.glassControlHover,
                    },
                  },
                  '&:active': { transform: tok.press.button },
                }}
              >
                Log
              </Box>
              <Box
                component="button"
                type="button"
                data-testid="pending-refuel-dismiss-btn"
                aria-label="Dismiss refuel prompt"
                onClick={(e) => {
                  e.stopPropagation();
                  performDismiss(renderedItem, 1, true);
                }}
                sx={{
                  position: 'relative',
                  width: floating || flush ? 24 : 28,
                  height: floating || flush ? 24 : 28,
                  borderRadius: '999px',
                  border: 'none',
                  p: 0,
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  backgroundColor: tok.surface.glassControl,
                  color: tok.text.onGlassSecondary,
                  boxShadow: tok.shadow.glassControl,
                  cursor: 'pointer',
                  flexShrink: 0,
                  transition: `background-color ${fast}ms ${ease}, color ${fast}ms ${ease}, transform ${fast}ms ${ease}`,
                  '&::after': {
                    content: '""',
                    position: 'absolute',
                    left: '50%',
                    top: '50%',
                    transform: 'translate(-50%, -50%)',
                    width: 34,
                    height: 44,
                  },
                  '@media (hover: hover) and (pointer: fine)': {
                    '&:hover': {
                      backgroundColor: tok.surface.glassControlHover,
                      color: tok.text.primary,
                    },
                  },
                  '&:active': { transform: tok.press.icon },
                }}
              >
                <CloseRoundedIcon sx={{ fontSize: 15 }} />
              </Box>
            </Box>
          </Box>
        </Box>
      </Box>
    </Box>
  );
};

export default PendingRefuelBanner;
