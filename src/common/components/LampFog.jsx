import { memo, useEffect, useMemo, useState } from 'react';
import { keyframes } from '@mui/system';
import { Box } from '@mui/material';
import { LAMP_FOG_BAKE_H, bakeEdgeLightMaps, bakeLampFog } from '../util/lampFog';

/**
 * GPU-composited volumetric lamp fog (headlamps + brake lamps).
 *
 * Architecture (zero-mask, zero-toDataURL, tight-cropped canvas sprites):
 *  - Every sprite is baked ONCE per layout into a tiny 0.5x canvas cropped to its exact
 *    non-transparent bounds (~156 KB total GPU memory vs ~105 MB before).
 *  - Tilt-shift attenuation, car-body knockout, and 3-octave blotchy volumetric mist
 *    are pre-composited during bake so there are ZERO CSS `mask-image` RenderPass FBOs,
 *    ZERO overscanned tiled cloud divs, ZERO SVG filters, and ZERO `mix-blend-mode`.
 *  - The compositor animates ONLY `transform` + `opacity` on 2-6 tiny GPU texture quads.
 */

// Calm stationary beam warmth (in-place micro-scale, never reverses across space).
const breatheLamp = keyframes`
  0%, 100% { transform: scale(0.99, 0.995); opacity: 0.90; }
  50% { transform: scale(1.015, 1.01); opacity: 1; }
`;
// Dual-phase ONE-WAY outward mist flow (strictly outward along beam axis; partner sprite is
// offset by -50% period with linear triangle opacity so total luminance stays constant = 1.0
// while mist flows continuously outward and NEVER reverses backwards).
const flowMistHead = keyframes`
  0% { transform: translate3d(8px, -3px, 0) scale(0.97); opacity: 0; }
  50% { opacity: 1; }
  100% { transform: translate3d(-14px, 6px, 0) scale(1.05); opacity: 0; }
`;
const flowMistBrake = keyframes`
  0% { transform: translate3d(-6px, 3px, 0) scale(0.97); opacity: 0; }
  50% { opacity: 1; }
  100% { transform: translate3d(10px, -5px, 0) scale(1.05); opacity: 0; }
`;

// 5s light-show envelopes (Garage easter egg): welcome flash, ballast flicker, sustain, dissolve.
export const LAMP_SHOW_LENS_ENV = keyframes`
  0% { opacity: 0; }
  2.6% { opacity: 0.94; }
  5.4% { opacity: 0.06; }
  8.8% { opacity: 1; }
  11.4% { opacity: 0.52; }
  14.2% { opacity: 1; }
  27% { opacity: 0.95; }
  29.2% { opacity: 0.8; }
  31.5% { opacity: 1; }
  82% { opacity: 0.96; }
  100% { opacity: 0; }
`;
export const LAMP_SHOW_HEAD_ENV = keyframes`
  0% { opacity: 0; }
  3% { opacity: 0.42; }
  5.6% { opacity: 0.04; }
  12.5% { opacity: 0.92; }
  24% { opacity: 1; }
  80% { opacity: 0.94; }
  100% { opacity: 0; }
`;
export const LAMP_SHOW_BRAKE_ENV = keyframes`
  0% { opacity: 0; }
  3.5% { opacity: 0.88; }
  6.4% { opacity: 0.14; }
  11.5% { opacity: 1; }
  78% { opacity: 0.92; }
  100% { opacity: 0; }
`;
export const LAMP_SHOW_REDUCED_ENV = keyframes`
  0% { opacity: 0; }
  14% { opacity: 0.92; }
  84% { opacity: 0.92; }
  100% { opacity: 0; }
`;
const showDriftHead = keyframes`
  0% { transform: translate3d(6px, -3px, 0) scale(0.98); }
  100% { transform: translate3d(-10px, 5px, 0) scale(1.05); }
`;
const showDriftBrake = keyframes`
  0% { transform: translate3d(-4px, 4px, 0) scale(0.98); }
  100% { transform: translate3d(6px, -6px, 0) scale(1.05); }
`;

