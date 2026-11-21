# 011 — Stop the accordion expand clip-pop (border/label snap) and the shadow-ring smear

- **Status**: Done
- **Commit**: `870a3768`
- **Severity**: HIGH
- **Category**: Motion correctness — paint clipping + property interpolation (audit §2 easing/duration is fine here; §4 interruptibility and §7 tokens are respected; the defect is that the *paint* changes state at the last frame and that the box-shadow list is interpolated by index)
- **Estimated scope**: 9 files (`src/common/theme/components.js` + 20 identical `pt: 0` sites across 8 `src/settings/**` files), ~26 edited lines, no new files, no new dependencies
- **Depends on**: plan `007` (both edit `src/common/theme/components.js`). Apply `007` first, then re-read `src/common/theme/components.js` before executing this plan (`007` does not touch `MuiAccordion`, so only line numbers may shift; none of the 8 settings files overlap with any other plan).

## Problem

Every `<Accordion>` in Settings pops on expand. Two independent causes, both on the same expand/collapse gesture:

### (a) `.MuiCollapse-root { overflow: hidden }` slices the first sub-element, then `overflow: visible` snaps it back

MUI's own collapse root is `height: 0; overflow: hidden` while animating and flips to `height: auto; overflow: visible` on the final frame (`node_modules/@mui/material/Collapse/Collapse.js:52-71`, package `@mui/material@9.5.0`; `timeout` defaults to `theme.transitions.duration.standard` = 300ms, measured live as 330ms / 341ms including the easing tail). Anything painted **above** the collapse root's top edge is clipped for the whole animation and then appears instantly when the class becomes `MuiCollapse-entered` — a visible pop / flicker on every expand.

`AccordionDetails` content is pinned flush to that top edge because all three accordions in Preferences pass `pt: 0`:

`src/settings/PreferencesPage.jsx:414` — current (Map):

```jsx
              <AccordionDetails className={classes.details} sx={{ px: '16px', pt: 0, pb: '16px' }}>
```

`src/settings/PreferencesPage.jsx:475` — current (Vehicle):

```jsx
              <AccordionDetails className={classes.details} sx={{ px: '16px', pt: 0, pb: '16px' }}>
```

`src/settings/PreferencesPage.jsx:624` — current (Developer):

```jsx
          <AccordionDetails className={classes.details} sx={{ px: '16px', pt: 0, pb: '16px' }}>
```

The shared class (`src/settings/common/useSettingsStyles.js:34-38`) adds no top padding either:

```js
  details: {
    display: 'flex',
    flexDirection: 'column',
    gap: theme.spacing(2),
    paddingBottom: theme.spacing(3),
  },
```

Live Chromium evidence, 390×844, `/settings/preferences`, base `870a3768`:

- **Vehicle** (`PreferencesPage.jsx:475-523`): the first tile row (`Car`, `Taxi`, `Van`) is flush at `delta = 0px` from `.MuiCollapse-root`'s top edge (`colTop: 762.9`, `firstBtnTop: 762.9`). Each tile paints an **outset** ring — `boxShadow: selected ? tok.shadow.cardSelected : tok.shadow.button` (`PreferencesPage.jsx:527`) — `0 0 0 1.5px ${accent.border}` extends `1.5px` above `colTop` (or `0.5px`/`1px` for `tok.shadow.button`). During the expand the whole top border of that row is cut off, then snaps back at `MuiCollapse-entered`.
- **Developer** (`PreferencesPage.jsx:624-639`): the first child is `<TextField label={t('userExpirationTime')} type="date">`. Its `.MuiOutlinedInput-notchedOutline` sits at `-5px` (`notchClippedAboveColPx: 5`) and the shrunk `.MuiInputLabel-root` at `-9px` (`lblClippedAboveColPx: 9`) above the collapse root's top edge. Both are sliced off for 341ms and snap into view at the end.
- Map (`:414`) has no outset sub-element, so it shows the defect only via (b).

