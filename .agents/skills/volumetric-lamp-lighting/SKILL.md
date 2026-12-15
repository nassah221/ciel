---
name: volumetric-lamp-lighting
description: >-
  Tune or extend Ciel's volumetric headlamp/brake-lamp fog, ray-guided edge
  catchlights, and 5-second Garage light show (lampFog.js, LampFog.jsx).
---

# Volumetric Lamp Lighting & Edge Catchlights

`LAMP_FOG_BAKE_H = 360`, shared `CardLampBack`/`CardLampFront` imports, and bans on `ctx.filter`, `toDataURL`, `<feTurbulence>`, `<feGaussianBlur>`, and `mix-blend-mode` are enforced by ESLint and `scripts/smoke-test.mjs`.

## Optical Art-Direction Contract
1. **Ignition-Unified State:** Headlamps and ruby tail/brake glow (`litSrc`, `brakeSrc`, fog, and edge catchlights) activate together whenever `ignition` (ACC) is ON regardless of speed — no separate stationary braking cadence. When `StatusCard` is collapsed (`Mini Peek`), keep edge catchlights lit while fading out interior car fog with the thumbnail.
2. **Source Brighter Than Air:** Vehicle lens overlays (`litSrc`, `brakeSrc`) must read brighter than atmospheric fog; never wash out the car silhouette or card text.
3. **Asymmetric Ray-Guided Placement:**
   - Left wall (`hl1Y`): twin forward-left headlamp lobes, upper-left corner graze, and downward-left road scatter.
   - Right wall (`brakeY`): tighter, higher ruby shoulder bloom and subtle upper-right wisp — **never** mirror a bottom-right glow or render uniform `1px` border lines / detached oval bars.
4. **One-Way Outward Flow:** Never use bidirectional pendulum loops that reverse backward. Pair two noise-seeded sprites offset by half a period on a `0 → 1 → 0` linear opacity triangle (`sum === 1.0`) with coprime periods, or monotonic `0% → 100%` drift in the 5s Garage show.
