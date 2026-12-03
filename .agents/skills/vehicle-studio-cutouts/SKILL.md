---
name: vehicle-studio-cutouts
description: >-
  Generate, extract, and verify zero-bleed 3D studio vehicle cutouts for
  public/vehicles/ and src/common/util/vehicleModels.js. Use when adding a
  new vehicle preset, fixing trim/grille accuracy against user references, or
  eliminating Dark/Light background bleed or size shifts.
---

# Vehicle Studio Cutouts (Apple Vision Single-Pass Pipeline)

Use one decontaminated transparent WebP per vehicle (`lightSrc === darkSrc`)
plus CSS silhouette `drop-shadow` so Dark↔Light dimensions match with
`0.00px` delta and zero background/shadow bleed.

## Workflow

1. **Generate ONE `#FFFFFF` Studio Render**
   - Angle & scale: 30° elevated 3/4 front-left isometric view matching existing
     `public/vehicles/*.webp` assets.
   - Surface rules: seamless `#FFFFFF` studio floor, blank silver-white front
     plate, tire-only contact shadow, and exact local trim/generation details
     from any user reference photos.
   - Never generate separate `*-light.webp` and `*-dark.webp` files.

2. **Lift Foreground Mask Outside Sandbox (`BypassSandbox: true`)**
   - CoreML/ANE Apple Vision fails inside the terminal sandbox
     (`com.apple.Vision Code=16`). Run ONLY the bare `swift` extractor with
     `BypassSandbox: true`:
     ```bash
     swift -module-cache-path /tmp/clang-modcache \
       scripts/vehicles/lift-subject.swift \
       <input-render.jpg> /tmp/vision-<vehicle-id>.png
     ```

3. **Decontaminate & Export Universal WebP (`BypassSandbox: false`)**
   - Inside the sandbox, convert `/tmp/vision-<vehicle-id>.png` into
     `public/vehicles/<vehicle-id>.webp` (`width=560`), assert
     `border_max == 0.0`, and remove `/tmp/vision-<vehicle-id>.png`:
     ```bash
     python3 -c "import importlib.util, numpy as np; from PIL import Image; s=importlib.util.spec_from_file_location('p','scripts/vehicles/process-vehicle.py'); m=importlib.util.module_from_spec(s); s.loader.exec_module(m); print(m.finalize_vision_png_to_webp('/tmp/vision-<id>.png','public/vehicles/<id>.webp',width=560)); a=np.array(Image.open('public/vehicles/<id>.webp'))[...,3]; bm=float(max(a[0].max(),a[-1].max(),a[:,0].max(),a[:,-1].max())); print('border_max:',bm); assert bm==0.0"
     ```

4. **Wire Preset & Shadow Rules**
   - Point both `lightSrc` and `darkSrc` in `src/common/util/vehicleModels.js`
     (and `scripts/vehicles/catalog.json`) to `/vehicles/<vehicle-id>.webp`.
   - Use CSS `filter: drop-shadow(...)` for grounding — never add an opaque
     `heroGlow` card behind a transparent vehicle cutout.

5. **Verify**
   - Visually inspect a Dark/Light toggleable HTML QA gallery (`320px` cards)
     and confirm `/vehicles/<vehicle-id>.webp` returns HTTP `200` and `0.00px`
     Dark↔Light delta on `/garage` and `StatusCard`.
