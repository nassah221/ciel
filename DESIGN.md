---
name: Ciel — Atmospheric Energy & Horizon Deck
version: 2.0.0
platforms:
  - traccar-web-pwa
  - android-jetpack-compose
sources:
  webTokens: src/common/theme/tokens.js
  webComponents: src/common/theme/components.js
  tasteCanvas: taste/ciel-ai-horizon/index.html
  androidTokens: android/app/src/main/java/app/ciel/drive/core/design/CielTokens.kt
  androidComponents: android/app/src/main/java/app/ciel/drive/core/design/CielComponents.kt
  androidMotion: android/app/src/main/java/app/ciel/drive/core/design/CielMotion.kt
colors:
  accent:
    dark:
      solid: "#60A5FA"
      onSolid: "#081830"
      text: "#60A5FA"
      onGlassText: "#93C5FD"
      control: "#2563EB"
      soft: "rgba(96, 165, 250, 0.16)"
      border: "rgba(96, 165, 250, 0.44)"
    light:
      solid: "#2563EB"
      onSolid: "#FFFFFF"
      text: "#1D4ED8"
      onGlassText: "#1E40AF"
      control: "#1D4ED8"
      soft: "rgba(37, 99, 235, 0.11)"
      border: "rgba(37, 99, 235, 0.34)"
  semantic:
    emerald: { dark: "#4ADE9A", light: "#0C7D55" }
    amber:   { dark: "#F2BE54", light: "#D99B26" }
    crimson: { dark: "#F4728A", light: "#C81E45" }
    neutral: { dark: "#94A3B8", light: "#64748B" }
  surfaces:
    dark:
      page: "#0D1017"
      well: "#0F1219"
      deck: "#151922"
      raised: "#1B202C"
      control: "#1F2533"
      frostBg: "rgba(20, 24, 34, 0.88)"
      sheetGlass: "rgba(20, 24, 33, 0.88)"
      horizonMist: "#0D1017"
    light:
      page: "#F4F7FB"
      well: "#EEF2F8"
      deck: "#FFFFFF"
      raised: "#FFFFFF"
      control: "#FFFFFF"
      frostBg: "rgba(255, 255, 255, 0.90)"
      sheetGlass: "rgba(255, 255, 255, 0.90)"
      horizonMist: "#F4F7FB"
  energyAuras:
    sky:     "rgba(96, 165, 250, 0.28)"
    emerald: "rgba(74, 222, 154, 0.26)"
    amber:   "rgba(242, 190, 84, 0.26)"
    crimson: "rgba(244, 114, 138, 0.28)"
typography:
  sans: '"Geist", -apple-system, BlinkMacSystemFont, sans-serif'
  mono: "ui-monospace, SFMono-Regular, Menlo, monospace"
  tabularNums: true
  glassWeightCompensation: "+1 tier (500 Medium for captions/metadata, 600 SemiBold for values over frosted glass)"
  banned: ["Inter", "DM Sans", "Plus Jakarta Sans", "Geist Mono", "IBM Plex Mono"]
glass:
  webBackdropFilter: "blur(18px) saturate(128%)"
  androidHazeBlur: "20.dp (regular) / 26.dp (strong)"
  hairlineDark: "rgba(255, 255, 255, 0.08)"
  hairlineLight: "rgba(11, 17, 30, 0.085)"
  cardSheen: "none"
  softShadowDark: "0 14px 34px -8px rgba(0, 0, 0, 0.68)"
  softShadowLight: "0 14px 34px -8px rgba(11, 17, 30, 0.16)"
radii:
  horizonDeck: "28px / 28dp"
  card: "16px / 16dp"
  control: "12px / 12dp"
  well: "8px / 8dp"
  pill: "999px / 999dp"
motion:
  expressive: { dampingRatio: 0.8, stiffness: 380, webDurationMs: 280 }
  expressiveFast: { dampingRatio: 0.6, stiffness: 800, webDurationMs: 210 }
  standard: { curve: "cubic-bezier(0.23, 1, 0.32, 1)", dampingRatio: 0.9, stiffness: 700, webDurationMs: 180 }