// Dual-phase ONE-WAY outward flow for live card-edge light maps (never reverses backwards!).
// Each sprite fades 0 -> 1 -> 0 linearly while drifting strictly in one outward beam direction;
// its different-seed partner starts at -50% phase so sum(opacity) === 1.0 at every frame.
const flowEdgeHeadLeft = keyframes`
  0% { transform: translate3d(0px, -6px, 0) scale(0.95, 0.96); opacity: 0; }
  50% { opacity: 1; }
  100% { transform: translate3d(-10px, 12px, 0) scale(1.07, 1.06); opacity: 0; }
`;
const flowEdgeHeadTopLeft = keyframes`
  0% { transform: translate3d(10px, -1px, 0) scale(0.95); opacity: 0; }
  50% { opacity: 1; }
  100% { transform: translate3d(-14px, -4px, 0) scale(1.07); opacity: 0; }
`;
const flowEdgeHeadLowerLeft = keyframes`
  0% { transform: translate3d(10px, 1px, 0) scale(0.95); opacity: 0; }
  50% { opacity: 1; }
  100% { transform: translate3d(-14px, 4px, 0) scale(1.07); opacity: 0; }
`;
const flowEdgeBrakeRight = keyframes`
  0% { transform: translate3d(0px, 6px, 0) scale(0.95, 0.96); opacity: 0; }
  50% { opacity: 1; }
  100% { transform: translate3d(10px, -10px, 0) scale(1.07, 1.06); opacity: 0; }
`;
const flowEdgeBrakeTopRight = keyframes`
  0% { transform: translate3d(-10px, -1px, 0) scale(0.95); opacity: 0; }
  50% { opacity: 1; }
  100% { transform: translate3d(12px, -4px, 0) scale(1.07); opacity: 0; }
`;

// 5s Garage light-show strictly MONOTONIC one-way outward drift (0% -> 100%, zero reversal).
const showFlowHeadLeft = keyframes`
  0% { transform: translate3d(0px, -5px, 0) scale(0.94, 0.96); }
  100% { transform: translate3d(-10px, 10px, 0) scale(1.08, 1.06); }
`;
const showFlowHeadTopLeft = keyframes`
  0% { transform: translate3d(8px, -1px, 0) scale(0.94); }
  100% { transform: translate3d(-12px, -4px, 0) scale(1.08); }
`;
const showFlowHeadLowerLeft = keyframes`
  0% { transform: translate3d(8px, 1px, 0) scale(0.94); }
  100% { transform: translate3d(-14px, 4px, 0) scale(1.08); }
`;
const showFlowBrakeRight = keyframes`
  0% { transform: translate3d(0px, 5px, 0) scale(0.94, 0.96); }
  100% { transform: translate3d(10px, -8px, 0) scale(1.08, 1.06); }
`;
const showFlowBrakeTopRight = keyframes`
  0% { transform: translate3d(-8px, -1px, 0) scale(0.94); }
  100% { transform: translate3d(10px, -4px, 0) scale(1.08); }
`;

const layerBase = {
  position: 'absolute',
  top: 0,
  left: 0,
  width: '100%',
  height: LAMP_FOG_BAKE_H,
  pointerEvents: 'none',
};

// No `isolation: 'isolate'` or redundant `borderRadius + overflow: hidden` here:
// top rounded corners are pre-clipped during bake and the outer card clips edge bleed,
// avoiding an extra offscreen RenderSurface FBO pass every frame.
const stageClipSx = {
  position: 'absolute',
  inset: 0,
  overflow: 'hidden',
  pointerEvents: 'none',
  zIndex: 0,
  contain: 'layout style paint',
};

/**
 * Immutable GPU-texture `<img>` sprite backed by a tiny 32-bit BGRA BMP Blob URL.
 * Zero Canvas2D mailbox sync in SwapBuffers, zero PNG zlib cost, pure compositor transform/opacity.
 */
