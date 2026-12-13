# Ciel Twilight UI, Tokens & Animation System

## 0. Token System — the single source of truth (`src/common/theme/tokens.js`)

**Rule: no component hardcodes a hex.** Every mobile surface reads from `theme.tokens`
(`accent`, `emerald`, `amber`, `crimson`, `neutral`, `surface`, `hairline`, `text`, `shadow`).
`palette.js` mirrors the tokens into the MUI palette; `components.js` wires the MUI overrides.

### One accent: Sky Azure (Cyan `#38BDF8` / `#0284C7` is banned)

| Role                                      | Token                | Dark                   | Light                 |
| ----------------------------------------- | -------------------- | ---------------------- | --------------------- |
| Filled surface (buttons, active pills)    | `accent.solid`       | `#60A5FA`              | `#2563EB`             |
| Label on a filled surface                 | `accent.onSolid`     | `#081830`              | `#FFFFFF`             |
| Accent graphic fill (chapter segments)    | `accent.fill`        | `#60A5FA`              | `#2563EB`             |
| Accent **text / icons / borders**         | `accent.text`        | `#60A5FA`              | `#1D4ED8`             |
| Glass text (pills, map chips, status meta)| `accent.onGlassText` | `#93C5FD`              | `#1E40AF`             |
| Stateful control track (Switch, Checkbox) | `accent.control`     | `#2563EB`              | `#1D4ED8`             |
| Tinted container                          | `accent.soft`        | `rgba(96,165,250,.16)` | `rgba(37,99,235,.11)` |

**Cyan (`#38BDF8` / `#0284C7`) and Indigo are banned across UI, tokens, maps, and replay.** Sky Azure replaces them everywhere so every control, chapter segment, route line, and frosted pill speaks the exact same accent.

### Semantic hues (emerald / amber / crimson / neutral)

Each exposes `solid` (graphic fill), `onSolid`, `fill`, `text`, `soft` (tinted container), `softHover`, `border`:

| Token     | Role           | Dark (`solid` / `text`) | Light `solid` | Light `text` |
| --------- | -------------- | ----------------------- | ------------- | ------------ |
| `emerald` | Nordic Jade    | `#4ADE9A`               | `#0C7D55`     | `#096947`    |
| `amber`   | Champagne Gold | `#F2BE54`               | `#D99B26`     | `#8F580A`    |
| `crimson` | Coral-Crimson  | `#F4728A`               | `#C81E45`     | `#A61739`    |
| `neutral` | Slate Neutral  | `#94A3B8`               | `#64748B`     | `#526075`    |

### Smoked Graphite-Slate Surfaces, Restrained Glass & Tactile Controls (`src/common/theme/tokens.js`)

`surface.page` · `surface.deck` · `surface.well` · `surface.raised` · `surface.control` / `control.fill` ·
`surface.hover` · `surface.hoverSoft` · `surface.selected` · `surface.subtle` · `surface.input` / `surface.inputFocus` ·
`surface.glass` · `surface.navGlass` · `surface.sheetGlass` · `surface.glassSheen` · `surface.cardSheen` (`'none'`).

- **Smoked Graphite-Slate Dark Surfaces (never harsh obsidian `#05080F` and never blue-tinted slate-navy `#0C1322`/`#131E33`):** Dark surfaces step cleanly across neutral graphite-slate (`page #0D1017`, `well #0F1219`, `deck #151922`, `raised #1B202C`, `control #1F2533`) with clean achromatic hairlines (`rgba(255, 255, 255, 0.08)`), letting active vehicle optics and the sole primary CTA carry luminance without blue/cyan rim noise.
- **Restrained Smoked Glass & Carved Segmented Decks:** Floating frosted surfaces (`sheetGlass`, `navGlass`, top-left vehicle selector pill, pop-up menus, dialogs, bottom sheets, geofence sheets) use `blur(18px) saturate(128%)` (`tokens.glass.sheetFilter` / `chromeFilter`) and achromatic hairlines — never glowy blue/cyan glass specular rims or gradient borders on nav tabs. Multi-mode tracks (e.g., Garage `Security | Fuel | Relay`) sit inside a recessed `surface.well` track with a clean active pill (`shadow.cielDeckPill`) instead of flat buttons.
- **Controls rise; fields and wells sink:**
  - Secondary buttons, resting pills, date steppers, and transport circles use `control.fill` (`#FFFFFF` in light; `#1F2533` in dark) + `shadow.button` (`border: 'none'`).
  - Text/number inputs (`MuiOutlinedInput`) sink into `surface.input` and deepen on focus (`surface.inputFocus`) with a `2px` `focusRing` on `.MuiOutlinedInput-notchedOutline`.
  - `MuiSwitch` keeps a crisp white thumb (`control.thumb = #FFFFFF`) in **both** light and dark themes.
- **Crisp borderless shadow ladder (`tokens.shadow`):** Shadows combine clean achromatic `1px` inset hairlines with tight neutral drop shadows (`box-shadow`) and zero double CSS borders (`border: 'none'` wherever `shadow.*` supplies the edge).

---

## 1. Core Visual & Anti-Slop Principles (`ui-taste`)

- **Surface Palette:**
  - `Sheet Deck` (`surface.deck`): `#151922` (dark) / `#FFFFFF` (light), `16px` radius. Edge comes from `tokens.shadow.card` (or frosted `sheetGlass` + `shadow.glassSheet` on floating sheets).
  - `Instrument Well` (`surface.well`): `#0F1219` (dark) / `#EEF2F8` (light), `8px`–`12px` radius, recessed inside decks and divided cleanly by `tokens.lineWidth` + `tokens.hairline`.
  - **Semantic Accents:** Sky Azure (`#60A5FA` / `#2563EB`), Nordic Jade (`#4ADE9A` / `#0C7D55`), Champagne Gold (`#F2BE54` / `#D99B26`), Coral-Crimson (`#F4728A` / `#C81E45`).
  - **Vehicle Cutouts & Lamp Lighting:** 3/4 45° studio heroes grounded by bottom-36% masked silhouette tire shadows (never `filter: drop-shadow(...)` or floor ellipses), dark-studio relit cutouts (`*-dark.webp`), and GPU-baked volumetric lamp fog + ray-guided edge catchlights (see [`.agents/skills/volumetric-lamp-lighting/SKILL.md`](../.agents/skills/volumetric-lamp-lighting/SKILL.md)).