So the clip is `max(1.5px ring, 9px floating label)` = **9px** on Developer and **1.5px** on Vehicle; the fix must give the collapse root at least `10px` of headroom on every frame.

**Full settings inventory (20 identical `sx={{ px: '16px', pt: 0, pb: '16px' }}` sites across 8 files):** `src/settings/PreferencesPage.jsx:414,475,624`, `src/settings/CalendarPage.jsx:139`, `src/settings/ComputedAttributePage.jsx:112,181,200`, `src/settings/DevicePage.jsx:137,163,289,365`, `src/settings/NotificationPage.jsx:80,161`, `src/settings/ServerPage.jsx:98,246,289,360`, `src/settings/UserPage.jsx:1248,1359`, `src/settings/components/EditAttributesAccordion.jsx:156`. Because MUI `sx` overrides theme `styleOverrides`, leaving `pt: 0` on the sibling pages while raising Preferences to `10px` would introduce page-to-page spec drift across Settings. None of these 8 files are touched by any other plan (`001`–`010`, `012`), so this plan removes `pt: 0` uniformly across all 20 sites and makes `MuiAccordionDetails` in `components.js` the single source of truth.

### (b) Collapsed and expanded `box-shadow` have different layer counts → CSS interpolates by index and the ring slides through the wrong slots

`src/common/theme/components.js:418-433` — current:

```js
      root: ({ theme }) => ({
        borderRadius: '16px !important',
        border: 'none',
        boxShadow: theme.tokens.shadow.card,
        backgroundColor: theme.tokens.surface.deck,
        transition: `box-shadow ${theme.tokens.motion.duration.fast}ms ${theme.tokens.motion.easing}`,
        margin: '0 !important',
        '&.Mui-expanded': {
          margin: '0 !important',
          boxShadow: theme.tokens.shadow.cardSelected,
        },
        overflow: 'hidden',
        '&::before': {
          display: 'none',
        },
      }),
```

The two token values (`src/common/theme/tokens.js:141-153`) are:

```js
  const shadowButton = darkMode
    ? '0 0 0 0.5px #384963, 0 1px 2px 0 rgba(0, 0, 0, 0.52)'
    : `0 0 0 1px rgba(${shadowInk}, 0.08), 0 1px 2px 0 rgba(${shadowInk}, 0.12)`;
```

```js
  const shadowCard = darkMode
    ? '0 0 0 0.5px #283548, 0 1px 2px 0 rgba(0, 0, 0, 0.52), 0 3px 4px -2px rgba(0, 0, 0, 0.42)'
    : `0 0 0 1px rgba(${shadowInk}, 0.07), 0 1px 2px 0 rgba(${shadowInk}, 0.11), 0 3px 4px -2px rgba(${shadowInk}, 0.08)`;

  const shadowCardSelected = `0 0 0 1.5px ${accent.border}, ${shadowCard}`;
```

`shadow.card` is **3 layers**; `shadow.cardSelected` is **4 layers** (it prepends the accent ring). CSS interpolates multi-layer `box-shadow` lists **by index**, padding the shorter list with `0 0 0 0 transparent`. During the 150ms transition the four slots become:

| index | collapsed start | expanded end | what the user sees mid-transition |
| --- | --- | --- | --- |
| 0 | `0 0 0 0.5px hairline` | `0 0 0 1.5px accent` | hairline morphing into a wide cyan ring |
| 1 | `0 1px 2px 0 drop` | `0 0 0 0.5px hairline` | drop shadow morphing into a ring |
| 2 | `0 3px 4px -2px drop` | `0 1px 2px 0 drop` | drops trading places |
| 3 | *absent* → `transparent` | `0 3px 4px -2px drop` | a third shadow fading in from nothing |

Measured live at `requestAnimationFrame` #2, 390×844:

```txt
rgba(44, 88, 118, 0.76) 0 0 0 0.94px, rgba(24, 32, 43, 0.73) 0 0.56px 1.12px 0.22px, ...
```