const BakedSprite = memo(({ sprite, originX, originY, animation, active }) => {
  if (!sprite?.url) return null;

  return (
    <Box
      component="img"
      data-ambient-anim="true"
      src={sprite.url}
      alt=""
      draggable={false}
      decoding="sync"
      sx={{
        position: 'absolute',
        left: `${sprite.x}px`,
        top: `${sprite.y}px`,
        width: `${sprite.w}px`,
        height: `${sprite.h}px`,
        pointerEvents: 'none',
        transformOrigin: `${(originX - sprite.x).toFixed(1)}px ${(originY - sprite.y).toFixed(1)}px`,
        willChange: active ? 'transform, opacity' : 'auto',
        backfaceVisibility: 'hidden',
        animation: active ? animation : 'none',
        '@media (prefers-reduced-motion: reduce)': {
          animation: 'none',
        },
      }}
    />
  );
});

/**
 * @param metrics { cardW, hl1X, hl1Y, hl2X, hl2Y, brakeX, brakeY } card-relative CSS px
 * @param car { cx, cy, rx, ry } car-body ellipse used to knock fog off the vehicle
 * @param mode 'live' (ACC-driven, endless slow drift) | 'show' (5s easter-egg envelope)
 * @param layer 'back' (default full background beam + brake fog) | 'front' (foreground bumper/chin veil)
 */