- **Typography & Numerals:**
  - **`Geist`** (`"Geist", -apple-system, BlinkMacSystemFont, sans-serif`, `400–800`, `-0.02em` headings/titles; clean UI copy and `font-variant-numeric: tabular-nums` for telemetry subtitles, timestamps, voltages, odometer/trip counters, and clock labels).
  - **System Mono (`tokens.font.mono`):** `ui-monospace, SFMono-Regular, Menlo, monospace` reserved strictly for raw identifiers/code rather than UI telemetry prose.
  - **Banned fonts:** Never use `Geist Mono`, `IBM Plex Mono`, `DM Sans`, `Plus Jakarta Sans`, or `Inter`.
  - Fluid container-relative sizing (`containerType: 'inline-size'`, `clamp(min, Xcqi, max)`) so cards scale cleanly from `275px` panes to `430px+` phones and desktop.
- **Strict Anti-Slop Bans:**
  - **No Unicode/emoji icons:** Always use `@mui/icons-material` / `@material-symbols/svg-600/outlined` vector icons.
  - **No Cyan or Obsidian Slop:** Zero `#38BDF8` / `#0284C7` accents and zero `#05080F` black walls anywhere in UI, tokens, maps, or icons.
  - **No duplicate metrics on screen:** When an expanded drawer shows `Speed & Heading` in the instrument well, hide the speed badge from the header row.
  - **No Touch Highlight Flash:** `public/styles.css` enforces `-webkit-tap-highlight-color: transparent !important` globally, and `src/common/theme/components.js` sets `disableRipple: true` across all MUI interactive primitives.

### 1.1 Coherent Geometry, Proportions & Copy Principles

Ten laws that keep nested surfaces, controls, map styles, scrubbers, wording, card headers, eyebrows and selection
fills in one coherent system. Each one is a **ban plus the correct construction** — the geometry is only
"coherent" if the rule holds for _every_ nested pair, not just the screenshot in the bug report.

#### 1. Concentric Border Radius Law ($R_{\text{inner}} = R_{\text{outer}} - P$)

Nested containers must share concentric corner curvature. Given an outer container of radius
$R_{\text{outer}}$ and padding $P$, the inner element's radius is:

$$R_{\text{inner}} = \max(0,\; R_{\text{outer}} - P)$$

A single shared radius for both boxes is wrong: the inner corner then curves _outward_ relative
to the outer one and the two arcs cross. Subtracting the padding makes both arcs share one
center point, so the ring of padding between them is a constant width all the way round the
corner.

**The ladder (one radius per tier, app-wide):**

| Tier                       | Radius  | Where                                                                                            |
| -------------------------- | ------- | ------------------------------------------------------------------------------------------------ |
| Card / sheet / dialog      | `16px`  | `--card-radius`, `MuiAccordion`, `MuiMenu` paper (with 6px list padding → 10px items)            |
| Control shell (36–44px)    | `12px`  | every `MuiOutlinedInput` / `MuiSelect` (theme override, `components.js`), 36px cadence groups    |
| Nested well / inset button | `8px`   | custom-interval field and `Set` inside a 12px shell (3px pad + 1px border = 4px inset), PIN well |
| Stand-alone pill           | `999px` | preset pills, `Save` / `Clear` / `Sync` — **never** nested inside a rounded box                  |

_Example — Reports segmented tab bar:_ `14px` outer radius − `4px` padding = **`10px`** active
indicator radius.

**Ban:** never place a `borderRadius: 999px` stadium pill inside a `14px–16px` rounded box.
When $R_{\text{inner}} > R_{\text{outer}}$ the inner curve pinches away from the outer corner,
leaving crescent-shaped dead spaces at each end of the container.

**Ban:** never pin a status chip to the right edge of a row whose _control_ sits below it — the
chip then hovers over the control instead of reading with the label it qualifies. Chips go
in-line after their label (`TIME1`, `TIME2`, `Tracker Timezone`, hardware switches).

Scope: that in-line rule governs **header-bound readback chips** — a chip that qualifies a card title
or a setting's label. **List-row state pills** (`Current`, `Active`, `Disabled` on rows without a
control, `Saved`) follow Law 12 instead: they lead the row in a shared badge column. Never mix
the two — a header chip does not move into a column, and a row pill never floats right.

#### 2. Visual Proportions vs. Touch Target Separation

**Ban:** never satisfy the `44×44px` touch-target rule by setting `minHeight: 44px` directly on
compact pills, sub-navigation tabs, or `size="small"` buttons. That inflates their vertical
height while their horizontal padding stays narrow, producing stubby, bloated ovals that read as
broken controls rather than as a taller hit area.

Keep compact pills and action buttons at their proper visual height (**`34–36px`**) with generous
horizontal padding (**`14–16px`**, width-to-height ratio $\ge 2.2:1$), and grow only the _hit_ area
to `44px` with an invisible `::after` pseudo-element:

```js
position: 'relative',
'&::after': {
  content: '""', position: 'absolute', left: 0, right: 0,
  top: '50%', transform: 'translateY(-50%)', height: 44,
}
```

The visual pill stays crisp; the finger still gets its 44px. (See §2.1 for the `overflow: hidden`
ancestor caveat and how to verify the real hit box with `document.elementFromPoint`.)

#### 3. True Native Dark Basemaps Only (Ban Raster Color Inversion)

**Ban:** never invert light-mode raster tiles (`Google Road`, `OSM`) with CSS
`filter: invert(1) hue-rotate(180deg)` or a WebGL shader brightness inversion. Inverting a baked
raster PNG corrupts the anti-aliased text halos, park fills and POI icons, turning the map into a
muddy X-ray negative — text ghosting, black halos and illegible labels.

Always resolve a light road style in dark mode to a **true native dark vector basemap**
(`locationIqDark`), and leave naturally dark satellite/hybrid imagery untouched. See §4.1.

#### 4. Shared-Axis Scrubber & Progress Bars