All four layers have shifted slots mid-flight, so the card briefly wears a smeared double ring — on every expand **and** collapse, on all three accordions.

## Target

### 1. Headroom: 10px of top padding on `AccordionDetails`

10px clears both measured overhangs with margin: `10 − 9 = 1px` on the Developer floating label / notched outline, `10 − 1.5 = 8.5px` on the Vehicle selected-tile ring. This makes `clipPx = overhang − paddingTop <= 0` on **every** frame of `MuiCollapse`, so `overflow: hidden` has nothing to slice and the flip to `visible` at `MuiCollapse-entered` is a no-op.

Remove `pt: 0, ` at all 20 `<AccordionDetails>` sites across the 8 `src/settings/**` files listed in Problem (a) so every Settings accordion inherits the theme's `paddingTop: '10px'` uniformly (keep each site's existing indentation):

```jsx
<AccordionDetails className={classes.details} sx={{ px: '16px', pb: '16px' }}>
```

(and at `src/settings/UserPage.jsx:1248`: `sx={{ px: '16px', pb: '16px' }}`).
`src/common/theme/components.js`, inserted **immediately after** the `MuiAccordionSummary` block (currently ends at `:449`) and before `MuiBottomNavigation` — target:

```js
  MuiAccordionDetails: {
    styleOverrides: {
      root: {
        // Any sub-element that paints above the collapse root's top edge
        // (a floating <InputLabel>, an outset shadow ring) is clipped while
        // MuiCollapse has `overflow: hidden` and pops in on the last frame.
        // 10px clears the 9px floating-label overhang and the 1.5px ring.
        paddingTop: '10px',
      },
    },
  },
```

Removing `pt: 0` at every call site ensures zero `sx` overrides fight `MuiAccordionDetails.root.paddingTop`, keeping one uniform 10px headroom spec across every Settings accordion (`Preferences`, `Device`, `User`, `Server`, `Calendar`, `ComputedAttribute`, `Notification`, `EditAttributesAccordion`).

### 2. `MuiAccordion` root: same layer count in both states

Collapsed state becomes a 4-layer shadow whose slot 0 is an invisible ring at the exact geometry the expanded ring will occupy; slots 1–3 are `tokens.shadow.card` **byte-for-byte**, so only slot 0 animates (transparent `0px` → `1.5px accent.border`). No index shifting, no third layer fading in, no hairline smear.

`src/common/theme/components.js:419-429` — target:

```js
        borderRadius: '16px !important',
        border: 'none',
        // Same layer count as `shadow.cardSelected` (4). Layer 0 is the accent
        // ring at rest, invisible; layers 1-3 are `shadow.card` untouched, so
        // CSS interpolates index-for-index and only the ring fades in.
        boxShadow: `0 0 0 0px transparent, ${theme.tokens.shadow.card}`,
        backgroundColor: theme.tokens.surface.deck,
        transition: `box-shadow ${theme.tokens.motion.duration.fast}ms ${theme.tokens.motion.easing}`,
        margin: '0 !important',
        '&.Mui-expanded': {
          margin: '0 !important',
          boxShadow: theme.tokens.shadow.cardSelected,
        },
```

Keep `transition: box-shadow 150ms cubic-bezier(0.22, 1, 0.36, 1)` exactly as-is (`theme.tokens.motion.duration.fast` = `150`, `theme.tokens.motion.easing` = `cubic-bezier(0.22, 1, 0.36, 1)`) — 150ms is inside the 150–250ms dropdown/expand budget and is the app's one legacy curve. Do **not** switch this to a spring: the ring reveal is a state indicator, not spatial travel.

### 3. Reduced motion

No new media query needed. `public/styles.css:315-329` already forces `transition-duration: 0.01ms !important` under `prefers-reduced-motion: reduce`, so both the `box-shadow` reveal and `MuiCollapse`'s height transition complete instantly at their correct end states; nothing moves in position, so there is nothing to carve out (plan `002`'s carveouts are for feedback animations, not this).