const LampFog = ({
  metrics,
  car,
  darkMode,
  hasBrake,
  lampsOn,
  paused = false,
  mode = 'live',
  layer = 'back',
  ease = 'ease',
  immediate = false,
}) => {
  const show = mode === 'show';
  const wanted = show || lampsOn;
  const [armed, setArmed] = useState(wanted);
  useEffect(() => {
    if (wanted) setArmed(true);
  }, [wanted]);

  const { cardW, hl1X, hl1Y, hl2X, hl2Y, brakeX, brakeY } = metrics;
  const { cx, cy, rx, ry } = car;

  // Bake once per layout (never per frame). Card height is intentionally not a dependency,
  // so dragging the sheet never re-bakes.
  const baked = useMemo(
    () =>
      armed
        ? bakeLampFog(
            { cardW, hl1X, hl1Y, hl2X, hl2Y, brakeX, brakeY },
            { cx, cy, rx, ry },
            darkMode,
            hasBrake,
          )
        : null,
    [armed, cardW, hl1X, hl1Y, hl2X, hl2Y, brakeX, brakeY, cx, cy, rx, ry, darkMode, hasBrake],
  );

  if (!baked) return null;

  const headActive = show || (lampsOn && !paused);
  const brakeActive = show || (hasBrake && lampsOn && !paused);
  const endless = (kf, seconds) => `${kf} ${seconds}s ease-in-out infinite`;
  const oneWayFlow = (kf, seconds, delaySec = 0) =>
    `${kf} ${seconds}s linear ${delaySec}s infinite`;
  const oneShot = (kf, ms, timing = 'cubic-bezier(0.22, 1, 0.36, 1)') =>
    `${kf} ${ms}ms ${timing} forwards`;

  const headWrap = show
    ? {
        opacity: 0,
        willChange: 'opacity',
        animation: oneShot(LAMP_SHOW_HEAD_ENV, 5000, ease),
        '@media (prefers-reduced-motion: reduce)': {
          animation: oneShot(LAMP_SHOW_REDUCED_ENV, 5000, 'ease-in-out'),
        },
      }
    : {
        opacity: lampsOn ? 1 : 0,
        transition: immediate ? 'none' : `opacity ${lampsOn ? 360 : 200}ms ${ease}`,
      };
  const brakeWrap = show
    ? {
        opacity: 0,
        willChange: 'opacity',
        animation: oneShot(LAMP_SHOW_BRAKE_ENV, 5000, ease),
        '@media (prefers-reduced-motion: reduce)': {
          animation: oneShot(LAMP_SHOW_REDUCED_ENV, 5000, 'ease-in-out'),
        },
      }
    : {
        opacity: hasBrake && lampsOn ? 1 : 0,
        transition: immediate ? 'none' : `opacity ${lampsOn ? 240 : 150}ms ${ease}`,
      };

  if (layer === 'front') {
    if (!baked.headFront && !(hasBrake && baked.brakeFront)) return null;
    return (
      <Box aria-hidden="true" data-testid="lamp-fog-front" sx={stageClipSx}>
        {baked.headFront && (
          <Box sx={{ ...layerBase, ...headWrap }}>
            <BakedSprite
              sprite={baked.headFront}
              originX={hl2X}
              originY={hl2Y}
              active={headActive}
              animation={show ? oneShot(showDriftHead, 5000) : endless(breatheLamp, 14.9)}
            />
          </Box>
        )}
        {hasBrake && baked.brakeFront && (
          <Box data-testid="lamp-fog-brake-front" sx={{ ...layerBase, ...brakeWrap }}>
            <BakedSprite
              sprite={baked.brakeFront}
              originX={brakeX}
              originY={brakeY}
              active={brakeActive}
              animation={show ? oneShot(showDriftBrake, 5000) : endless(breatheLamp, 13.9)}
            />
          </Box>
        )}
      </Box>
    );
  }

  const headMistPeriod = 16.3;
  const brakeMistPeriod = 14.9;

  return (
    <Box aria-hidden="true" data-testid="lamp-fog" sx={stageClipSx}>
      <Box data-testid="lamp-fog-head" sx={{ ...layerBase, ...headWrap }}>
        <BakedSprite
          sprite={baked.headGlow}
          originX={hl1X}
          originY={hl1Y}
          active={headActive && !show}
          animation={endless(breatheLamp, 14.9)}
        />
        <BakedSprite
          sprite={baked.headMist}
          originX={hl1X}
          originY={hl1Y}
          active={headActive}
          animation={
            show ? oneShot(showDriftHead, 5000) : oneWayFlow(flowMistHead, headMistPeriod, 0)
          }
        />
        {!show && (
          <BakedSprite
            sprite={baked.headMist}
            originX={hl1X}
            originY={hl1Y}
            active={headActive}
            animation={oneWayFlow(flowMistHead, headMistPeriod, -headMistPeriod / 2)}
          />
        )}
      </Box>

      {hasBrake && baked.brakeGlow && (
        <Box data-testid="lamp-fog-brake" sx={{ ...layerBase, ...brakeWrap }}>
          <BakedSprite
            sprite={baked.brakeGlow}
            originX={brakeX}
            originY={brakeY}
            active={brakeActive && !show}
            animation={endless(breatheLamp, 13.9)}
          />
          <BakedSprite
            sprite={baked.brakeMist}
            originX={brakeX}
            originY={brakeY}
            active={brakeActive}
            animation={
              show ? oneShot(showDriftBrake, 5000) : oneWayFlow(flowMistBrake, brakeMistPeriod, 0)
            }
          />
          {!show && (
            <BakedSprite
              sprite={baked.brakeMist}
              originX={brakeX}
              originY={brakeY}
              active={brakeActive}
              animation={oneWayFlow(flowMistBrake, brakeMistPeriod, -brakeMistPeriod / 2)}
            />
          )}
        </Box>
      )}
    </Box>
  );
};

const MemoLampFog = memo(LampFog);

const clampRange = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

/**
 * Ray-traced directional weights from measured lamp positions:
 * - Side walls (left for forward-left headlamps, right for rear-right tail lamp) carry the
 *   primary sweeping catchlights across all card sizes (collapsed, expanded & Garage).
 * - Top corners/lips stay strong when the car sits high in the card (StatusCard: hl1Y ~59,
 *   brakeY ~47) and soften to a whisper-subtle ambient bounce when the car is centered lower
 *   down (Garage: hl1Y ~150-165), so light respects physical beam direction instead of
 *   wrapping the entire top/bottom edge like a neon border.
 */