Any custom segmented track rendered _beneath_ a `<Slider>` must partition the **exact same
`[0, max]` coordinate space** as the slider thumb, with **zero minimum-width stub**. The
`Math.max(6, ...)` clamp is **banned**: it is a visual band-aid that makes short segments visible
at the cost of desynchronising the fill from the thumb, so the active fill overshoots or
undershoots the thumb center. A segment's `flex`/`width` must be its exact fraction of the total,
and the active fill must terminate precisely at the center of the thumb.

#### 5. Plain, Non-Redundant Microcopy

Never repeat words between a setting's label and its subtitle. **Banned:** _"Dark map in dark
mode"_ — the subtitle restates the label instead of explaining the behavior.

- **Title:** a concise **2–3 word noun phrase** — `Auto Night Map`.
- **Subtitle:** a single plain-English clause describing the behavior — `Switch the map to dark
tiles when dark mode is on`.
- **Single primary solid CTA per view/card:** Account exposes one visible solid Sky Azure `+ Add Driver`
  action; per-driver password forms expand on row tap. Status Card keeps `Go` / `Navigate` as its sole
  solid Sky Azure CTA, while `Restore` uses semantic emerald.
- **Non-truncated Replay title:** the Replay dock header wraps cleanly when needed so the vehicle
  title never truncates to `My ...`.

#### 6. Tonal Selection vs. Solid CTA Hierarchy

**One fill means one thing.** _Tonal Selection_ — `accent.soft` fill + `1px solid accent.border` +
`accent.text` label — is the app's only "this is the chosen one" signal, and it is used by every
selector at its visual height (`34–36px`): filter pills, vehicle selectors, scope pills
(`Day | 7D | Month | Range`) and segmented tabs (`Trips | Daily & Chart | Stops | Events`).

**Ban:** painting a selection (or a resting filter pill) with _Solid Brand Fill_
(`accent.solid` + `accent.onSolid`). Solid Sky Azure is reserved **exclusively** for primary action
CTAs — `▶ Replay`, `▶ Play`, `Apply`, `Reload UI` — so a screen never has two elements claiming to
be the primary action. Selection reads as a tinted surface; action reads as a filled button.

Date pickers follow the same split: the selected day (or both range endpoints) is a solid endpoint
cell (`accent.solid` + `accent.onSolid`, `borderRadius: 14`), the interior of a range is tonal
(`accent.soft`, `accent.text`, `borderRadius: 10`).

**Single Primary Solid CTA per View/Card:** keep one visible solid Sky Azure action. On Account,
`+ Add Driver` is the single solid Sky Azure CTA and per-driver `Set Password` forms expand on row tap.
On Status Card, `Go` / `Navigate` is the sole solid Sky Azure CTA; `Restore` uses semantic emerald.

**Non-Clipping Mobile Sub-Nav (390px):** Settings sub-navigation (`Prefs`, `Control`, `Alerts`,
`Vehicles`, `Account`) uses a 5-column grid so every destination remains visible at `390px` without
horizontal overflow.

#### 7. No Sticky Touch Hover (gate `:hover` behind `@media (hover: hover)`)

**Ban:** an unscoped `'&:hover': { backgroundColor/color/filter }` on any tap surface
(`<button>`, `.MuiButtonBase-root`, `.MuiIconButton-root`). Touch browsers apply `:hover` on tap
and _keep_ it on the tapped element until the next tap, so the button stays latched in its hover
state after the finger lifts — the "pressed button stays highlighted" bug.

Write hover paint only where a pointer can actually hover:

```js
'@media (hover: hover)': { '&:hover': { backgroundColor: tok.accent.soft } },
```

`public/styles.css` carries the belt-and-braces guard: on `@media (hover: none), (pointer: coarse)`
it drops hover-only `filter` bumps and resets hover backgrounds on the MUI shells to the element's
**resting** fill — `transparent` unless the component declares
`'--omp-btn-rest-bg': <token>` (needed for icon buttons that sit on a well/glass fill, which would
otherwise go see-through while latched). Tap focus rings are suppressed with
`:focus:not(:focus-visible)`, so keyboard focus keeps its visible ring.

#### 8. Shared Page & Card-Stack Spacing (`public/styles.css` & `useSettingsStyles.js`)

**DOM-Spaced Metric Units:** every numeric readout includes a literal space character (`' '`) before
its unit span (`108 km`, `0 km/h`, `12.8 V`, `14 stops`) so DOM text, screen readers, and copy-paste
never fuse numbers and units.

Every non-map page (`CombinedReportPage`, `PreferencesPage`, `CommandDevicePage`, `NotificationsPage`, `UserPage`) shares one layout contract via CSS custom properties in `public/styles.css` (`.page-scroll-shell`, `.page-card-stack`, `.card-stack`) and `useSettingsStyles.js`:

| Variable            | Mobile (`<600px`) | Desktop (`>=600px`) | Purpose                                         |
| ------------------- | ----------------- | ------------------- | ----------------------------------------------- |
| `--page-max-width`  | `680px`           | `680px`             | Centered column max width                       |
| `--page-pad-x`      | `14px`            | `20px`              | Left/right outer padding                        |
| `--page-pad-top`    | `14px`            | `14px`              | Top padding below sub-nav                       |
| `--page-pad-bottom` | `calc(82px + max(8px, calc(env(safe-area-inset-bottom, 0px) - 12px)))` | `24px` | Breathing room above floating bottom nav (`8px` at `env=0`; `22px` on `34px` Face ID safe-area matching iOS 26's `21pt` pill) |
| `--card-gap`        | `12px`            | `12px`              | Uniform vertical gap between every sibling card |
| `--card-radius`     | `16px`            | `16px`              | Rounded card & `MuiAccordion` corner radius     |

**Ban:** never allow `MuiAccordion`'s default `.Mui-expanded { margin: 16px 0 }` or ad-hoc per-card `marginBottom` to vary card-to-card spacing. `components.js` forces `MuiAccordion.root` `margin: '0 !important'` in both collapsed and expanded states so flex `gap: var(--card-gap)` (`12px`) is the sole spacing authority.

#### 9. Unified Card-Header Anatomy & Eyebrow Hygiene (`[VISUAL-LANG:EYEBROW-HYGIENE]`)

**One card header dictionary across the entire app:**

- **Card container:** `16px` radius (`--card-radius`), `surface.deck` background, `1px solid hairline` border, `14px` (`p: 1.75`) padding.
- **Card header row:** sits directly on the flat `surface.deck` card body (never inside a shaded `surface.well` top band with a `borderBottom` divider). Uses a `17px` `accent.text` `*Rounded` icon + `0.82rem` (`fontWeight: 800`) title, with an optional inline status chip (`borderRadius: 999`) immediately following the title when showing a live bound value (`Active: 30s`, `Current: UTC+5`).
- **Eyebrow / metric / section labels:** sentence-case (`0.66rem–0.68rem`, `fontWeight: 600`, `color: text.secondary`), never `UPPERCASE` with wide tracking (`0.05em`) on one page and sentence-case on the next.

**Ban (`[VISUAL-LANG:NO-GRATUITOUS-EYEBROWS]`):**

- **Never add right-hand decorative filler text** to card headers or eyebrows (e.g., `"Live Tracker State"` on Hardware Sensors, `"{n} fixes"` on chart headers). If a header does not have an interactive action button (`Sync`, `Test Push`) or a bound state chip next to the title, the right side stays empty.
- **Never append parenthetical protocol codes, field counts, or redundant suffixes** to titles or eyebrows (e.g., `(TIME1 & TIME2)`, `(U1, U2, U3)`, `(TRACKER)`, `· Telemetry`, `({n} fields)`).
- **Never add restatement sub-labels** beneath self-explanatory telemetry metrics (e.g., `"Internal Li-ion cell"` under Backup Battery, `"Cumulative runtime"` under Engine Hours, `"Compass bearing"` under Heading, `"Total distance"` under Odometer).

#### 10. Card Header Simplicity, Concise Toggle Copy & Bottom Divider Footnotes (`[VISUAL-LANG:CONCISE-COPY]`)

- **No subtitles on card headers:** Card headers are strictly a single row (`17px` icon + `0.82rem` `800` title + optional inline status chip or right-side action). Never stack an explanatory subtitle below a card title (e.g., never `"Toggle tracker-side alarm reporting written to RCONF"` under `Hardware Sensors`, or `"Driving interval (ACC ON) and parked heartbeat interval (ACC OFF)"` under `GPS Upload Cadence`).
- **Ban staccato compound titles (`X & Y`, `A / B`, `A · B`):** Use direct 1–2 word labels instead of compound pairs (`Hardware Sensors` instead of `"Hardware Sensors & SIM Alerts"`, `Authorized Numbers` instead of `"Admin & SOS Phone Numbers"`, `Tracker System` instead of `"System & Network"`, `Power` / `Location` / `Cellular` instead of `"Power & Immobilizer"` / `"GPS & Odometer"` / `"Cellular & Network"`, `Ignition` / `Speed` / `Satellites` / `Odometer` / `Cellular Signal` instead of `"Ignition · External Power"` / `"Speed & Heading"` / `"GPS Fix & Satellites"` / `"Odometer · Engine Hours"` / `"GSM Signal & Carrier"`).
- **Concise, human-first toggle subtitles (3–6 words, zero protocol trivia):** Every toggle or setting explanation must state what it does in plain language (`"Detects when car battery is unplugged"`, `"Detects impacts while parked"`, `"Alerts if moved while parked"`). Never expose register bits, protocol commands, or voltage thresholds (`"sets bit 19"`, `"written to RCONF"`, `"TIME2 heartbeats"`, `"to U1"`).
- **Section clarifications belong at the bottom below a horizontal divider:** When a card section genuinely benefits from a clarification note (e.g., `"Keep Parked Sleep Mode off for continuous updates. Ignition SMS and Call use SIM balance."` or `"Manual restore pauses the schedule until the next window."`), place it at the **bottom of the card** beneath a `1px solid hairline` horizontal divider (`borderTop: 1px solid ${tok.hairline}`, `pt: 1`, `fontSize: '0.66rem'`, `color: 'text.secondary'`), never under the card header.

#### 11. Notification & Toast Standard (`[VISUAL-LANG:NOTIFICATION-STANDARD]`)

Two notification modes, one visual language. `messagesActions.push` accepts a string or
`{ message, severity, duration, variant, title, badge, subtitle, time, eventType }`; when
`variant === 'event'` (or a `badge` is present) `MessageHandler.jsx` renders the heads-up card,
otherwise the concise toast.

- **Heads-Up Alert Card — live vehicle events (top-center, `16px` radius):** `variant: 'event'`,
  a `10px` radius icon well, the vehicle name + semantic badge (`Engine Started`, `Vehicle Parked`,
  `Battery Unplugged`, `Shock Alarm`, `Speed Limit`), timestamp, and a plain-English subtitle. Plays
  the foreground chime + vibration for every enabled vehicle alert (`ignitionOn`, `ignitionOff`,
  `alarm`, `deviceOverspeed`, and Test Push).
- **Concise Action Toast — user actions (bottom-center, `12px` radius):** `severity` + short
  message only, an `8px` radius icon well, the standard `snackBarDurationShortMs` auto-hide. No
  badge, no subtitle, no animation beyond the theme's bottom-anchored snackbar.
- **Silent sync rule:** raw `RCONF` readbacks (`ID:` / `MODE:` payloads) are hydrated silently into
  local state and **never** rendered into a toast or a push-notification digest. Manual Sync shows a
  single concise action toast (`"Syncing tracker settings..."` → `"Tracker settings synced"`); the
  background 2.5s `RCONF` verifications are 100% silent.
- **Copy:** push digests follow Law 10 — plain English, no emojis, no raw payloads, no raw alarm
  keys or protocol codes (`Fuel Cut`, not `🛑 Fuel Cut Engaged`; `Security Alert`, not
  `Security Alert (vibration)`).

#### 12. State-Badge Column (`[VISUAL-LANG:BADGE-COLUMN]`)

**One state signal per row.** A row states its condition exactly once. If the row carries a live
control — a `Switch`, a checkbox, a toggle — the **control is the state**; a `ON` / `OFF` / `Disabled`
pill beside it is banned as redundancy. A disabled control plus a plain-English reason in the row's
description (`Hardware control disabled`) is the whole message; do not dim the
row's text to make the point.

**Rows without a control** (linked devices, shared drivers) state their condition with a semantic pill
(`Current`, `Active`, `Disabled`), and that pill is the **first element of the row** at the card's
content edge — so every pill in a card starts at the same `x` and the label column starts at a second,
equally shared `x`. Where a row has no pill of its own, that leading column carries the row's role
icon (phone / laptop / vehicle) rather than sitting empty.

**Exception — a setting the hardware has switched off.** When the tracker reports the underlying
hardware feature as off, the setting keeps its label and gains a small **amber `Disabled` chip
inline, immediately after the name** (same `0.66rem` chip spec, `amber.soft` / `amber.border` /
`amber.text`), with the plain-English reason on the description line and the control left visibly
disabled. Amber = "blocked upstream", not "off", so it never repeats the switch's own state.

```js
// row:  [pill 64px]  [label + meta]  [control]
pillColumn: { display: 'flex', alignItems: 'center', minWidth: 64, flexShrink: 0 },
row:        { display: 'grid', gridTemplateColumns: 'auto 1fr auto', alignItems: 'center', gap: 12 },
```

- Pill keeps the shared spec: `borderRadius: 999`, `1px 8px` padding, `0.66rem`, `fontWeight: 700`,
  `tok.<tone>.soft` fill + `tok.<tone>.border` border + `tok.<tone>.text` label.
- **Ban:** a state chip floated to the row tail, `justifyContent: 'space-between'`-pushed, or centered —
  and any second marker (7px status dot, platform icon) that repeats what the pill already says.
- **Ban:** a chip whose left edge moves with the label's length (`ON` after `Engine Started` but at a
  different `x` after `Speed Limit`). Rows must line up as a column, not as an inline text flow.