---

# Ciel Design System — Atmospheric Energy & Horizon Deck

## Overview

**Creative North Star:** *Ciel Horizon Deck × Atmospheric Glass × AI-Era Active Energy.*

Ciel is a personal and family fleet telemetry platform spanning a React/MUI Web PWA (`traccar-web`) and a first-party Kotlin + Jetpack Compose Android app (`app.ciel.drive`). Both surfaces share one visual identity: a calm, atmospheric instrument layer floating over live Karachi maps and real studio vehicle cutouts.

This specification fuses three complementary disciplines (captured visually in [`taste/ciel-ai-horizon/index.html`](taste/ciel-ai-horizon/index.html)):
1. **Smoked Graphite-Slate & Porcelain Daylight:** Crisp alabaster studio daylight (`#FFFFFF` / `#F4F7FB`) paired with calm, achromatic graphite-slate dark surfaces (`#0D1017` → `#151922` → `#1B202C` → `#1F2533`, never harsh obsidian `#05080F` and never blue-tinted slate-navy `#0C1322`/`#131E33`), Sky Azure focus (`#60A5FA` / `#2563EB`), and dark-studio relit 3D vehicle cutouts.
2. **Restrained Smoked Glass:** Frosted interface panes use `blur(18px) saturate(128%)` (`Haze 2` on Android) with clean achromatic hairlines (`rgba(255, 255, 255, 0.08)` dark), soft neutral depth shadows, and `+1` typographic weight compensation — never glowy blue/cyan glass specular rims.
3. **Google AI-Era Visual Identity ("Active Energy" + Hue-Shifted Craft):** Instead of chalky linear tints, Ciel uses a hand-calibrated **hue-shifting high-luminance Sky ladder** (`#133163 → #2563EB → #60A5FA → #96C4FF → #ECF4FF`), **directional momentum gradients** on active trips, and restrained **additive luminance** when the vehicle is actively moving, armed, or prompting for a refuel — while keeping resting chrome quiet, single-hue, and high-contrast.

---

## Colors

### 1. Single-Hue Scannability vs. Additive Luminance
Following Google's AI-Era color research (where reserving a single dominant hue improves scan speed by ~20% over multi-color clutter), **Sky Azure** is Ciel's sole brand accent across chrome, routes, active nav lenses, and primary CTAs.

Multi-hue **additive luminance** is reserved strictly for *active telemetry intersections* — when the system is actively moving, sensing, or prompting:
- **Parked / Standby:** Cool Sky Azure aura (`rgba(96, 165, 250, 0.20)`), quiet twilight glass.
- **Moving / Live Trip:** Sky Azure → Nordic Jade additive intersection (`#60A5FA` → `#4ADE9A`), illuminating the Horizon Deck top edge, route line, and Android 16/17 Live Trip pill.
- **Park Watch Armed:** Sky Azure + Nordic Jade perimeter glow on the vehicle rig and status chip.
- **Pending Refuel / Low Voltage:** Sky Azure + Champagne Gold (`#F2BE54`) warm rim on the refuel prompt banner.
- **Alert / Immobilizer Active:** Coral-Crimson (`#F4728A`) focal glow on critical security badges and brake/door highlights.

### Hue-Shifting High-Luminance Sky Ladder (Google AI-Era Craft)
Rather than generating chalky mathematical tints, Ciel reserves its hand-tuned high-luminance blue stops (`#133163` → `#2563EB` → `#60A5FA` → `#96C4FF` → `#ECF4FF`) for active accents and the sole primary CTA, pairing **Porcelain Daylight** (`#FFFFFF` / `#F4F7FB`) with **Smoked Graphite-Slate** (`#0D1017` canvas / `#151922` deck).

### 2. Semantic Token Contract (Web ↔ Android Parity)

