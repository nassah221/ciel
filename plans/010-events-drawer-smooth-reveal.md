# 010 — Make the events drawer actually slide in (no teleport, no WebGL re-blur)

- **Status**: Done
- **Commit**: `870a3768`
- **Severity**: HIGH
- **Category**: Motion correctness / performance
- **Estimated scope**: 1 file (`src/main/EventsDrawer.jsx`), ~15 lines added; 1 dependent line deletion in `src/common/theme/components.js` if plan `007` has not landed yet
- **Depends on**: plan `007` (deletes `transition: heroSpring(theme, 'transform')` from `MuiDrawer.paper`, `src/common/theme/components.js:408`). Plan `007` must land first; see step 1 for the drift guard that makes this plan safe either way. Plan `002` supplies the reduced-motion behaviour this plan relies on.

## Problem

### (a) The drawer teleports on open but animates on close

`src/main/EventsDrawer.jsx:86-100` — current:

```jsx
  return (
    <Drawer
      anchor="right"
      open={open}
      onClose={onClose}
      slotProps={{
        paper: {
          sx: {
            backgroundColor: tok.surface.page,
            width: `min(${theme.dimensions.eventsDrawerWidth}, 88vw)`,
            height: '100%',
          },
        },
      }}
    >
```

`src/common/theme/components.js:403-411` — current:

```js
  MuiDrawer: {
    styleOverrides: {
      paper: ({ theme }) => ({
        backgroundColor: theme.tokens.surface.deck,
        boxShadow: theme.tokens.shadow.modal,
        transition: heroSpring(theme, 'transform'),
      }),
    },
  },
```

`MuiDrawer` renders `Slide` by default, and `Slide` owns the transform on
`.MuiDrawer-paper` with **inline** styles. Open path
(`node_modules/@mui/material/Slide/Slide.js:142-172`):

```js
  const handleEnter = ...((node, isAppearing) => {
    setTranslateValue(direction, node, containerProp);   // node.style.transform = 'translateX(320px)'
    if (!reducedMotion.shouldReduceMotion) {
      reflow(node);
    }
    ...
  });
  const handleEntering = ...((node, isAppearing) => {
    ...
    node.style.transition = theme.transitions.create('transform', { ... });
    node.style.transform = 'none';
    ...
  });
```

`setTranslateValue` (`Slide.js:98-104`) assigns `node.style.transform = 'translateX(320px)'`. But
`.MuiDrawer-paper`'s stylesheet still declares `transition: transform 240ms …` from `heroSpring`
(`components.js:13-16`), so that assignment **starts a 412ms transition** rather than snapping.
`reflow(node)` reads style and returns while the computed `transform` is still `none`; one frame later
`handleEntering` sets `node.style.transform = 'none'` — the target it is already at — so there is
**zero delta and no entry animation**.

Measured live in Chromium at 390×844 on base `870a3768`, clicking the events bell:

- open: the drawer is already at its resting `left: 70px` on the first observed frame and stays there
  for every frame of the nominal 412ms window (`t=26..411ms`, `left: 70` each sample) — a hard cut;
- close: `left` animates `70 → 390px` over `195ms`, because the exit path starts from a resting
  transform (`Slide.js:187-199`) and the `transitionend` it waits for actually fires.

### (b) Live bisect

Hiding `.MuiDrawer-paper`'s stylesheet `transition` in DevTools restored a normal slide immediately:
`left: 390 → 291.2 → 214.6 → 160.4 → … → 70px`, 16.6ms per frame across 14 consecutive frames. That
is the exact fix plan `007` makes permanent (it deletes the dead line, since `Slide` overwrites the
transition inline on both paths anyway).

### (c) Every open re-blurs the live MapLibre canvas

`src/common/theme/components.js:347-358` — current:

```js
  MuiBackdrop: {
    styleOverrides: {
      root: ({ theme }) => ({
        backgroundColor: theme.tokens.surface.scrim,
        backdropFilter: 'blur(2px)',
        '&.MuiBackdrop-invisible': {
          backgroundColor: 'transparent',
          backdropFilter: 'none',
        },
      }),
    },
  },
```

The drawer's full-screen scrim sits over the WebGL map, so each frame of the slide/fade forces the
compositor to re-blur the map surface beneath it. The open path measured a **150ms main-thread
stall** in Chromium — the entry animation is three frames of work spread over 400ms even after (a) is
fixed. The blur buys nothing here: the scrim is already `tok.surface.scrim`
(`rgba(2, 6, 23, 0.76)` dark / `rgba(..., 0.32)` light, `src/common/theme/tokens.js:211`), which fully
sells "the map is inert".

### (d) Inherited MUI timing, unscoped `will-change`

