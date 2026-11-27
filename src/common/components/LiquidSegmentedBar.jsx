import { useCallback, useLayoutEffect, useRef, useState } from 'react';
import { Box, useTheme } from '@mui/material';
import { animateSpring, prefersReducedMotion, project, rubberband } from '../util/fluidPhysics';
import { triggerHaptic } from '../util/haptics';

const MIN_TAP_SIZE = 44;

/**
 * Shared Liquid Pill sliding segmented bar.
 *
 * Continuous 999px capsule track with a borderless frosted specular sliding
 * lens, 1:1 pointer scrubbing, rubber-banding at ends, and velocity-handoff
 * spring settling — matching the floating Liquid Glass navbar.
 */
const LiquidSegmentedBar = ({
  items,
  activeIndex,
  onSelect,
  ariaLabel,
  testId,
  height = 36,
  fontSize = '0.76rem',
  isNav = false,
  sx,
}) => {
  const theme = useTheme();
  const tok = theme.tokens;
  const isDark = theme.palette.mode === 'dark';

  const trackRef = useRef(null);
  const lensRef = useRef(null);
  const tabsRef = useRef([]);
  const slotsRef = useRef([]);
  const lensStateRef = useRef({ left: 0, width: 0, initialized: false });
  const cancelSpringRef = useRef(null);
  const suppressClickUntilRef = useRef(0);
  const prevCommittedRef = useRef(activeIndex);
  const dragRef = useRef({
    active: false,
    pointerId: null,
    startX: 0,
    startLeft: 0,
    currentLeft: 0,
    currentWidth: 0,
    moved: false,
    samples: [],
    lastPreviewIdx: -1,
  });

  const [previewIndex, setPreviewIndex] = useState(null);
  const displayActiveIndex = previewIndex ?? activeIndex;

  const measureSlots = useCallback(() => {
    const slots = items.map((_, idx) => {
      const el = tabsRef.current[idx];
      if (!el) return null;
      return {
        left: el.offsetLeft,
        width: el.offsetWidth,
        center: el.offsetLeft + el.offsetWidth / 2,
      };
    });
    slotsRef.current = slots;
    return slots;
  }, [items]);

  const applyLensFrame = useCallback((left, width, scale = 1, visible = true) => {
    const el = lensRef.current;
    if (!el) return;
    el.style.width = `${Math.max(0, width)}px`;
    el.style.transform =
      scale !== 1 ? `translate3d(${left}px, 0, 0) scale(${scale})` : `translate3d(${left}px, 0, 0)`;
    el.style.opacity = visible ? '1' : '0';
    lensStateRef.current = { left, width, initialized: visible };
  }, []);

  const animateLensToSlot = useCallback(
    (targetIdx, velocityPxPerSec = 0) => {
      const slots = slotsRef.current.length ? slotsRef.current : measureSlots();
      const target = slots[targetIdx];
      if (!target) {
        applyLensFrame(0, 0, 1, false);
        return;
      }

      const cur = lensStateRef.current;
      if (prefersReducedMotion() || !cur.initialized) {
        cancelSpringRef.current?.();
        applyLensFrame(target.left, target.width, 1, true);
        return;
      }

      if (Math.abs(cur.left - target.left) < 0.5 && Math.abs(cur.width - target.width) < 0.5) {
        applyLensFrame(target.left, target.width, 1, true);
        return;
      }

      cancelSpringRef.current?.();
      const startLeft = cur.left;
      const startWidth = cur.width || target.width;
      const totalDist = target.left - startLeft;

      cancelSpringRef.current = animateSpring({
        from: startLeft,
        to: target.left,
        velocity: velocityPxPerSec,
        dampingRatio: Math.abs(velocityPxPerSec) > 40 ? 0.84 : 0.88,
        response: 0.28,
        onUpdate: (x) => {
          const progress =
            Math.abs(totalDist) > 1 ? Math.max(0, Math.min(1, (x - startLeft) / totalDist)) : 1;
          const w = startWidth + (target.width - startWidth) * progress;
          applyLensFrame(x, w, 1, true);
        },
        onComplete: () => {
          applyLensFrame(target.left, target.width, 1, true);
        },
      });
    },
    [applyLensFrame, measureSlots],
  );

  useLayoutEffect(() => {
    const syncLayout = () => {
      const slots = measureSlots();
      if (dragRef.current.active) return;
      if (activeIndex >= 0 && slots[activeIndex]) {
        const prevIdx = prevCommittedRef.current;
        if (prevIdx !== activeIndex && prevIdx >= 0 && lensStateRef.current.initialized) {
          animateLensToSlot(activeIndex, 0);
        } else {
          applyLensFrame(slots[activeIndex].left, slots[activeIndex].width, 1, true);
        }
      } else {
        applyLensFrame(0, 0, 1, false);
      }
      prevCommittedRef.current = activeIndex;
    };

    syncLayout();

    const container = trackRef.current;
    if (!container || typeof ResizeObserver === 'undefined') return undefined;
    const observer = new ResizeObserver(() => {
      if (dragRef.current.active) return;
      const slots = measureSlots();
      if (activeIndex >= 0 && slots[activeIndex]) {
        applyLensFrame(slots[activeIndex].left, slots[activeIndex].width, 1, true);
      }
    });
    observer.observe(container);
    return () => observer.disconnect();
  }, [activeIndex, animateLensToSlot, applyLensFrame, measureSlots]);

  useLayoutEffect(
    () => () => {
      cancelSpringRef.current?.();
    },
    [],
  );

  const findNearestSlotIndex = (centerX, slots) => {
    let bestIdx = 0;
    let bestDist = Infinity;
    slots.forEach((slot, idx) => {
      if (!slot) return;
      const dist = Math.abs(centerX - slot.center);
      if (dist < bestDist) {
        bestDist = dist;
        bestIdx = idx;
      }
    });
    return bestIdx;
  };

  const handlePointerDown = (e) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    const slots = measureSlots();
    if (!slots.length) return;
    const baseIdx = activeIndex >= 0 ? activeIndex : 0;
    const baseSlot = slots[baseIdx] || slots[0];
    if (!baseSlot) return;

    cancelSpringRef.current?.();
    const cur = lensStateRef.current;
    const startLeft = cur.initialized ? cur.left : baseSlot.left;
    const startWidth = cur.initialized && cur.width > 0 ? cur.width : baseSlot.width;

    dragRef.current = {
      active: true,
      pointerId: e.pointerId,
      startX: e.clientX,
      startLeft,
      currentLeft: startLeft,
      currentWidth: startWidth,
      moved: false,
      samples: [{ x: e.clientX, t: performance.now() }],
      lastPreviewIdx: baseIdx,
    };
  };

  const handlePointerMove = (e) => {
    const st = dragRef.current;
    if (!st.active || st.pointerId !== e.pointerId) return;
    const dx = e.clientX - st.startX;
    if (!st.moved && Math.abs(dx) <= 5) return;

    if (!st.moved) {
      st.moved = true;
      e.currentTarget.setPointerCapture?.(e.pointerId);
    }

    const now = performance.now();
    st.samples.push({ x: e.clientX, t: now });
    while (st.samples.length > 1 && now - st.samples[0].t > 90) st.samples.shift();

    const slots = slotsRef.current;
    const firstSlot = slots[0];
    const lastSlot = slots[slots.length - 1];
    if (!firstSlot || !lastSlot) return;

    const minLeft = firstSlot.left;
    const maxLeft = lastSlot.left;
    const rawLeft = st.startLeft + dx;

    let clampedLeft = rawLeft;
    if (rawLeft < minLeft) {
      clampedLeft =
        minLeft - rubberband(minLeft - rawLeft, Math.max(80, firstSlot.width * 1.4), 0.45);
    } else if (rawLeft > maxLeft) {
      clampedLeft =
        maxLeft + rubberband(rawLeft - maxLeft, Math.max(80, lastSlot.width * 1.4), 0.45);
    }

    const nearestIdx = findNearestSlotIndex(clampedLeft + st.currentWidth / 2, slots);
    const targetW = slots[nearestIdx]?.width || st.currentWidth;

    st.currentLeft = clampedLeft;
    st.currentWidth = targetW;
    applyLensFrame(clampedLeft, targetW, 1.03, true);

    if (nearestIdx !== st.lastPreviewIdx) {
      st.lastPreviewIdx = nearestIdx;
      setPreviewIndex(nearestIdx);
      triggerHaptic('selection');
    }
  };

  const handlePointerEnd = (e) => {
    const st = dragRef.current;
    if (!st.active || st.pointerId !== e.pointerId) return;
    st.active = false;
    st.pointerId = null;

    if (!st.moved) {
      setPreviewIndex(null);
      return;
    }

    suppressClickUntilRef.current = performance.now() + 260;

    const now = performance.now();
    const recent = st.samples.filter((s) => now - s.t <= 90);
    const anchor = recent[0] || { x: e.clientX, t: now };
    const dt = Math.max(0.012, (now - anchor.t) / 1000);
    const vxPxPerSec = (e.clientX - anchor.x) / dt;

    const slots = slotsRef.current;
    const projectedCenter = st.currentLeft + st.currentWidth / 2 + project(vxPxPerSec, 0.996);
    const destIdx = findNearestSlotIndex(projectedCenter, slots);

    setPreviewIndex(null);
    triggerHaptic('snap');
    animateLensToSlot(destIdx, vxPxPerSec);

    const destItem = items[destIdx];
    if (destItem && destIdx !== activeIndex) {
      onSelect?.(destItem, destIdx);
    }
  };

  const handleClickCapture = (e) => {
    if (performance.now() < suppressClickUntilRef.current) {
      e.stopPropagation();
      e.preventDefault();
    }
  };

  const handleTabClick = (item, idx) => {
    if (idx !== activeIndex) {
      animateLensToSlot(idx, 0);
    }
    onSelect?.(item, idx);
  };

  return (
    <Box
      ref={trackRef}
      role="tablist"
      aria-label={ariaLabel}
      data-testid={testId}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerEnd}
      onPointerCancel={handlePointerEnd}
      onClickCapture={handleClickCapture}
      sx={{
        position: 'relative',
        display: 'grid',
        gridTemplateColumns: `repeat(${items.length}, minmax(0, 1fr))`,
        alignItems: 'center',
        p: '4px',
        borderRadius: '999px',
        backgroundColor: tok.surface.well,
        boxShadow: tok.shadow.glassWell,
        border: 'none',
        touchAction: 'none',
        userSelect: 'none',
        overflow: 'hidden',
        ...sx,
      }}
    >
      <Box
        ref={lensRef}
        aria-hidden="true"
        className="liquid-segmented-lens"
        sx={{
          position: 'absolute',
          top: 4,
          bottom: 4,
          left: 0,
          width: 0,
          borderRadius: '999px',
          backgroundColor: isDark ? tok.surface.navPill : tok.control.fill,
          boxShadow: isDark ? tok.shadow.navPill : tok.shadow.button,
          pointerEvents: 'none',
          opacity: 0,
          willChange: 'transform, width',
        }}
      />

      {items.map((item, idx) => {
        const active = displayActiveIndex === idx;
        const committed = activeIndex === idx;
        const labelText = item.shortLabel ?? item.label;

        return (
          <Box
            key={item.id ?? item.path ?? idx}
            ref={(el) => {
              tabsRef.current[idx] = el;
            }}
            component="button"
            type="button"
            role="tab"
            aria-selected={committed}
            data-active={committed ? 'true' : 'false'}
            aria-current={isNav && committed ? 'page' : undefined}
            aria-label={item.ariaLabel ?? item.label}
            title={item.title ?? item.label}
            onClick={() => handleTabClick(item, idx)}
            sx={{
              appearance: 'none',
              cursor: 'pointer',
              position: 'relative',
              zIndex: 1,
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '4px',
              minHeight: height,
              height,
              px: 0.5,
              minWidth: 0,
              borderRadius: '999px',
              border: 'none',
              backgroundColor: 'transparent',
              color: active ? tok.accent.onGlassText : tok.text.secondary,
              fontFamily: 'inherit',
              fontSize,
              fontWeight: active ? 800 : 600,
              textAlign: 'center',
              whiteSpace: 'nowrap',
              fontVariantNumeric: 'tabular-nums',
              touchAction: 'none',
              transition: `color ${tok.motion.duration.fast}ms ${tok.motion.easing}, transform ${tok.motion.duration.fast}ms ${tok.motion.easing}`,
              '@media (hover: hover) and (pointer: fine)': {
                '&:hover': {
                  color: active ? tok.accent.onGlassText : tok.text.primary,
                },
              },
              '&::after': {
                content: '""',
                position: 'absolute',
                left: 0,
                right: 0,
                top: '50%',
                transform: 'translateY(-50%)',
                height: `max(100%, ${MIN_TAP_SIZE}px)`,
              },
              '&:active': {
                transform: tok.press.button,
              },
            }}
          >
            <Box
              component="span"
              sx={{
                display: 'block',
                minWidth: 0,
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap',
              }}
            >
              {labelText}
            </Box>
            {item.dot && (
              <Box
                component="span"
                data-testid={item.dotTestId}
                aria-hidden="true"
                sx={{
                  width: 6,
                  height: 6,
                  borderRadius: '50%',
                  backgroundColor: tok.amber.solid,
                  flexShrink: 0,
                }}
              />
            )}
          </Box>
        );
      })}
    </Box>
  );
};

export default LiquidSegmentedBar;