| Semantic Role | Web Token (`theme.tokens`) | Android Token (`Ciel.tokens`) | Dark Mode | Light Mode |
|---|---|---|---|---|
| **Primary Brand Fill** | `accent.solid` | `accent.solid` | `#60A5FA` | `#2563EB` |
| **On Brand Fill** | `accent.onSolid` | `accent.onSolid` | `#081830` / `#0B111E` | `#FFFFFF` |
| **Brand Text / Icon** | `accent.text` | `accent.text` | `#60A5FA` / `#93C5FD` | `#1D4ED8` |
| **On Frosted Glass Accent** | `accent.onGlassText` | `text.onSkyGlassLens` | `#93C5FD` / `#60A5FA` | `#1E40AF` / `#2563EB` |
| **Tonal Selection Fill** | `accent.soft` | `accent.soft` | `rgba(96,165,250,0.16)` | `rgba(37,99,235,0.11)` |
| **Moving / Armed / Online** | `emerald.solid` / `.text` | `emerald.solid` / `.text` | `#4ADE9A` (`#34D399` Android) | `#0C7D55` (`#10B981` Android) |
| **Idling / Refuel / Warn** | `amber.solid` / `.text` | `amber.solid` / `.text` | `#F2BE54` (`#FBBF24` Android) | `#D99B26` (`#D97706` Android) |
| **Cut / Fault / Door Open** | `crimson.solid` / `.text` | `crimson.solid` / `.text` | `#F4728A` (`#F87171` Android) | `#C81E45` |
| **Parked / Neutral** | `neutral.text` | `neutral.text` | `#94A3B8` | `#526075` |
| **Page Canvas** | `surface.page` | `surface.page` | `#0D1017` | `#F4F7FB` |
| **Sheet Deck** | `surface.deck` | `surface.deck` | `#151922` | `#FFFFFF` |
| **Instrument Well (Recessed)** | `surface.well` | `surface.well` | `#0F1219` | `#EEF2F8` |
| **Raised Surface / Control** | `surface.raised` / `control.fill` | `surface.raised` / `surface.control` | `#1B202C` / `#1F2533` | `#FFFFFF` |
| **Frosted Chrome** | `surface.navGlass` | `surface.frostStrong` | `rgba(19,23,32,0.86)` | `rgba(255,255,255,0.88)` |
| **Frosted Sheet** | `surface.sheetGlass` | `surface.frostBg` | `rgba(20,24,33,0.88)` | `rgba(255,255,255,0.90)` |
| **Primary Text** | `text.primary` | `text.primary` | `#F4F8FF` | `#0B111E` |
| **On-Glass Secondary Text** | `text.onGlassSecondary` | `text.onGlassSecondary` | `#D6E3F7` / `#B8C7E0` | `#334155` |

### 3. Strict Color & Surface Rules
- **Dark UI chrome always uses calm graphite-slate (`#0D1017` → `#151922` → `#1B202C` → `#1F2533`) with clean achromatic hairlines (`rgba(255, 255, 255, 0.08)`), never blue-tinted slate-navy (`#0C1322`/`#131E33`/`#192742`/`#1D2E4D`), glowy blue/cyan glass specular rims, or pure black obsidian walls (`#05080F`, `#000000`).**
  Why: blue/cyan specular glass rims read as sloppy and cheap; smoked graphite chrome gives cinema-grade restraint while letting active vehicle optics and the sole primary CTA feel luminous instead of lifeless.
  <!-- 2026-12-09: "One of the things that I do not like about the current PWA is the glowy/blue/cyan glass specular highlights. it looks ... sloppy somehow ... look at the cinema app ref - that's CLASS" / "nah, this looks lifeless. what if we just rework the theme a little? search about google ai era luminous design" -->
- **Zero Cyan (`#38BDF8`, `#0284C7`) and Zero Indigo** anywhere in UI, SVG icons, routes, or map markers.
- **Never put gradient borders on resting or active navigation tabs, glossy multi-stop gradients on trip scrubbers, or animated specular sweeps on divider/scrubber edges.** Use flat tonal fills (`surface.skyGlassLens`, `surface.momentumFill`) and a restrained 2-stop active fill (`surface.momentumFillActive`).
  Why: gradient tab borders and heavy scrubber gradients look sloppy, and animated specular edge sweeps on data strips distract from telemetry.
  <!-- 2026-12-09: "ugh remove the fugly gradient from the live tab border" / "let's dial back the gradient on trip scrubber - looks sloppy" / "drop the specular animation on the top edge of Today 2 trips scrubber. it's distracting." -->
