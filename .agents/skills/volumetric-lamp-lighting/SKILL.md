---
name: volumetric-lamp-lighting
description: >-
  Tune or extend Ciel's volumetric headlamp/brake-lamp fog, WebGL2 PBR showroom
  stage, ray-guided edge catchlights, and 5-second Garage light show
  (lampFog.js, LampFog.jsx, GaragePbrStage.jsx).
---

# Volumetric Lamp Lighting, PBR Stage & Edge Catchlights

`LAMP_FOG_BAKE_H = 360`, shared `CardLampBack`/`CardLampFront` imports, and bans on `ctx.filter`, `toDataURL`, `<feTurbulence>`, `<feGaussianBlur>`, and `mix-blend-mode` are enforced by ESLint and `scripts/smoke-test.mjs`.

## Optical Art-Direction Contract
1. **Ignition-Unified State:** Headlamps and ruby tail/brake glow (`litSrc`, `brakeSrc`, fog, and edge catchlights) activate together whenever `ignition` (ACC) is ON regardless of speed — no separate stationary braking cadence. When `StatusCard` is collapsed (`Mini Peek`), keep edge catchlights lit while fading out interior car fog with the thumbnail.
2. **Source Brighter Than Air (Inverse-Square Point Lights):** Vehicle lens overlays (`litSrc`, `brakeSrc`) and foreground point cores must read intensely bright right at the emitter and decay steeply over distance into dark air — never as a flat opaque smoke cloud that washes out the car silhouette or card text.
3. **True Automotive Ruby Hue (`G > B` Core, Restrained Outer Scatter):** Keep hot rear brake cores warm ruby-red (`G > B`, e.g. `vec3(1.0, 0.30, 0.20)` / `rgb(255, 74, 62)` — never `B > G`, which shifts pink/strawberry). Keep mid/outer atmospheric red scatter low-opacity dark wine-red with steep exponential falloff so it gently kisses the rear quarter panel without fighting Crimson Red paint or compounding across stacked `GaragePbrStage` + `CardLampFront` layers.
4. **Asymmetric Ray-Guided Placement:**
   - Left wall (`hl1Y`): twin forward-left headlamp lobes, upper-left corner graze, and downward-left road scatter.
   - Right wall (`brakeY`): tighter, higher ruby shoulder bloom and subtle upper-right wisp — **never** mirror a bottom-right glow or render uniform `1px` border lines / detached oval bars.
5. **One-Way Outward Flow:** Never use bidirectional pendulum loops that reverse backward. Pair two noise-seeded sprites offset by half a period on a `0 → 1 → 0` linear opacity triangle (`sum === 1.0`) with coprime periods, or monotonic `0% → 100%` drift in the 5s Garage show.

## WebGL2 PBR Showroom Stage (`GaragePbrStage.jsx`)
1. **Full-Card Seam-Free Mount:** Mount `GaragePbrStage` directly at `position: absolute; inset: 0` on the hero `<Paper>` (never inside a narrow `maxWidth` wrapper) and normalize beam coordinates to car height (`uCarRect.w`), with zero horizontal edge clipping so beams connect seamlessly to outer `CardLampFront` card walls on both `390px` mobile and `680px` desktop cards.
2. **Hue-Locked Hover Specular:** On prebaked PBR cutouts, pointer hover must apply **only** a tight neutral studio-white clearcoat sky-bar delta (`roughness ~0.06`). Never rotate colored side-fill lights over painted panels (it hue-shifts red paint toward magenta/pink).
3. **120fps / `0%` Idle Budget:** Keep `GaragePbrStage` to 1 fullscreen triangle draw call, `0` offscreen FBOs, DPR capped at `2x`, and demand-driven RAF (render once on load/theme/resize then halt; animate only while pointer sweep settles or during the 5s light show; pause via `IntersectionObserver` and `visibilitychange`). Keep `/` (`StatusCard`) WebGL-free using prebaked PBR cutouts.