const computeDirectionalWeights = (metrics) => {
  const hl1Y = metrics.hl1Y ?? 59;
  const brakeY = metrics.brakeY ?? 47;
  // Upper-left & upper-right stay crisp on StatusCard (high car) and soften when the car sits lower (Garage).
  const headTop = clampRange(1 - (hl1Y - 68) / 130, 0.24, 1);
  const brakeTop = clampRange(1 - (brakeY - 56) / 120, 0.22, 1);
  // Headlamps point downward-left (-12deg), so lower-left gets soft road-beam scatter (no right mirror!).
  const headLower = clampRange(0.76 + (hl1Y - 60) / 360, 0.76, 0.96);
  return { headTop, brakeTop, headLower };
};

const buildEdgeEnvelopeSx = (show, active, envKf, onMs, offMs, ease, immediate) =>
  show
    ? {
        opacity: 0,
        willChange: 'opacity',
        animation: `${envKf} 5000ms ${ease} forwards`,
        '@media (prefers-reduced-motion: reduce)': {
          animation: `${LAMP_SHOW_REDUCED_ENV} 5000ms ease-in-out forwards`,
        },
      }
    : {
        opacity: active ? 1 : 0,
        transition: immediate ? 'none' : `opacity ${active ? onMs : offMs}ms ${ease}`,
      };

/**
 * Shared Layer-0 card atmosphere: back volumetric fog + top-left corner glass graze.
 * Used by both StatusCard (`mode="live"`) and GaragePage easter egg (`mode="show"`).
 * Keeping `edgeHeadOn` independent of `headOn` lets edge catchlights stay lit while
 * interior volumetric car beams fade cleanly during StatusCard collapse.
 */
export const CardLampBack = memo(
  ({
    metrics,
    car,
    darkMode,
    hasBrake,
    lampsOn,
    edgeLampsOn = lampsOn,
    mode = 'live',
    ease = 'ease',
    immediate = false,
    fogRef = null,
    fogOpacity = 1,
    fogPaused = false,
    testId,
  }) => {
    const show = mode === 'show';
    const dir = computeDirectionalWeights(metrics);
    const grazeActive = show || edgeLampsOn;

    return (
      <Box
        aria-hidden="true"
        data-testid={testId}
        sx={{
          position: 'absolute',
          inset: 0,
          borderRadius: 'inherit',
          overflow: 'hidden',
          pointerEvents: 'none',
          zIndex: 0,
          contain: 'layout style paint',
        }}
      >
        <Box
          ref={fogRef}
          sx={{
            position: 'absolute',
            inset: 0,
            pointerEvents: 'none',
            opacity: fogOpacity,
            visibility: fogOpacity > 0 ? 'visible' : 'hidden',
          }}
        >
          <MemoLampFog
            metrics={metrics}
            car={car}
            darkMode={darkMode}
            hasBrake={hasBrake}
            lampsOn={lampsOn}
            paused={fogPaused}
            mode={mode}
            layer="back"
            ease={ease}
            immediate={immediate}
          />
        </Box>

        {/* Top-left glass corner specular graze (directional — stronger when headlamps sit high) */}
        <Box
          aria-hidden="true"
          data-testid="card-headlight-graze"
          sx={{
            position: 'absolute',
            top: 0,
            left: 0,
            width: '196px',
            height: '164px',
            borderTopLeftRadius: 'inherit',
            overflow: 'hidden',
            pointerEvents: 'none',
            zIndex: 0,
            ...buildEdgeEnvelopeSx(
              show,
              grazeActive,
              LAMP_SHOW_HEAD_ENV,
              360,
              200,
              ease,
              immediate,
            ),
          }}
        >
          <Box
            sx={{
              position: 'absolute',
              inset: 0,
              opacity: dir.headTop,
              background: darkMode
                ? 'radial-gradient(ellipse 86% 76% at 14px 16px, rgba(226, 239, 255, 0.056) 0%, rgba(168, 206, 255, 0.018) 52%, transparent 82%)'
                : 'radial-gradient(ellipse 86% 76% at 14px 16px, rgba(59, 130, 246, 0.036) 0%, rgba(96, 165, 250, 0.012) 52%, transparent 82%)',
            }}
          />
        </Box>
      </Box>
    );
  },
);