- **True Native Dark Basemaps Only:** Never apply CSS `filter: invert(1) hue-rotate(180deg)` to light map tiles. Resolve dark mode to native `locationIqDark` / `GOOGLE_NIGHT_APISTYLE` tiles.

---

## Typography

- **Primary UI & Telemetry Typeface:** **`Geist`** (`400–800`), bundled locally on both Web and Android (`GeistFontFamily`).
- **Monumental Editorial Split KPI:** `34–38px` (`weight 300–400`, `-0.03em` tracking, `tabular-nums`) for primary left/right telemetry pairs (`58 km/h` ↔ `310 km`, `7h 52m` ↔ `12.6 V`), paired with `20–24px` (`weight 400`) airy deck numerals and regular-weight unit suffixes.
- **Headings & Vehicle Titles:** `Geist` SemiBold/Bold (`600–700`), `-0.02em` tracking for tight optical poise.
- **Numeric Telemetry (`tabular-nums` Mandatory):** Every speed, distance, fuel range, voltage (`12.6 V`), timestamp (`12:00:12 AM`), duration (`7h 52m`), and odometer reading **must** set `font-variant-numeric: tabular-nums` (Web) / `fontFeatureSettings = "tnum"` (Compose `tabularNums`) so live updates never jitter horizontally.
- **Monospace (`ui-monospace, SFMono-Regular, Menlo, monospace`):** Reserved strictly for raw IMEI/device IDs or diagnostic `RCONF` strings — never for telemetry labels.

### Glass Weight Compensation (+1 Tier Law)
Adopted from Atmospheric Glass: blurred translucent layers lower micro-contrast against moving map features. Whenever text sits directly over frosted glass (`navGlass`, `sheetGlass`, `frostBg`) or over the `horizonMist` gradient:
- **Elevate weight by +1 tier:** Render secondary/metadata labels at **`500` (Medium)** instead of `400` (Regular), and primary glass readouts/titles at **`600–700` (SemiBold–Bold)**.
- Use `text.onGlassSecondary` (`#D6E3F7` dark / `#334155` light) instead of muted `text.secondary` on translucent overlays.

### Banned Fonts
Never introduce `Inter`, `DM Sans`, `Plus Jakarta Sans`, `Geist Mono`, or `IBM Plex Mono`.

---

## Layout

### 1. The 4-Band Horizon Deck Architecture
On the primary Map screen and vehicle overview, telemetry flows cleanly through four airy bands with zero boxy nesting:
1. **Monumental Split KPI + Open-Air 3D Hero:**
   - Top-anchored split KPI pair (`34–38px` light `tabular-nums`, e.g., `58 km/h` ↔ `310 km`) framing the zero-bleed 3D studio vehicle cutout (`public/vehicles/*.webp` / `vehicle_*.webp`) grounded over `horizonMist` and a soft ambient Living Vehicle Hero aura.
2. **Asymmetric Status Line:**
   - Left-aligned state word (`Moving`, `Parked`, `Refuel Detected`) + hardware subtitle (`Ignition On · 14.2 V`), balanced on the right by trip totals (`24 min · 18.4 km`).
3. **Whisper-Light Frosted Activity Strip + Directional Momentum Bar:**
   - Translucent strip housing a status dot, label, directional momentum fill (sharp luminous leading edge, diffused tail), and compact tabular subtitle (`12:00:12 AM · Clifton → PECHS`).
