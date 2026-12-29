import { startTransition, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Box, Card, useTheme } from '@mui/material';
import { useDispatch, useSelector } from 'react-redux';
import { animateSpring, project } from '../../util/fluidPhysics';
import { triggerHaptic } from '../../util/haptics';
import {
  notifySheetDetentChange,
  setSheetInteracting,
  setStageSheetHeight,
} from '../../util/viewportStage';
import { useSheetDrag } from '../../hooks/useSheetDrag';
import { onMapInstance } from '../../../map/core/mapInstance';
import { uiActions } from '../../../store';
import { computeSheetFrame } from './sheetFrameMath';

const INTERACTIVE_SELECTOR = 'button, a, input, [role="button"], [data-sheet-handle]';

/**
 * Decoupled 3-sibling detent sheet shell for StatusCard.
 *
 * Architectural invariants (zero mode-switching between rest and motion):
 *  1. `sheetWrapRef` ONLY translates (`translate3d`) — it NEVER sets `opacity < 1` or
 *     `will-change: opacity`, preserving the CSS Backdrop Root at all times.
 *  2. `glassPlateRef` is a childless leaf sibling carrying `backdrop-filter` + `cardInnerRim`.
 *     `cardShadowRef` is a real 24px rounded shadow sibling (zero `scaleY` distortion).
 *     `cardRef` is a hardware-clipped `overflow: hidden; border-radius: 24px` viewport
 *     with ZERO `clip-path` and ZERO `backdrop-filter`.
 *  3. `stageRef` inside `cardRef` stays `width: 100%; height: auto` with `contain: layout style`
 *     so animating `cardRef.style.height` never re-lays out card descendants, and observing
 *     `stageRef` keeps `expH`/`peekH`/`extraFullH` live even while collapsed.
 *  4. One single-scalar coordinate `rawH` (in CSS px) drives every state (dismiss tug,
 *     collapsed peek, expanded, expandedFull, and upward elastic float) through one
 *     interruptible velocity-preserving pixel-domain spring.
 */
