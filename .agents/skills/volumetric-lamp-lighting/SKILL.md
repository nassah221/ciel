---
name: volumetric-lamp-lighting
description: >-
  Build, tune, or extend Ciel's GPU-composited volumetric headlamp/brake-lamp
  fog, ray-guided card-edge catchlights, and 5-second Garage light show
  (lampFog.js, LampFog.jsx, StatusCard.jsx, GaragePage.jsx, vehicleModels.js).
  Use when adding lamp optics to a vehicle preset, adjusting beam/edge glow
  intensity or motion, or preventing mobile PWA animation flicker.
---

# Volumetric Lamp Lighting & Ray-Guided Edge Catchlights

Ciel illuminates dark graphite vehicle cards directly from the vehicle's own
optics so light reads as physically raytraced from the lenses onto the card body
and edges — without washing out text, overlapping the car silhouette, pulsing,
reversing backwards, or flickering on mobile browsers.

## 1. Lamp State Contract & Visual Hierarchy
- **Headlamps + Brake/Tail Lamps (`litSrc`, `brakeSrc`, fog & edge catchlights):**
  Active together whenever `ignition` (ACC) is on — regardless of speed (no
  separate `0 km/h` braking animation or speed-branched cadence).
- **Collapsed `StatusCard` (Mini Peek):** Card-edge catchlights (`edgeLampsOn`)
  stay lit and flowing even when the card is collapsed, while interior car fog
  (`lampsOn`) fades out cleanly with the vehicle thumbnail.
- **Shared across `StatusCard` & `GaragePage`:** Both surfaces import
  `CardLampBack`, `CardLampFront`, `LAMP_SHOW_*_ENV` from
  `src/common/components/LampFog.jsx` and `computeCardLampMetrics` from
  `src/common/util/lampFog.js` — zero duplicated optics, fog, or edge-glow code.
- **Source brighter than air:** The vehicle's own lens overlay (`litSrc`,
  `brakeSrc`) must always read slightly brighter than the atmospheric fog —
  never drown the car in bright haze.
- **Banned shapes:** Never render drawn `1px`/`1.25px` CSS border lines, SVG
  corner strokes, detached fuzzy oval/bevel bars, mirror-symmetric left/right
  borders, or unfeathered cone polygons.

## 2. Ray-Guided Geometry (`optics.side` → Card Chrome)
1. Measure normalized `[x, y]` coordinates (`0..1`) on the `840×475` cutout and
   store them under `optics.side: { hl1, hl2, brake }` in
   `src/common/util/vehicleModels.js`.
2. Project card-pixel coordinates via `ResizeObserver` and
   `computeCardLampMetrics(cardRect, rigRect, imgEl, sideOptics, alignX)`
   (`'right'` on `StatusCard`, `'center'` on `GaragePage`) and derive the
   car-body ellipse `{ cx, cy, rx, ry }` from the measured image bounds.
3. Place asymmetric organic edge light maps (`bakeEdgeLightMaps(darkMode)`)
   strictly where projected cones hit card chrome:
   - **Left side (twin forward-left headlamps):** Two offset cool lobes anchored
     to `hl1Y` (`card-headlight-left-bleed`), independent upper-left stray
     scatter (`card-headlight-corner-arc` + `card-headlight-graze`), and
     downward-left road-beam bounce (`card-headlight-bottom-edge`).
   - **Right side (single high rear tail lamp):** Tighter, higher-mounted ruby
     shoulder bloom anchored to `brakeY` (`card-brake-bleed`) + subtle
     upper-right wisp (`card-brake-corner-arc`) — intentionally no mirrored
     bottom-right glow.
   - **Recessed `instrument-well` & `ActivityRibbon`:** Subtle floor bounce and
     trough speculars linked to `ignition`.

## 3. Volumetric Fog & Edge Light Maps (`lampFog.js` + `LampFog.jsx`)
- **Pre-baked tight-cropped `0.5x` BGRA BMP Blob URLs:** Every fog and edge
  sprite is baked once per layout/theme into a tiny `0.5x` 32-bit BGRA BMP Blob
  URL (`canvasToBmpUrl`), cropped to non-transparent bounds — zero Canvas2D
  mailbox sync, zero PNG zlib cost, zero CSS `mask-image` RenderPass FBOs.
- **Organic noise modulation:** All fog beams and edge light maps use 3-octave
  seamless value-noise (`applyOrganicNoiseTexture` / `fillNoiseLayer`) and
  wide-feathered stepped upsampling (`paintSoftBox`) so edges look like soft,
  irregular scattered light rather than drawn lines.
- **Tilt-shift + car-body knockout:** Attenuate fog above/below the beam axis
  and knock out the vehicle ellipse (`knockoutEllipse`) during bake so fog
  never washes out the car silhouette or address block.

## 4. One-Way Organic Motion (Zero Reversal / Zero Pulsing)
- **Strictly one-way outward flow:** Never use bidirectional `0% → mid → 100%`
  pendulum loops that reverse backwards.
  - Live `StatusCard` (`mode="live"`): `FlowingEdgeSprite` and mist layers pair
    two different-seed noise sprites offset by `-period/2` on a linear
    `0 → 1 → 0` opacity envelope (`sum(opacity) === 1.0`) drifting strictly
    outward along the beam axis; stationary core glow uses a gentle in-place
    `breatheLamp` micro-scale (`opacity 0.90–1.0`).
  - 5-second Garage easter egg (`mode="show"`): single-sprite monotonic
    `0% → 100%` outward drift wrapped in `LAMP_SHOW_*_ENV` envelopes that
    unmount cleanly after `5000ms`.
- Use coprime/prime periods (`10.3s`–`17.9s`) across independent layers and
  disable ambient loops under `@media (prefers-reduced-motion: reduce)`.

## 5. Mobile PWA Flicker-Prevention Architecture (Non-Negotiable)
- **Never** animate SVG `<feTurbulence>`, `<feGaussianBlur>`, SVG filter masks,
  or `mix-blend-mode` inside rounded `overflow: hidden` / `backdrop-filter`
  cards — mobile WebKit/Blink re-rasterizes CPU filter chains every frame and
  flickers.
- **Bake once per layout, animate only `transform` + `opacity`:**
  - Bake at fixed height `LAMP_FOG_BAKE_H = 360` (never depend on animating
    sheet height).
  - Never use `ctx.filter` in `lampFog.js` (flaky on iOS Safari); use stepped
    downscale/upscale (`paintSoftBox`).
  - Use `contain: 'layout style paint'` and `backfaceVisibility: 'hidden'` on
    animated sprites; avoid redundant `isolation: 'isolate'` / `mask-image`.

## 6. Verification Checklist
1. Run `npm run test:smoke && npm run lint && npm run build` (0 warnings).
2. Inspect `390×844` Dark + Light (`ACC Off`, `ACC On · Idle`,
   `ACC On · 48 km/h`) and `1280×800` Garage triple-tap easter egg.
3. Verify zero `<feTurbulence>` / `<feGaussianBlur>` / `mixBlendMode` nodes,
   identical lamp & map-marker state across `ACC On · Idle` and `48 km/h`, and
   zero bleed into the `StatusCard` action row.
