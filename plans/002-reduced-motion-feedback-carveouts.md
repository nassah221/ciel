# 002 — Restore opacity/colour comprehension feedback under `prefers-reduced-motion`

- **Status**: Done
- **Commit**: `870a3768`
- **Severity**: HIGH
- **Category**: Accessibility / reduced-motion correctness
- **Estimated scope**: 1 file, ~40 lines (`public/styles.css`)

## Problem

The reduced-motion block nukes **every** transition, including the ones that carry
meaning (opacity for "this is now selected / saved / dismissed", background-colour
for "this toggle is on", colour for "this menu item is active"):

```css
/* public/styles.css:322-329 — current */
  *,
  *::before,
  *::after {
    transition-duration: 0.01ms !important;
    transition-delay: 0ms !important;
    animation-duration: 0.01ms !important;
    animation-delay: 0ms !important;
    animation-iteration-count: 1 !important;
  }
```

`prefers-reduced-motion` means *drop movement*, not *drop all comprehension*.
M3 Expressive state changes are expressed with tonal fill + opacity; stripping
those diff makes the UI feel broken (instant, unannounced state flips) for the
users who most need clarity.

Surfaces that lose their comprehension feedback today (all of them animate
`background-color` / `color` / `opacity` at `tok.motion.duration.fast` = 150ms):

- `src/common/theme/components.js:189-199` — `MuiButton` root transition
  (`transform`, `background-color`, `border-color`, `box-shadow`, `color`,
  `filter`); `src/common/theme/components.js:35-41` — `MuiIconButton` root, same
  property list. Both are the base for every tappable surface.
- `src/common/theme/components.js:64-77` — `MuiMenuItem` root (`transform`,
  `background-color`, `color`).
- `src/common/theme/components.js:264-312` — `MuiSwitch`; the `track` slot
  (`:305-312`) animates `background-color` only, and `.MuiSwitch-track` carries
  MUI's own inline transition for the thumb travel. The checked tonal fill is
  the comprehension cue.
- `src/common/theme/components.js:458-490` — `MuiBottomNavigationAction` root
  `&::before` indicator: `transform … base` + `opacity … fast`, with
  `&.Mui-selected::before { opacity: 1 }`. The **opacity** half is the
  comprehension cue; the **transform** half (`scaleX(0.55) → scaleX(1)`) is
  movement and must stay suppressed.
- `src/common/components/M3DatePickerModal.jsx:474-524` — 7-column day cells:
  `transition: transform/background-color/box-shadow/border-radius 150ms`,
  `opacity: isDisabled ? 0.25 : 1`. Rendered as `component="button"` →
  `.MuiButtonBase-root`.
