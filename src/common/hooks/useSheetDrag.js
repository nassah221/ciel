import { useCallback, useEffect, useMemo, useRef } from 'react';

const findTouchById = (touchList, id) => {
  if (!touchList) return null;
  for (let i = 0; i < touchList.length; i += 1) {
    if (touchList[i].identifier === id) return touchList[i];
  }
  return null;
};

const DEFAULT_EXCLUDED_SELECTOR = '.MuiSlider-root, input, textarea, select, [data-no-drag]';

/**
 * Shared 1:1 vertical touch + mouse drag tracker for sheets and docks.
 *
 * Handles 6px vertical slop disambiguation, horizontal scroll yield, rAF move coalescing,
 * guaranteed `stopScheduledMove(true)` flush on release, 100ms velocity sampling,
 * passive-false `touchmove` scroll locking, `window.blur` recovery, and click suppression.
 */
export const useSheetDrag = ({
  enabled = true,
  containerRef,
  isExcludedTarget,
  slopPx = 6,
  velocityWindowMs = 100,
  onDragStart,
  onDragLock,
  onDragMove,
  onDragEnd,
  onDragCancel,
} = {}) => {
  const dragRef = useRef({
    active: false,
    locked: false,
    touchId: null,
    startX: 0,
    startY: 0,
    lastX: 0,
    lastY: 0,
    samples: [],
  });
  const moveRafRef = useRef(0);
  const pendingPointRef = useRef({ x: 0, y: 0 });
  const suppressClickUntilRef = useRef(0);
  const mouseCleanupRef = useRef(null);

  const callbacksRef = useRef({
    enabled,
    isExcludedTarget,
    slopPx,
    velocityWindowMs,
    onDragStart,
    onDragLock,
    onDragMove,
    onDragEnd,
    onDragCancel,
  });
  callbacksRef.current = {
    enabled,
    isExcludedTarget,
    slopPx,
    velocityWindowMs,
    onDragStart,
    onDragLock,
    onDragMove,
    onDragEnd,
    onDragCancel,
  };

  const applyMove = useCallback((clientX, clientY) => {
    const st = dragRef.current;
    if (!st.active) return;
    const {
      slopPx: slop,
      velocityWindowMs: winMs,
      onDragLock: onLock,
      onDragMove: onMove,
    } = callbacksRef.current;
    const now = performance.now();
    st.samples.push({ y: clientY, t: now });
    while (st.samples.length > 1 && now - st.samples[0].t > winMs) {
      st.samples.shift();
    }

    const dx = clientX - st.startX;
    const dy = clientY - st.startY;
    if (!st.locked) {
      if (Math.abs(dx) > 9 && Math.abs(dx) > Math.abs(dy) * 1.2) {
        st.active = false;
        st.touchId = null;
        return;
      }
      if (Math.abs(dy) < slop) return;
      st.locked = true;
      onLock?.({ clientX, clientY, dx, dy });
    }

    st.lastX = clientX;
    st.lastY = clientY;
    onMove?.({ clientX, clientY, dx, dy });
  }, []);

  const flushScheduledMove = useCallback(() => {
    moveRafRef.current = 0;
    const { x, y } = pendingPointRef.current;
    applyMove(x, y);
  }, [applyMove]);

  const scheduleMove = useCallback(
    (clientX, clientY) => {
      pendingPointRef.current = { x: clientX, y: clientY };
      if (!moveRafRef.current) {
        moveRafRef.current = requestAnimationFrame(flushScheduledMove);
      }
    },
    [flushScheduledMove],
  );

  const stopScheduledMove = useCallback(
    (flush = false) => {
      if (moveRafRef.current) {
        cancelAnimationFrame(moveRafRef.current);
        moveRafRef.current = 0;
        if (flush) {
          const { x, y } = pendingPointRef.current;
          applyMove(x, y);
        }
      }
    },
    [applyMove],
  );

  const beginTrack = useCallback((clientX, clientY, target, touchId = null) => {
    const cb = callbacksRef.current;
    if (!cb.enabled || dragRef.current.active) return false;
    const excluded = cb.isExcludedTarget
      ? cb.isExcludedTarget(target)
      : Boolean(target?.closest?.(DEFAULT_EXCLUDED_SELECTOR));
    if (excluded) return false;

    if (cb.onDragStart?.({ clientX, clientY, target }) === false) {
      return false;
    }

    dragRef.current = {
      active: true,
      locked: false,
      touchId,
      startX: clientX,
      startY: clientY,
      lastX: clientX,
      lastY: clientY,
      samples: [{ y: clientY, t: performance.now() }],
    };
    return true;
  }, []);

  const finishTrack = useCallback((endY, target) => {
    const st = dragRef.current;
    if (!st.active) return;
    st.active = false;
    st.touchId = null;
    const wasLocked = st.locked;
    st.locked = false;

    const finalY = endY ?? st.lastY;
    const now = performance.now();
    const dy = finalY - st.startY;
    st.samples.push({ y: finalY, t: now });
    const winMs = callbacksRef.current.velocityWindowMs;
    const windowSamples = st.samples.filter((s) => now - s.t <= winMs);
    const anchor = windowSamples.length ? windowSamples[0] : { y: finalY, t: now };
    const dt = Math.max(0.012, (now - anchor.t) / 1000);
    const vyPxPerSec = (finalY - anchor.y) / dt;

    if (wasLocked) {
      suppressClickUntilRef.current = now + 260;
    }

    callbacksRef.current.onDragEnd?.({
      clientY: finalY,
      dy,
      vyPxPerSec,
      wasLocked,
      target,
    });
  }, []);

  const cancelTrack = useCallback(() => {
    stopScheduledMove(false);
    mouseCleanupRef.current?.();
    const st = dragRef.current;
    if (!st.active) return;
    const wasLocked = st.locked;
    st.active = false;
    st.touchId = null;
    st.locked = false;
    st.samples = [];
    callbacksRef.current.onDragCancel?.({ wasLocked });
  }, [stopScheduledMove]);

  const handleTouchStart = useCallback(
    (e) => {
      if (dragRef.current.active || (e.touches && e.touches.length !== 1)) return;
      const touch = e.changedTouches?.[0] || e.touches?.[0];
      if (!touch) return;
      beginTrack(touch.clientX, touch.clientY, e.target, touch.identifier);
    },
    [beginTrack],
  );

  const handleTouchMove = useCallback(
    (e) => {
      const st = dragRef.current;
      if (!st.active || st.touchId == null) return;
      const touch = findTouchById(e.touches, st.touchId);
      if (touch) scheduleMove(touch.clientX, touch.clientY);
    },
    [scheduleMove],
  );

  const handleTouchEnd = useCallback(
    (e) => {
      const st = dragRef.current;
      if (!st.active) return;
      stopScheduledMove(true);
      if (st.touchId != null) {
        const touch = findTouchById(e.changedTouches, st.touchId);
        if (!touch) return;
        finishTrack(touch.clientY, e.target);
      } else {
        finishTrack(e.changedTouches?.[0]?.clientY, e.target);
      }
    },
    [finishTrack, stopScheduledMove],
  );

  const handleMouseDown = useCallback(
    (e) => {
      if (e.button !== 0 || dragRef.current.active) return;
      mouseCleanupRef.current?.();
      if (!beginTrack(e.clientX, e.clientY, e.target, null)) return;
      const onMove = (ev) => scheduleMove(ev.clientX, ev.clientY);
      const cleanup = () => {
        window.removeEventListener('mousemove', onMove);
        window.removeEventListener('mouseup', onUp);
        mouseCleanupRef.current = null;
      };
      const onUp = (ev) => {
        stopScheduledMove(true);
        cleanup();
        finishTrack(ev.clientY, ev.target);
      };
      mouseCleanupRef.current = cleanup;
      window.addEventListener('mousemove', onMove);
      window.addEventListener('mouseup', onUp);
    },
    [beginTrack, finishTrack, scheduleMove, stopScheduledMove],
  );

  const handleClickCapture = useCallback((e) => {
    if (performance.now() < suppressClickUntilRef.current) {
      e.stopPropagation();
      e.preventDefault();
    }
  }, []);

  useEffect(() => {
    const el = containerRef?.current;
    if (!el || !enabled) return undefined;
    const onTouchMove = (e) => {
      if (dragRef.current.locked) {
        e.preventDefault();
      }
    };
    el.addEventListener('touchmove', onTouchMove, { passive: false });
    return () => el.removeEventListener('touchmove', onTouchMove);
  }, [containerRef, enabled]);

  useEffect(() => {
    window.addEventListener('blur', cancelTrack);
    return () => {
      window.removeEventListener('blur', cancelTrack);
      mouseCleanupRef.current?.();
      if (moveRafRef.current) {
        cancelAnimationFrame(moveRafRef.current);
        moveRafRef.current = 0;
      }
    };
  }, [cancelTrack]);

  const dragHandlers = useMemo(
    () => ({
      onTouchStart: handleTouchStart,
      onTouchMove: handleTouchMove,
      onTouchEnd: handleTouchEnd,
      onTouchCancel: cancelTrack,
      onMouseDown: handleMouseDown,
      onClickCapture: handleClickCapture,
    }),
    [
      cancelTrack,
      handleClickCapture,
      handleMouseDown,
      handleTouchEnd,
      handleTouchMove,
      handleTouchStart,
    ],
  );

  return {
    dragRef,
    dragHandlers,
    cancelDrag: cancelTrack,
    suppressClick: (ms = 260) => {
      suppressClickUntilRef.current = performance.now() + ms;
    },
  };
};
