# Vehicle Studio Render & Cutout Pipeline

Adding or replacing a car preset uses a **single `#FFFFFF` studio render** and Apple Vision foreground extraction so Dark and Light modes share one universal transparent WebP (`0.00px` size shift, zero background/shadow bleed). See [`.agents/skills/vehicle-studio-cutouts/SKILL.md`](../../.agents/skills/vehicle-studio-cutouts/SKILL.md) for the full skill workflow.

1. **Generate ONE Light Studio Render (`#FFFFFF` seamless floor)**
   - 30° elevated 3/4 front-left isometric view facing bottom-left (matching existing `public/vehicles/*.webp` assets), blank silver-white license plate, tire-only contact shadow, and exact local trim/generation details.

2. **Extract Foreground Subject via Apple Vision**
   - Run the bare `swift` CLI outside the terminal sandbox (`BypassSandbox: true`, since CoreML/ANE Vision errors with `Code=16` inside the sandbox):
     ```bash
     swift -module-cache-path /tmp/clang-modcache \
       scripts/vehicles/lift-subject.swift \
       <path/to/render.jpg> /tmp/vision-<vehicle-id>.png
     ```

3. **Decontaminate Edges & Export Universal WebP**
   - Run `finalize_vision_png_to_webp` inside `scripts/vehicles/process-vehicle.py`:
     ```bash
     python3 -c "import importlib.util, numpy as np; from PIL import Image; s=importlib.util.spec_from_file_location('p','scripts/vehicles/process-vehicle.py'); m=importlib.util.module_from_spec(s); s.loader.exec_module(m); print(m.finalize_vision_png_to_webp('/tmp/vision-<vehicle-id>.png','public/vehicles/<vehicle-id>.webp',width=560)); a=np.array(Image.open('public/vehicles/<vehicle-id>.webp'))[...,3]; assert max(a[0].max(),a[-1].max(),a[:,0].max(),a[:,-1].max())==0"
     ```
   - Point both `lightSrc` and `darkSrc` in `src/common/util/vehicleModels.js` to `/vehicles/<vehicle-id>.webp`, update `scripts/vehicles/catalog.json`, ground with CSS `drop-shadow(...)` only, and inspect in both Dark and Light before committing.
