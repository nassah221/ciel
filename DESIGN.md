# Ciel Design Judgment Guide

Canonical web hex, font, radius, shadow, and spring values live in `src/common/theme/tokens.js` and `src/common/theme/components.js` (enforced by ESLint + `scripts/smoke-test.mjs`). Note: `android/app/src/main/java/app/ciel/drive/core/design/CielTokens.kt` still uses legacy navy hexes and has not yet been migrated to graphite-slate. This doc covers only design judgment that linters cannot evaluate:

## 1. Visual Hierarchy & Surface Discipline
- **Single-Hue Scannability vs. Additive Luminance:** Keep Sky Azure as the sole brand accent across chrome, routes, and active nav lenses. Reserve multi-hue additive glow strictly for active vehicle states (Moving: Sky Azure → Nordic Jade; Park Watch: Jade + Sky perimeter; Pending Refuel: Champagne Gold rim; Alert/Immobilizer: Coral-Crimson).
- **Tonal Selection vs. One Primary Solid CTA:** Selected tabs, filter chips, and pickers use tonal selection (`accent.soft` + `accent.border` + `accent.text`). Reserve solid `accent.solid` (or pearl `cielDeckCta` inside the Sky Azure deck) for **at most one primary CTA per view/card** (`Go`, `▶ Play`, `+ Add Driver`).
- **Smoked Glass & Weight Compensation:** Frosted glass chrome uses achromatic hairlines — never blue/cyan specular glass rims, gradient borders on nav tabs, glossy multi-stop scrubber gradients, or animated edge sweeps. Over frosted glass or `horizonMist`, elevate labels by +1 weight tier (`500` captions/metadata, `600–700` values) using `text.onGlassSecondary`.
- **No Duplicate Metrics:** If an expanded drawer displays a metric (e.g., Speed in the instrument well), hide the duplicate badge from the header row.

## 2. Proportions, Layout & Concentricity
- **Concentric Corner Curvature:** Nested containers must satisfy `R_inner = max(0, R_outer - P)` (`16px` card → `12px` control → `8px` inset well). Never place a `999px` stadium pill inside a `16px` rounded box.
- **Visual Height vs. Hit Target:** Keep compact pills/chips crisp at `34–36px` visual height (`14–16px` horizontal padding, ratio ≥ 2.2:1) and expand the invisible hit target to `44×44px` via `::after` (unless clipped by `overflow: hidden`, where visual size must be ≥ `24px`).
- **4-Band Horizon Deck (`StatusCard`):** Split monumental KPI (`34–38px` light `tabular-nums`) framing a right-aligned 3/4 45° studio vehicle cutout → asymmetric status line → frosted activity strip → Sky Azure deck. Never dead-center the vehicle on `StatusCard` or swap to top-down hero cards.
- **Map Basemap Integrity:** Keep native dark/light basemaps and business POIs intact for real-world orientation; never strip POIs, desaturate the map, or add compass bezels.

## 3. Human Copy Craft
- **Single-Row Card Headers:** `17px` icon + title + optional inline bound state chip or right-side action — no header subtitles or compound `X & Y` titles.
- **Settings Rows:** 2–3 word noun-phrase titles (`Auto Night Map`) with a one-clause plain-English subtitle (3–6 words) that never repeats title words or exposes protocol/register trivia.
- **Telemetry Formatting:** Use `tabular-nums`, middot separators (`Parked · 7h 52m`), and a literal space before units (`12.6 V`).
- **State Pills vs. Switches:** Place state pills (`Current`, `Active`) in a shared leading badge column on control-free rows; never add a redundant `ON`/`OFF` pill beside a `Switch` (exception: inline amber `Disabled` chip after the label when hardware blocks the feature upstream).
