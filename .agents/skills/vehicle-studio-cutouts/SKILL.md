---
name: vehicle-studio-cutouts
description: >-
  Generate, extract, and verify zero-bleed 3D studio vehicle cutouts for
  public/vehicles/, android/app/src/main/res/drawable-nodpi/, and
  src/common/util/vehicleModels.js. Use when adding a new vehicle preset,
  fixing trim/grille accuracy against user references, or eliminating
  Dark/Light background bleed or size shifts.
---

# Vehicle Studio Cutouts (Nano Banana 3 + Apple Vision Pipeline)

Use a decontaminated `840px`-wide transparent WebP per vehicle (synced to Android `drawable-nodpi/vehicle_<id>.webp`). For flagship presets where bright light-studio rim lighting looks pasted onto dark graphite cards (`#151922`), pair `lightSrc` with pixel-locked (`0.00px` delta, identical `840×475` framing) dark-studio (`*-dark.webp`), headlamp-lit (`*-lit.webp`), and brake-lit (`*-brake.webp`) variants plus normalized `optics.side` coordinates. Ground cutouts with a bottom-36% masked silhouette tire contact shadow — never generic `filter: drop-shadow(...)`.

## Workflow

1. **Generate ONE `#FFFFFF` Studio Render (Nano Banana 3 Prompting System)**
   Follow Google Cloud's *Ultimate Prompting Guide for Nano Banana* — write **cohesive art-director prose** (never comma-separated keyword soup):
   - **Context & Intent:** Frame every render as a flagship commercial automotive studio hero photograph for a minimalist vehicle telemetry and garage mobile app (Rivian / Apple CarPlay configurator aesthetic).
   - **Reference Role Assignment:** When attaching an existing preset or user photo, explicitly assign it strictly as a **vehicle identity and trim blueprint** and instruct Nano Banana to re-shoot lighting, lens, paint clearcoat depth, and perspective completely from scratch (never inherit flat CGI shading or old cutout edges).
   - **Hyper-Specific Trim Dossier:** Specify exact JDM/PKDM generation code, nose badge geometry (e.g., brushed-silver `"P"` Passo badge vs. chrome Toyota oval), grille bars/mesh, headlamp optics, fog-lamp bezels/blanks, pillar trim, mirror/door-handle finishes, RHD cabin color, alloy spoke count, and a blank unmarked brushed-silver rectangular front license plate.
   - **Standardized Fleet Camera Rig:** Medium-format digital studio camera with a **90mm telephoto lens at f/11**, **24° elevated three-quarter front-left studio angle** facing bottom-left, centered inside a **4:3 landscape frame** with ~15% uniform `#FFFFFF` margin on all four sides.
   - **Three-Point Dual-Theme Cyclorama Lighting:** Overhead diffused silk scrim casting a continuous liquid specular highlight ribbon across roof, windshield, and hood; soft warm-neutral front-left key softbox; crisp cool-neutral rim strip tracing upper roofline and pillars so dark bodywork/pillars separate cleanly on both `#FFFFFF` Light and `#151922` Dark UI cards; subtle low bounce fill for alloy spokes and tire rubber.
   - **White / Light-Paint Negative-Fill Rule:** For `Super White` / `Pearl White` / bright silver vehicles, add subtle off-camera matte-black negative-fill flags sculpting cool-silver tonal falloff (`#DCE3EC`–`#EFF3F8`) along the roof crown, fender creases, and lower chin so edges never blow out into `#FFFFFF` and Apple Vision extracts cleanly.
   - **Motorcycle Rig Rule:** Same `90mm f/11`, `24°` elevated 3/4 front-left facing bottom-left **upright balanced studio stance** (avoid leaning kickstand shadow sprawl), with crisp cool-neutral rim lighting on dark tanks, mirrors, forks, and spokes.
   - **Semantic Positive Framing & Conversational Refinement:** Describe what you want positively (spotless infinite `#FFFFFF` cyclorama, tight under-tire ambient-occlusion shadow only, blank unmarked brushed-silver plate). If a detail is slightly off, refine conversationally (`send_message` to the same `image-generator` session) stating what to keep identical and the single adjustment to make. When a light-studio cutout's bright edges look pasted onto dark graphite glass, generate a pixel-locked dark-studio relight (`*-dark.webp`) plus headlamp/brake overlays (`*-lit.webp`, `*-brake.webp`) preserving the exact silhouette and `840×475` framing.

2. **Lift Foreground Mask Outside Sandbox (`BypassSandbox: true`)**
   - CoreML/ANE Apple Vision fails inside the terminal sandbox (`com.apple.Vision Code=16`). Run ONLY the bare `swift` extractor with `BypassSandbox: true`:
     ```bash
     swift -module-cache-path /tmp/clang-modcache \
       scripts/vehicles/lift-subject.swift \
       <input-render.jpg> /tmp/vision-<vehicle-id>.png
     ```

3. **Decontaminate & Export Universal Retina WebP (`BypassSandbox: false`)**
   - Inside the sandbox, convert `/tmp/vision-<vehicle-id>.png` into `public/vehicles/<vehicle-id>.webp` (`width=840`), assert `border_max == 0.0`, and remove `/tmp/vision-<vehicle-id>.png`:
     ```bash
     python3 -c "import importlib.util, numpy as np; from PIL import Image; s=importlib.util.spec_from_file_location('p','scripts/vehicles/process-vehicle.py'); m=importlib.util.module_from_spec(s); s.loader.exec_module(m); print(m.finalize_vision_png_to_webp('/tmp/vision-<id>.png','public/vehicles/<id>.webp',width=840)); a=np.array(Image.open('public/vehicles/<id>.webp'))[...,3]; bm=float(max(a[0].max(),a[-1].max(),a[:,0].max(),a[:,-1].max())); print('border_max:',bm); assert bm==0.0"
     ```

4. **Wire Web + Android & Shadow Rules**
   - Copy the identical `.webp` to `android/app/src/main/res/drawable-nodpi/vehicle_<id_underscored>.webp` and verify byte-for-byte parity.
   - Point `lightSrc` and `darkSrc` in `src/common/util/vehicleModels.js` (and `scripts/vehicles/catalog.json`) to `/vehicles/<vehicle-id>.webp` (or `/vehicles/<vehicle-id>-dark.webp` + optional `litSrc`, `brakeSrc`, and `optics.side` for flagship dark-studio presets; see `.agents/skills/volumetric-lamp-lighting/SKILL.md`).
   - Ground 3/4 cutouts using a silhouette-derived tire contact shadow masked strictly to the bottom 36% (`filter: brightness(0) blur(3.5px)`, `translate3d(0, 3px, 0)`, `maskImage: linear-gradient(to bottom, transparent 64%, rgba(0, 0, 0, 0.45) 78%, black 92%)`, opacity `0.52` dark / `0.22` light) — never generic CSS `filter: drop-shadow(...)` (halos the roof/mirrors), flat horizontal floor ellipses, or an opaque `heroGlow` card behind a transparent cutout.

5. **Verify**
   - Visually inspect Dark (`#0D1017` / `#151922`) and Light (`#F4F7FB` / `#FFFFFF`) QA sheets for zero white/dark halos, no pasted-on contrasty edges, intact antennas/mirrors/motorcycle spokes, consistent fleet scale, `border_max == 0.0`, and `0.00px` Dark↔Light delta on `/garage` and `StatusCard`.
