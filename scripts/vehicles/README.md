# Vehicle Studio Render & Cutout Pipeline

Adding or replacing a vehicle preset uses a **single `#FFFFFF` Nano Banana 3 studio render** (`90mm f/11`, `24°` elevated 3/4 front-left) and Apple Vision foreground extraction so Dark and Light modes share one universal `840px` transparent WebP (`0.00px` size shift, zero background/shadow bleed), synced byte-for-byte to Android `drawable-nodpi/`. See [`.agents/skills/vehicle-studio-cutouts/SKILL.md`](../../.agents/skills/vehicle-studio-cutouts/SKILL.md) for the full skill workflow and Nano Banana 3 prompting guide.

1. **Generate ONE Light Studio Render (`#FFFFFF` seamless cyclorama)**
   - Medium-format `90mm f/11` telephoto studio camera, `24°` elevated 3/4 front-left studio view facing bottom-left (`4:3` frame with ~15% pure-white margins), blank brushed-silver license plate, tight under-tire ambient-occlusion shadow only, and exact PKDM/JDM trim details (with negative-fill tonal sculpting on white/bright silver paint).

2. **Extract Foreground Subject via Apple Vision**
   - Run the bare `swift` CLI outside the terminal sandbox (`BypassSandbox: true`, since CoreML/ANE Vision errors with `Code=16` inside the sandbox):
     ```bash
     swift -module-cache-path /tmp/clang-modcache \
       scripts/vehicles/lift-subject.swift \
       <path/to/render.jpg> /tmp/vision-<vehicle-id>.png
     ```

3. **Decontaminate Edges & Export Universal Retina WebP**
   - Run `finalize_vision_png_to_webp` inside `scripts/vehicles/process-vehicle.py` (`width=840`):
     ```bash
     python3 -c "import importlib.util, numpy as np; from PIL import Image; s=importlib.util.spec_from_file_location('p','scripts/vehicles/process-vehicle.py'); m=importlib.util.module_from_spec(s); s.loader.exec_module(m); print(m.finalize_vision_png_to_webp('/tmp/vision-<vehicle-id>.png','public/vehicles/<vehicle-id>.webp',width=840)); a=np.array(Image.open('public/vehicles/<vehicle-id>.webp'))[...,3]; assert max(a[0].max(),a[-1].max(),a[:,0].max(),a[:,-1].max())==0"
     ```
   - Sync the identical `.webp` to `android/app/src/main/res/drawable-nodpi/vehicle_<id_underscored>.webp`, point both `lightSrc` and `darkSrc` in `src/common/util/vehicleModels.js` to `/vehicles/<vehicle-id>.webp`, update `scripts/vehicles/catalog.json`, ground with CSS `drop-shadow(...)` only, and inspect in both Dark and Light before committing.