`Drawer` passes its `transitionDuration` straight into `Slide`'s `timeout`
(`node_modules/@mui/material/Drawer/Drawer.js:288-295`). `EventsDrawer` sets none, so it inherits
`theme.transitions.duration.enteringScreen = 225` / `leavingScreen = 195`
(`node_modules/@mui/material/styles/createTransitions.js:36-38`) — off-token. The drawer also never
hints the compositor, while `StatusCard` (`src/common/components/StatusCard.jsx:1093,1166`) and
`MainToolbar` (`src/main/MainToolbar.jsx:276,318`) both scope `willChange` to the live transition and
reset it to `'auto'` afterwards.

**Not part of this finding.** `MessageHandler`'s top event bar already enters smoothly
(`-64.5 → 12px` in `220ms`, live trace); its swipe-dismiss teleport is plan `001`'s scope and its dead
`MuiSnackbar.root` transition is plan `007`'s.

## Target

### 1. `src/main/EventsDrawer.jsx` — tokenised, blur-free, promoted only while moving

```jsx
  return (
    <Drawer
      anchor="right"
      open={open}
      onClose={onClose}
      // 240ms in = tok.motion.duration.modal, 150ms out = tok.motion.duration.fast.
      // Slide's default easing is theme.transitions.easing.easeOut/sharp, both
      // repointed at tokens.motion.easing in src/common/theme/index.js:20-27.
      transitionDuration={{ enter: tok.motion.duration.modal, exit: tok.motion.duration.fast }}
      slotProps={{
        // The scrim keeps its token opacity fade; the 2px backdrop-filter is what
        // forces a WebGL re-blur of the MapLibre canvas on every open frame.
        backdrop: {
          sx: { backdropFilter: 'none' },
        },
        paper: {
          sx: {
            backgroundColor: tok.surface.page,
            width: `min(${theme.dimensions.eventsDrawerWidth}, 88vw)`,
            height: '100%',
          },
        },
        // Promote only for the duration of the slide, then release the layer.
        transition: {
          onEnter: (node) => {
            node.style.willChange = 'transform';
          },
          onEntered: (node) => {
            node.style.willChange = 'auto';
          },
          onExit: (node) => {
            node.style.willChange = 'transform';
          },
          onExited: (node) => {
            node.style.willChange = 'auto';
          },
        },
      }}
    >
```

Resulting motion: `translateX(320px) → 0` over `240ms` `cubic-bezier(0.22, 1, 0.36, 1)`, scrim
`opacity 0 → 1` over the same `240ms`, exit `0 → translateX(320px)` over `150ms` with the scrim fading
in `150ms`. Nothing moves the scrim itself; only its opacity changes.

### 2. `prefers-reduced-motion: reduce`

No per-component branch is added. `public/styles.css`'s universal reset (kept by plan `002`) applies
`transition-duration: 0.01ms !important` to `*`, and an author `!important` declaration beats the
inline non-important `transition` `Slide` writes, so the drawer opens/closes with essentially no
travel and the scrim cuts — the correct "no movement, state still clear" behaviour. Do **not** rely on
MUI's own reduced-motion path here: `theme.motion.reducedMotion` defaults to `'never'`
(`node_modules/@mui/material/styles/createMotion.js:10`) and this app never sets it.

## Repo conventions to follow

- Durations and easings come only from `theme.tokens.motion` (`src/common/theme/tokens.js:283-307`):
  `duration.modal = 240` for drawer/sheet entrances, `duration.fast = 150` for exits, one app-wide
  curve `cubic-bezier(0.22, 1, 0.36, 1)`. Never write a literal `ms` value in a component.
- `theme.transitions.easing.{easeOut,sharp,easeIn,easeInOut}` are all repointed at that one curve
  (`src/common/theme/index.js:20-27`), which is why no `easing` prop is needed on the `Drawer`.
- `docs/ui-design-system.md:361-390` documents the scheme: drawers are "hero" surfaces but their
  entry is Material's `DurationMedium` (`240ms`), declared first, with the Expressive `linear()` spring
  as a progressive enhancement. Here `Slide` writes an inline single-duration `transition`, so this
  plan ships only the legacy-curve half — same shape as `MuiDialog`'s `heroSpring` first entry.
- Scoped `will-change` exemplar: `src/main/MainToolbar.jsx:274-276` sets
  `style.willChange = 'transform, opacity'` at gesture start and
  `src/main/MainToolbar.jsx:318` resets it to `'auto'` when the gesture ends. Same discipline, applied
  through `Slide`'s lifecycle callbacks instead of refs.
- Slot props are already how this component themes the paper (`EventsDrawer.jsx:91-99`) — extend that
  object, do not add new wrappers or CSS.

## Steps