/**
 * Dual-phase one-way flowing edge sprite pair:
 * - In `mode="show"` (5s Garage easter egg): renders a single sprite drifting strictly ONE WAY
 *   outward along the beam direction (zero reversal).
 * - In `mode="live"` (StatusCard): renders two different-seed noise sprites offset by -50% phase
 *   on a linear 0 -> 1 -> 0 opacity envelope so mist/shimmer flows continuously outward forever
 *   with constant luminance and ZERO backwards motion.
 */
const FlowingEdgeSprite = memo(
  ({
    primary,
    alt,
    active,
    show,
    liveKf,
    showKf,
    periodSec,
    phaseOffsetSec = 0,
    posSx,
    transformOrigin,
  }) => {
    const baseImgSx = {
      position: 'absolute',
      width: `${primary.w}px`,
      height: `${primary.h}px`,
      pointerEvents: 'none',
      transformOrigin,
      willChange: active ? 'transform, opacity' : 'auto',
      backfaceVisibility: 'hidden',
      ...posSx,
    };

    if (show) {
      return (
        <Box
          component="img"
          data-ambient-anim="true"
          src={primary.url}
          alt=""
          draggable={false}
          decoding="sync"
          sx={{
            ...baseImgSx,
            animation: active ? `${showKf} 5000ms cubic-bezier(0.22, 1, 0.36, 1) forwards` : 'none',
            '@media (prefers-reduced-motion: reduce)': {
              animation: 'none',
            },
          }}
        />
      );
    }

    return (
      <>
        <Box
          component="img"
          data-ambient-anim="true"
          src={primary.url}
          alt=""
          draggable={false}
          decoding="sync"
          sx={{
            ...baseImgSx,
            animation: active
              ? `${liveKf} ${periodSec}s linear ${phaseOffsetSec}s infinite`
              : 'none',
            '@media (prefers-reduced-motion: reduce)': {
              animation: 'none',
              opacity: 1,
            },
          }}
        />
        <Box
          component="img"
          data-ambient-anim="true"
          src={alt.url}
          alt=""
          draggable={false}
          decoding="sync"
          sx={{
            ...baseImgSx,
            opacity: 0,
            animation: active
              ? `${liveKf} ${periodSec}s linear ${(phaseOffsetSec - periodSec / 2).toFixed(2)}s infinite`
              : 'none',
            '@media (prefers-reduced-motion: reduce)': {
              animation: 'none',
              opacity: 0,
            },
          }}
        />
      </>
    );
  },
);

/**
 * Shared Layer-3 foreground volumetric veil + noise-modulated asymmetric card-edge light maps.
 * Zero drawn 1px border lines, zero mirror symmetry, and zero backwards reversal:
 *  - Left side (twin forward-left headlamps): two offset cool lobes along the left wall +
 *    independent upper-left stray scatter + downward-left road-beam bounce.
 *  - Right side (single high rear tail lamp): tighter, higher-mounted ruby shoulder bloom +
 *    subtle upper-right wisp (intentionally no mirrored bottom-right glow).
 */
