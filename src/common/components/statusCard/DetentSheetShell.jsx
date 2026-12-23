import { startTransition, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Box, Card, useTheme } from '@mui/material';
import { useDispatch, useSelector } from 'react-redux';
import {
  animateSpring,
  animateSpringWAAPI,
  prefersReducedMotion,
  project,
  rubberband,
  sampleSpringCurve,
} from '../../util/fluidPhysics';
import { triggerHaptic } from '../../util/haptics';
import {
  buildStageSheetTransform,
  getStageSheetTarget,
  setStageSheetHeight,
} from '../../util/viewportStage';
import { useSheetDrag } from '../../hooks/useSheetDrag';
import { map } from '../../../map/core/MapView';
import { uiActions } from '../../../store';
import { smoothstep } from './statusCardStyles';

/**
 * Single-axis GPU-composited detent sheet shell for StatusCard.
 *
 * Keeps both the Peek header and the Expanded content permanently mounted inside
 * fixed slots with zero conditional JSX swaps on settle, guaranteeing 0.0px snapback.
 * Coordinates height clearance with MapLocationControls declaratively via ViewportStage
 * and responds to Redux `ui.sheetCommand` (expand/collapse).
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
  lampAtmosphereRef: externalLampAtmosphereRef,
  rayLightingRef: externalRayLightingRef,
  lampBottomEdgeRef: externalLampBottomEdgeRef,
  isInteractingRef: externalInteractingRef,
  isCollapsedRef: externalCollapsedRef,
  extraWrapRef,
  extraInnerRef,
  backdropContent,
  peekContent,
  expandedContent,
  classes,
}) => {
  const theme = useTheme();
  const tok = theme.tokens;
  const darkMode = theme.palette.mode === 'dark';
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
  const internalCardRef = useRef(null);
  const cardRef = externalCardRef || internalCardRef;
  const cardBottomRimRef = useRef(null);
  const internalLampBottomEdgeRef = useRef(null);
  const lampBottomEdgeRef = externalLampBottomEdgeRef || internalLampBottomEdgeRef;
  const internalLampAtmosphereRef = useRef(null);
  const lampAtmosphereRef = externalLampAtmosphereRef || internalLampAtmosphereRef;
  const internalRayLightingRef = useRef(null);
  const rayLightingRef = externalRayLightingRef || internalRayLightingRef;
  const handleWrapRef = useRef(null);
  const peekWrapRef = useRef(null);
  const expandedWrapRef = useRef(null);

  const cancelSpringRef = useRef(null);
  const transitionClearRafRef = useRef(0);
  const dismissAnimRef = useRef(null);
  const dismissTimerRef = useRef(null);
  const closingRef = useRef(false);
  const prevDeviceIdRef = useRef(null);
  const reportedInitialHeightRef = useRef(false);
  const lastCommandSeqRef = useRef(0);

  const detentRef = useRef({ collapsed: false, expandedFull: false });
  detentRef.current = { collapsed, expandedFull };

  const cachedGeomRef = useRef({
    expH: 0,
    peekH: 0,
    valid: false,
  });

  const morphRef = useRef({
    active: false,
    p: 1,
    expH: 360,
    peekH: 76,
    travel: 284,
  });

  const dragStateRef = useRef({
    mode: null,
    interruptedSpring: false,
    startP: 1,
    dragOriginY: 0,
    startTranslateY: 0,
    extraFullH: 0,
    startExtraH: 0,
  });

  // Single-authority setter for detent layer visibility/opacity. React never writes competing
  // opacity/visibility onto these 4 nodes, eliminating the entire class of 1-frame settle flashes.
  const applySettledLayerVisibility = useCallback(
    (isCollapsed) => {
      const expOp = isCollapsed ? '0' : '1';
      const expVis = isCollapsed ? 'hidden' : 'visible';
      const peekOp = isCollapsed ? '1' : '0';
      const peekVis = isCollapsed ? 'visible' : 'hidden';
      if (lampAtmosphereRef.current) {
        lampAtmosphereRef.current.style.opacity = expOp;
        lampAtmosphereRef.current.style.visibility = expVis;
        lampAtmosphereRef.current.style.willChange = 'auto';
      }
      if (rayLightingRef.current) {
        rayLightingRef.current.style.opacity = expOp;
        rayLightingRef.current.style.visibility = expVis;
        rayLightingRef.current.style.willChange = 'auto';
      }
      if (expandedWrapRef.current) {
        expandedWrapRef.current.style.opacity = expOp;
        expandedWrapRef.current.style.visibility = expVis;
        expandedWrapRef.current.style.pointerEvents = isCollapsed ? 'none' : 'auto';
        expandedWrapRef.current.style.willChange = 'auto';
      }
      if (peekWrapRef.current) {
        peekWrapRef.current.style.opacity = peekOp;
        peekWrapRef.current.style.visibility = peekVis;
        peekWrapRef.current.style.pointerEvents = isCollapsed ? 'auto' : 'none';
        peekWrapRef.current.style.willChange = 'auto';
      }
    },
    [lampAtmosphereRef, rayLightingRef],
  );

  const clearMorphStyles = useCallback(
    (targetCollapsed = detentRef.current.collapsed) => {
      if (transitionClearRafRef.current) {
        cancelAnimationFrame(transitionClearRafRef.current);
        transitionClearRafRef.current = 0;
      }
      if (sheetWrapRef.current) {
        sheetWrapRef.current.style.transition = 'none';
        sheetWrapRef.current.style.transform = '';
        sheetWrapRef.current.style.opacity = '';
        sheetWrapRef.current.style.willChange = 'auto';
      }
      if (cardRef.current) {
        cardRef.current.removeAttribute('data-sheet-morphing');
        if (targetCollapsed) {
          cardRef.current.setAttribute('data-sheet-collapsed', 'true');
        } else {
          cardRef.current.removeAttribute('data-sheet-collapsed');
        }
        cardRef.current.style.clipPath = '';
        cardRef.current.style.transform = '';
        cardRef.current.style.transformOrigin = '';
      }
      if (cardShadowRef.current) {
        cardShadowRef.current.style.transform = '';
        cardShadowRef.current.style.transformOrigin = '';
        cardShadowRef.current.style.willChange = 'auto';
      }
      if (cardBottomRimRef.current) {
        cardBottomRimRef.current.style.transform = '';
        cardBottomRimRef.current.style.opacity = '0';
      }
      if (lampBottomEdgeRef.current) {
        lampBottomEdgeRef.current.style.transform = '';
        lampBottomEdgeRef.current.style.willChange = 'auto';
      }
      applySettledLayerVisibility(targetCollapsed);
      // Restore sheetWrapRef's CSS transition on the next frame instead of forcing
      // a synchronous `offsetWidth` reflow on the settle frame.
      if (sheetWrapRef.current && typeof requestAnimationFrame === 'function') {
        transitionClearRafRef.current = requestAnimationFrame(() => {
          transitionClearRafRef.current = 0;
          if (sheetWrapRef.current && !morphRef.current.active) {
            sheetWrapRef.current.style.transition = '';
          }
        });
      }
    },
    [applySettledLayerVisibility, cardRef, lampBottomEdgeRef],
  );

  const cancelActiveSpring = useCallback(
    ({ preserveMorph = false } = {}) => {
      let hadActive = false;
      if (cancelSpringRef.current) {
        cancelSpringRef.current();
        cancelSpringRef.current = null;
        hadActive = true;
      }
      if (!preserveMorph) {
        morphRef.current.active = false;
        isInteractingRef.current = false;
        clearMorphStyles();
      }
      return hadActive;
    },
    [clearMorphStyles, isInteractingRef],
  );

  const applyScrubProgress = useCallback(
    (rawP) => {
      const m = morphRef.current;
      m.p = rawP;
      const p = Math.max(0, Math.min(1, rawP));
      const { expH, travel } = m;
      const delta = (1 - p) * travel;

      if (rawP < 0) {
        const downPx = rubberband(-rawP * travel, 180, 0.5);
        if (sheetWrapRef.current) {
          sheetWrapRef.current.style.transition = 'none';
          sheetWrapRef.current.style.transform = `translate3d(0, ${(travel + downPx).toFixed(2)}px, 0)`;
        }
        if (cardRef.current) {
          cardRef.current.style.transform = '';
          cardRef.current.style.clipPath = `inset(0px 0px ${travel.toFixed(2)}px 0px round 24px)`;
        }
        if (cardShadowRef.current) {
          const shadowScaleY = Math.max(0.05, (expH - travel) / Math.max(1, expH));
          cardShadowRef.current.style.transformOrigin = 'top center';
          cardShadowRef.current.style.transform = `scaleY(${shadowScaleY.toFixed(4)})`;
        }
        if (cardBottomRimRef.current) {
          cardBottomRimRef.current.style.transform = `translate3d(0, ${(-travel).toFixed(2)}px, 0)`;
          cardBottomRimRef.current.style.opacity = '1';
        }
        if (lampBottomEdgeRef.current) {
          lampBottomEdgeRef.current.style.transform = `translate3d(0, ${(-travel).toFixed(2)}px, 0)`;
        }
        setStageSheetHeight(Math.max(0, expH - travel - downPx), { animated: false, live: true });
      } else if (rawP > 1) {
        const overPx = rubberband((rawP - 1) * travel, 180, 0.45);
        const stretch = 1 + overPx / Math.max(260, expH * 2.4);
        if (sheetWrapRef.current) {
          sheetWrapRef.current.style.transition = 'none';
          sheetWrapRef.current.style.transform = `translate3d(0, ${(-overPx * 0.35).toFixed(2)}px, 0)`;
        }
        if (cardRef.current) {
          cardRef.current.style.clipPath = 'none';
          cardRef.current.style.transformOrigin = 'bottom center';
          cardRef.current.style.transform = `scaleY(${stretch.toFixed(4)})`;
        }
        if (cardShadowRef.current) {
          cardShadowRef.current.style.transformOrigin = 'bottom center';
          cardShadowRef.current.style.transform = `scaleY(${stretch.toFixed(4)})`;
        }
        if (cardBottomRimRef.current) {
          cardBottomRimRef.current.style.opacity = '0';
        }
        if (lampBottomEdgeRef.current) {
          lampBottomEdgeRef.current.style.transform = '';
        }
        setStageSheetHeight(expH * stretch + overPx * 0.35, { animated: false, live: true });
      } else {
        if (sheetWrapRef.current) {
          sheetWrapRef.current.style.transition = 'none';
          sheetWrapRef.current.style.transform = `translate3d(0, ${delta.toFixed(2)}px, 0)`;
        }
        if (cardRef.current) {
          cardRef.current.style.transform = '';
          cardRef.current.style.clipPath =
            delta > 0.25 ? `inset(0px 0px ${delta.toFixed(2)}px 0px round 24px)` : 'none';
        }
        if (cardShadowRef.current) {
          if (delta > 0.25) {
            const shadowScaleY = Math.max(0.05, (expH - delta) / Math.max(1, expH));
            cardShadowRef.current.style.transformOrigin = 'top center';
            cardShadowRef.current.style.transform = `scaleY(${shadowScaleY.toFixed(4)})`;
          } else {
            cardShadowRef.current.style.transform = '';
          }
        }
        if (cardBottomRimRef.current) {
          cardBottomRimRef.current.style.transform = `translate3d(0, ${(-delta).toFixed(2)}px, 0)`;
          cardBottomRimRef.current.style.opacity = delta > 0.5 ? '1' : '0';
        }
        if (lampBottomEdgeRef.current) {
          lampBottomEdgeRef.current.style.transform =
            delta > 0.25 ? `translate3d(0, ${(-delta).toFixed(2)}px, 0)` : '';
        }
        setStageSheetHeight(Math.max(0, expH - delta), { animated: false, live: true });
      }

      const expVis = smoothstep(0.38, 0.9, p);
      if (expandedWrapRef.current) {
        expandedWrapRef.current.style.visibility = expVis > 0.01 ? 'visible' : 'hidden';
        expandedWrapRef.current.style.opacity = expVis.toFixed(3);
      }

      const fogVis = smoothstep(0.38, 0.94, p);
      const fogVisible = fogVis > 0.01 ? 'visible' : 'hidden';
      const fogOpStr = fogVis.toFixed(3);
      if (lampAtmosphereRef.current) {
        lampAtmosphereRef.current.style.visibility = fogVisible;
        lampAtmosphereRef.current.style.opacity = fogOpStr;
      }
      if (rayLightingRef.current) {
        rayLightingRef.current.style.visibility = fogVisible;
        rayLightingRef.current.style.opacity = fogOpStr;
      }

      const showPeek = p < 0.42;
      const peekVis = smoothstep(0.6, 1.0, 1 - p);
      if (peekWrapRef.current) {
        peekWrapRef.current.style.visibility = showPeek ? 'visible' : 'hidden';
        peekWrapRef.current.style.opacity = showPeek ? peekVis.toFixed(3) : '0';
      }
    },
    [cardRef, lampAtmosphereRef, lampBottomEdgeRef, rayLightingRef],
  );

  const initMorphGeometry = useCallback(
    ({ fromCollapsed, initialP, skipInitialApply = false }) => {
      if (transitionClearRafRef.current) {
        cancelAnimationFrame(transitionClearRafRef.current);
        transitionClearRafRef.current = 0;
      }
      if (cardRef.current) {
        cardRef.current.style.height = '';
        cardRef.current.style.overflow = '';
      }
      if (fromCollapsed && extraWrapRef?.current && !detentRef.current.expandedFull) {
        extraWrapRef.current.style.transition = 'none';
        extraWrapRef.current.style.height = '0px';
        extraWrapRef.current.style.opacity = '0';
      }

      // Reuse ResizeObserver-cached geometry to avoid synchronous forced layout reads on frame 0.
      const cached = cachedGeomRef.current;
      let expH;
      let peekH;
      if (cached.valid && !detentRef.current.expandedFull) {
        expH = cached.expH;
        peekH = cached.peekH;
      } else {
        expH = cardRef.current?.getBoundingClientRect().height || 360;
        const handleH = handleWrapRef.current?.getBoundingClientRect().height || 0;
        const peekSlotH = peekWrapRef.current?.getBoundingClientRect().height || 58;
        peekH = Math.min(expH - 20, Math.max(54, handleH + peekSlotH));
        if (!detentRef.current.expandedFull && expH > 80 && peekH >= 54) {
          cachedGeomRef.current = { expH, peekH, valid: true };
        }
      }

      morphRef.current = {
        active: true,
        p: initialP,
        expH,
        peekH,
        travel: Math.max(1, expH - peekH),
      };
      isInteractingRef.current = true;

      if (cardRef.current) {
        cardRef.current.setAttribute('data-sheet-morphing', 'true');
      }
      if (sheetWrapRef.current) {
        sheetWrapRef.current.style.transition = 'none';
      }
      if (cardShadowRef.current) {
        cardShadowRef.current.style.willChange = 'transform';
      }
      if (lampBottomEdgeRef.current) {
        lampBottomEdgeRef.current.style.willChange = 'transform';
      }
      if (lampAtmosphereRef.current) {
        lampAtmosphereRef.current.style.willChange = 'opacity';
      }
      if (rayLightingRef.current) {
        rayLightingRef.current.style.willChange = 'opacity';
      }
      if (expandedWrapRef.current) {
        expandedWrapRef.current.style.willChange = 'opacity';
      }
      if (peekWrapRef.current) {
        peekWrapRef.current.style.willChange = 'opacity';
      }

      if (!skipInitialApply) {
        applyScrubProgress(initialP);
      }
      return morphRef.current;
    },
    [
      applyScrubProgress,
      cardRef,
      extraWrapRef,
      isInteractingRef,
      lampAtmosphereRef,
      lampBottomEdgeRef,
      rayLightingRef,
    ],
  );

  const settleMorphToDetent = useCallback(
    (targetCollapsed, activeAnims = null) => {
      morphRef.current.active = false;
      morphRef.current.p = targetCollapsed ? 0 : 1;
      isInteractingRef.current = false;
      isCollapsedRef.current = targetCollapsed;

      if (cardRef.current) {
        if (targetCollapsed) {
          cardRef.current.style.height = `${morphRef.current.peekH.toFixed(2)}px`;
          cardRef.current.style.overflow = 'hidden';
        } else {
          cardRef.current.style.height = '';
          cardRef.current.style.overflow = '';
        }
      }
      if (extraWrapRef?.current && targetCollapsed) {
        extraWrapRef.current.style.transition = '';
        extraWrapRef.current.style.height = '0px';
        extraWrapRef.current.style.opacity = '0';
      }
      if (handleWrapRef.current) {
        handleWrapRef.current.setAttribute('aria-expanded', String(!targetCollapsed));
      }

      // Stamp single-authority settled DOM state BEFORE cancelling fill:forwards WAAPI animations.
      clearMorphStyles(targetCollapsed);

      if (targetCollapsed) {
        setStageSheetHeight(morphRef.current.peekH, { animated: false });
      } else {
        setStageSheetHeight(morphRef.current.expH, { animated: false });
      }

      if (activeAnims) {
        for (let i = 0; i < activeAnims.length; i += 1) {
          try {
            activeAnims[i].cancel();
          } catch {
            // Ignore if animation is already cancelled
          }
        }
      }

      // Defer non-visual semantic state (inert, aria labels, Redux detent) so the settle
      // paint frame never blocks on React reconciliation.
      startTransition(() => {
        if (targetCollapsed) {
          setExpandedFull(false);
        }
        setCollapsed(targetCollapsed);
        dispatch(uiActions.setSheetDetent(targetCollapsed ? 'collapsed' : 'expanded'));
      });
      onSettled?.();
    },
    [
      cardRef,
      clearMorphStyles,
      dispatch,
      extraWrapRef,
      isCollapsedRef,
      isInteractingRef,
      onSettled,
    ],
  );

  const startMorphSpringLoop = useCallback(
    (targetCollapsed, velocityPxPerSec = 0, fromDrag = false) => {
      if (cancelSpringRef.current) {
        cancelSpringRef.current();
        cancelSpringRef.current = null;
      }
      const toP = targetCollapsed ? 0 : 1;
      const fromP = morphRef.current.p;
      const { expH, travel } = morphRef.current;
      const safeTravel = Math.max(1, travel);
      const vp = -velocityPxPerSec / safeTravel;
      const hasMomentum = fromDrag && Math.abs(velocityPxPerSec) > 80;
      const dampingRatio = fromDrag ? (hasMomentum ? 0.85 : 0.93) : 1.0;
      const response = fromDrag ? 0.23 : targetCollapsed ? 0.24 : 0.26;

      // Drive in-bounds morphs off the main thread via synchronized WAAPI animations on the
      // single frosted Card surface (zero scaleY on backdrop-filter/glassSheen -> zero color shift).
      const canUseWaapi =
        !prefersReducedMotion() &&
        fromP >= -0.001 &&
        fromP <= 1.001 &&
        typeof sheetWrapRef.current?.animate === 'function' &&
        typeof cardRef.current?.animate === 'function';

      if (canUseWaapi) {
        const { values, totalMs } = sampleSpringCurve({
          from: Math.max(0, Math.min(1, fromP)),
          to: toP,
          velocity: vp,
          dampingRatio,
          response,
          precision: 0.002,
          velocityPrecision: 0.02,
          maxDurationSec: 0.55,
          targetKeyframes: 28,
        });

        if (totalMs <= 0 || values.length <= 1) {
          settleMorphToDetent(targetCollapsed);
          return;
        }

        const clampedValues = values.map((val) => Math.max(0, Math.min(1, val)));
        const opts = { duration: totalMs, easing: 'linear', fill: 'forwards' };
        const activeAnims = [];

        sheetWrapRef.current.style.transition = 'none';
        cardRef.current.style.transform = '';

        const primaryAnim = sheetWrapRef.current.animate(
          clampedValues.map((p) => {
            const delta = (1 - p) * safeTravel;
            return { transform: `translate3d(0, ${delta.toFixed(2)}px, 0)` };
          }),
          opts,
        );
        activeAnims.push(primaryAnim);

        activeAnims.push(
          cardRef.current.animate(
            clampedValues.map((p) => {
              const delta = (1 - p) * safeTravel;
              return { clipPath: `inset(0px 0px ${delta.toFixed(2)}px 0px round 24px)` };
            }),
            opts,
          ),
        );

        if (cardShadowRef.current) {
          cardShadowRef.current.style.transformOrigin = 'top center';
          activeAnims.push(
            cardShadowRef.current.animate(
              clampedValues.map((p) => {
                const delta = (1 - p) * safeTravel;
                const scaleY = Math.max(0.05, (expH - delta) / Math.max(1, expH));
                return { transform: `scaleY(${scaleY.toFixed(4)})` };
              }),
              opts,
            ),
          );
        }

        if (cardBottomRimRef.current) {
          cardBottomRimRef.current.style.opacity = '1';
          activeAnims.push(
            cardBottomRimRef.current.animate(
              clampedValues.map((p) => {
                const delta = (1 - p) * safeTravel;
                return { transform: `translate3d(0, ${(-delta).toFixed(2)}px, 0)` };
              }),
              opts,
            ),
          );
        }

        if (lampBottomEdgeRef.current) {
          activeAnims.push(
            lampBottomEdgeRef.current.animate(
              clampedValues.map((p) => {
                const delta = (1 - p) * safeTravel;
                return { transform: `translate3d(0, ${(-delta).toFixed(2)}px, 0)` };
              }),
              opts,
            ),
          );
        }

        if (expandedWrapRef.current) {
          expandedWrapRef.current.style.visibility = 'visible';
          activeAnims.push(
            expandedWrapRef.current.animate(
              clampedValues.map((p) => ({ opacity: smoothstep(0.38, 0.9, p).toFixed(3) })),
              opts,
            ),
          );
        }

        const fogFrames = clampedValues.map((p) => ({
          opacity: smoothstep(0.38, 0.94, p).toFixed(3),
        }));
        if (lampAtmosphereRef.current) {
          lampAtmosphereRef.current.style.visibility = 'visible';
          activeAnims.push(lampAtmosphereRef.current.animate(fogFrames, opts));
        }
        if (rayLightingRef.current) {
          rayLightingRef.current.style.visibility = 'visible';
          activeAnims.push(rayLightingRef.current.animate(fogFrames, opts));
        }

        if (peekWrapRef.current) {
          peekWrapRef.current.style.visibility = 'visible';
          activeAnims.push(
            peekWrapRef.current.animate(
              clampedValues.map((p) => ({
                opacity: p < 0.42 ? smoothstep(0.6, 1.0, 1 - p).toFixed(3) : '0',
              })),
              opts,
            ),
          );
        }

        const stageTarget = getStageSheetTarget();
        if (stageTarget) {
          stageTarget.style.transition = 'none';
          activeAnims.push(
            stageTarget.animate(
              clampedValues.map((p) => {
                const delta = (1 - p) * safeTravel;
                return { transform: buildStageSheetTransform(Math.max(0, expH - delta)) };
              }),
              opts,
            ),
          );
        }

        let cancelled = false;
        let finished = false;

        cancelSpringRef.current = () => {
          if (cancelled || finished) return;
          cancelled = true;
          const rawTime = Number(primaryAnim.currentTime);
          const frac =
            Number.isFinite(rawTime) && totalMs > 0
              ? Math.max(0, Math.min(1, rawTime / totalMs))
              : 1;
          const pos = frac * (clampedValues.length - 1);
          const lo = Math.floor(pos);
          const hi = Math.min(clampedValues.length - 1, Math.ceil(pos));
          const mix = pos - lo;
          const liveP = clampedValues[lo] + (clampedValues[hi] - clampedValues[lo]) * mix;
          // Stamp exact live progress inline BEFORE cancelling WAAPI so interruption has 0-frame jump.
          applyScrubProgress(liveP);
          for (let i = 0; i < activeAnims.length; i += 1) {
            try {
              activeAnims[i].cancel();
            } catch {
              // Ignore if animation is already cancelled
            }
          }
        };

        Promise.resolve(primaryAnim.finished).then(
          () => {
            if (cancelled) return;
            finished = true;
            cancelSpringRef.current = null;
            settleMorphToDetent(targetCollapsed, activeAnims);
          },
          () => {},
        );
        return;
      }

      let settled = false;
      const cancel = animateSpring({
        from: fromP,
        to: toP,
        velocity: vp,
        dampingRatio,
        response,
        precision: 0.002,
        velocityPrecision: 0.02,
        onUpdate: (nextP) => {
          applyScrubProgress(nextP);
        },
        onComplete: () => {
          settled = true;
          cancelSpringRef.current = null;
          settleMorphToDetent(targetCollapsed);
        },
      });
      if (!settled) {
        cancelSpringRef.current = cancel;
      }
    },
    [
      applyScrubProgress,
      cardRef,
      lampAtmosphereRef,
      lampBottomEdgeRef,
      rayLightingRef,
      settleMorphToDetent,
    ],
  );

  const runMorphSpring = useCallback(
    (targetCollapsed, velocityPxPerSec = 0, { fromDrag = false } = {}) => {
      if (!morphRef.current.active) {
        if (detentRef.current.collapsed === targetCollapsed) return;
        initMorphGeometry({
          fromCollapsed: detentRef.current.collapsed,
          initialP: detentRef.current.collapsed ? 0 : 1,
        });
      }
      startMorphSpringLoop(targetCollapsed, velocityPxPerSec, fromDrag);
    },
    [initMorphGeometry, startMorphSpringLoop],
  );

  const applyExtraMetricsState = useCallback(
    (nextExpandedFull, animate = true, velocityPxPerSec = 0) => {
      if (cancelSpringRef.current) {
        cancelSpringRef.current();
        cancelSpringRef.current = null;
      }
      const extraWrap = extraWrapRef?.current;
      const extraInner = extraInnerRef?.current;
      const targetExtraH =
        nextExpandedFull && hasExtraMetrics && extraInner ? extraInner.offsetHeight : 0;
      if (!extraWrap) return;

      if (!animate) {
        extraWrap.style.transition = '';
        extraWrap.style.height = `${targetExtraH}px`;
        extraWrap.style.opacity = targetExtraH > 0 ? '1' : '0';
        return;
      }

      const curH = extraWrap.offsetHeight ?? 0;
      const fullH = extraInner ? extraInner.offsetHeight : 0;
      if (Math.abs(curH - targetExtraH) < 0.5) {
        extraWrap.style.transition = '';
        extraWrap.style.height = `${targetExtraH}px`;
        extraWrap.style.opacity = targetExtraH > 0 ? '1' : '0';
        return;
      }

      extraWrap.style.transition = 'none';
      let settled = false;
      const cancel = animateSpring({
        from: curH,
        to: targetExtraH,
        velocity: -velocityPxPerSec,
        dampingRatio: Math.abs(velocityPxPerSec) > 40 ? 0.85 : 1.0,
        response: 0.22,
        precision: 0.5,
        velocityPrecision: 8,
        onUpdate: (h) => {
          const clamped = Math.max(0, h);
          extraWrap.style.height = `${clamped.toFixed(2)}px`;
          extraWrap.style.opacity =
            fullH > 0 ? `${Math.min(1, clamped / Math.max(1, fullH * 0.65)).toFixed(3)}` : '0';
        },
        onComplete: () => {
          settled = true;
          cancelSpringRef.current = null;
          extraWrap.style.transition = '';
          extraWrap.style.height = `${targetExtraH}px`;
          extraWrap.style.opacity = targetExtraH > 0 ? '1' : '0';
          onSettled?.();
        },
      });
      if (!settled) {
        cancelSpringRef.current = cancel;
      }
    },
    [extraInnerRef, extraWrapRef, hasExtraMetrics, onSettled],
  );

  const expandFromPeek = useCallback(
    (nextExpandedFull = false, velocityPxPerSec = 0) => {
      if (!detentRef.current.collapsed && !morphRef.current.active) {
        setExpandedFull(nextExpandedFull);
        applyExtraMetricsState(nextExpandedFull, true, velocityPxPerSec);
        return;
      }
      runMorphSpring(false, velocityPxPerSec, { fromDrag: false });
    },
    [applyExtraMetricsState, runMorphSpring],
  );

  const collapseToPeekAnimated = useCallback(
    (velocityPxPerSec = 0) => {
      if (detentRef.current.collapsed && !morphRef.current.active) return;
      runMorphSpring(true, velocityPxPerSec, { fromDrag: false });
    },
    [runMorphSpring],
  );

  useEffect(
    () => () => {
      cancelActiveSpring();
      if (transitionClearRafRef.current) {
        cancelAnimationFrame(transitionClearRafRef.current);
        transitionClearRafRef.current = 0;
      }
      dismissAnimRef.current?.cancel();
      dismissAnimRef.current = null;
      clearTimeout(dismissTimerRef.current);
      setStageSheetHeight(0, { animated: true, durationMs: fast, easing: ease });
    },
    [cancelActiveSpring, ease, fast],
  );

  // Ensure hide/close transitions are never blocked by a pending transition-clear rAF.
  useLayoutEffect(() => {
    if (!hidden && !closing) return;
    if (transitionClearRafRef.current) {
      cancelAnimationFrame(transitionClearRafRef.current);
      transitionClearRafRef.current = 0;
    }
    if (sheetWrapRef.current) {
      sheetWrapRef.current.style.transition = '';
    }
  }, [hidden, closing]);

  // Slide-up entrance animation only when opening from closed; switching vehicles stays docked.
  useLayoutEffect(() => {
    const wasOpen = Boolean(prevDeviceIdRef.current);
    prevDeviceIdRef.current = deviceId;
    if (dismissAnimRef.current) {
      dismissAnimRef.current.cancel();
      dismissAnimRef.current = null;
    }
    clearTimeout(dismissTimerRef.current);
    dismissTimerRef.current = null;
    closingRef.current = false;
    morphRef.current.active = false;
    cachedGeomRef.current.valid = false;
    isInteractingRef.current = false;
    isCollapsedRef.current = false;
    setClosing(false);
    setCollapsed(false);
    setExpandedFull(false);
    if (cardRef.current) {
      cardRef.current.style.height = '';
      cardRef.current.style.overflow = '';
    }
    clearMorphStyles(false);
    applyExtraMetricsState(false, false);
    dispatch(uiActions.setSheetDetent('expanded'));

    if (!wasOpen) {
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
    setEntered(true);
    return undefined;
  }, [
    deviceId,
    applyExtraMetricsState,
    cardRef,
    clearMorphStyles,
    dispatch,
    isCollapsedRef,
    isInteractingRef,
  ]);

  // Respond to Redux UI commands (`requestExpandSheet` / `requestCollapseSheet`)
  useEffect(() => {
    if (!sheetCommand || sheetCommand.seq === lastCommandSeqRef.current) return;
    lastCommandSeqRef.current = sheetCommand.seq;
    if (sheetCommand.type === 'expand') {
      if (dismissAnimRef.current) {
        dismissAnimRef.current.cancel();
        dismissAnimRef.current = null;
      }
      clearTimeout(dismissTimerRef.current);
      dismissTimerRef.current = null;
      closingRef.current = false;
      if (sheetWrapRef.current) {
        sheetWrapRef.current.style.transition = '';
        sheetWrapRef.current.style.transform = '';
        sheetWrapRef.current.style.opacity = '';
        sheetWrapRef.current.style.willChange = 'auto';
      }
      setClosing(false);
      setEntered(true);
      expandFromPeek(false, 0);
    } else if (sheetCommand.type === 'collapse') {
      collapseToPeekAnimated(0);
    }
  }, [sheetCommand, expandFromPeek, collapseToPeekAnimated]);

  // Auto-collapse to Peek bar when user pans the map
  useEffect(() => {
    const collapseToPeek = () => collapseToPeekAnimated(0);
    if (map) map.on('dragstart', collapseToPeek);
    return () => {
      if (map) map.off('dragstart', collapseToPeek);
    };
  }, [collapseToPeekAnimated]);

  // Keep ViewportStage height & cached morph geometry synced when settled
  useEffect(() => {
    if (!entered || closing) return undefined;
    const cardNode = cardRef.current;
    if (!cardNode) return undefined;
    const sync = () => {
      if (closingRef.current || morphRef.current.active || isInteractingRef.current) return;
      const h = cardNode.getBoundingClientRect().height;
      if (!detentRef.current.collapsed && !detentRef.current.expandedFull && h > 80) {
        const handleH = handleWrapRef.current?.getBoundingClientRect().height || 0;
        const peekSlotH = peekWrapRef.current?.getBoundingClientRect().height || 58;
        const peekH = Math.min(h - 20, Math.max(54, handleH + peekSlotH));
        if (peekH >= 54) {
          cachedGeomRef.current = { expH: h, peekH, valid: true };
        }
      }
      if (h > 0) {
        const isFirst = !reportedInitialHeightRef.current;
        reportedInitialHeightRef.current = true;
        setStageSheetHeight(h, {
          animated: isFirst,
          durationMs: isFirst ? tok.motion.spring.expressiveDuration : fast,
          easing: ease,
        });
      }
    };
    sync();
    if (typeof ResizeObserver === 'undefined') return undefined;
    const ro = new ResizeObserver(sync);
    ro.observe(cardNode);
    if (handleWrapRef.current) ro.observe(handleWrapRef.current);
    if (peekWrapRef.current) ro.observe(peekWrapRef.current);
    return () => ro.disconnect();
  }, [
    entered,
    closing,
    collapsed,
    expandedFull,
    deviceId,
    cardRef,
    tok.motion.spring.expressiveDuration,
    fast,
    ease,
    isInteractingRef,
  ]);

  const triggerAnimatedDismiss = useCallback(
    (velocityPxPerSec = 0) => {
      if (closingRef.current) return;
      closingRef.current = true;
      cancelSpringRef.current?.();
      cancelSpringRef.current = null;
      dismissAnimRef.current?.cancel();
      dismissAnimRef.current = null;
      morphRef.current.active = false;
      isInteractingRef.current = false;
      clearTimeout(dismissTimerRef.current);

      let currentY = 0;
      let currentOpacity = 1;
      const wrap = sheetWrapRef.current;
      if (wrap) {
        if (typeof window !== 'undefined' && typeof window.getComputedStyle === 'function') {
          const cs = window.getComputedStyle(wrap);
          const parsedOp = parseFloat(cs.opacity);
          if (Number.isFinite(parsedOp)) currentOpacity = parsedOp;
          if (cs.transform && cs.transform !== 'none') {
            if (typeof DOMMatrix !== 'undefined') {
              const m = new DOMMatrix(cs.transform);
              if (Number.isFinite(m.m42)) currentY = m.m42;
            }
          }
        }
      }

      const cardH = cardRef.current?.getBoundingClientRect().height || wrap?.offsetHeight || 160;
      const bottomGap =
        wrap && typeof window !== 'undefined'
          ? Math.max(0, window.innerHeight - wrap.getBoundingClientRect().bottom)
          : 96;
      const targetY = Math.ceil(cardH + bottomGap + 24);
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
        dismissAnimRef.current = null;
        onClose();
      };

      if (wrap) {
        wrap.style.willChange = 'transform, opacity';
        wrap.style.transition = 'none';
        if (typeof wrap.animate === 'function') {
          const anim = wrap.animate(
            [
              { transform: `translate3d(0, ${currentY.toFixed(2)}px, 0)`, opacity: currentOpacity },
              { transform: `translate3d(0, ${targetY}px, 0)`, opacity: 0 },
            ],
            { duration: durMs, easing: ease, fill: 'forwards' },
          );
          dismissAnimRef.current = anim;
          anim.onfinish = finishClose;
        } else {
          wrap.style.transition = `transform ${durMs}ms ${ease}, opacity ${durMs}ms ${ease}`;
          wrap.style.transform = `translate3d(0, ${targetY}px, 0)`;
          wrap.style.opacity = '0';
        }
      }
      setClosing(true);
      dismissTimerRef.current = setTimeout(finishClose, durMs + 48);
    },
    [cardRef, dispatch, ease, fast, isInteractingRef, onClose],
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
        detentRef.current.expandedFull &&
        extraInner?.contains(target) &&
        extraInner.scrollHeight > extraInner.clientHeight + 1
      ) {
        // Yield to inner scroll if scrolled down
        if ((extraInner.scrollTop ?? 0) > 0) return false;
      }
      const wasMorphing = morphRef.current.active;
      const interruptedSpring = cancelActiveSpring({ preserveMorph: wasMorphing });
      if (sheetWrapRef.current) sheetWrapRef.current.style.willChange = 'transform';
      if (cardShadowRef.current) cardShadowRef.current.style.willChange = 'transform';

      let startTranslateY = 0;
      if (!wasMorphing && sheetWrapRef.current?.style.transform) {
        const match = sheetWrapRef.current.style.transform.match(
          /translate(?:3d\(\s*0(?:px)?,\s*|Y\()([-\d.]+)px/,
        );
        if (match) startTranslateY = Number(match[1]) || 0;
      }

      dragStateRef.current = {
        mode: null,
        interruptedSpring: interruptedSpring || wasMorphing,
        startP: wasMorphing ? morphRef.current.p : detentRef.current.collapsed ? 0 : 1,
        dragOriginY: clientY,
        startTranslateY,
        extraFullH: extraInner ? extraInner.offsetHeight : 0,
        startExtraH: extraWrapRef?.current ? extraWrapRef.current.offsetHeight : 0,
      };
      return true;
    },
    onDragLock: ({ dy }) => {
      const st = dragStateRef.current;
      const liveExtraH =
        !morphRef.current.active && (detentRef.current.expandedFull || hasExtraMetrics)
          ? st.startExtraH
          : 0;
      if (!morphRef.current.active && (detentRef.current.expandedFull || liveExtraH > 2)) {
        st.mode = 'extra';
      } else if (
        !morphRef.current.active &&
        !detentRef.current.collapsed &&
        dy < 0 &&
        hasExtraMetrics
      ) {
        st.mode = 'extra';
      } else {
        st.mode = 'collapse';
      }
      if (st.mode === 'collapse' && !morphRef.current.active) {
        if (detentRef.current.collapsed && dy < 0) {
          initMorphGeometry({ fromCollapsed: true, initialP: 0, skipInitialApply: true });
          st.startP = 0;
        } else if (!detentRef.current.collapsed) {
          initMorphGeometry({ fromCollapsed: false, initialP: 1, skipInitialApply: true });
          st.startP = 1;
        }
      }
    },
    onDragMove: ({ clientY, dy }) => {
      const st = dragStateRef.current;
      if (st.mode === 'extra') {
        const extraWrap = extraWrapRef?.current;
        if (extraWrap) {
          const rawExtra = st.startExtraH - dy;
          const liveExtraH =
            rawExtra > st.extraFullH
              ? st.extraFullH + rubberband(rawExtra - st.extraFullH, 180, 0.5)
              : Math.max(0, rawExtra);
          extraWrap.style.transition = 'none';
          extraWrap.style.height = `${liveExtraH}px`;
          extraWrap.style.opacity =
            st.extraFullH > 0
              ? `${Math.min(1, liveExtraH / Math.max(1, st.extraFullH * 0.65))}`
              : '0';
        }
        return;
      }

      if (detentRef.current.collapsed && !morphRef.current.active) {
        if (dy >= 0) {
          const liveY = Math.max(0, st.startTranslateY + dy);
          const dragOpacity = Math.max(0.18, 1 - Math.max(0, liveY - 8) / 96);
          if (sheetWrapRef.current) {
            sheetWrapRef.current.style.transition = 'none';
            sheetWrapRef.current.style.transform = `translate3d(0, ${liveY.toFixed(2)}px, 0)`;
            sheetWrapRef.current.style.opacity = dragOpacity.toFixed(3);
          }
          const peekH = cardRef.current?.offsetHeight || 76;
          setStageSheetHeight(Math.max(0, peekH - liveY), { animated: false, live: true });
          return;
        }
        initMorphGeometry({ fromCollapsed: true, initialP: 0, skipInitialApply: true });
        st.startP = 0;
        st.dragOriginY = clientY;
      }

      const travel = Math.max(1, morphRef.current.travel);
      const rawP = st.startP - (clientY - st.dragOriginY) / travel;
      applyScrubProgress(rawP);
    },
    onDragEnd: ({ clientY, dy, vyPxPerSec, wasLocked, target }) => {
      const st = dragStateRef.current;
      const projectedDeltaH = project(-vyPxPerSec, 0.996);

      if (!wasLocked) {
        if (morphRef.current.active) {
          runMorphSpring(morphRef.current.p < 0.5, 0, { fromDrag: false });
        } else if (
          detentRef.current.collapsed &&
          !target?.closest?.('button, a, input, [role="button"], [data-sheet-handle]')
        ) {
          expandFromPeek(false, 0);
        } else if (st.interruptedSpring) {
          applyExtraMetricsState(detentRef.current.expandedFull, true, 0);
        } else {
          if (sheetWrapRef.current) sheetWrapRef.current.style.willChange = 'auto';
          if (cardShadowRef.current) cardShadowRef.current.style.willChange = 'auto';
        }
        return;
      }

      if (st.mode === 'extra') {
        const liveExtraH = Math.max(0, Math.min(st.extraFullH, st.startExtraH - dy));
        const projectedExtraH = liveExtraH + projectedDeltaH;
        const nextExpandedFull = detentRef.current.expandedFull
          ? !(dy > 16 || vyPxPerSec > 110 || projectedExtraH < st.extraFullH * 0.65)
          : hasExtraMetrics &&
            (dy < -16 || vyPxPerSec < -110 || projectedExtraH > st.extraFullH * 0.25);
        if (nextExpandedFull !== detentRef.current.expandedFull) {
          triggerHaptic('snap');
        }
        setExpandedFull(nextExpandedFull);
        applyExtraMetricsState(nextExpandedFull, true, vyPxPerSec);
        return;
      }

      if (detentRef.current.collapsed && !morphRef.current.active) {
        if (dy > 24 || vyPxPerSec > 120) {
          triggerAnimatedDismiss(vyPxPerSec);
          return;
        }
        if (sheetWrapRef.current) {
          animateSpringWAAPI(sheetWrapRef.current, {
            from: Math.max(0, st.startTranslateY + dy),
            to: 0,
            velocity: vyPxPerSec,
            dampingRatio: 0.9,
            response: 0.2,
            buildTransform: (y) => `translate3d(0, ${y}px, 0)`,
            onComplete: () => {
              if (sheetWrapRef.current) {
                sheetWrapRef.current.style.transform = '';
                sheetWrapRef.current.style.opacity = '';
                sheetWrapRef.current.style.willChange = 'auto';
              }
            },
          });
        }
        return;
      }

      const travel = Math.max(1, morphRef.current.travel);
      const liveP = morphRef.current.active
        ? morphRef.current.p
        : Math.max(0, Math.min(1, st.startP - (clientY - st.dragOriginY) / travel));
      const projectedP = liveP + projectedDeltaH / travel;
      const nextCollapsed = detentRef.current.collapsed
        ? !(dy < -18 || vyPxPerSec < -140 || projectedP > 0.3)
        : Boolean(dy > 20 || vyPxPerSec > 140 || projectedP < 0.7);

      if (nextCollapsed !== detentRef.current.collapsed) {
        triggerHaptic('snap');
      }
      runMorphSpring(nextCollapsed, vyPxPerSec, { fromDrag: true });
    },
    onDragCancel: ({ wasLocked }) => {
      if (wasLocked || morphRef.current.active) {
        if (morphRef.current.active) {
          runMorphSpring(detentRef.current.collapsed, 0, { fromDrag: false });
        } else {
          if (sheetWrapRef.current) {
            sheetWrapRef.current.style.transform = '';
            sheetWrapRef.current.style.opacity = '';
            sheetWrapRef.current.style.willChange = 'auto';
          }
          applyExtraMetricsState(detentRef.current.expandedFull, true, 0);
        }
      } else {
        if (sheetWrapRef.current) sheetWrapRef.current.style.willChange = 'auto';
        if (cardShadowRef.current) cardShadowRef.current.style.willChange = 'auto';
      }
    },
  });

  const handleCycleSheetDetent = () => {
    if (collapsed || (morphRef.current.active && morphRef.current.p < 0.5)) {
      expandFromPeek(false, 0);
    } else if (!expandedFull && hasExtraMetrics) {
      setExpandedFull(true);
      applyExtraMetricsState(true, true);
    } else {
      collapseToPeekAnimated(0);
    }
  };

  const sheetTranslateY =
    !entered || closing || hidden
      ? `calc(100% + 84px + ${theme.dimensions.floatingNavBottomCss})`
      : '0px';
  const sheetMotion =
    closing || hidden
      ? `transform ${fast}ms ${ease}, opacity ${fast}ms ${ease}`
      : [
          `transform ${base}ms ${ease}, opacity ${fast}ms ${ease}`,
          `transform ${tok.motion.spring.expressiveDuration}ms ${tok.motion.spring.expressive}, opacity ${fast}ms ${ease}`,
        ];

  return (
    <div className={classes.root}>
      {hasDevice && (
        <Box
          ref={sheetWrapRef}
          aria-hidden={hidden || undefined}
          sx={{
            position: 'relative',
            transform: `translate3d(0, ${sheetTranslateY}, 0)`,
            willChange: !entered || closing || hidden ? 'transform, opacity' : 'auto',
            opacity: hidden || closing ? 0 : 1,
            pointerEvents: hidden ? 'none' : undefined,
            transition: sheetMotion,
          }}
        >
          <Box ref={cardShadowRef} aria-hidden="true" className={classes.cardOuterShadow} />

          <Card
            ref={cardRef}
            data-testid="status-card"
            elevation={0}
            className={classes.card}
            {...dragHandlers}
          >
            <Box
              ref={cardBottomRimRef}
              aria-hidden="true"
              sx={{
                position: 'absolute',
                left: 0,
                right: 0,
                bottom: 0,
                height: 28,
                borderBottomLeftRadius: 24,
                borderBottomRightRadius: 24,
                pointerEvents: 'none',
                zIndex: 4,
                opacity: 0,
                boxShadow: darkMode
                  ? 'inset 0 -1px 0 0 rgba(255, 255, 255, 0.09), inset 1px 0 0 0 rgba(255, 255, 255, 0.06), inset -1px 0 0 0 rgba(255, 255, 255, 0.06)'
                  : 'inset 0 -1px 0 0 rgba(11, 17, 30, 0.08), inset 1px 0 0 0 rgba(11, 17, 30, 0.05), inset -1px 0 0 0 rgba(11, 17, 30, 0.05)',
                WebkitMaskImage: 'linear-gradient(to top, black 0%, black 58%, transparent 100%)',
                maskImage: 'linear-gradient(to top, black 0%, black 58%, transparent 100%)',
              }}
            />

            {backdropContent}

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
          </Card>
        </Box>
      )}
    </div>
  );
};

export default DetentSheetShell;