- Header-bound chips (`Synced 2h ago`, `Current: UTC+5`, `Active: 30s`) stay **inline after the card
  title** per Law 9 — they qualify the card, not a list row.

### 1.2 Gridline & Container Edge Policy

_Established 2026-11-25 (Hassan — `/gridlines` Alignment Pass)._ Every container below holds `<= 1px` edge alignment across `1440px` desktop and `390px` mobile:

| Container / Surface | Lead / Box Line | Icon Centre / Label Line | Trailing / Trail Centre | Notes |
|---|---|---|---|---|
| **Desktop Settings & Reports Sidebar** (`PageLayout.jsx`) | `19–20px` icon lead | `28px` icon centre, `52px` label | `26–29px` collapse button centre | `Toolbar disableGutters sx={{ px: 2 }}`, `-10px` optical bleed on back/collapse `IconButton`s. |
| **Mobile Settings Sub-Nav** (`PageLayout.jsx`) | `var(--page-pad-x)` (`14px` `<600px`, `20px` `>=600px`) | — | `var(--page-pad-x)` (`14px` `<600px`) | Flush with `.page-card-stack`; `4px` well padding; `px: 0.5` (`4px`) per tab so 5 pills fit at `390px` without clipping. |
| **Settings & Alerts Cards** (`TrackerCommandPanel`, `SavedZonesCard`, `UserPage`) | `14px` (`px: 1.75`) | `35–39px` header label (`17px` icon + `4px` gap) | `14px` | `UserPage` disclosure chevrons use `-4px` right margin; `GarageTab` summary/rows and `PreferencesPage` Interface card use `16px` (`px: 2`). |
| **Modal Dialogs** (`UserPage`, `GeofencesPage`) | `24px` (`px: 3`) | — | `24px` | `DialogTitle`, `DialogContent`, and `DialogActions` (`px: 3, pb: 2.5, pt: 0.5`) share one `24px` horizontal edge. |
| **Calendar Picker** (`M3DatePickerModal.jsx`) | `16px` | — | `16px` | Month header uses `px: 0` inside the `16px`-padded modal container. |
| **Map Status Card & Replay Dock** (`StatusCard.jsx`, `ReplayPage.jsx`) | `16–18px` box (`clamp(14px, 4.2cqi, 18px)`), `28–31px` lead | — | `16–18px` | `6px` dot-to-text gap; `telemetryStrip` `padding: 0`; `bottomGapPx === 0`, `centerOffsetPx === 0`. |
| **Events & Fuel Sheets** (`EventsDrawer.jsx`, `FuelLogSheet.jsx`) | `16px` (`EventsDrawer`), `20px` (`FuelLogSheet`) | — | `16px` / `20px` | Close `IconButton`s use optical negative margin (`mr: '-11px'` / `mr: '-10px', mt: '-4.5px'`); Fuel odometer `+` icon uses `ml: '-3px'`. |
| **Saved Zones Studio** (`GeofencesPage.jsx`) | `16px` (`px: 2`) | — | `16px` | Custom radius input flexes (`flex: '1 1 80px'`) to close cleanly on the `16px` trailing line. |

## 2. Lively GPU-Composited Animations & Touch Physics

Every interactive surface must feel physically connected—nothing pops in or out abruptly:

- **Target-Proportional Tactile Squeeze (`tokens.press` & `public/styles.css`):**
  - `press.card` (`scale(0.99)`): clickable report cards, vehicle rows, expandable driver disclosures.
  - `press.button` (`scale(0.97)`): buttons, filter/preset/sub-nav pills, segmented tabs (`150ms cubic-bezier(0.22, 1, 0.36, 1)`).
  - `press.icon` (`scale(0.94)`): compact icon buttons, round transport buttons, MapLibre controls, sheet grab handle.
  - Disabled controls suppress press squeeze (`scale(1)`), and disabled dark primaries go solid (`control.disabledBg` / `control.disabledText`, `boxShadow: 'none'`) so they never glow.
- **Native Mobile & Coarse-Pointer Ergonomics (`public/styles.css`, `components.js`):**
  - `touch-action: manipulation` and `user-select: none` on all controls; `overscroll-behavior: none` on `html, body` and scroll shells.
  - `16px` input font-size floor under `@media (pointer: coarse)` prevents iOS Safari from auto-zooming the viewport on tap.
