---
name: vehicle-studio-cutouts
description: >-
  Generate and extract zero-bleed 3D studio vehicle cutouts, PBR maps, and
  pixel-locked lamp overlays for public/vehicles/ and specs/vehicles.json. Use
  when adding a new vehicle preset, customizing rims/trim, or fixing optics and
  edge bleed.
---

# Vehicle Studio Cutouts (Nano Banana 3 Native Alpha + PBR Pipeline)

Asset paths, `0..1` `optics.side` bounds, Web↔Android SHA-256 parity (`android/app/src/main/res/drawable-nodpi/vehicle_<underscored>.webp`), and zero-bleed/shadow contracts are enforced by `scripts/smoke-test.mjs` and ESLint.

## 1. Pure Text-to-Image Master (`gemini-api image` / Nano Banana 3)
Do **not** attach an old flat cutout via `-i` when upgrading lighting or proportions — reference images anchor Nano Banana 3 to flat lighting and stubby geometry. Generate a fresh **native RGBA transparent master** directly via `gemini-api` (`BypassSandbox: true`; requires billable key configured via `gemini-api configure`):

```bash
gemini-api image "<art-director prompt>" \
  --aspect-ratio 16:9 --image-size 2K \
  --background transparent --output-mime-type image/png \
  --thinking-level high --search image \
  -o json --out <master.png>
```

Write cohesive art-director prose (never keyword soup):
- **Camera & Framing (`16:9` + `135mm` telephoto):** Always use `--aspect-ratio 16:9` with `135mm f/11` telephoto (`24°` elevated 3/4 front-left facing bottom-left, ~`1.93–2.05` final cropped aspect). **Avoid `4:3`** — it induces ~35mm wide-angle nose distortion.
- **Native-Alpha Hygiene:** With `--background transparent`, **never** mention `"white"`, `"black"`, `"cyclorama"`, `"studio backdrop"`, `"checkerboard"`, or `"floor shadow"`. Describe an isolated floating subject with zero cast ground shadow (shadows and satin floor reflections are rendered live by `GaragePbrStage.jsx`).
- **Trim Dossier (`--search image`):** Specify exact JDM/PKDM generation, badge/grille mesh, headlamp and lower fog-lamp bezels, exact alloy rim design/finish, RHD dark cabin, and a blank brushed-silver rectangular front plate.
- **Commercial-CGI HDRI Reflections:** Direct overhead architectural curved lightbar, sharp clearcoat specular ribbons along shoulder/beltline, deep metallic shadow transitions, and crisp rim separation along roof crown and pillars. For `Super White` / `Pearl White` / silver cars, specify off-camera matte-black negative-fill flags sculpting `#DCE3EC`–`#EFF3F8` tonal roll-off. For motorcycles, keep an upright balanced stance.

## 2. Pixel-Locked Trim & Emissive Variants (`--previous-interaction-id`)
Save `response_id` from the master's `-o json` output, then branch custom trim edits (e.g., upgraded alloy rims or fog lamps) and emissive states (`lit`, `brake`) using `--previous-interaction-id <response_id>` with the **exact same** `--aspect-ratio 16:9 --image-size 2K --background transparent --output-mime-type image/png --thinking-level high` flags:
- Lock every unmodified pixel explicitly (*"Keep camera, silhouette, framing, paint reflections, and all unchanged panels 100% locked; only ..."*).
- **Lit variant:** Turn ON headlamps + lower fog lamps with crisp incandescent cool-white cores.
- **Brake variant:** Turn ON rear vertical ruby LED tail/brake lamp with subtle rear-edge red reflection only.
- Verify silhouette alignment (`IoU >= 0.999`, sub-pixel centroid delta) before extracting diffs.

## 3. Local Processing, Offline PBR Maps & Optics (`BypassSandbox: false`)
1. **Tight Zero-Bleed Cutouts (`840px` wide):** Crop union alpha bbox with ~1.6% transparent margin, clear faint `< 0.035` outer alpha haze, zero the 1px border ring (`border_max == 0.0`) and RGB where `alpha == 0`, encode via `cwebp -q 90..91 -m 6 -alpha_q 100`, and copy all `public/vehicles/<id>*.webp` bit-for-bit to `android/app/src/main/res/drawable-nodpi/vehicle_<underscored>.webp`.
2. **Dark & Light Variants (`*-dark.webp`, `*.webp`):** Preserve Nano Banana 3's CGI paint depth (do not over-darken). Deepen cabin glass into smoked obsidian with a crisp overhead Fresnel lightbar reflection plus subtle steel-blue upper-crown rim light for dark `#13161F` cards.
3. **Offline PBR Maps (`public/vehicles/pbr/` — excluded from Android & PWA precache):** Run cached `depth-anything/Depth-Anything-V2-Base-hf` via `uv run --offline` (Apple MPS/CPU) to export:
   - `<id>-normal-depth.webp` (`420px` wide RGBA: bilateral-smoothed Class-A tumblehome normals `RG`, depth `B`, cavity + ground AO `A`).
   - `<id>-material.webp` (`840px` wide RGB: `R` paint, `G` cabin glass, `B` chrome/lenses/machined alloys).
4. **Inverse-Square Point-Light Overlays (`*-lit.webp`, `*-brake.webp`) & SSOT Sync:**
   - Extract positive diffs scoped strictly to front fascia (`lit`) and rear tail housing (`brake`). Measure exact normalized `0..1` emitter centroids (`hl1`, `hl2`, optional `fog1`/`fog2`, `brake`) and 3/4 ground contacts (`fl`, `rl`, `fr`), update `specs/vehicles.json`, and run `npm run sync:specs`.
   - Layer tight inverse-square incandescent cores + subtle horizontal glare streaks onto `*-lit.webp` (pure white core → cool-ice halo).
   - For `*-brake.webp`, keep a compact **warm automotive ruby** core (`G > B`, e.g. `[1.0, 0.32, 0.20]`, zero pink/magenta cast) with steep inverse-square decay and a subtle rear-quarter clearcoat kiss so red glow never washes out crimson paint.

## 4. Fallback Extraction (Opaque / Non-Transparent Inputs Only)
If starting from an opaque photo/render instead of `--background transparent`, run Apple Vision outside the sandbox (`BypassSandbox: true`, since CoreML/ANE fails inside sandbox with `Code=16`):
```bash
swift -module-cache-path /tmp/clang-modcache scripts/vehicles/lift-subject.swift <render.jpg> /tmp/vision-<id>.png
```
Then decontaminate inside the sandbox via `finalize_vision_png_to_webp(..., width=840)` in `scripts/vehicles/process-vehicle.py`, assert `border_max == 0.0`, and remove `/tmp/vision-<id>.png`.