## Repo conventions to follow

- Motion values come from `theme.tokens.motion.*` only — never a literal easing or duration (`src/common/theme/tokens.js:284-291`). The existing `MuiAccordion` transition line is already correct; this plan only changes the shadow lists.
- Shadow tokens are the single source of elevation (`src/common/theme/tokens.js:141-255`; `shadow.card` / `shadow.cardSelected` documented under `shadow`). Never hand-write a shadow string in a component or override — compose it from `theme.tokens.shadow.*`, as done here.
- Theme overrides live in the one `styleOverrides` object in `src/common/theme/components.js`, ordered roughly alphabetically (`MuiAccordion`, `MuiAccordionSummary`, `MuiBottomNavigation`, …). Insert `MuiAccordionDetails` between `MuiAccordionSummary` and `MuiBottomNavigation`.
- Card geometry is owned by `docs/ui-design-system.md:225-234`: `16px` radius, `12px` `--card-gap`, and `MuiAccordion.root margin: '0 !important'`. Do not change radius, margin, background, or gap.
- Exemplar for a function-valued root override that reads tokens only: `MuiAccordionSummary` (`components.js:436-449`).
- Zero new dependencies; MUI core only.

Ponytail note: keeping `paddingTop: '10px'` in one place (`MuiAccordionDetails`) and deleting the 20 redundant `pt: 0` overrides is both shorter and guarantees uniform spacing across all Settings pages.

## Steps

1. **Drift check.** `git rev-parse --short HEAD` must be `870a3768` (or a descendant where plan 007 is applied). Re-read `src/common/theme/components.js:412-450` and confirm `boxShadow: theme.tokens.shadow.card,` is on the `MuiAccordion` root and that no `MuiAccordionDetails` override exists yet (`grep -n "MuiAccordionDetails" src/common/theme/components.js` → no output). If either differs, **STOP** and report.
2. Re-read `src/common/theme/tokens.js:149-153` and confirm `shadowCardSelected` is exactly `` `0 0 0 1.5px ${accent.border}, ${shadowCard}` `` (so it is 4 layers). If it is not, **STOP** — the index-for-index alignment depends on it.
3. In `src/common/theme/components.js`, replace the single line `        boxShadow: theme.tokens.shadow.card,` inside `MuiAccordion.root` with the two-line form from Target §2 (comment + `` boxShadow: `0 0 0 0px transparent, ${theme.tokens.shadow.card}`, ``). Leave every other line of the block untouched.
4. Insert the `MuiAccordionDetails` block from Target §1 between the `MuiAccordionSummary` closing `},` and `MuiBottomNavigation: {`.
5. Strip `pt: 0, ` from all 20 `<AccordionDetails>` sites (`src/settings/PreferencesPage.jsx:414,475,624`, `CalendarPage.jsx:139`, `ComputedAttributePage.jsx:112,181,200`, `DevicePage.jsx:137,163,289,365`, `NotificationPage.jsx:80,161`, `ServerPage.jsx:98,246,289,360`, `UserPage.jsx:1248,1359`, `components/EditAttributesAccordion.jsx:156`), leaving `sx={{ px: '16px', pb: '16px' }}`. Re-read each block first and STOP if any line drifted.
6. `grep -rn "pt: 0" src/settings/` → expect no output. `grep -c "MuiAccordionDetails" src/common/theme/components.js` → expect `1`.

## Boundaries

