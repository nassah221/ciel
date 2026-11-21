# 007 — Clean up MUI theme motion: checkbox press, dead menu/drawer/snackbar springs, duplicate press CSS

- **Status**: Done
- **Commit**: `870a3768`
- **Severity**: MEDIUM (#11)
- **Category**: Motion correctness / dead code
- **Estimated scope**: 2 files (`src/common/theme/components.js`, `public/styles.css`), ~55 lines changed
- **Depends on**: plan `002` (both edit `public/styles.css`; apply 002 first, then re-read the file before executing this plan)

## Problem

### (a) `MuiCheckbox` squashes on press with no transition

`src/common/theme/components.js:331-346` — current:

```js
  MuiCheckbox: {
    styleOverrides: {
      root: ({ theme }) => ({
        color: theme.tokens.neutral.text,
        '&:active:not(.Mui-disabled)': {
          transform: theme.tokens.press.icon,
        },
        '&.Mui-checked, &.MuiCheckbox-indeterminate': {
          color: theme.tokens.accent.control,
        },
        '&.Mui-disabled': {
          opacity: 0.6,
        },
      }),
    },
  },
```

The `transform` rule has no `transition`, so the 0.94 squeeze snaps in and snaps back. Every sibling control (`MuiIconButton` at `components.js:41-44`, `MuiMenuItem` at `components.js:77-85`, `MuiButton` at `components.js:199-202`) declares the same 150ms transition; the checkbox is the only tactile press that is animated by the browser as an instant jump.

### (b) Springs declared on elements MUI's own transition already drives inline

`src/common/theme/components.js:382-402` — current:

```js
  MuiMenu: {
    defaultProps: {
      transitionDuration: { enter: 150, exit: 120 },
    },
    styleOverrides: {
      paper: ({ theme }) => ({
        borderRadius: 16,
        backgroundColor: theme.tokens.surface.raised,
        border: 'none',
        boxShadow: theme.tokens.shadow.menu,
        transition: `transform ${theme.tokens.motion.duration.fast}ms ${theme.tokens.motion.easing}, opacity ${theme.tokens.motion.duration.fast}ms ${theme.tokens.motion.easing}`,
        '@starting-style': {
          opacity: 0,
          transform: 'scale(0.95)',
        },
      }),
      list: {
        padding: '6px',
      },
    },
  },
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

`src/common/theme/components.js:498-514` — current:

```js
  MuiSnackbar: {
    defaultProps: {
      anchorOrigin: {
        vertical: 'bottom',
        horizontal: 'center',
      },
    },
    styleOverrides: {
      root: ({ theme }) => ({
        [`&.${snackbarClasses.anchorOriginBottomCenter}`]: {
          [theme.breakpoints.down('md')]: {
            bottom: `${theme.dimensions.bottomBarHeight + 12}px`,
          },
        },
        transition: standardSpring(theme, 'transform'),
      }),
    },
  },
```

Why these are dead:

- `Menu`/`Popover` default to MUI `Grow` (`node_modules/@mui/material/Popover/Popover.js:292` selects `Grow` as the default `transition` slot). `Grow` writes `node.style.transition` and per-frame inline `transform`/`opacity`, which out-specifies the theme's stylesheet `transition`. `@starting-style` therefore has nothing to animate: the first paint already carries Grow's inline transform.
- `Drawer` defaults to `Slide`, which likewise owns inline `transform` on `.MuiDrawer-paper`; `heroSpring` on the paper never runs.
- `Snackbar` defaults to `Grow` (and `MessageHandler.jsx:263,381` explicitly pass `Slide`), both of which own inline `transform` on `.MuiSnackbar-root`; `standardSpring` never runs.

`@starting-style` is also unsupported in the project's oldest target browsers without a fallback, so on those it is inert even if the inline conflict were fixed.

**Do NOT touch `MuiDialog`** (`components.js:359-381`). Dialog uses `Fade`; per the audit decision its `heroSpring` block stays exactly as-is in this plan.

### (c) `public/styles.css` duplicates the press rules already in `components.js`

`public/styles.css:471-500` — current:

```css
@media (prefers-reduced-motion: no-preference) {
  .MuiIconButton-root,
  .MuiBottomNavigationAction-root,
  .MuiButton-root,
  .MuiMenuItem-root {
    /* Named properties only — never `transition: all`.
       One easing curve app-wide and the 150ms tactile press timing. */
    transition:
      transform 150ms cubic-bezier(0.22, 1, 0.36, 1),
      background-color 150ms cubic-bezier(0.22, 1, 0.36, 1),
      border-color 150ms cubic-bezier(0.22, 1, 0.36, 1),
      box-shadow 150ms cubic-bezier(0.22, 1, 0.36, 1),
      color 150ms cubic-bezier(0.22, 1, 0.36, 1),
      filter 150ms cubic-bezier(0.22, 1, 0.36, 1);
  }
  .MuiIconButton-root:active:not(:disabled):not(.Mui-disabled) {
    transform: scale(0.94);
  }
  .MuiBottomNavigationAction-root:active:not(:disabled):not(.Mui-disabled),
  .MuiButton-root:active:not(:disabled):not(.Mui-disabled) {
    transform: scale(0.97);
  }
  .MuiMenuItem-root:active:not(:disabled):not(.Mui-disabled) {
    transform: scale(0.99);
  }
  button:disabled:active,
  .Mui-disabled:active {
    transform: none !important;
  }
}
```

Three of the four selectors are byte-for-byte equivalent to theme overrides that already exist and win on specificity tie (emotion stylesheet is injected after `public/styles.css`):

| CSS rule | Already in theme |
| --- | --- |
| `.MuiIconButton-root` transition + `scale(0.94)` | `components.js:41-44` |
| `.MuiMenuItem-root` transition + `scale(0.99)` | `components.js:77-85` |
| `.MuiButton-root` transition + `scale(0.97)` | `components.js:199-202` |
| `.MuiBottomNavigationAction-root` transition + `scale(0.97)` | **missing** — the only rule in this block that must be preserved |

The `button:disabled:active, .Mui-disabled:active { transform: none !important }` tail is redundant: each rule above already excludes `:disabled`/`.Mui-disabled` in its own selector.

Two sources for one behaviour means every future press-timing change has to be made twice, and any divergence silently depends on stylesheet order.

## Target

### `src/common/theme/components.js`

1. Add a `Fade` import at the top of the file (after the two existing `@mui/material/*` class imports at lines 1-2):

```js
import { switchClasses } from '@mui/material/Switch';
import { snackbarClasses } from '@mui/material/Snackbar';
import Fade from '@mui/material/Fade';
```

2. `MuiMenu` — switch the transition slot to `Fade` and delete the now-dead paper transition + `@starting-style`. Exact final block:

```js
  MuiMenu: {
    defaultProps: {
      transitionDuration: { enter: 150, exit: 120 },
      slots: { transition: Fade },
    },
    styleOverrides: {
      paper: ({ theme }) => ({
        borderRadius: 16,
        backgroundColor: theme.tokens.surface.raised,
        border: 'none',
        boxShadow: theme.tokens.shadow.menu,
      }),
      list: {
        padding: '6px',
      },
    },
  },
```

`Fade` sets its own inline `transition: opacity …` from the `transitionDuration` prop (`150ms` enter / `120ms` exit) and MUI 9's `Fade` already honours `prefers-reduced-motion` via `theme.motion.reducedMotion` (`node_modules/@mui/material/Fade/Fade.js:66`). No CSS transition on the paper is needed and any `transform` transition there would be overridden by Fade's inline `transition` anyway — which is exactly why `@starting-style` must go, not be kept.

3. `MuiDrawer` — delete only the `transition` line:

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

4. `MuiSnackbar` — delete only the `transition` line (keep the `anchorOriginBottomCenter` rule verbatim):

```js
  MuiSnackbar: {
    defaultProps: {
      anchorOrigin: {
        vertical: 'bottom',
        horizontal: 'center',
      },
    },
    styleOverrides: {
      root: ({ theme }) => ({
        [`&.${snackbarClasses.anchorOriginBottomCenter}`]: {
          [theme.breakpoints.down('md')]: {
            bottom: `${theme.dimensions.bottomBarHeight + 12}px`,
          },
        },
      }),
    },
  },
```

5. Delete the now-unused `standardSpring` helper (`components.js:18-21`) and its doc paragraph mention if the comment block (lines 4-12) enumerates it. `heroSpring` stays (still used by `MuiDialog`).

6. `MuiCheckbox` — add the transition line directly above the active rule:

```js
  MuiCheckbox: {
    styleOverrides: {
      root: ({ theme }) => ({
        color: theme.tokens.neutral.text,
        transition: `transform ${theme.tokens.motion.duration.fast}ms ${theme.tokens.motion.easing}`,
        '&:active:not(.Mui-disabled)': {
          transform: theme.tokens.press.icon,
        },
        '&.Mui-checked, &.MuiCheckbox-indeterminate': {
          color: theme.tokens.accent.control,
        },
        '&.Mui-disabled': {
          opacity: 0.6,
        },
      }),
    },
  },
```

7. `MuiBottomNavigationAction` — move the one rule from `public/styles.css` that has no theme equivalent into this override, immediately after the `position: 'relative'` / `fontWeight: 600` lines (`components.js:464-465`):

```js
        position: 'relative',
        fontWeight: 600,
        transition: `transform ${theme.tokens.motion.duration.fast}ms ${theme.tokens.motion.easing}, color ${theme.tokens.motion.duration.fast}ms ${theme.tokens.motion.easing}`,
        // Tab press was only defined in public/styles.css:489-491; it lives here now.
        '&:active:not(:disabled):not(.Mui-disabled)': {
          transform: theme.tokens.press.button, // scale(0.97)
        },
```

(Plan `009` then strips the `::before` pill from this same override; leave everything else as found.)

### `public/styles.css`

8. Delete the entire `@media (prefers-reduced-motion: no-preference)` block at lines 471-500, leaving `@keyframes sectionReveal` / `@keyframes barGrowUp` above and `@media print` below untouched. No replacement block is added: the equivalent declarations now live only in `components.js`.

## Repo conventions to follow

- Motion values come from `theme.tokens.motion.*` and `theme.tokens.press.*` only (`src/common/theme/tokens.js:263-306`) — never literals, never a second easing curve.
- The tactile press contract is: named properties only, `150ms` (`duration.fast`) with `motion.easing` `cubic-bezier(0.22, 1, 0.36, 1)`, and press scale from `tokens.press`.
- Exemplar for the exact shape of the checkbox fix: `src/common/theme/components.js:189-206` (`MuiButton`) — `transition` declared on the root, `&:active:not(:disabled):not(.Mui-disabled)` sets `transform: theme.tokens.press.button`.
- Spring helpers are `heroSpring` / `standardSpring` arrays with the legacy curve first and the `linear()` spring second (`components.js:4-21`). Only `heroSpring` survives this plan.
- Reduced motion is handled globally by `public/styles.css:316-329` (`0.01ms` `!important` reset) plus MUI's own `useReducedMotion`; do not add per-component `prefers-reduced-motion` blocks here.

## Steps

1. Re-read `src/common/theme/components.js:1-25` and confirm the imports are still `switchClasses` then `snackbarClasses` (drift check) before adding `import Fade from '@mui/material/Fade';`.
2. Replace `MuiMenu` with the exact block in Target §2.
3. Delete the `transition: heroSpring(theme, 'transform'),` line inside `MuiDrawer.paper`.
4. Delete the `transition: standardSpring(theme, 'transform'),` line inside `MuiSnackbar.root`.
5. Delete the `standardSpring` helper function (`components.js:18-21`); grep for `standardSpring` afterwards — must return zero hits.
6. Add the `transition:` line to `MuiCheckbox.root`.
7. Add the `transition:` line and `&:active:not(:disabled):not(.Mui-disabled)` rule to `MuiBottomNavigationAction.root`.
8. Re-read `public/styles.css:460-510`; if line content matches the Problem §(c) quote, delete lines 471-500 inclusive. If plan `002` already altered that range, delete only the `@media (prefers-reduced-motion: no-preference)` block that matches this quote and STOP if it is not found.

## Boundaries

- Do NOT touch `MuiDialog` (`components.js:359-381`) — its `heroSpring` and `@starting-style` stay.
- Do NOT touch `heroSpring`, `MessageHandler.jsx`, `UpdateController.jsx`, `RemoveDialog.jsx`, or any Drawer/Menu call site.
- No markup/behaviour changes: the Menu still opens/closes on the same props; only the transition slot and dead CSS change.
- Do NOT change any press scale value or any token in `tokens.js`.
- Do NOT add new dependencies (`Fade` already ships with `@mui/material`).
- If the quoted code no longer matches the repo at the commit stamp, STOP and report the drift instead of improvising.

## Verification

- **Mechanical**:
  ```bash
  npm run test:smoke && npm run lint && npm run build
  ```
  Expected: smoke passes, `eslint --max-warnings 0` clean (watch for the now-unused `snackbarClasses` import — it is still used by the snackbar rule, so it must stay), `vite build` succeeds.
- **Dead-code check**:
  ```bash
  grep -rn "standardSpring" src     # expect no output
  grep -rn "@starting-style" src/common/theme/components.js  # expect only the MuiDialog hit (line ~372)
  ```
- **Feel check**: open a page with a `Menu` (e.g. `MapSwitcher`, `SplitButton`, `VehicleSelect`), the settings drawer, and a snackbar (trigger a failed action):
  - Menu opens as a clean 150ms fade, no double-animation/lag on the paper and no jump-cut at the end; closes in 120ms.
  - Drawer still slides in as before (it was already driven by `Slide`; nothing should visually change).
  - Snackbar still slides in as before.
  - Press and hold a checkbox: it shrinks smoothly over 150ms and eases back on release; it no longer snaps.
  - In DevTools, Animations panel at 10% playback, open the Menu: opacity ramps monotonically 0→1 with no transform stutter or restart.
  - Rendering panel → emulate `prefers-reduced-motion: reduce`: Menu still opens/closes (MUI Fade handles it), press scales complete instantly and never stick.
- **Done when**: menu open/close is a single smooth fade, checkbox press is animated over 150ms, no `standardSpring` remains, and `public/styles.css` no longer contains any `.Mui*:active` press rule.