- `src/main/MainToolbar.jsx:51-93` — filter pills are `<Box role="button"
  aria-pressed>` with `background-color`/`color`/`box-shadow`/`transform`
  150ms (MUI's `MuiButton` class does **not** apply; they are plain divs).
  `src/settings/UserPage.jsx:123-134` status pills (`Current` / `Paused`) are
  `<span style={...}>` with **no** transition — nothing to restore there; call
  that out so the executor does not invent one.

**Deliberately excluded: `.MuiSnackbar-root`.** Its `styleOverrides.root` is
only `transition: standardSpring(theme, 'transform')`
(`src/common/theme/components.js:498-513`) — pure movement — and MUI's `Slide`
writes the enter/exit `transition` as an **inline** style. A `transition: … !
important` shorthand on `.MuiSnackbar-root` would override that inline list,
swallow the `transitionend` `Slide` waits for, and leave the toast stuck
half-open — the exact failure the block's own comment warns about
(`public/styles.css:299-306`). So snackbar colour feedback is out of scope; the
toast's opacity cue is handled by plan 001's card exit.

## Target

Keep the universal movement/transform/animation kill, then **re-state an
explicit comprehension-only transition** on the enumerated surfaces, later in
source order so it wins over the universal longhand for those elements.

```css
@media (prefers-reduced-motion: reduce) {
  /* unchanged universal reset (movement/motion stays instant) */
  *,
  *::before,
  *::after {
    transition-duration: 0.01ms !important;
    transition-delay: 0ms !important;
    animation-duration: 0.01ms !important;
    animation-delay: 0ms !important;
    animation-iteration-count: 1 !important;
  }

  /* Comprehension feedback only: colour, tonal fill and opacity stay readable.
     150ms = tok.motion.duration.fast (src/common/theme/tokens.js:287).
     Transform / box-shadow / filter remain at 0.01ms — no movement. */
  .MuiButtonBase-root,
  .MuiButton-root,
  .MuiIconButton-root,
  .MuiMenuItem-root,
  .MuiSwitch-track,
  .MuiBottomNavigationAction-root,
  [role='button'][aria-pressed] {
    transition:
      opacity 150ms ease,
      background-color 150ms ease,
      color 150ms ease !important;
  }

  /* Bottom-nav indicator: opacity cue only; the scaleX travel stays instant. */
  .MuiBottomNavigationAction-root::before {
    transition: opacity 150ms ease !important;
  }
}
```

Rules that must hold:
- `transition` (shorthand) is used **only** with the three comprehensible
  properties above. Never `transition: all`, never `transform`, never
  `box-shadow`.
- `!important` is required: `components.js` writes these transitions through
  emotion (same origin, higher specificity for `.MuiButtonBase-root` rules that
  target nested classes) and this bit of the sheet must also beat the universal
  `transition-duration: 0.01ms !important` longhand by source order + class
  specificity.
- Selector list must stay explicit. CSS has no way to scope the universal
  longhand per property, which is why the carve-out is a re-declaration on
  named surfaces rather than a tweak to the `*` rule.

## Repo conventions to follow

- The `@media (prefers-reduced-motion: reduce)` block already documents its
  reasoning in a long comment above it (`public/styles.css:289-315`) and already
  re-states a per-surface rule for MapLibre controls at
  `public/styles.css:334-343` — follow that exact pattern: comment explaining
  *why* the surface needs re-stating, then the rule.
- Motion values live in `src/common/theme/tokens.js:283-307`; CSS cannot import
  them, so hard-code `150ms` and cite the token in a comment (MapLibre block
  does the same with `0.01ms`).
- Plain `ease` for colour/opacity comprehension: these are not spatial moves and
  do not need the expressive curve.

## Steps

1. `public/styles.css:316` — leave the `@media (prefers-reduced-motion: reduce)`
   opener and the `html { scroll-behavior: auto !important; }` rule as-is.
2. `public/styles.css:322-329` — leave the universal `*, *::before, *::after`
   reset **exactly** as-is (all five declarations).
3. `public/styles.css:330` — insert immediately after the universal reset block,
   before the MapLibre comment, a new commented section + rule:

   ```css
   /* `prefers-reduced-motion` means "no movement", not "no feedback". The
      universal reset above zeroes every transition, which also kills the tonal
      fill / opacity cues that say "this tab is selected", "this toggle is on",
      "this toast is leaving". Re-state colour + opacity only on the surfaces
      that carry that meaning; transform and box-shadow stay instant so nothing
      travels. 150ms = tok.motion.duration.fast. */
   .MuiButtonBase-root,
   .MuiButton-root,
   .MuiIconButton-root,
   .MuiMenuItem-root,
   .MuiSwitch-track,
   .MuiBottomNavigationAction-root,
   [role='button'][aria-pressed] {
     transition:
       opacity 150ms ease,
       background-color 150ms ease,
       color 150ms ease !important;
   }

   /* The bottom-nav indicator animates opacity (state) and scaleX (movement)
      in one rule; keep only the state half. */
   .MuiBottomNavigationAction-root::before {
     transition: opacity 150ms ease !important;
   }
   ```

4. Leave the MapLibre re-statement (`public/styles.css:334-343`),
   `:active { transform: none !important; }`, and the
   `.MuiCircularProgress-root` spinner rule (`public/styles.css:345-352`)
   untouched — they are separate, already-correct decisions. Source order after
   step 3 does not affect them.

## Boundaries

- Do NOT remove or weaken the universal `0.01ms` reset — it is what kills sheet
  drag, drawer unfold, seekbar inflation and `sectionReveal`.
- Do NOT add `transform`, `box-shadow`, `filter`, `width`, `height` or `all` to
  any carve-out transition.
- Do NOT touch `src/common/theme/components.js` or any `.jsx`; this plan is CSS
  only. (The `UserPage` status pills already have no transition — do not add
  one.)
- Do NOT add dependencies.
- If the universal reset is no longer at `public/styles.css:322-329`, STOP and
  report drift.

## Verification

- **Mechanical**: `npm run test:smoke && npm run lint && npm run build` — build
  output CSS must still contain the `prefers-reduced-motion` block.
- **Feel check** — DevTools → Rendering → emulate `prefers-reduced-motion:
  reduce`, then:
  - Settings → toggle a switch: the track's tonal fill must **fade** over ~150ms
    (no instant snap) while the knob **jumps** instantly (no travel).
  - Open a menu / hamburger: menu entry highlight and selected-item colour must
    fade in; the popover itself must still appear instantly (no Grow).
  - Tap a bottom-nav item: the indicator pill must fade in; it must **not**
    scale out from the centre.
  - Open the date picker and tap a day: the day cell's selected fill + colour
    must fade over ~150ms; the cell must **not** press-scale.
  - Filter pills (`All · n` row): active fill/colour fade, no press scale.
  - Regression: open/close the bottom sheet, the settings drawer, and the Replay
    seekbar inflation — all must still be instant.
- **Done when**: with reduced motion on, no element travels, but switch tracks,
  menu items, bottom-nav indicators, day cells and filter pills visibly fade
  their fill/colour over ~150ms.