1. **Drift / ordering guard.** Re-read `src/common/theme/components.js:403-411`.
   - If the block already reads (plan `007` applied):
     ```js
     MuiDrawer: {
       styleOverrides: {
         paper: ({ theme }) => ({
           backgroundColor: theme.tokens.surface.deck,
           boxShadow: theme.tokens.shadow.modal,
         }),
       },
     },
     ```
     do nothing here and continue.
   - If `transition: heroSpring(theme, 'transform'),` is still present at line 408, delete **only that
     line** (identical to plan `007`'s step 3) so this plan does not depend on the other landing
     first. Do not touch `MuiDialog`'s `heroSpring` (`components.js:371`).
   - If neither shape matches, STOP and report drift.
2. Re-read `src/main/EventsDrawer.jsx:86-100` and confirm it matches the Problem quote byte for byte.
   If it does not, STOP and report drift.
3. Add the two new props on `<Drawer>` (`transitionDuration`, and the `backdrop` / `transition` keys
   inside the existing `slotProps` object), reproducing the Target block exactly. `tok` is already in
   scope (`EventsDrawer.jsx:52`).
4. `grep -n "eventsDrawerWidth\|transitionDuration" src/main/EventsDrawer.jsx` — one `width` line, one
   `transitionDuration` line; no duplicated `slotProps` key (the object must be merged by adding keys,
   not by declaring `slotProps` twice).
5. `grep -rn "MuiDrawer-paper" src public` — expect no output. If a stylesheet `transition` on the
   drawer paper is found anywhere, STOP and report (the fix depends on `Slide` being the sole owner of
   that property).

## Boundaries

- Do NOT edit `src/common/theme/components.js` beyond the single conditional deletion in step 1 — in
  particular do **not** remove the global `MuiBackdrop` `backdropFilter` (dialogs and `PageLayout` /
  `EmulatorPage` drawers rely on it; changing it app-wide is a separate finding).
- Do NOT change `anchor`, `variant`, any paper `sx` value, the drawer width, or any markup inside the
  drawer (header, list, list items, icons).
- Do NOT add a `transition`/`will-change` to the paper via `sx` — `Slide` owns that property inline and
  a stylesheet transition is exactly the bug being fixed.
- Do NOT add `prefers-reduced-motion` CSS or a `useReducedMotion` import here; plan `002` owns that.
- Do NOT change `MainPage.jsx`'s `eventsOpen` state or the bell button.
- No new dependencies.

## Verification

- **Mechanical**:
  ```bash
  npm run test:smoke && npm run lint && npm run build
  ```
  Expected: smoke passes, `eslint --max-warnings 0` clean (no unused import added), `vite build`
  succeeds. Then `grep -n "transition: heroSpring(theme, 'transform')" src/common/theme/components.js`
  → expect at most one hit (the `MuiDialog` line); the `MuiDrawer` hit must be gone.
- **Live slide trace (headless Chromium, 390×844, `npm start`)**: open the events bell and sample the
  paper geometry for 20 frames:
  ```js
  // DevTools console
  const paper = () => document.querySelector('.MuiDrawer-paper');
  const xs = [];
  const tick = (t) => { const el = paper(); xs.push(el ? [Math.round(t), Math.round(el.getBoundingClientRect().left)] : [Math.round(t), null]); if (xs.length < 20) requestAnimationFrame(tick); else console.table(xs); };
  requestAnimationFrame(tick);   // then click the events button
  ```
  Expected: `left` starts near `390` and decreases monotonically through intermediate values
  (`~291`, `~215`, `~160`, …) to `70`, never sitting at `70` on the first sampled frame. Close the
  drawer and repeat: `70 → 390` in roughly 9–10 frames (`150ms`).
- **Long-frame check**: in a Performance recording of one open, the longest frame should be well under
  ~50ms; there must be no ~150ms task during the entry (that stall is the backdrop blur).
- **Blur assertion**: with the drawer open, evaluate
  `getComputedStyle(document.querySelector('.MuiBackdrop-root')).backdropFilter` → `none`, and
  `getPropertyValue('background-color')` → the scrim token value, not `transparent` (the scrim must
  still darken the map).
- **will-change assertion**: during the slide, `getComputedStyle(paper()).willChange` → `transform`;
  ~100ms after it settles (or after close), → `auto`.
- **Feel check**: open the drawer on a phone-sized viewport and watch it in DevTools → Animations at
  10% playback:
  - the panel grows out of the right edge from off-screen, with the scrim fading up underneath in
    sync; no first-frame jump, no snap at the end, no double speed;
  - closing is visibly quicker than opening (150ms vs 240ms) and starts from the resting position, not
    from a jump;
  - tap close, then the bell, then close again rapidly: the drawer reverses smoothly from wherever it
    is — never restarts from off-screen and never flickers;
  - the map behind the scrim is not blurred.
- **Reduced motion**: DevTools → Rendering → emulate `prefers-reduced-motion: reduce`, reopen: the
  drawer appears essentially in place (no travel) and the scrim still reaches its final opacity. If
  it slides, plan `002`'s universal reset is missing — report that, do not add CSS here.
- **Done when**: the open slide is sampled with intermediate `left` values across ≥10 frames, the
  drawer's backdrop computes `backdrop-filter: none`, the slide uses 240ms in / 150ms out, and
  `MuiDrawer.paper` has no stylesheet `transition` in `components.js`.