4. **Signature Luminous Sky Azure Deck (`26–28px` / `26–28dp` Radius):**
   - Diagonal hue-shifted sky gradient (`#ECF4FF → #A5CBFF → #5E9BFF` light / `#132B57 → #20498F → #346FD0` dark), top-right circular `↗` trigger, 3 airy big-numeral columns, and a bottom-right nested frosted glass telemetry pill (`Speed Curve`, `24h Activity`, or `Rs 2k / Rs 5k` quick-log chips).

### 2. Glass Padding & Spacing Rhythm (`8px` Base Grid)
- **Container & Glass Padding:** `16px–20px` internal deck padding; `10px–12px` gaps between frosted chrome pills so floating glass lenses never touch or crowd each other.
- **Centered Mobile Budget:** `max-width: 390px`–`430px` floating dock width on mobile viewports, scaling up to `680px` (`layout.pageMaxWidth`) on wide desktop/tablet views.
- **No Horizontal Overflow at 390px:** Settings sub-navigation uses a 5-column grid (`Prefs`, `Control`, `Alerts`, `Vehicles`, `Account`); Replay dock titles wrap cleanly rather than truncating to `My ...`.

### 3. Visual Proportions vs. Touch Target Separation
Keep compact pills and action chips crisp at **`34–36px`** visual height with generous horizontal padding (`14–16px`, width-to-height ratio $\ge 2.2:1$). Never bloat pills to `44px` tall visually; instead, expand the invisible hit area to `44×44px` / `48×48dp` via an `::after` pseudo-element (Web) or `defaultMinSize` / outer `Modifier.clickable` padding (Compose).

---

## Elevation & Depth

Ciel models depth through **4 Crystalline Lens Tiers**, replacing muddy opaque drop-shadows with calibrated translucency, top specular catchlights, and subtle atmospheric ambient glow:

| Tier | Role | Web Surface & Edge | Android Surface & Edge |
|---|---|---|---|
| **Tier 0 — Canvas & Mist** | Live Map + `horizonMist` + Ambient Vehicle Aura | Native dark/light map + `edgeFade` + `heroGlow` radial | MapLibre `GOOGLE_NIGHT_APISTYLE` + `horizonMist` + AGSL/radial aura |
| **Tier 1 — Recessed Well** | Instrument strips & segmented tracks (`surface.well`, `segTrack`) | Sunk fill (`#0F1219` / `#EEF2F8`), `inset` shadow, zero outer drop | `CielInstrumentWell` with `surface.well` + subtle inner hairline |
| **Tier 2 — Smoked Frosted Chrome** | Top vehicle pill, map controls, 3-tab `FloatingBottomNav`, `56px` Follow FAB | `backdrop-filter: blur(18px) saturate(128%)`, achromatic hairline (`rgba(255,255,255,0.08)`), `shadow.floatingNav` | `cielFrostedChrome(hazeState, strong = true)` with neutral hairline + `frostBorder` |
| **Tier 3 — Active Lens & Vehicle Sheet** | Sliding `skyGlassLens` active nav pill & `StatusCard` floating sheet | Neutral tonal pill (`#222836` dark, no gradient border) + `surface.sheetGlass` + `shadow.glassSheet` (with ray-guided lamp catchlights when ACC is on) | `cielDeck` / neutral smoked glass + `frostRimOuter` |

### Reduced-Transparency & Hardware Fallbacks
- **Android:** When `Ciel.glassEnabled == false` (accessibility Reduce Transparency or pre-blur API fallback), `cielFrostedChrome` automatically switches to `surface.frostOpaque` + `surface.hairlineStrong` with zero double-layer artifacts.
- **Web:** Always declare solid/high-alpha fallback backgrounds behind `backdrop-filter` and pair `glass.contrastBorder` for high-contrast media queries.

---

## Shapes

### Concentric Border Radius Law
Every nested container must satisfy:

$$R_{\text{inner}} = \max(0,\; R_{\text{outer}} - P)$$

where $P$ is the padding/inset between parent and child. Never place a full `999px` stadium pill inside a `16px` rounded card — their corner arcs pinch and leave crescent dead space.

