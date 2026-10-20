# Material 3 Expressive UI & Animation System

## 0. Token System — the single source of truth (`src/common/theme/tokens.js`)

**Rule: no component hardcodes a hex.** Every mobile surface reads from `theme.tokens`
(`accent`, `emerald`, `amber`, `crimson`, `neutral`, `surface`, `hairline`, `text`, `shadow`).
`palette.js` mirrors the tokens into the MUI palette; `components.js` wires the MUI overrides.

### One accent: Sky

| Role | Token | Dark | Light |
|---|---|---|---|
| Filled surface (buttons, active pills) | `accent.solid` | `#38BDF8` | `#38BDF8` |
| Label on a filled surface | `accent.onSolid` | `#0B111E` | `#0B111E` |
| Accent **text / icons / borders** | `accent.text` | `#38BDF8` | `#0369A1` |
| Accent graphic fill (chapter segments) | `accent.fill` | `#38BDF8` | `#0284C7` |
| Stateful control track (Switch, Checkbox) | `accent.control` | `#0284C7` | `#0369A1` |
| Tinted container | `accent.soft` | `rgba(56,189,248,.15)` | `rgba(2,132,199,.10)` |

**Why two cyan tones:** the bright fill + near-black label reads at **8.99:1** in *both* modes and
is the app's signature. But `#38BDF8` as *text* on white is only **4.10:1** — so light mode uses
the deeper `sky-700 #0369A1` for text (5.93:1) and keeps the bright tone for fills only.

### Semantic hues (emerald / amber / crimson / neutral)

Each exposes `solid` (graphic fill), `text`, `soft` (tinted container), `border`.
Light mode uses the darker `text` tone so it clears AA on its own tint:

| | dark `text` | light `text` | light `soft` | measured on tint |
|---|---|---|---|---|
| emerald | `#34D399` | `#047857` | `rgba(5,150,105,.10)` | 4.93:1 |
| amber | `#FBBF24` | `#92400E` | `rgba(217,119,6,.10)` | 6.37:1 |
| crimson | `#FB7185` | `#BE123C` | `rgba(225,29,72,.10)` | 5.36:1 |
| neutral | `#94A3B8` | `#64748B` | `rgba(100,116,139,.12)` | — |

**Indigo is banned.** It was the old MUI `primary`, and it made the bottom-nav label, Switch
knob, Checkbox and login CTA disagree with every custom surface. `palette.primary` is now the
brand cyan, so stock MUI components and custom ones are the same colour.

### Surfaces

`surface.page` · `surface.deck` (sheet/card) · `surface.well` (recessed instrument well) ·
`surface.raised` · `surface.hover` · `surface.hoverSoft` · `surface.subtle` · `surface.input` ·
`surface.glass` · `surface.overlay` · `surface.handle`.
One value per role — there is no longer a second "instrument well" dark or a second "sheet deck" dark.

---

## 1. Core Visual & Anti-Slop Principles (`ui-taste`)
- **Surface Palette:**
  - `Sheet Deck`: `#111722` (dark) / `#FFFFFF` (light), `24px` top radius, `1px` subtle specular border.
  - `Instrument Well`: `#171F2E` (dark) / `#F3F6FA` (light), `16px` radius recessed container divided by hairline cross-hairs (`rgba(148, 163, 184, 0.14)`).
  - `Semantic Accents`: Telemetry Cyan (`#38BDF8` / `#0284C7`), Ignition Emerald (`#34D399` / `#059669`), Parked/Warning Amber (`#FBBF24` / `#D97706`), Immobilizer Crimson (`#FB7185` / `#E11D48`).
    *(Those are the **graphic fill** tones; accent text uses the deeper light-mode tone from §0.)*
- **Typography & Numerals:**
  - `Plus Jakarta Sans` (`700–800`, `-0.02em`) for vehicle titles and primary telemetry numerals.
  - `Inter` (`font-variant-numeric: tabular-nums`) for all speeds, voltages, timestamps, and counters.
  - Fluid container-relative sizing (`containerType: 'inline-size'`, `clamp(min, Xcqi, max)`) so cards scale cleanly from `275px` PiP panes to `430px+` phones and desktop.
- **Strict Anti-Slop Bans:**
  - **No Unicode/emoji icons:** Always use `@mui/icons-material` / `@material-symbols/svg-600/outlined` vector icons.
  - **No 12-box SaaS grids:** Group telemetry inside one recessed `2×2` instrument well with right-aligned semantic status pills (`→ E`, `Charging` / `Healthy`, `Relay OK` / `Fuel Cut`).
  - **No duplicate metrics on screen:** When an expanded drawer shows `Speed & Heading` in the 2×2 well, hide the speed badge from the header row.
  - **No Cyan/Blue Touch Flash:** `public/styles.css` enforces `-webkit-tap-highlight-color: transparent !important` globally, and `src/common/theme/components.js` sets `disableRipple: true` across all MUI interactive primitives.