const DetentSheetShell = ({
  deviceId,
  hasDevice,
  hidden = false,
  modalOpen = false,
  hasExtraMetrics = false,
  extraMetricCount = 0,
  onClose,
  onSettled,
  cardRef: externalCardRef,
  stageRef: externalStageRef,
  lampAtmosphereRef: externalLampAtmosphereRef,
  rayLightingRef: externalRayLightingRef,
  isInteractingRef: externalInteractingRef,
  isCollapsedRef: externalCollapsedRef,
  extraWrapRef,
  extraContentMoverRef,
  extraInnerRef,
  actionsWrapRef,
  backdropContent,
  peekContent,
  expandedContent,
  classes,
}) => {
  const theme = useTheme();
  const tok = theme.tokens;
  const ease = tok.motion.easing;
  const fast = tok.motion.duration.fast;
  const base = tok.motion.duration.base;
  const dispatch = useDispatch();
  const sheetCommand = useSelector((state) => state.ui.sheetCommand);

  const [collapsed, setCollapsed] = useState(false);
  const [expandedFull, setExpandedFull] = useState(false);
  const [entered, setEntered] = useState(false);
  const [closing, setClosing] = useState(false);

  const internalInteractingRef = useRef(false);
  const isInteractingRef = externalInteractingRef || internalInteractingRef;
  const internalCollapsedRef = useRef(false);
  const isCollapsedRef = externalCollapsedRef || internalCollapsedRef;

  const sheetWrapRef = useRef(null);
  const cardShadowRef = useRef(null);
  const upperShadowMoverRef = useRef(null);
  const glassPlateRef = useRef(null);
  const internalCardRef = useRef(null);
  const cardRef = externalCardRef || internalCardRef;
  const cardMoverRef = useRef(null);
  const upperRimMoverRef = useRef(null);
  const internalStageRef = useRef(null);
  const stageRef = externalStageRef || internalStageRef;
  const internalLampAtmosphereRef = useRef(null);
  const lampAtmosphereRef = externalLampAtmosphereRef || internalLampAtmosphereRef;
  const internalRayLightingRef = useRef(null);
  const rayLightingRef = externalRayLightingRef || internalRayLightingRef;
  const handleWrapRef = useRef(null);
  const peekWrapRef = useRef(null);
  const expandedWrapRef = useRef(null);

  const cancelSpringRef = useRef(null);
  const transitionClearRafRef = useRef(0);
  const dismissAnimsRef = useRef([]);
  const dismissTimerRef = useRef(null);
  const closingRef = useRef(false);
  const prevDeviceIdRef = useRef(null);
  const reportedInitialHeightRef = useRef(false);
  // Seed with current Redux command seq so a fresh mount never replays an already-dispatched
  // `requestExpandSheet` on Frame 0 (which synchronously sets `entered = true` and skips
  // the slide-up entrance transition).
  const lastCommandSeqRef = useRef(sheetCommand?.seq ?? 0);
  const hasExtraMetricsRef = useRef(hasExtraMetrics);
  hasExtraMetricsRef.current = hasExtraMetrics;

  // Single authoritative live physics state (never lags behind startTransition React state).
  const engineRef = useRef({
    detent: 'expanded', // 'collapsed' | 'expanded' | 'expandedFull'
    phase: 'idle', // 'idle' | 'dragging' | 'springing'
    h: 340,
    vh: 0,
    peekH: 76,
    expH: 340,
    extraFullH: 0,
    lockH: 340,
    motionLocked: false,
    measured: false,
  });

  // Per-frame DOM write cache so unchanged style strings are never redundantly applied.
  const lastAppliedRef = useRef({});

  const dragRef = useRef({
    startedDetent: 'expanded',
    dragOriginY: 0,
    startH: 340,
    caughtSpring: false,
    dismissDrag: false,
  });

  const cancelDismissAnims = useCallback(() => {
    const anims = dismissAnimsRef.current;
    if (anims.length) {
      for (let i = 0; i < anims.length; i += 1) {
        try {
          anims[i].cancel();
        } catch {
          // Ignore already cancelled animations
        }
      }
      dismissAnimsRef.current = [];
    }
    clearTimeout(dismissTimerRef.current);
    dismissTimerRef.current = null;
  }, []);

  const clearSiblingOpacity = useCallback(() => {
    if (cardShadowRef.current) cardShadowRef.current.style.opacity = '';
    if (glassPlateRef.current) glassPlateRef.current.style.opacity = '';
    if (cardRef.current) cardRef.current.style.opacity = '';
  }, [cardRef]);

  const setSiblingOpacity = useCallback(
    (opStr) => {
      if (cardShadowRef.current) cardShadowRef.current.style.opacity = opStr;
      if (glassPlateRef.current) glassPlateRef.current.style.opacity = opStr;
      if (cardRef.current) cardRef.current.style.opacity = opStr;
    },
    [cardRef],
  );

  const restoreSheetTransitionNextFrame = useCallback(() => {
    if (transitionClearRafRef.current) {
      cancelAnimationFrame(transitionClearRafRef.current);
      transitionClearRafRef.current = 0;
    }
    if (sheetWrapRef.current && typeof requestAnimationFrame === 'function') {
      transitionClearRafRef.current = requestAnimationFrame(() => {
        transitionClearRafRef.current = 0;
        if (sheetWrapRef.current && engineRef.current.phase === 'idle') {
          sheetWrapRef.current.style.transition = '';
        }
      });
    }
  }, []);

  // Single-authority setter for detent layer visibility/opacity/pointer-events.
  const applySettledLayerVisibility = useCallback(
    (isCollapsed) => {
      const expOp = isCollapsed ? '0' : '1';
      const expVis = isCollapsed ? 'hidden' : 'visible';
      const peekOp = isCollapsed ? '1' : '0';
      const peekVis = isCollapsed ? 'visible' : 'hidden';
      if (lampAtmosphereRef.current) {
        lampAtmosphereRef.current.style.opacity = expOp;
        lampAtmosphereRef.current.style.visibility = expVis;
      }
      if (rayLightingRef.current) {
        rayLightingRef.current.style.opacity = expOp;
        rayLightingRef.current.style.visibility = expVis;
      }
      if (expandedWrapRef.current) {
        expandedWrapRef.current.style.opacity = expOp;
        expandedWrapRef.current.style.visibility = expVis;
        expandedWrapRef.current.style.pointerEvents = isCollapsed ? 'none' : 'auto';
      }
      if (peekWrapRef.current) {
        peekWrapRef.current.style.opacity = peekOp;
        peekWrapRef.current.style.visibility = peekVis;
        peekWrapRef.current.style.pointerEvents = isCollapsed ? 'auto' : 'none';
      }
    },
    [lampAtmosphereRef, rayLightingRef],
  );

  const getDetentTargetH = useCallback((detent) => {
    const e = engineRef.current;
    if (detent === 'collapsed') return e.peekH;
    if (detent === 'expandedFull' && hasExtraMetricsRef.current && e.extraFullH > 0) {
      return e.expH + e.extraFullH;
    }
    return e.expH;
  }, []);

  const measureGeometry = useCallback(() => {
    const e = engineRef.current;
    const stageEl = stageRef.current;
    if (!stageEl) return e;

    const handleH = handleWrapRef.current?.getBoundingClientRect().height || 0;
    const peekSlotH = peekWrapRef.current?.getBoundingClientRect().height || 58;
    const stageH = stageEl.getBoundingClientRect().height || 0;

    const extraWrap = extraWrapRef?.current;
    const extraContentEl =
      extraContentMoverRef?.current ||
      extraWrap?.firstElementChild ||
      extraInnerRef?.current ||
      null;
    const extraFullH =
      hasExtraMetricsRef.current && extraContentEl
        ? Math.max(0, extraContentEl.getBoundingClientRect().height)
        : 0;
    const currentExtraH = extraWrap ? extraWrap.getBoundingClientRect().height : 0;

    let baseExpH = stageH > 80 ? Math.max(80, stageH - currentExtraH) : e.expH;
    if (typeof window !== 'undefined' && window.innerWidth < 900) {
      const maxMobileH = Math.max(120, window.innerHeight - 168);
      baseExpH = Math.min(baseExpH, maxMobileH);
    }

    const peekH = Math.min(baseExpH - 20, Math.max(54, handleH + peekSlotH));
    e.peekH = peekH;
    e.expH = Math.max(peekH + 20, baseExpH);
    e.extraFullH = extraFullH;
    e.measured = true;
    return e;
  }, [extraContentMoverRef, extraInnerRef, extraWrapRef, stageRef]);

  // Lock stationary clip height ONCE at gesture/spring start and pre-promote compositor
  // layers so every drag/spring frame moves purely via subpixel GPU translate3d + opacity
  // with zero layout on cardRef/LampFog and zero mid-drag RenderSurface FBO allocation.
  const enterMotionLock = useCallback(
    (e) => {
      const lockH = Math.max(e.expH + (hasExtraMetricsRef.current ? e.extraFullH : 0), e.peekH);
      if (e.motionLocked && Math.abs(e.lockH - lockH) < 0.5) return;
      e.motionLocked = true;
      e.lockH = lockH;
      lastAppliedRef.current = {};
      setSheetInteracting(true);

      if (cardRef.current) {
        cardRef.current.style.height = `${lockH.toFixed(2)}px`;
        cardRef.current.style.pointerEvents = 'none';
      }
      if (hasExtraMetricsRef.current && e.extraFullH > 0 && extraWrapRef?.current) {
        extraWrapRef.current.style.transition = 'none';
        extraWrapRef.current.style.height = `${e.extraFullH.toFixed(2)}px`;
      }
      if (cardMoverRef.current) cardMoverRef.current.style.willChange = 'transform';
      if (upperShadowMoverRef.current) upperShadowMoverRef.current.style.willChange = 'transform';
      if (upperRimMoverRef.current) upperRimMoverRef.current.style.willChange = 'transform';
      if (extraContentMoverRef?.current)
        extraContentMoverRef.current.style.willChange = 'transform';
      if (actionsWrapRef?.current) actionsWrapRef.current.style.willChange = 'transform';
      if (lampAtmosphereRef.current) lampAtmosphereRef.current.style.willChange = 'opacity';
      if (rayLightingRef.current) rayLightingRef.current.style.willChange = 'opacity';
      if (expandedWrapRef.current) expandedWrapRef.current.style.willChange = 'opacity';
      if (peekWrapRef.current) peekWrapRef.current.style.willChange = 'opacity';
    },
    [
      actionsWrapRef,
      cardRef,
      extraContentMoverRef,
      extraWrapRef,
      lampAtmosphereRef,
      rayLightingRef,
    ],
  );

  // Release temporary motion locks and will-change hints on settle/cancel so idle GPU
  // memory stays minimal and G3b resting willChangeCount remains 0.
  const exitMotionLock = useCallback(() => {
    const e = engineRef.current;
    e.motionLocked = false;
    lastAppliedRef.current = {};
    setSheetInteracting(false);

    if (cardRef.current) {
      cardRef.current.style.pointerEvents = '';
    }
    if (glassPlateRef.current) {
      glassPlateRef.current.style.transform = '';
    }
    if (cardMoverRef.current) {
      cardMoverRef.current.style.transform = '';
      cardMoverRef.current.style.willChange = '';
    }
    if (upperShadowMoverRef.current) {
      upperShadowMoverRef.current.style.transform = '';
      upperShadowMoverRef.current.style.willChange = '';
    }
    if (upperRimMoverRef.current) {
      upperRimMoverRef.current.style.transform = '';
      upperRimMoverRef.current.style.willChange = '';
    }
    if (extraContentMoverRef?.current) {
      extraContentMoverRef.current.style.transform = '';
      extraContentMoverRef.current.style.willChange = '';
    }
    if (actionsWrapRef?.current) {
      actionsWrapRef.current.style.transform = '';
      actionsWrapRef.current.style.willChange = '';
    }
    if (lampAtmosphereRef.current) lampAtmosphereRef.current.style.willChange = '';
    if (rayLightingRef.current) rayLightingRef.current.style.willChange = '';
    if (expandedWrapRef.current) expandedWrapRef.current.style.willChange = '';
    if (peekWrapRef.current) peekWrapRef.current.style.willChange = '';
  }, [actionsWrapRef, cardRef, extraContentMoverRef, lampAtmosphereRef, rayLightingRef]);

  // Pure GPU-subpixel DOM projection of scalar `rawH` — zero cardRef height mutation,
  // zero shadow/rim repaint, zero clip-path, zero scaleY, zero ancestor opacity.
  const renderFrame = useCallback(
    (rawH, { dismissDrag = false } = {}) => {
      const e = engineRef.current;
      if (!e.motionLocked) {
        enterMotionLock(e);
      }
      const frame = computeSheetFrame(rawH, {
        peekH: e.peekH,
        expH: e.expH,
        extraFullH: e.extraFullH,
        hasExtraMetrics: hasExtraMetricsRef.current,
        dismissDrag,
      });
      const last = lastAppliedRef.current;

      const sheetTr =
        Math.abs(frame.sheetY) > 0.05 ? `translate3d(0, ${frame.sheetY.toFixed(3)}px, 0)` : '';
      if (sheetWrapRef.current && last.sheetTr !== sheetTr) {
        last.sheetTr = sheetTr;
        sheetWrapRef.current.style.transition = 'none';
        sheetWrapRef.current.style.transform = sheetTr;
      }

      const delta = Math.max(0, e.lockH - frame.visH);
      const deltaTr =
        delta > 0.005 ? `translate3d(0, ${delta.toFixed(3)}px, 0)` : 'translate3d(0, 0px, 0)';
      if (last.deltaTr !== deltaTr) {
        last.deltaTr = deltaTr;
        if (cardMoverRef.current) cardMoverRef.current.style.transform = deltaTr;
        if (upperShadowMoverRef.current) upperShadowMoverRef.current.style.transform = deltaTr;
        if (upperRimMoverRef.current) upperRimMoverRef.current.style.transform = deltaTr;
        if (glassPlateRef.current) glassPlateRef.current.style.transform = deltaTr;
      }

      const fadeOpStr = frame.fadeOp < 0.999 ? frame.fadeOp.toFixed(3) : '';
      if (last.fadeOpStr !== fadeOpStr) {
        last.fadeOpStr = fadeOpStr;
        if (fadeOpStr) {
          setSiblingOpacity(fadeOpStr);
        } else {
          clearSiblingOpacity();
        }
      }

      if (hasExtraMetricsRef.current && e.extraFullH > 0) {
        const extraShift = Math.max(0, e.extraFullH - frame.extraH);
        const extraTr =
          extraShift > 0.005
            ? `translate3d(0, -${extraShift.toFixed(3)}px, 0)`
            : 'translate3d(0, 0px, 0)';
        if (last.extraTr !== extraTr) {
          last.extraTr = extraTr;
          if (extraContentMoverRef?.current) {
            extraContentMoverRef.current.style.transform = extraTr;
          }
          if (actionsWrapRef?.current) {
            actionsWrapRef.current.style.transform = extraTr;
          }
        }
        const extraOpStr = frame.extraOp.toFixed(3);
        if (extraWrapRef?.current && last.extraOpStr !== extraOpStr) {
          last.extraOpStr = extraOpStr;
          extraWrapRef.current.style.opacity = extraOpStr;
        }
      }

      const expVis = frame.expOp > 0.01 ? 'visible' : 'hidden';
      const expOpStr = frame.expOp.toFixed(3);
      if (expandedWrapRef.current) {
        if (last.expVis !== expVis) {
          last.expVis = expVis;
          expandedWrapRef.current.style.visibility = expVis;
        }
        if (last.expOpStr !== expOpStr) {
          last.expOpStr = expOpStr;
          expandedWrapRef.current.style.opacity = expOpStr;
        }
      }

      const fogVis = frame.fogOp > 0.01 ? 'visible' : 'hidden';
      const fogOpStr = frame.fogOp.toFixed(3);
      if (last.fogVis !== fogVis) {
        last.fogVis = fogVis;
        if (lampAtmosphereRef.current) lampAtmosphereRef.current.style.visibility = fogVis;
        if (rayLightingRef.current) rayLightingRef.current.style.visibility = fogVis;
      }
      if (last.fogOpStr !== fogOpStr) {
        last.fogOpStr = fogOpStr;
        if (lampAtmosphereRef.current) lampAtmosphereRef.current.style.opacity = fogOpStr;
        if (rayLightingRef.current) rayLightingRef.current.style.opacity = fogOpStr;
      }

      const peekVis = frame.peekOp > 0.01 ? 'visible' : 'hidden';
      const peekOpStr = frame.peekOp.toFixed(3);
      if (peekWrapRef.current) {
        if (last.peekVis !== peekVis) {
          last.peekVis = peekVis;
          peekWrapRef.current.style.visibility = peekVis;
        }
        if (last.peekOpStr !== peekOpStr) {
          last.peekOpStr = peekOpStr;
          peekWrapRef.current.style.opacity = peekOpStr;
        }
      }

      setStageSheetHeight(frame.clearance, { animated: false, live: true });
      return frame;
    },
    [
      actionsWrapRef,
      clearSiblingOpacity,
      enterMotionLock,
      extraContentMoverRef,
      extraWrapRef,
      lampAtmosphereRef,
      rayLightingRef,
      setSiblingOpacity,
    ],
  );

  const settleToDetent = useCallback(
    (targetDetent) => {
      const e = engineRef.current;
      const isCollapsed = targetDetent === 'collapsed';
      const isFull =
        targetDetent === 'expandedFull' && hasExtraMetricsRef.current && e.extraFullH > 0;
      const finalDetent = isCollapsed ? 'collapsed' : isFull ? 'expandedFull' : 'expanded';
      const finalH = getDetentTargetH(finalDetent);

      e.detent = finalDetent;
      e.phase = 'idle';
      e.h = finalH;
      e.vh = 0;
      isInteractingRef.current = false;
      isCollapsedRef.current = isCollapsed;
      exitMotionLock();

      if (sheetWrapRef.current) {
        sheetWrapRef.current.style.transition = 'none';
        sheetWrapRef.current.style.transform = '';
      }
      clearSiblingOpacity();

      if (extraWrapRef?.current) {
        extraWrapRef.current.style.transition = '';
        extraWrapRef.current.style.height = isFull ? `${e.extraFullH.toFixed(2)}px` : '0px';
        extraWrapRef.current.style.opacity = isFull ? '1' : '0';
      }

      if (cardRef.current) {
        cardRef.current.removeAttribute('data-sheet-morphing');
        cardRef.current.removeAttribute('data-sheet-dragging');
        if (isCollapsed) {
          cardRef.current.setAttribute('data-sheet-collapsed', 'true');
          cardRef.current.style.height = `${e.peekH.toFixed(2)}px`;
        } else {
          cardRef.current.removeAttribute('data-sheet-collapsed');
          cardRef.current.style.height = '';
        }
      }

      if (handleWrapRef.current) {
        handleWrapRef.current.setAttribute('aria-expanded', String(!isCollapsed));
      }

      applySettledLayerVisibility(isCollapsed);
      setStageSheetHeight(finalH, { animated: false });
      restoreSheetTransitionNextFrame();

      startTransition(() => {
        setCollapsed(isCollapsed);
        setExpandedFull(isFull);
      });
      onSettled?.();
    },
    [
      applySettledLayerVisibility,
      cardRef,
      clearSiblingOpacity,
      exitMotionLock,
      extraWrapRef,
      getDetentTargetH,
      isCollapsedRef,
      isInteractingRef,
      onSettled,
      restoreSheetTransitionNextFrame,
    ],
  );

  const cancelActiveSpring = useCallback(
    ({ keepLive = false } = {}) => {
      let hadActive = false;
      if (cancelSpringRef.current) {
        cancelSpringRef.current();
        cancelSpringRef.current = null;
        hadActive = true;
      }
      if (!keepLive && engineRef.current.phase !== 'idle') {
        engineRef.current.phase = 'idle';
        engineRef.current.vh = 0;
        isInteractingRef.current = false;
        exitMotionLock();
        if (cardRef.current) {
          cardRef.current.removeAttribute('data-sheet-morphing');
          cardRef.current.removeAttribute('data-sheet-dragging');
        }
        restoreSheetTransitionNextFrame();
      }
      return hadActive;
    },
    [cardRef, exitMotionLock, isInteractingRef, restoreSheetTransitionNextFrame],
  );

  const animateToDetent = useCallback(
    (targetDetent, { velocityPxPerSec = 0, fromDrag = false, preserveVelocity = false } = {}) => {
      if (closingRef.current) return;
      if (transitionClearRafRef.current) {
        cancelAnimationFrame(transitionClearRafRef.current);
        transitionClearRafRef.current = 0;
      }

      const wasRunning = engineRef.current.phase !== 'idle';
      const liveVh = engineRef.current.vh;
      if (cancelSpringRef.current) {
        cancelSpringRef.current();
        cancelSpringRef.current = null;
      }

      const e =
        wasRunning && engineRef.current.motionLocked ? engineRef.current : measureGeometry();
      const resolvedDetent =
        targetDetent === 'expandedFull' && (!hasExtraMetricsRef.current || e.extraFullH <= 0)
          ? 'expanded'
          : targetDetent;

      if (!wasRunning && e.detent === resolvedDetent) {
        const expectedH = getDetentTargetH(resolvedDetent);
        if (Math.abs(e.h - expectedH) < 0.75) return;
      }

      const fromH = wasRunning ? e.h : getDetentTargetH(e.detent);
      const toH = getDetentTargetH(resolvedDetent);
      const isTargetCollapsed = resolvedDetent === 'collapsed';

      // Commit intent, hit-testing, ARIA, and Redux detent IMMEDIATELY (0ms dead-button
      // lockout and synchronized MapLibre camera glide).
      e.detent = resolvedDetent;
      e.h = fromH;
      isCollapsedRef.current = isTargetCollapsed;
      if (handleWrapRef.current) {
        handleWrapRef.current.setAttribute('aria-expanded', String(!isTargetCollapsed));
      }
      if (expandedWrapRef.current) {
        expandedWrapRef.current.style.pointerEvents = isTargetCollapsed ? 'none' : 'auto';
      }
      if (peekWrapRef.current) {
        peekWrapRef.current.style.pointerEvents = isTargetCollapsed ? 'auto' : 'none';
      }
      // Start the spring-matched map camera glide immediately on Frame 0 and defer the
      // Redux detent state sync into startTransition so Frame 0 never stalls on React.
      notifySheetDetentChange(isTargetCollapsed);
      startTransition(() => {
        dispatch(uiActions.setSheetDetent(isTargetCollapsed ? 'collapsed' : 'expanded'));
      });

      if (Math.abs(toH - fromH) < 0.5 && Math.abs(velocityPxPerSec) < 20 && !preserveVelocity) {
        settleToDetent(resolvedDetent);
        return;
      }

      e.phase = 'springing';
      isInteractingRef.current = true;
      if (cardRef.current) {
        cardRef.current.setAttribute('data-sheet-morphing', 'true');
        cardRef.current.removeAttribute('data-sheet-dragging');
      }
      enterMotionLock(e);
      renderFrame(fromH, { dismissDrag: false });

      const initialVh = fromDrag ? -velocityPxPerSec : preserveVelocity && wasRunning ? liveVh : 0;
      const hasMomentum = fromDrag && Math.abs(velocityPxPerSec) > 80;
      const dampingRatio = hasMomentum ? 0.92 : 1.0;
      const response = fromDrag ? 0.21 : 0.22;

      let settled = false;
      const cancel = animateSpring({
        from: fromH,
        to: toH,
        velocity: initialVh,
        dampingRatio,
        response,
        precision: 0.5,
        velocityPrecision: 14,
        onUpdate: (nextH, nextVh) => {
          e.h = nextH;
          e.vh = nextVh;
          renderFrame(nextH, { dismissDrag: false });
        },
        onComplete: () => {
          settled = true;
          cancelSpringRef.current = null;
          settleToDetent(resolvedDetent);
        },
      });
      if (!settled) {
        cancelSpringRef.current = cancel;
      }
    },
    [
      cardRef,
      dispatch,
      enterMotionLock,
      getDetentTargetH,
      isCollapsedRef,
      isInteractingRef,
      measureGeometry,
      renderFrame,
      settleToDetent,
    ],
  );

  // Unmount cleanup
  useEffect(
    () => () => {
      cancelActiveSpring();
      setSheetInteracting(false);
      if (transitionClearRafRef.current) {
        cancelAnimationFrame(transitionClearRafRef.current);
        transitionClearRafRef.current = 0;
      }
      cancelDismissAnims();
      setStageSheetHeight(0, { animated: true, durationMs: fast, easing: ease });
    },
    [cancelActiveSpring, cancelDismissAnims, ease, fast],
  );

  // Ensure hide transitions are never blocked by a pending transition-clear rAF.
  // While `closing` is active, WAAPI / inline dismiss styles own `sheetWrapRef.style.transition`.
  useLayoutEffect(() => {
    if (!hidden && !closing) return;
    if (transitionClearRafRef.current) {
      cancelAnimationFrame(transitionClearRafRef.current);
      transitionClearRafRef.current = 0;
    }
    if (hidden && !closing && sheetWrapRef.current) {
      sheetWrapRef.current.style.transition = '';
    }
  }, [hidden, closing]);

  // Slide-up entrance only when opening from closed; switching vehicles stays docked cleanly.
  useLayoutEffect(() => {
    const wasOpen = Boolean(prevDeviceIdRef.current);
    prevDeviceIdRef.current = deviceId;

    // Cancel any in-flight spring or dismiss animations before resetting for the new vehicle.
    cancelActiveSpring();
    exitMotionLock();
    cancelDismissAnims();
    closingRef.current = false;

    const e = engineRef.current;
    e.detent = 'expanded';
    e.phase = 'idle';
    e.vh = 0;
    e.measured = false;
    isInteractingRef.current = false;
    isCollapsedRef.current = false;

    setClosing(false);
    setCollapsed(false);
    setExpandedFull(false);

    if (sheetWrapRef.current) {
      sheetWrapRef.current.style.transition = 'none';
      sheetWrapRef.current.style.transform = '';
    }
    clearSiblingOpacity();

    if (extraWrapRef?.current) {
      extraWrapRef.current.style.transition = '';
      extraWrapRef.current.style.height = '0px';
      extraWrapRef.current.style.opacity = '0';
    }
    if (cardRef.current) {
      cardRef.current.removeAttribute('data-sheet-morphing');
      cardRef.current.removeAttribute('data-sheet-dragging');
      cardRef.current.removeAttribute('data-sheet-collapsed');
      cardRef.current.style.height = '';
    }
    if (handleWrapRef.current) {
      handleWrapRef.current.setAttribute('aria-expanded', 'true');
    }
    applySettledLayerVisibility(false);
    dispatch(uiActions.setSheetDetent('expanded'));

    if (!wasOpen) {
      if (sheetWrapRef.current) {
        sheetWrapRef.current.style.transition = '';
      }
      setEntered(false);
      let raf2 = 0;
      const raf1 = requestAnimationFrame(() => {
        raf2 = requestAnimationFrame(() => {
          setEntered(true);
        });
      });
      return () => {
        cancelAnimationFrame(raf1);
        cancelAnimationFrame(raf2);
      };
    }

    restoreSheetTransitionNextFrame();
    setEntered(true);
    return undefined;
  }, [
    deviceId,
    applySettledLayerVisibility,
    cancelActiveSpring,
    cancelDismissAnims,
    cardRef,
    clearSiblingOpacity,
    dispatch,
    exitMotionLock,
    extraWrapRef,
    isCollapsedRef,
    isInteractingRef,
    restoreSheetTransitionNextFrame,
  ]);

  // Respond to Redux UI commands (`requestExpandSheet` / `requestCollapseSheet`)
  useEffect(() => {
    if (!sheetCommand || sheetCommand.seq === lastCommandSeqRef.current) return;
    lastCommandSeqRef.current = sheetCommand.seq;
    if (sheetCommand.type === 'expand') {
      const wasClosing = closingRef.current;
      cancelDismissAnims();
      closingRef.current = false;
      if (wasClosing) exitMotionLock();
      clearSiblingOpacity();
      if (sheetWrapRef.current) {
        sheetWrapRef.current.style.transition = '';
        sheetWrapRef.current.style.transform = '';
      }
      setClosing(false);
      setEntered(true);
      animateToDetent('expanded', { preserveVelocity: true });
    } else if (sheetCommand.type === 'collapse') {
      animateToDetent('collapsed', { preserveVelocity: true });
    }
  }, [sheetCommand, animateToDetent, cancelDismissAnims, clearSiblingOpacity, exitMotionLock]);

  // Auto-collapse to Peek bar when user pans the map
  useEffect(() => {
    const collapseToPeek = () => animateToDetent('collapsed', { preserveVelocity: true });
    let boundMap = null;
    const unsub = onMapInstance((m) => {
      if (boundMap === m) return;
      if (boundMap) boundMap.off('dragstart', collapseToPeek);
      boundMap = m;
      m.on('dragstart', collapseToPeek);
    });
    return () => {
      unsub();
      if (boundMap) boundMap.off('dragstart', collapseToPeek);
    };
  }, [animateToDetent]);

  // Observe intrinsic `stageRef` + `handleWrapRef` + `peekWrapRef` + `extraInnerRef` (NEVER `cardRef`!).
  // Zero ResizeObserver callbacks fire during expand/collapse morphs, and `expH` stays live even while collapsed.
  useEffect(() => {
    if (!entered || closing) return undefined;
    const stageNode = stageRef.current;
    if (!stageNode) return undefined;

    const sync = () => {
      if (closingRef.current) return;
      const e = measureGeometry();
      if (e.phase !== 'idle') return;

      const targetH = getDetentTargetH(e.detent);
      e.h = targetH;

      if (e.detent === 'collapsed' && cardRef.current) {
        const curH = parseFloat(cardRef.current.style.height) || 0;
        if (Math.abs(curH - e.peekH) > 0.5) {
          cardRef.current.style.height = `${e.peekH.toFixed(2)}px`;
        }
      } else if (e.detent === 'expandedFull' && extraWrapRef?.current) {
        extraWrapRef.current.style.height = `${e.extraFullH.toFixed(2)}px`;
      }

      if (targetH > 0) {
        const isFirst = !reportedInitialHeightRef.current;
        reportedInitialHeightRef.current = true;
        setStageSheetHeight(targetH, {
          animated: isFirst,
          durationMs: isFirst ? tok.motion.spring.expressiveDuration : fast,
          easing: ease,
        });
      }
    };

    sync();
    if (typeof ResizeObserver === 'undefined') return undefined;
    const ro = new ResizeObserver(sync);
    ro.observe(stageNode);
    if (handleWrapRef.current) ro.observe(handleWrapRef.current);
    if (peekWrapRef.current) ro.observe(peekWrapRef.current);
    const extraContent = extraWrapRef?.current?.firstElementChild || extraInnerRef?.current;
    if (extraContent) ro.observe(extraContent);
    return () => ro.disconnect();
  }, [
    entered,
    closing,
    deviceId,
    hasExtraMetrics,
    cardRef,
    stageRef,
    extraInnerRef,
    extraWrapRef,
    getDetentTargetH,
    measureGeometry,
    tok.motion.spring.expressiveDuration,
    fast,
    ease,
  ]);

  const triggerAnimatedDismiss = useCallback(
    (velocityPxPerSec = 0) => {
      if (closingRef.current) return;
      closingRef.current = true;

      // Cancel any running spring rAF / transition-clear rAF WITHOUT calling exitMotionLock():
      // clearing `cardMoverRef` / `glassPlateRef` / shadow `translate3d(0, lockH - peekH, 0)`
      // while `cardRef.style.height` is locked at `lockH` teleports the collapsed peek bar
      // upward into the middle of the screen on release.
      cancelActiveSpring({ keepLive: true });
      if (transitionClearRafRef.current) {
        cancelAnimationFrame(transitionClearRafRef.current);
        transitionClearRafRef.current = 0;
      }
      cancelDismissAnims();

      const e = engineRef.current;
      const wasLockedMotion = e.motionLocked;
      e.phase = 'idle';
      e.vh = 0;
      isInteractingRef.current = false;
      setSheetInteracting(false);

      let currentY = 0;
      let currentOpacity = 1;
      const wrap = sheetWrapRef.current;
      const card = cardRef.current;
      if (wrap && typeof window !== 'undefined' && typeof window.getComputedStyle === 'function') {
        const csWrap = window.getComputedStyle(wrap);
        if (csWrap.transform && csWrap.transform !== 'none' && typeof DOMMatrix !== 'undefined') {
          const m = new DOMMatrix(csWrap.transform);
          if (Number.isFinite(m.m42)) currentY = m.m42;
        }
      }
      if (card && typeof window !== 'undefined' && typeof window.getComputedStyle === 'function') {
        const parsedOp = parseFloat(window.getComputedStyle(card).opacity);
        if (Number.isFinite(parsedOp)) currentOpacity = parsedOp;
      }

      // Compute exact visible height (clamped to `[peekH, lockH]` during motion lock so a
      // collapsed peek dismiss measures `peekH`, not `lockH`) and rest-relative bottom gap
      // so `targetY` clears the bottom of the viewport completely regardless of `currentY`.
      const visH = wasLockedMotion
        ? Math.max(e.peekH, Math.min(e.h, e.lockH))
        : card?.getBoundingClientRect().height || wrap?.offsetHeight || 160;
      const restBottomGap =
        wrap && typeof window !== 'undefined'
          ? Math.max(0, window.innerHeight - (wrap.getBoundingClientRect().bottom - currentY))
          : 96;
      const targetY = Math.ceil(visH + restBottomGap + 24);
      const remaining = Math.max(0, targetY - currentY);
      const scaledDur = Math.max(
        90,
        Math.min(fast, Math.round((remaining / Math.max(1, targetY)) * fast)),
      );
      const durMs = velocityPxPerSec > 320 ? Math.max(85, Math.round(scaledDur * 0.78)) : scaledDur;

      setStageSheetHeight(0, { animated: true, durationMs: durMs, easing: ease });
      dispatch(uiActions.setSheetDetent('hidden'));

      let closed = false;
      const finishClose = () => {
        if (closed) return;
        closed = true;
        clearTimeout(dismissTimerRef.current);
        dismissTimerRef.current = null;
        dismissAnimsRef.current = [];
        onClose();
      };

      const anims = [];
      if (wrap) {
        wrap.style.transition = 'none';
        if (typeof wrap.animate === 'function') {
          const moveAnim = wrap.animate(
            [
              { transform: `translate3d(0, ${currentY.toFixed(2)}px, 0)` },
              { transform: `translate3d(0, ${targetY}px, 0)` },
            ],
            { duration: durMs, easing: ease, fill: 'forwards' },
          );
          moveAnim.onfinish = finishClose;
          anims.push(moveAnim);
        } else {
          wrap.style.transition = `transform ${durMs}ms ${ease}`;
          wrap.style.transform = `translate3d(0, ${targetY}px, 0)`;
        }
      }

      // Fade siblings individually so `sheetWrapRef` never becomes an opacity Backdrop Root.
      const fadeTargets = [cardShadowRef.current, glassPlateRef.current, cardRef.current];
      for (let i = 0; i < fadeTargets.length; i += 1) {
        const el = fadeTargets[i];
        if (!el) continue;
        if (typeof el.animate === 'function') {
          anims.push(
            el.animate([{ opacity: currentOpacity }, { opacity: 0 }], {
              duration: durMs,
              easing: ease,
              fill: 'forwards',
            }),
          );
        } else {
          el.style.transition = `opacity ${durMs}ms ${ease}`;
          el.style.opacity = '0';
        }
      }

      dismissAnimsRef.current = anims;
      setClosing(true);
      dismissTimerRef.current = setTimeout(finishClose, durMs + 48);
    },
    [
      cancelActiveSpring,
      cancelDismissAnims,
      cardRef,
      dispatch,
      ease,
      fast,
      isInteractingRef,
      onClose,
    ],
  );

  // Keyboard Escape dismisses StatusCard when no modal/menu is open
  useEffect(() => {
    if (!hasDevice || hidden || modalOpen) return undefined;
    const onKeyDown = (event) => {
      if (event.key !== 'Escape') return;
      const target = event.target;
      const typing =
        target instanceof HTMLElement &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);
      if (typing) return;
      event.preventDefault();
      triggerAnimatedDismiss();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [hasDevice, hidden, modalOpen, triggerAnimatedDismiss]);

  const { dragHandlers } = useSheetDrag({
    enabled: hasDevice && !hidden,
    containerRef: cardRef,
    isExcludedTarget: (target) =>
      Boolean(target?.closest?.('input, textarea, select, [data-no-drag]')),
    onDragStart: ({ clientY, target }) => {
      if (closingRef.current) return false;
      const extraInner = extraInnerRef?.current;
      if (
        engineRef.current.detent === 'expandedFull' &&
        extraInner?.contains(target) &&
        extraInner.scrollHeight > extraInner.clientHeight + 1 &&
        (extraInner.scrollTop ?? 0) > 0
      ) {
        return false;
      }

      const e = engineRef.current;
      const isInteractive = Boolean(target?.closest?.(INTERACTIVE_SELECTOR));
      let caughtSpring = false;

      // Catch an in-flight spring immediately when grabbing non-interactive card body,
      // but never freeze the spring on pointerdown of a button or the handle pill so
      // mid-flight taps reverse smoothly via onClick without stalling.
      if (e.phase === 'springing' && !isInteractive) {
        cancelActiveSpring({ keepLive: true });
        e.vh = 0;
        caughtSpring = true;
      }

      dragRef.current = {
        startedDetent: e.detent,
        dragOriginY: clientY,
        startH: e.phase === 'idle' ? getDetentTargetH(e.detent) : e.h,
        caughtSpring,
        dismissDrag: false,
      };
      return true;
    },
    onDragLock: ({ clientY }) => {
      const e = engineRef.current;
      if (cancelSpringRef.current) {
        cancelSpringRef.current();
        cancelSpringRef.current = null;
      }
      const wasIdle = e.phase === 'idle';
      if (wasIdle || !e.motionLocked) {
        measureGeometry();
      }
      const startH = wasIdle ? getDetentTargetH(e.detent) : e.h;
      e.phase = 'dragging';
      e.h = startH;
      e.vh = 0;
      isInteractingRef.current = true;
      if (cardRef.current) {
        cardRef.current.setAttribute('data-sheet-morphing', 'true');
        cardRef.current.setAttribute('data-sheet-dragging', 'true');
      }
      dragRef.current.dragOriginY = clientY;
      dragRef.current.startH = startH;
      dragRef.current.dismissDrag = false;
      enterMotionLock(e);
      renderFrame(startH, { dismissDrag: false });
    },
    onDragMove: ({ clientY }) => {
      const e = engineRef.current;
      const d = dragRef.current;
      const rawH = d.startH - (clientY - d.dragOriginY);
      const dismissDrag = d.startedDetent === 'collapsed' && rawH < e.peekH;
      d.dismissDrag = dismissDrag;
      e.h = rawH;
      renderFrame(rawH, { dismissDrag });
    },
    onDragEnd: ({ dy, vyPxPerSec, wasLocked, target }) => {
      const e = engineRef.current;
      const d = dragRef.current;
      if (cardRef.current) {
        cardRef.current.removeAttribute('data-sheet-dragging');
      }

      if (!wasLocked) {
        if (d.caughtSpring) {
          const midH = (e.peekH + e.expH) / 2;
          animateToDetent(e.h < midH ? 'collapsed' : 'expanded');
        } else if (e.detent === 'collapsed' && !target?.closest?.(INTERACTIVE_SELECTOR)) {
          animateToDetent('expanded', { preserveVelocity: true });
        }
        return;
      }

      // Downward dismiss from collapsed peek
      if (d.startedDetent === 'collapsed' && e.h < e.peekH && (dy > 24 || vyPxPerSec > 120)) {
        triggerAnimatedDismiss(vyPxPerSec);
        return;
      }

      const projectedH = e.h + project(-vyPxPerSec, 0.996);
      const canExpandFull = hasExtraMetricsRef.current && e.extraFullH > 0;
      const travel = Math.max(1, e.expH - e.peekH);
      let nextDetent;

      if (canExpandFull) {
        if (d.startedDetent === 'expandedFull') {
          if (projectedH < e.peekH + travel * 0.45 && vyPxPerSec > 450) {
            nextDetent = 'collapsed';
          } else if (dy > 16 || vyPxPerSec > 110 || projectedH < e.expH + e.extraFullH * 0.65) {
            nextDetent = 'expanded';
          } else {
            nextDetent = 'expandedFull';
          }
        } else if (d.startedDetent === 'expanded') {
          if (dy < -16 || vyPxPerSec < -110 || projectedH > e.expH + e.extraFullH * 0.25) {
            nextDetent = 'expandedFull';
          } else if (dy > 20 || vyPxPerSec > 140 || projectedH < e.peekH + travel * 0.7) {
            nextDetent = 'collapsed';
          } else {
            nextDetent = 'expanded';
          }
        } else if (projectedH > e.expH + e.extraFullH * 0.35 && vyPxPerSec < -500) {
          nextDetent = 'expandedFull';
        } else if (dy < -18 || vyPxPerSec < -140 || projectedH > e.peekH + travel * 0.3) {
          nextDetent = 'expanded';
        } else {
          nextDetent = 'collapsed';
        }
      } else if (d.startedDetent === 'collapsed') {
        nextDetent =
          dy < -18 || vyPxPerSec < -140 || projectedH > e.peekH + travel * 0.3
            ? 'expanded'
            : 'collapsed';
      } else {
        nextDetent =
          dy > 20 || vyPxPerSec > 140 || projectedH < e.peekH + travel * 0.7
            ? 'collapsed'
            : 'expanded';
      }

      if (nextDetent !== d.startedDetent) {
        triggerHaptic('snap');
      }
      animateToDetent(nextDetent, { velocityPxPerSec: vyPxPerSec, fromDrag: true });
    },
    onDragCancel: ({ wasLocked }) => {
      if (cardRef.current) {
        cardRef.current.removeAttribute('data-sheet-dragging');
      }
      if (wasLocked || dragRef.current.caughtSpring) {
        animateToDetent(engineRef.current.detent);
      }
    },
  });

  // Always reads live `engineRef.current.detent` so rapid mid-flight taps reverse cleanly.
  const handleCycleSheetDetent = () => {
    const liveDetent = engineRef.current.detent;
    if (liveDetent === 'collapsed') {
      animateToDetent('expanded', { preserveVelocity: true });
    } else if (liveDetent === 'expanded' && hasExtraMetricsRef.current) {
      animateToDetent('expandedFull', { preserveVelocity: true });
    } else {
      animateToDetent('collapsed', { preserveVelocity: true });
    }
  };

  const sheetTranslateY =
    !entered || hidden ? `calc(100% + 84px + ${theme.dimensions.floatingNavBottomCss})` : '0px';
  const sheetTransformTransition = closing
    ? 'none'
    : hidden
      ? `transform ${fast}ms ${ease}`
      : [
          `transform ${base}ms ${ease}`,
          `transform ${tok.motion.spring.expressiveDuration}ms ${tok.motion.spring.expressive}`,
        ];
  const siblingFadeSx = closing
    ? { transition: 'none' }
    : {
        opacity: hidden ? 0 : 1,
        transition: `opacity ${fast}ms ${ease}`,
      };

  return (
    <div className={classes.root}>
      {hasDevice && (
        <Box
          ref={sheetWrapRef}
          aria-hidden={hidden || undefined}
          sx={{
            position: 'relative',
            transform: `translate3d(0, ${sheetTranslateY}, 0)`,
            willChange: !entered || closing || hidden ? 'transform' : 'auto',
            pointerEvents: hidden || closing ? 'none' : undefined,
            transition: sheetTransformTransition,
          }}
        >
          <Box
            ref={cardShadowRef}
            aria-hidden="true"
            className={classes.cardOuterShadow}
            sx={siblingFadeSx}
          >
            <div className={classes.upperShadowClip}>
              <div ref={upperShadowMoverRef} className={classes.upperShadowMover} />
            </div>
            <div className={classes.lowerShadowClip}>
              <div className={classes.lowerShadowFixed} />
            </div>
          </Box>

          <div aria-hidden="true" className={classes.glassClip}>
            <Box
              ref={glassPlateRef}
              aria-hidden="true"
              className={classes.glassPlate}
              sx={siblingFadeSx}
            />
          </div>

          <Card
            ref={cardRef}
            data-testid="status-card"
            elevation={0}
            className={classes.card}
            sx={siblingFadeSx}
            {...dragHandlers}
          >
            <div ref={cardMoverRef} data-sheet-mover="true" className={classes.cardMover}>
              <div aria-hidden="true" className={classes.sheenMover} />
              {backdropContent}

              <div ref={stageRef} className={classes.stage}>
                <button
                  ref={handleWrapRef}
                  type="button"
                  data-sheet-handle="true"
                  className={classes.sheetHandleWrap}
                  aria-expanded={!collapsed}
                  onClick={handleCycleSheetDetent}
                  aria-label={
                    collapsed
                      ? 'Expand vehicle sheet'
                      : hasExtraMetrics && !expandedFull
                        ? `Expand vehicle sheet for ${extraMetricCount} more metrics`
                        : 'Collapse vehicle sheet to mini peek'
                  }
                  title={
                    collapsed
                      ? 'Tap or drag to expand'
                      : hasExtraMetrics && !expandedFull
                        ? `Tap or drag up for ${extraMetricCount} more metrics`
                        : 'Tap or drag down to collapse'
                  }
                >
                  <div className={classes.sheetHandle} />
                </button>

                <Box sx={{ position: 'relative' }}>
                  <Box
                    ref={peekWrapRef}
                    data-sheet-slot="true"
                    inert={!collapsed}
                    aria-hidden={!collapsed || undefined}
                    sx={{
                      position: 'absolute',
                      top: 0,
                      left: 0,
                      right: 0,
                      zIndex: 3,
                      visibility: 'hidden',
                      opacity: 0,
                      pointerEvents: 'none',
                    }}
                  >
                    {peekContent}
                  </Box>

                  <Box
                    ref={expandedWrapRef}
                    data-sheet-slot="true"
                    inert={collapsed}
                    aria-hidden={collapsed || undefined}
                    sx={{
                      position: 'relative',
                      zIndex: 2,
                      visibility: 'visible',
                      opacity: 1,
                      pointerEvents: 'auto',
                    }}
                  >
                    {expandedContent}
                  </Box>
                </Box>
              </div>
            </div>

            <div aria-hidden="true" className={classes.upperRimClip}>
              <div ref={upperRimMoverRef} className={classes.upperRimMover} />
            </div>
            <div aria-hidden="true" className={classes.lowerRimClip}>
              <div className={classes.lowerRimFixed} />
            </div>
          </Card>
        </Box>
      )}
    </div>
  );
};

export default DetentSheetShell;