| Tier | Radius (Web / Android) | Usage |
|---|---|---|
| **Horizon Deck** | `28px` / `28dp` (`CielRadii.HorizonDeck`) | Main sculptural map status deck |
| **Card / Sheet / Dialog** | `16px` / `16dp` (`CielRadii.Card`) | Garage cards, Reports decks, dialogs, menus |
| **Control Shell** | `12px` / `12dp` (`CielRadii.Control`) | Inputs, selects, range pickers, segmented tab tracks |
| **Nested Well / Inset** | `8px` / `8dp` (`CielRadii.Well`) | 3-column `InstrumentWell` cells, PIN wells, inset buttons |
| **Standalone Pill** | `999px` / `999dp` (`CielRadii.Pill`) | Floating nav bar, top map selector pill, standalone `Save`/`Sync`/action chips |

---

## Motion & Micro-interaction

### 1. M3 Expressive Springs & Breathing Continuity
Motion communicates system aliveness without delaying the user. Exits always run faster than entrances.

| Role | Web (`theme.tokens.motion`) | Android (`CielMotion.kt`) | Where |
|---|---|---|---|
| **Spatial Default** | `spring.expressive` (`linear()`, `280ms`) | `expressiveSpatialDefault()` (`0.8f / 380f`) | Bottom sheet detents, Horizon Deck expansion, view transitions |
| **Spatial Fast** | `spring.expressiveFast` (`linear()`, `210ms`) | `expressiveSpatialFast()` (`0.6f / 800f`) | Travelling `skyGlassLens` nav pill, switch knob, Living Vehicle Hero micro-shift |
| **Standard Crisp** | `cubic-bezier(0.23, 1, 0.32, 1)` (`180ms`) | `standardSpatialDefault/Fast()` (`0.9f / 700f–1400f`) | Tab swaps, toasts, quick selection, `dpFast` width/offset changes |
| **Color / Luminance** | `130ms` ease-out | `effectsDefault()` (`1.0f / 1600f`) | Active energy aura shift (Parked ↔ Moving), border & text state transitions |

### 2. Target-Proportional Press Squeeze & Ambient Energy
- **Tactile Press Scale:** Cards compress gently (`0.99`), buttons (`0.97`), and compact icons (`0.94` Web / `0.92` Android).
- **Ambient Energy & Directional Momentum:** When a vehicle is `Moving` or `Park Watch` is armed, the Living Vehicle Hero aura and directional momentum bar (sharp luminous leading edge fading into a diffused tail) breathe softly via GPU opacity/scale (`transform`/`opacity` composite-only on Web; `graphicsLayer` / AGSL uniform on Android).
- **Restrained, Input-Driven Motion Only:** Fire micro-interactions strictly in response to real user input (taps, drags, switches) or real telemetry state transitions (ignition/braking). Never add idle button shakes, flashy bounces, or cartoon vehicular motion cues (e.g., scrolling road dashes under the car).
  Why: motion must stay restrained, responsive to the finger, and continuous without gimmickry or sudden jumps.
  <!-- 2026-12-09: "Add a restrained set of micro-interactions to the interface. Don't make the buttons shake randomly or add flashy bounces. Only provide natural, smooth transitions for actual taps, drags, and switches." / "lol that motion cue is ATROCIOUS" -->
- **Reduced Motion Carveout:** When `prefers-reduced-motion: reduce` (Web) or `Ciel.reducedMotion` (Android) is active, all springs fall back to `snap()` / `0ms` and ambient breathing halts, leaving a steady static glow.
- **No Sticky Touch Hover (Web):** Gate every `:hover` rule inside `@media (hover: hover)` and set `disableRipple: true` + `-webkit-tap-highlight-color: transparent` globally.

---

## Voice & Content Strategy