- **Shneiderman's Eight Golden Rules Integration:**
  - **Consistency & Memory Load:** One tactile visual grammar across all 9 routes (raised = pressable, sunken = input/well, tonal Sky Azure = selected, solid Sky Azure = sole primary CTA).
  - **Universal Usability (Keyboard Accelerators & Zero-Delay Tooltips):** `MuiTooltip` uses `enterDelay: 0`; `/` or `⌘K`/`Ctrl+K` focuses map search; `Space` and `ArrowLeft`/`ArrowRight` drive Replay playback; `Escape` dismisses modals, drawers, and expanded inline report maps.
  - **Informative Feedback & Closure:** Immediate pre-promise clipboard tick (`1200ms` emerald check, zero toast) on coordinate copy; `180deg` chevron flip on open menus; crisp 2-part/3-part modal closure (`Cancel` left, `Apply`/confirm right).
  - **Error Prevention:** Commit actions (`Set`, `Save`, `Apply`, `Clear`) stay disabled until inputs are valid and changed from the bound tracker value; destructive actions wear crimson only on final dialog confirmation.
- **Smooth Container Unfolding:** All expandable drawers (Status timeline, Replay Advanced Info Popup, Inline Map Sub-Containers in Reports, Account Disclosures, Custom Command drawer) animate via CSS Grid `grid-template-rows: 0fr <-> 1fr` + `opacity` (`220ms–280ms cubic-bezier(0.22, 1, 0.36, 1)`).
- **120fps Direct DOM Drag Physics (`StatusCard.jsx`, `MainToolbar.jsx`):**
  - Whole-sheet vertical drag (`7px` vertical drag-slop with `onClickCapture` click suppression after drag) scrubs DOM `ref.style.height` / `transform` directly during `touchmove` with **zero React re-renders per frame**.
  - `bodyWrapRef` stays `height: 'auto'` during Half ↔ Full expand transitions so the bottom action row never jumps.
- **Scoped `will-change`:** Only apply `will-change: transform` (or `height, opacity`) on elements that actively animate (e.g. seekbar chapter segments, sliding sheet) to avoid mobile VRAM bloat alongside MapLibre's WebGL canvas.

### 2.1 Touch targets

- **AA baseline: 24x24 CSS px** (WCAG 2.2 SC 2.5.8). **Target: 44x44** (WCAG 2.1 SC 2.5.5).
- Dense surfaces keep their compact _visual_ size and grow the _hit_ area with an
  invisible pseudo-element:

  ```js
  position: 'relative',
  '&::after': {
    content: '""', position: 'absolute', top: '50%', left: '50%',
    transform: 'translate(-50%, -50%)',
    width: 'max(100%, 44px)', height: 'max(100%, 44px)',
  },
  ```

  **Caveat:** an ancestor with `overflow: hidden` clips the expander, so inside
  clipped containers (cards, the bottom sheet) raise the _visual_ size to 24px+
  instead. Verify with `document.elementFromPoint` over the corners of a 44x44
  box centred on the control — a bounding-box measurement under-reports.

- MapLibre's own controls are resized in `public/styles.css` (44x44).
- Map-provider attribution links are exempt (legally required, not app controls).

### 2.2 M3 Expressive Motion Schemes (verified against AOSP `MotionScheme`)

Material 3 Expressive replaces a single easing+duration pair with **spring physics** grouped into two
schemes. Spring tokens live in `theme.tokens.motion.spring` (`src/common/theme/tokens.js`) and are the
only springs the app may use.

| Scheme         | Use for                                                       | Spatial spring (ζ / k) | CSS duration |
| -------------- | ------------------------------------------------------------- | ---------------------- | ------------ |
| **Expressive** | hero interactions: sheet detents, replay dock, dialog enter   | `0.8 / 380` default    | `412ms`      |
|                | small/herald elements inside a hero moment                    | `0.6 / 800` fast       | `348ms`      |
| **Standard**   | utilitarian + recurring: hover, focus, toasts, chip selection | `0.9 / 700` default    | `220ms`      |
|                | quick feedback inside a utility element                       | `0.9 / 1400` fast      | `156ms`      |

- **Effects vs spatial.** Colour, opacity and border animations use the **effects** spec (critically
  damped, `ζ 1.0`, `k 1600 / 3800 / 800`) — they must never carry spatial bounce. Transform, height
  and entry/exit position use the **spatial** spec above.
- **Bounce is allowed only in the expressive scheme**, and only on a hero interaction. Everywhere else
  motion is monotonic. A component must never hand-roll its own spring.
- **Progressive enhancement.** Declare the legacy curve first, the spring second, on the same property.
  A browser without `linear()` support drops only the second declaration and keeps the first:
  `transition: 'transform 220ms cubic-bezier(0.22, 1, 0.36, 1)'` → `transition: 'transform 412ms linear(…)'`.
- **Durations remain Material's** where they already match (`DurationShort3 = 150ms` press,
  `DurationMedium1–2 = 250–300ms` drawers). Do not invent new durations per component.

**M3 alignment notes for the rest of the system (already true here, keep them):**

- **Emphasized type is a first-class M3 Expressive role.** The type scale ships 15 baseline + 15
  emphasized styles; emphasized styles are heavier. Our `700–800` `Geist` titles/numerals are the
  emphasized role, not a violation — do not "correct" them down to 400–600.
- **Optical roundness** in M3 ("outer radius − padding = inner radius") _is_ Law 1. Same rule, same
  ladder.
- **Selection uses container roles** (`primaryContainer` / `onPrimaryContainer` in M3 terms): tonal
  fill + on-container text. Solid `primary` is for prominent actions only — that is Law 6.
- **Shape is versatile, not semantic**, and asymmetric inner corners (smaller radius on the shared
  inner edge of tightly grouped items like button groups and split buttons) are permitted. Our
  segmented controls keep discrete tonal pills with a gap instead; do not introduce asymmetric corners
  ad hoc, and never encode meaning in a shape.

## 3. Key Surface Patterns