## 2. Lively GPU-Composited Animations & Touch Physics
Every interactive surface must feel physically connected—nothing pops in or out abruptly:
- **Tactile Press Feedback (`public/styles.css`):** `transform: scale(0.95)` over `150ms cubic-bezier(0.22, 1, 0.36, 1)`.
- **Smooth Container Unfolding:** All expandable drawers (Status timeline, Replay Advanced Info Popup, Inline Map Sub-Containers in Reports, Custom Command drawer) animate via CSS Grid `grid-template-rows: 0fr <-> 1fr` + `opacity` (`220ms–280ms cubic-bezier(0.22, 1, 0.36, 1)`).
- **120fps Direct DOM Drag Physics (`SinotrackStatusCard.jsx`, `MainToolbar.jsx`):**
  - Whole-sheet vertical drag (`7px` vertical drag-slop with `onClickCapture` click suppression after drag) scrubs DOM `ref.style.height` / `transform` directly during `touchmove` with **zero React re-renders per frame**.
  - `bodyWrapRef` stays `height: 'auto'` during Half ↔ Full expand transitions so the bottom action row never jumps.
- **Scoped `will-change`:** Only apply `will-change: transform` (or `height, opacity`) on elements that actively animate (e.g. seekbar chapter segments, sliding sheet) to avoid mobile VRAM bloat alongside MapLibre's WebGL canvas.

## 3. Key Surface Patterns
- **Main Map Popup Sheet (`src/common/components/SinotrackStatusCard.jsx`):**
  - 3 detents (`Mini Peek` ↔ `Default 4-Cell` ↔ `Full Configured` when >4 items are enabled in Preferences).
  - Location Pin FAB (`PlaceRoundedIcon`) defaults to **Follow Mode** (cyan) when a vehicle is selected, unsticks when the user pans the map, and re-centers/re-engages when tapped.
- **Minimal Bottom Replay Dock (`src/other/ReplayPage.jsx` & `src/common/components/M3DatePickerModal.jsx`):**
  - Anchored flush at `bottom: 56px` on mobile (`& .maplibregl-ctrl-top-right` overridden to `top: 12px !important`).
  - **Header Row:** `← Vehicle Name` on left; **`[ ‹ | Today · Oct 19 | › ]`** on right (tapping `‹`/`›` steps `-1d`/`+1d` immediately; tapping `Today · Oct 19` opens `M3DatePickerModal`).
  - **Telemetry & Park-Skip Row:** Unboxed `● Parked · 7h 52m · 12:00 AM` (or `● 29.6 km/h · 7:52 AM`) on left; **`Next: Drive 7:52 AM ▸▸`** pill on right to skip parked stretches in 1 tap.
  - **Color-Coded Segmented Chapter Seekbar:** Each chapter segment renders its own fill (`#FBBF24` Amber for `>=5m` Parked stretches, `#38BDF8` Cyan for Drive stretches) so completed chapters **retain their color** after playback passes them. The currently active chapter smoothly inflates via GPU `transform: scaleY(1.75)` (`5px -> 8.75px`) and deflates back to `5px` once passed.
  - **Symmetric Transport Row:** Non-tappable bordered `1/30` counter pill (`58px`) on left; circular `-5s` (`Replay5RoundedIcon`), `|◁`, **M3 Stadium Play Pill (`56×36px`)**, `▷|`, `+5s` (`Forward5RoundedIcon`) dead-center; `1x` tap-to-cycle pill (`1x → 2x → 4x → 8x → 1x`, `58px`) on right.
- **Unified Reports Hub (`src/reports/CombinedReportPage.jsx` & `src/common/util/reportCache.js`):**
  - Zero-menu 1-tap vehicle pills, instant period pills + `< / >` stepper, 4-cell Summary Well, and 4 tabs (`Trips`, `Daily & Chart`, `Stops`, `Events`).
  - Tapping any Trip, Stop, or Event card unfolds an **inline Map Sub-Container inside the card** (`grid-template-rows: 0fr -> 1fr` with `requestAnimationFrame` `map.resize()`).
  - Two-stage non-blocking loading + `reportCache.js` (`sessionStorage` + memory SWR cache) renders cached reports in `0ms`.