1. **Non-Redundant Microcopy:** Titles are **2–3 word noun phrases** (`Auto Night Map`, `Park Watch`, `Today's Activity`); subtitles are a single plain-English clause explaining behavior — never repeating words from the title.
2. **Telemetry Punctuation:** Use a middot (`·`) with clean tabular numerals: `Parked · 7h 52m`, `Moving · 58 km/h`, `12:00:12 AM`, `310 km`, `12.6 V`.
3. **Header-Bound vs. List-Row Badges:** Chips qualifying a setting/header sit inline immediately after the label (`TIME1`, `Tracker Timezone`). List-row state pills (`Current`, `Active`, `Saved`) align in a dedicated leading badge column — never floating over controls below.
4. **Shared-Axis Scrubber Integrity:** `ActivityRibbon` and Replay scrubbers partition the exact `[0, max]` coordinate space with zero `Math.max(6, ...)` minimum-width stubs so active fill always terminates cleanly at the thumb center.

---

## Components

### 1. Horizon Deck (`StatusCard.jsx` / `StatusSheet.kt`)
- **Two-Detent Rhythm:** `PEEK` (vehicle title, status kicker, cutout + Horizon mist) and `DEFAULT` (expands to reveal `Today's Activity` ribbon, 3-column `InstrumentWell`, action pills, and sole primary `Go` CTA).
- **Primary CTA:** Sole high-contrast pearl-white pill (`cielDeckCta` `#EEF5FF`/`#FFFFFF` with `#0B1E3F`/`#1D4ED8` label) inside the Sky Azure deck, or solid Sky Azure (`accent.solid`) on standard surfaces.

### 2. Living Vehicle Hero (`StatusCard.jsx`, `GaragePage.jsx`, `CielVehicleCutout`)
- **Always use the 3/4 45-degree studio angle for hero vehicles in Live (`StatusCard`) and Garage (`GaragePage`) — never top-down cards.**
  Why: the 3/4 angle gives the page more body, volume, and drama and draws the eye.
  <!-- 2026-12-09: "i want the 3/4 45 degree studio view in the live card. just align it well and let it be harmonious" / "umm, i don't like the top down design lol" / "yes because gives our page more body/volume/drama + draws the eye" -->
- **Ground 3/4 vehicle cutouts with a silhouette-derived tire contact shadow masked strictly to the bottom 36% (`filter: brightness(0) blur(3.5px)`, `translate3d(0, 3px, 0)`, `maskImage: linear-gradient(to bottom, transparent 64%, rgba(0, 0, 0, 0.45) 78%, black 92%)`, opacity `0.52` dark / `0.22` light) — never generic CSS `filter: drop-shadow(...)` or flat horizontal floor ellipses.**
  Why: generic drop shadows halo the roof/mirrors and look "VERY UGLY"; disconnected floor ellipses misalign vertically under the tires.
  <!-- 2026-12-09: "by the way, the car drop shadow is really at the wrong place" / "the drop shadow looks VERY UGLY" -->
- **Pair dark graphite cards with dark-studio relit cutouts (`*-dark.webp` where available) rather than high-contrast bright-rim light cutouts.**
  Why: high-contrast light-studio edges on dark surfaces make the vehicle look like a cutout pasted on top.
  <!-- 2026-12-09: "also, the contrasty edges of the cutout are not favorable and it really looks like a cutout pasted on top" -->
- **Volumetric Lamp Glow & Ray-Guided Edge Catchlights:** Headlamps turn on whenever `ignition` (ACC) is on; ruby brake lamps turn on when `ignition && speed <= 0.5`. Full rules, opacity ceilings, anti-pulsing prime-period drift, and mobile GPU-only baking live in [`.agents/skills/volumetric-lamp-lighting/SKILL.md`](.agents/skills/volumetric-lamp-lighting/SKILL.md). Never use detached fuzzy ellipses, laser streaks, hard-edged SVG cones, pulsing opacity swings (`< 0.74`), or live animated SVG filters/`mix-blend-mode` (which flicker on phones).
  <!-- 2026-12-09: consolidated volumetric glow, edge catchlights, anti-pulsing, and mobile PWA flicker rules -->