- **Main Map Popup Sheet (`src/common/components/StatusCard.jsx`):**
  - **Option B Asymmetric Split Header:** Left column stacks vehicle title + clean mono freshness subtitle (`Live · <age>` / `Updated · <age>`, without `Est. ~` range clutter) + 2-line wrapped address (`-webkit-line-clamp: 2`, tap to expand full address) with `current-zone-badge` tucked cleanly on its own sub-row beneath when active; right column holds the unobstructed flush-right vehicle cutout (`clamp(120px, 34cqi, 146px)`). Never dead-center the car on `StatusCard`.
  - **Today Ribbon & Split-Deck Row:** `ActivityRibbon` label is simply **`Today`** (never `"Today's Rhythm"`); trailing `⋮` menu sits inside the Stratosphere Split-Deck action row; `PendingRefuelBanner` docks flush inside `StatusCard`.
  - 3 detents (`Mini Peek` ↔ `Default` ↔ `Full Configured` when >4 items are enabled in Preferences).
  - Location Pin FAB (`PlaceRoundedIcon`) defaults to **Follow Mode** (Sky Azure) when a vehicle is selected, unsticks when the user pans the map, and re-centers/re-engages when tapped.
- **Minimal Bottom Replay Dock (`src/other/ReplayPage.jsx` & `src/common/components/M3DatePickerModal.jsx`):**
  - Anchored flush at `bottom: 56px` on mobile (`& .maplibregl-ctrl-top-right` overridden to `top: 12px !important`).
  - **Header Row:** `← Vehicle Name` on left; **`[ ‹ | Today · Oct 19 | › ]`** on right (tapping `‹`/`›` steps `-1d`/`+1d` immediately; tapping `Today · Oct 19` opens `M3DatePickerModal`).
  - **Telemetry & Park-Skip Row:** Unboxed `● Parked · 7h 52m · 12:00 AM` (or `● 29.6 km/h · 7:52 AM`) on left; **`Next: Drive 7:52 AM ▸▸`** pill on right to skip parked stretches in 1 tap.
  - **Color-Coded Segmented Chapter Seekbar:** Each chapter segment renders its own fill (`#F2BE54` Champagne Gold for `>=5m` Parked stretches, `#60A5FA` Sky Azure for Drive stretches) so completed chapters **retain their color** after playback passes them. The currently active chapter smoothly inflates via GPU `transform: scaleY(1.75)` (`5px -> 8.75px`) and deflates back to `5px` once passed.
  - **Symmetric Transport Row:** Non-tappable bordered `1/30` counter pill (`58px`) on left; circular `-5s` (`Replay5RoundedIcon`), `|◁`, **M3 Stadium Play Pill (`56×36px`)**, `▷|`, `+5s` (`Forward5RoundedIcon`) dead-center; `1x` tap-to-cycle pill (`1x → 2x → 4x → 8x → 1x`, `58px`) on right.
- **Unified Reports Hub (`src/reports/CombinedReportPage.jsx` & `src/common/util/reportCache.js`):**
  - Zero-menu 1-tap vehicle pills, instant period pills + `< / >` stepper, 4-cell Summary Well, and 4 tabs (`Trips`, `Daily & Chart`, `Stops`, `Events`).
  - Tapping any Trip, Stop, or Event card unfolds an **inline Map Sub-Container inside the card** (`grid-template-rows: 0fr -> 1fr` with `requestAnimationFrame` `map.resize()`).
  - Two-stage non-blocking loading + `reportCache.js` (`sessionStorage` + memory SWR cache) renders cached reports in `0ms`.
  - The 4 Summary Well values are **peers**: all four use `text.primary`. The accent is reserved for interactive/selected state, never for one unexplained value among siblings.
  - **Unified Header & Calendar UX (`CombinedReportPage.jsx`, `ReplayPage.jsx`, `M3DatePickerModal.jsx`):**
    - Row 1 matches Replay (`[ My Passo ]` on left, `[ ‹ | Tue, Oct 20 | › ]` stepper on right + CSV export).
    - Row 2 renders 5 single-line quick-filter pills (`Today | Yesterday | Last 7 days | Last Month | Custom`). Stepping `<` / `>` from `Today` automatically moves the tonal highlight to `Yesterday` (and clears both when stepping further back) so `Today` / `Yesterday` is never contradicted by the date label.
    - Tapping the date label or `Custom` opens `M3DatePickerModal` (supporting `mode="single"` in Replay and `mode="range"` in Reports).

## 4. The Map (`src/map/`)

### 4.1 Dark map follows the theme

A bright Google/OSM road map inside a dark app is a flashbang — it is the loudest thing on
screen and it breaks the tonal system everything else holds.

**There is now exactly one way: swap the style to a true native dark basemap.** Raster color
inversion is **banned** (see §1.1 rule 3). Inverting a baked raster PNG (Google Road, OSM,
OpenTopoMap) with CSS `filter: invert(1) hue-rotate(180deg)` — or any WebGL shader brightness
inversion — corrupts the anti-aliased text halos, park fills and POI icons into a muddy X-ray
negative. The hue-rotate trick does not survive real cartography: label halos ghost, and light
label plates become black rectangles.

- **Google Road (`googleRoad`) — Server-Rendered Google Night Mode (`GOOGLE_NIGHT_APISTYLE`):**
  Instead of inverting light tiles on the client, `useMapStyles.js` passes Google's native
  `&scale=2&apistyle=...` style descriptor (`s.t:3` road `#283548`, `s.t:5` landscape `#111722`,
  `s.t:6` water `#090d16`, `s.t:2` POI `#182130`, white-on-dark road labels `#e2e8f0`) directly to
  `mt0..3.google.com/vt` when dark mode + `Auto Night Map` are active. Google's tile server
  renders 2× Retina dark-mode tiles natively on the backend with un-inverted POI pins and crisp
  Urdu/English typography — the exact same mechanism used by `ColorScheme.DARK` in the Google Maps
  JS SDK, inside MapLibre GL with zero API key required.
- **Other Light Styles (`osm`, `openTopoMap`, `openFreeMap`, `locationIqStreets`):** Resolve to
  `locationIqDark` (`dark-matter-gl-style` / LocationIQ dark vector tiles).
- **Naturally Dark Imagery (`googleSatellite`, `googleHybrid`):** Left untouched.
- Opt out with **Settings → Preferences → Map & Appearance → Auto Night Map** (`mapDark`, default
  on). The subtitle reads _"Switch the map to dark tiles when dark mode is on"_.