- Do **NOT** edit any file outside `src/common/theme/components.js` and the 8 listed `src/settings/**` files.
- Do **NOT** change `MuiAccordionSummary` (min height 52, padding `0 16px`, content margin `12px 0`) — the summary height is what keeps the collapsed card from reflowing.
- Do **NOT** change `borderRadius`, `border`, `backgroundColor`, `overflow`, `margin`, or the `::before` rule in `MuiAccordion.root`; do not change `MuiCollapse` at all (no `overflow: visible` hack — that would let content spill during the animation).
- Do **NOT** touch `tokens.js`. `shadow.card`, `shadow.cardSelected`, `motion.duration.fast`, and `motion.easing` stay byte-identical.
- Do **NOT** add a new easing/duration, a spring, or a `prefers-reduced-motion` block.
- Do **NOT** change markup or add/remove props other than `pt`.
- No new dependencies (this is a two-line theme change plus three sx values).
- If a step doesn't match the code you find (drift since `870a3768` or after plan 007), **STOP** and report instead of improvising.

## Verification

- **Mechanical**:
  ```bash
  npm run test:smoke && npm run lint && npm run build
  grep -rn "pt: 0" src/settings/                             # expect no output
  grep -c "MuiAccordionDetails" src/common/theme/components.js # expect 1
  grep -n "0 0 0 0px transparent" src/common/theme/components.js # expect 1 hit
  ```
  Expected: smoke passes, `eslint --max-warnings 0` clean, `vite build` succeeds.
- **Live / headless geometry check** (`npm start`, Chromium `390×844` and `1280×800`, dark + light, `/settings/preferences`; the repo has no browser-test dependency, so drive it with a headless Chromium script or DevTools protocol and assert):
  - `getComputedStyle(details).paddingTop` is `'10px'` on every Settings accordion (`Map`, `Vehicle`, `Developer` on `/settings/preferences`, plus spot-check `/settings/device/1` and `/settings/user/2` to confirm uniform cross-page geometry).
  - Resting geometry check: `Math.round(firstChildRect.top - detailsRect.top) === 10` on every expanded accordion (consistent +10px top headroom vs prior flush `0px`, zero clipping or overflow).
  - During expand (sample every frame from the `click` until `MuiCollapse-entered`), for the first sub-element of each panel: `Math.round(firstChildRect.top - collapseRootRect.top) >= 10` on the Developer panel (`notchRect.top >= collapseRootRect.top`, `labelRect.top >= collapseRootRect.top`); on the Vehicle panel `tileRowRect.top - collapseRootRect.top >= 10` (clearing the `1.5px` outset ring cleanly).
  - `getComputedStyle(accordionRoot).boxShadow` while collapsed parses to **4** comma-separated layers whose first is `rgba(0, 0, 0, 0) 0px 0px 0px 0px`; while expanded it is 4 layers whose first ends in `1.5px` accent colour; layers 1–3 strings are identical between the two states.
  - No `__UNCAUGHT__` errors, no console warnings, no layout shift of neighbouring cards (each card's `offsetTop` unchanged before/after toggling its neighbour).
- **Feel check** (slow motion):
  - DevTools → Animations panel, playback 10%: expand Vehicle and Developer. The top border ring and the floating date label are fully visible from the **first** frame and never appear/glitch at the end; the only change at `MuiCollapse-entered` is nothing.
  - Same at 10% on the card outline: the hairline ring stays put and only the 1.5px accent ring fades in over 150ms; no double-ring smear, no third shadow fading from nothing, and collapse is the exact reverse.
  - Rapidly click the Developer summary 5+ times: transitions retarget from the current shadow state, no restart from zero, no flash of the wrong ring width.
  - Toggling expanded ↔ collapsed repeatedly shows zero pop at the top edge on all three panels.
  - Rendering panel → `prefers-reduced-motion: reduce`: toggling is instant, the collapsed/expanded rings are correct end states, nothing sticks mid-transition.
- **Done when**: `grep -rn "pt: 0" src/settings/` is empty, `components.js` has one `MuiAccordionDetails` block (`paddingTop: '10px'`) and one `0 0 0 0px transparent, ${theme.tokens.shadow.card}` line, resting `paddingTop` is uniformly `10px` across Settings accordions, and on `/settings/preferences` no sub-element border or floating label pops/clips at a frame boundary during expand.