### 3. `FloatingBottomNav` (`FloatingBottomNav.kt` / Mobile Bottom Menu)
- `60dp` smoked frosted glass 3-tab pill (`Map`, `Trips`, `Garage`) with horizontal drag-to-switch, haptic tick, and a flat neutral travelling `skyGlassLens` active pill (`#222836` dark, achromatic hairline, zero gradient border).
- Paired with a detached `56dp` circular Follow-Car FAB (`showFollowFab` on Map tab) separated by a `10dp` gap.

### 4. Map Chrome & Basemap Integrity (`src/map/`)
- **Never desaturate, re-tint, strip business POIs from, or add compass bezels onto the live map basemap; improve vehicle marker legibility solely with a subtle ambient marker glow and restrained WebGL radar ripple (`MapMarkers.js`).**
  Why: business POIs and natural basemap landmarks provide real-world orientation so the driver knows where the car is relative to familiar places, and compass bezels or heavy basemap tinting add visual clutter.
  <!-- 2026-12-09: "reinstate the business POI" / "undo maps desat/other visual tweaks for maps. undo compass. have the glow/ripple be subtle." / "true. that's for orientation so I can know where the car is respective of the landmarks I know" -->
- **Top Left:** Frosted vehicle switcher pill (`Toyota Corolla 2017`) with live status dot.
- **Top Right:** Frosted quick-action pills (Events / Map Style / Alerts).
- **Android Native Live Update (`ProgressStyle`):** When `Moving`, an ambient Sky Azure → Nordic Jade capsule pill surfaces live trip progress (`58 km/h · Shahrah-e-Faisal`) cleanly in the shade/top status strip.

### 5. Garage Carved Segmented Deck (`GaragePage.jsx`)
- `Security | Fuel | Relay` switcher recessed inside a `surface.well` (`cielDeckTrack`) with a specular active pill (`shadow.cielDeckPill`).
- Destructive `Cut Fuel` / `RESTART` actions use `crimson` soft-glass styling and require explicit confirmation (`BiometricPrompt` on Android; confirmation sheet on Web).

---

## Do's and Don'ts

| Do | Don't |
|---|---|
| **Do** use calm smoked graphite-slate (`#0D1017` → `#151922` → `#1B202C`), achromatic hairlines (`rgba(255,255,255,0.08)`), and Sky Azure (`#60A5FA` / `#2563EB`) as the sole brand accent. | **Don't** use blue-tinted slate-navy (`#0C1322`/`#131E33`), glowy cyan/blue glass specular rims, gradient tab borders, Indigo, or pure black (`#05080F`). |
| **Do** elevate font weight by +1 tier (`500`/`600`) for text over frosted glass or `horizonMist`, and enforce `tabular-nums` on all telemetry. | **Don't** render `400` weight captions on translucent map overlays or use banned fonts (`Inter`, `DM Sans`, `Plus Jakarta Sans`, `Geist Mono`). |
| **Do** ground 3/4 cutouts with bottom-36% masked silhouette tire shadows, dark-studio cutouts (`*-dark.webp`), and GPU-baked volumetric lamp fog (`.agents/skills/volumetric-lamp-lighting/SKILL.md`). | **Don't** use top-down hero cards, generic `filter: drop-shadow(...)`, floor ellipses, live animated SVG filters/`mix-blend-mode`, or pulsing (`<0.74`) glows. |
| **Do** distinguish **Tonal Selection** (`accent.soft` + `accent.border`) from **Solid Primary CTA** (`accent.solid` / pearl `cielDeckCta`) — one primary solid CTA per view. | **Don't** paint resting filter chips or active tabs with solid primary fill, or add glossy gradients/specular sweeps to trip scrubbers. |
| **Do** follow the Concentric Border Radius Law ($R_{\text{inner}} = \max(0, R_{\text{outer}} - P)$) and keep visual pills `34–36px` tall with `44px` invisible hit targets. | **Don't** nest `999px` stadium pills inside `16px` cards or bloat small pills to `44px` visual height. |
| **Do** keep native dark/light basemaps with business POIs intact and use a subtle marker glow + radar ripple for legibility. | **Don't** invert light raster tiles, desaturate/strip business POIs, add compass bezels, or leave duplicate metrics visible. |