export const CardLampFront = memo(
  ({
    metrics,
    car,
    darkMode,
    hasBrake,
    lampsOn,
    edgeLampsOn = lampsOn,
    showLeftBleed = true,
    mode = 'live',
    ease = 'ease',
    immediate = false,
    fogRef = null,
    bottomEdgeRef = null,
    fogOpacity = 1,
    fogPaused = false,
    testId = 'card-ray-lighting',
  }) => {
    const show = mode === 'show';
    const dir = computeDirectionalWeights(metrics);
    const headEdgeActive = show || edgeLampsOn;
    const brakeEdgeActive = show || (hasBrake && edgeLampsOn);
    const wantedEdges = headEdgeActive || brakeEdgeActive;
    const [edgesArmed, setEdgesArmed] = useState(wantedEdges);
    useEffect(() => {
      if (wantedEdges) setEdgesArmed(true);
    }, [wantedEdges]);

    const edgeMaps = useMemo(
      () => (edgesArmed ? bakeEdgeLightMaps(darkMode) : null),
      [edgesArmed, darkMode],
    );
    const leftWindowTop = Math.max(0, Math.round((metrics.hl1Y ?? 59) - 88));
    const rightWindowTop = Math.max(0, Math.round((metrics.brakeY ?? 47) - 66));

    return (
      <Box
        aria-hidden="true"
        data-testid={testId}
        sx={{
          position: 'absolute',
          inset: 0,
          borderRadius: 'inherit',
          overflow: 'hidden',
          pointerEvents: 'none',
          zIndex: 3,
          contain: 'layout style paint',
        }}
      >
        {/* Foreground volumetric veil crossing the front bumper/chin and rear corner */}
        <Box
          ref={fogRef}
          sx={{
            position: 'absolute',
            inset: 0,
            pointerEvents: 'none',
            opacity: fogOpacity,
            visibility: fogOpacity > 0 ? 'visible' : 'hidden',
          }}
        >
          <MemoLampFog
            metrics={metrics}
            car={car}
            darkMode={darkMode}
            hasBrake={hasBrake}
            lampsOn={lampsOn}
            paused={fogPaused}
            mode={mode}
            layer="front"
            ease={ease}
            immediate={immediate}
          />
        </Box>

        {edgeMaps && (
          <>
            {/* Upper-left organic cool stray-light flow (strictly outward-left, zero reversal) */}
            <Box
              data-testid="card-headlight-corner-arc"
              sx={{
                position: 'absolute',
                top: 0,
                left: 0,
                width: '220px',
                height: '128px',
                borderTopLeftRadius: 'inherit',
                overflow: 'hidden',
                pointerEvents: 'none',
                contain: 'layout style paint',
                ...buildEdgeEnvelopeSx(
                  show,
                  headEdgeActive,
                  LAMP_SHOW_HEAD_ENV,
                  340,
                  180,
                  ease,
                  immediate,
                ),
              }}
            >
              <Box sx={{ position: 'absolute', inset: 0, opacity: dir.headTop }}>
                <FlowingEdgeSprite
                  primary={edgeMaps.headTopLeft}
                  alt={edgeMaps.headTopLeftAlt}
                  active={headEdgeActive}
                  show={show}
                  liveKf={flowEdgeHeadTopLeft}
                  showKf={showFlowHeadTopLeft}
                  periodSec={13.7}
                  phaseOffsetSec={-3.1}
                  posSx={{ top: '-4px', left: '-10px' }}
                  transformOrigin="20% 10%"
                />
              </Box>
            </Box>

            {/* Primary left-wall organic twin-headlamp flow (bounded to lamp height) */}
            {showLeftBleed && (
              <Box
                data-testid="card-headlight-left-bleed"
                sx={{
                  position: 'absolute',
                  left: 0,
                  top: `${leftWindowTop}px`,
                  width: '164px',
                  height: 'min(100%, 196px)',
                  borderTopLeftRadius: 'inherit',
                  borderBottomLeftRadius: 'inherit',
                  overflow: 'hidden',
                  pointerEvents: 'none',
                  contain: 'layout style paint',
                  ...buildEdgeEnvelopeSx(
                    show,
                    headEdgeActive,
                    LAMP_SHOW_HEAD_ENV,
                    320,
                    180,
                    ease,
                    immediate,
                  ),
                }}
              >
                <FlowingEdgeSprite
                  primary={edgeMaps.headLeftMain}
                  alt={edgeMaps.headLeftAlt}
                  active={headEdgeActive}
                  show={show}
                  liveKf={flowEdgeHeadLeft}
                  showKf={showFlowHeadLeft}
                  periodSec={10.3}
                  phaseOffsetSec={-1.7}
                  posSx={{ left: 0, top: '-6px' }}
                  transformOrigin="0% 45%"
                />
              </Box>
            )}

            {/* Lower-left asymmetric downward road-beam scatter (NO right-side mirror) */}
            <Box
              ref={bottomEdgeRef}
              sx={{
                position: 'absolute',
                left: 0,
                bottom: 0,
                width: '210px',
                height: '96px',
                borderBottomLeftRadius: 'inherit',
                overflow: 'hidden',
                pointerEvents: 'none',
                contain: 'layout style paint',
              }}
            >
              <Box
                data-testid="card-headlight-bottom-edge"
                sx={{
                  position: 'absolute',
                  inset: 0,
                  pointerEvents: 'none',
                  ...buildEdgeEnvelopeSx(
                    show,
                    headEdgeActive,
                    LAMP_SHOW_HEAD_ENV,
                    340,
                    180,
                    ease,
                    immediate,
                  ),
                }}
              >
                <Box sx={{ position: 'absolute', inset: 0, opacity: dir.headLower }}>
                  <FlowingEdgeSprite
                    primary={edgeMaps.headLowerLeft}
                    alt={edgeMaps.headLowerLeftAlt}
                    active={headEdgeActive}
                    show={show}
                    liveKf={flowEdgeHeadLowerLeft}
                    showKf={showFlowHeadLowerLeft}
                    periodSec={16.3}
                    phaseOffsetSec={-6.4}
                    posSx={{ left: '-8px', bottom: '-4px' }}
                    transformOrigin="22% 92%"
                  />
                </Box>
              </Box>
            </Box>

            {/* Upper-right high ruby shoulder wisp (shorter & higher than top-left) */}
            {hasBrake && (
              <Box
                data-testid="card-brake-corner-arc"
                sx={{
                  position: 'absolute',
                  top: 0,
                  right: 0,
                  width: '168px',
                  height: '112px',
                  borderTopRightRadius: 'inherit',
                  overflow: 'hidden',
                  pointerEvents: 'none',
                  contain: 'layout style paint',
                  ...buildEdgeEnvelopeSx(
                    show,
                    brakeEdgeActive,
                    LAMP_SHOW_BRAKE_ENV,
                    240,
                    140,
                    ease,
                    immediate,
                  ),
                }}
              >
                <Box sx={{ position: 'absolute', inset: 0, opacity: dir.brakeTop }}>
                  <FlowingEdgeSprite
                    primary={edgeMaps.brakeTopRight}
                    alt={edgeMaps.brakeTopRightAlt}
                    active={brakeEdgeActive}
                    show={show}
                    liveKf={flowEdgeBrakeTopRight}
                    showKf={showFlowBrakeTopRight}
                    periodSec={17.9}
                    phaseOffsetSec={-9.2}
                    posSx={{ top: '-4px', right: '-10px' }}
                    transformOrigin="82% 12%"
                  />
                </Box>
              </Box>
            )}

            {/* Primary right-wall high tail-lamp ruby flow (bounded to tail-lamp shoulder) */}
            {hasBrake && (
              <Box
                data-testid="card-brake-bleed"
                sx={{
                  position: 'absolute',
                  right: 0,
                  top: `${rightWindowTop}px`,
                  width: '144px',
                  height: 'min(100%, 148px)',
                  borderTopRightRadius: 'inherit',
                  borderBottomRightRadius: 'inherit',
                  overflow: 'hidden',
                  pointerEvents: 'none',
                  contain: 'layout style paint',
                  ...buildEdgeEnvelopeSx(
                    show,
                    brakeEdgeActive,
                    LAMP_SHOW_BRAKE_ENV,
                    240,
                    150,
                    ease,
                    immediate,
                  ),
                }}
              >
                <FlowingEdgeSprite
                  primary={edgeMaps.brakeRightMain}
                  alt={edgeMaps.brakeRightAlt}
                  active={brakeEdgeActive}
                  show={show}
                  liveKf={flowEdgeBrakeRight}
                  showKf={showFlowBrakeRight}
                  periodSec={11.3}
                  phaseOffsetSec={-4.8}
                  posSx={{ right: 0, top: '-4px' }}
                  transformOrigin="100% 38%"
                />
              </Box>
            )}
          </>
        )}
      </Box>
    );
  },
);

export default MemoLampFog;