### 4.2 Zoom policy (`src/map/core/mapZoom.js`)

The follow camera used to be `Math.max(map.getZoom(), 15)` — it could only ever zoom **in**.
Combined with the server-persisted `user.zoom`, that ratcheted the map to z20 (the Google Road
raster `maxZoom`) and pinned it there: every session opened on a screen-filling building
footprint (MapLibre scale control read "5 m") instead of a map.

| Constant              | Value | Meaning                                                                              |
| --------------------- | ----- | ------------------------------------------------------------------------------------ |
| `MAP_ZOOM_CONTEXT`    | 16    | Default opening zoom — the vehicle in street context                                 |
| `MAP_ZOOM_OPEN_MAX`   | 16    | Ceiling for the opening view; the app can never come up on a wall                    |
| `MAP_ZOOM_FOLLOW_MAX` | 17    | Ceiling for the follow camera; one step looser so a deliberate zoom-in is not yanked |

Rules:

- The opening view honours a saved zoom but **caps it**.
- The follow camera may pull **back** from an over-zoomed map; it never yanks a deliberately wide view inward.
- Verified: the scale control now reads **"100 m"** on load (was "5 m").

### 4.3 Speed and Heading cells lock the readout

The Speed cell's primary readout (`31 km/h`, `Stationary`) is `flexShrink: 0`, so it can never be
crushed into `31…` on narrow mobile cards. The right-hand pill shows the **arrow plus the 8-wind
compass code** (`↖ NW`, `↗ NE`, `↓ S`), which keeps intercardinal headings inside the pill width.
The full spelled-out heading and bearing stay in `title` and `aria-label`
(`Heading North-West (315°)` / `Heading North-West, 315 degrees`) so no information is lost to
assistive tech or long-press tooltips.

### 4.4 Deterministic 4-Tier Map Layer Hierarchy & Hued Vehicle Medallions (`useMapLayer.js`, `mapUtil.js`, `preloadImages.js`)

MapLibre GL layers are inserted deterministically via `layerGroup` ordering in `useMapLayer.js` regardless of async mount timing:

| Tier         | `layerGroup`     | Component                | Visual Spec                                                                                                                                                                                                     |
| ------------ | ---------------- | ------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `1` (Bottom) | `'route-line'`   | `MapRoutePath.js`        | Dark outer casing (`width + 2.5px`) + `NaN`-safe 3-stop speed gradient (`Royal Azure #2563EB` → `Sky Azure #60A5FA` → `Nordic Jade #4ADE9A`)                                                                     |
| `2`          | `'route-points'` | `MapRoutePoints.jsx`     | Filled navigation delta arrowheads (`prepareRouteChevron`, dark casing + white fill) centered on segment midpoints using true segment bearing (`segmentBearing(a, b)`) and cleared within `28m` of Start/Finish |
| `3`          | `'markers'`      | `MapMarkers.js`          | Concentric Nordic Jade `start` node and Coral-Crimson diamond `finish` beacon with Ciel Sky Azure heading cones (`#60A5FA` / `#2563EB`)                                                                        |
| `4` (Top)    | `'vehicle'`      | `MapPositionMarkers.jsx` | Ciel Precision Medallion (`1.5px` `#E8F3FF` glacier halo + ambient aura + detached orbital heading arrow + theme-aware label halo)                                                                               |

- **Customizable Vehicle Icon & Hue (`PreferencesPage.jsx` → `Vehicle` card):**
  - 8 clean top-down/profile vector glyphs (`Navigation` delta, `Car`, `Sedan`, `EV`, `SUV`, `Truck`, `Moto`, `Pin`) + horizontal circular color swatches (`Auto` split Ocean Blue / Moving Emerald, `Ocean Blue`, `Cobalt`, `Emerald`, `Amber`, `Crimson`), synced immediately to `device.category` and `device.attributes.deviceColor` with zero Save/Cancel flow.
- **Service Worker Cache Eviction (`PreferencesPage.jsx`, `UpdateController.jsx`):**
  - `UpdateController.jsx` calls `swRegistration.update()` immediately on registration in addition to periodic checks.
  - `Reload UI` in `PreferencesPage.jsx` unregisters all active Service Workers (`navigator.serviceWorker.getRegistrations()`) and purges `window.caches` before calling `window.location.replace(...)` so stale Workbox precaches can never trap a mobile client.

### 4.5 Saved Zones & 1-Tap Park Watch (`GeofencesPage.jsx`, `MapGeofence.js`, `SavedZonesCard.jsx`, `StatusCard.jsx`)

- **Pin-and-Radius Zone Studio (`/geofences`):** Replaces upstream MapboxDraw vertex editing with a tactile center-pin + live 64-step `@turf/circle` preview (`mapBox` sits strictly above `sheetDeck` on mobile so `50%, 50%` always matches `map.getCenter()`), preset names (`Home`, `Work`, `School`, `Gym`), preset/custom radii (`100 m`–`1 km`+), `Snap to {Vehicle}` camera button, and per-vehicle permission linking (`/api/permissions`).
- **Map Layer Distinction (`MapGeofence.js`, `layerGroup: 'route-line'`):**
  - **Saved Zones** (`!isParkWatch`): `tokens.accent.solid` fill (`0.12`) + solid `2px` perimeter + `{name} · {radius}` haloed label.
  - **1-Tap Park Watch** (`attributes.kind === 'parkWatch'`): `tokens.amber.solid` fill (`0.11`) + dashed `2.2px` (`[3, 2.5]`) perimeter + `Park Watch · 100 m` label.
- **StatusCard Integration (`StatusCard.jsx`):**
  - Shows active Saved Zone pill (`Home`) inline with the address when the vehicle thumb is hidden, or tucked cleanly on its own sub-row beneath the 2-line wrapped address when `showVehicleThumb` is active (smallest-radius zone wins).
  - When parked without an active guard, surfaces a 2-pill bar (`Park Watch` + `Save Zone` / `{Zone} · {Radius}`).
  - When armed, renders the `Park Watch Active` (`tokens.amber.soft`) or `Park Watch Triggered` (`tokens.crimson.soft`) banner with a 1-tap raised `Disarm` pill.
