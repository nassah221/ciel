---
name: vehicle-studio-cutouts
description: >-
  Generate and extract zero-bleed 3D studio vehicle cutouts for public/vehicles/
  and vehicleModels.js. Use when adding a new vehicle preset, fixing trim/grille
  accuracy, or eliminating edge bleed.
---

# Vehicle Studio Cutouts (Nano Banana 3 + Apple Vision)

Asset paths, `0..1` `optics.side` bounds, Web↔Android parity (`syncVehicleAssets`), and bottom-36% tire contact shadow rules are enforced by `scripts/smoke-test.mjs` and ESLint.

## 1. Studio Render Rig (Nano Banana 3 Art Direction)
Write cohesive art-director prose (never keyword soup):
- **Reference Role:** Assign any attached photo/preset strictly as a vehicle identity and trim blueprint; re-shoot lighting, clearcoat depth, and perspective from scratch.
- **Trim Dossier:** Specify exact JDM/PKDM generation, nose badge, grille mesh, headlamp/fog bezels, RHD cabin color, spoke count, and a blank brushed-silver rectangular front plate.
- **Camera & Cyclorama:** `90mm f/11` telephoto, `24°` elevated 3/4 front-left facing bottom-left in a `4:3` frame with ~15% `#FFFFFF` margin on all sides; overhead silk scrim + cool-neutral rim strip so dark pillars separate cleanly.
- **White / Silver Negative-Fill:** For `Super White` / `Pearl White` / silver cars, add off-camera matte-black negative-fill flags sculpting `#DCE3EC`–`#EFF3F8` tonal falloff along roof crown, fenders, and chin so edges do not clip into `#FFFFFF`.
- **Motorcycles:** Upright balanced studio stance (avoid leaning kickstand shadow sprawl) with cool rim lighting on tanks, forks, and spokes.
- **Dark-Studio Relight:** For flagship dark cards where bright rims look pasted on, refine conversationally (`send_message` to the same `image-generator` session) for pixel-locked (`840×475`, `0.00px` delta) `*-dark.webp`, `*-lit.webp`, and `*-brake.webp` overlays.

## 2. Apple Vision Extraction (`BypassSandbox: true`)
CoreML/ANE Apple Vision fails inside the sandbox (`com.apple.Vision Code=16`). Run **only** the bare `swift` command with `BypassSandbox: true`:
```bash
swift -module-cache-path /tmp/clang-modcache scripts/vehicles/lift-subject.swift <render.jpg> /tmp/vision-<id>.png
```
Then decontaminate inside the sandbox (`BypassSandbox: false`) via `finalize_vision_png_to_webp(..., width=840)` in `scripts/vehicles/process-vehicle.py`, assert `border_max == 0.0`, and clean up `/tmp/vision-<id>.png`.
