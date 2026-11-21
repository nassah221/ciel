# 009 — One travelling active pill in the bottom navigation

- **Status**: Done
- **Commit**: `870a3768`
- **Severity**: Opportunity (O2) — M3 Expressive craft, not a defect
- **Category**: Selection continuity / shared-element motion
- **Estimated scope**: 2 files (`src/common/components/BottomMenu.jsx`, `src/common/theme/components.js`), ~90 lines changed
- **Depends on**: plan `007` (removes the press-duplication block and edits the same `MuiBottomNavigationAction` override) — execute 007 first

## Problem

Each bottom-nav tab draws its own `::before` pill. The selected tab cross-fades its pill in while the previous tab cross-fades its pill out — two independent opacity/scaleX animations that blink on every route change. The same pill is also defined **twice**: once inline in `BottomMenu.jsx` and once in the MUI theme override. Any tweak to shape or timing has to be made in both places, and the theme copy applies even to bottom-nav actions that are not in `BottomMenu`.

`src/common/components/BottomMenu.jsx:17-55` — current:

```jsx
// Law 6: bottom-nav selection is tonal (accent.soft pill + accent.text label),
// animated via GPU transform + opacity on ::before (zero padding layout shift).
const navActionSx = (tok) => ({
  position: 'relative',
  minWidth: 64,
  fontSize: '0.7rem',
  fontWeight: 600,
  fontVariantNumeric: 'tabular-nums',
  '&::before': {
    content: '""',
    position: 'absolute',
    top: 6,
    left: '50%',
    width: 54,
    height: 28,
    borderRadius: '999px',
    backgroundColor: tok.accent.soft,
    transform: 'translateX(-50%) scaleX(0.55)',
    opacity: 0,
    pointerEvents: 'none',
    transition: `transform ${tok.motion.duration.base}ms ${tok.motion.easing}, opacity ${tok.motion.duration.fast}ms ${tok.motion.easing}`,
  },
  '& .MuiSvgIcon-root': {
    position: 'relative',
    zIndex: 1,
    padding: '3px 0',
    boxSizing: 'content-box',
  },
  '&.Mui-selected': {
    color: tok.accent.text,
  },
  '&.Mui-selected::before': {
    transform: 'translateX(-50%) scaleX(1)',
    opacity: 1,
  },
  '&.Mui-selected .MuiBottomNavigationAction-label': {
    fontWeight: 700,
  },
});
```

`src/common/theme/components.js:458-492` — current:

```js
  MuiBottomNavigationAction: {
    defaultProps: {
      disableRipple: true,
    },
    styleOverrides: {
      root: ({ theme }) => ({
        position: 'relative',
        fontWeight: 600,
        '&::before': {
          content: '""',
          position: 'absolute',
          top: 6,
          left: '50%',
          width: 54,
          height: 28,
          borderRadius: 999,
          backgroundColor: theme.tokens.accent.soft,
          transform: 'translateX(-50%) scaleX(0.55)',
          opacity: 0,
          pointerEvents: 'none',
          transition: `transform ${theme.tokens.motion.duration.base}ms ${theme.tokens.motion.easing}, opacity ${theme.tokens.motion.duration.fast}ms ${theme.tokens.motion.easing}`,
        },
        '& .MuiSvgIcon-root': {
          position: 'relative',
          zIndex: 1,
          padding: '3px 0',
          boxSizing: 'content-box',
        },
        '&.Mui-selected::before': {
          transform: 'translateX(-50%) scaleX(1)',
          opacity: 1,
        },
      }),
    },
  },
```

The render (`BottomMenu.jsx:124-181`) is five hand-written `BottomNavigationAction`s, so there is no single element that knows where "the active tab" is and therefore no way to slide one pill between positions. Result: selection change reads as a blink at two locations instead of one object moving.

## Target

### Behaviour

- Exactly **one** pill element, rendered as a sibling of the actions inside `BottomNavigation`.
- It occupies one equal-width tab slot (`100% / tabs.length`) and slides with `translateX(index * 100%)` where the percentage is relative to its own slot width — no layout properties (`left`, `margin`, `width`) are animated, only `transform` and `opacity`.
- Timing: `transform` on `tokens.motion.spring.standard` at `tokens.motion.spring.standardDuration` (220ms), with `tokens.motion.easing` at `tokens.motion.duration.base` (220ms) as the declared fallback; `opacity` always on `fast` (150ms) + `easing`.
- The fallback order is expressed with `@supports (transition-timing-function: linear(0, 1))` so browsers without CSS `linear()` spring keep the legacy curve at the same duration instead of falling back to `ease`.
- `prefers-reduced-motion: reduce`: `transition-property: opacity` only — the pill never travels; it appears at the new slot instantly (the global reset at `public/styles.css:316-329` already forces `0.01ms`, this rule removes the slide even if the reset is bypassed).
- Pill geometry unchanged: 54 × 28, `borderRadius: 999px`, `top: 6`, `backgroundColor: accent.soft`.

### `BottomMenu.jsx` — data-driven tabs + shared pill

Replace `navActionSx` (lines 17-55) with a pill-free version plus a tab list. Exact target:

```jsx
// Law 6: bottom-nav selection is tonal (accent.soft pill + accent.text label).
// The pill is a single shared element rendered by BottomMenu and travels between
// tab slots via transform (no padding/layout shift, one object instead of N).
const navActionSx = (tok) => ({
  position: 'relative',
  minWidth: 64,
  fontSize: '0.7rem',
  fontWeight: 600,
  fontVariantNumeric: 'tabular-nums',
  '& .MuiSvgIcon-root': {
    position: 'relative',
    zIndex: 1,
    padding: '3px 0',
    boxSizing: 'content-box',
  },
  '&.Mui-selected': {
    color: tok.accent.text,
  },
  '&.Mui-selected .MuiBottomNavigationAction-label': {
    fontWeight: 700,
  },
});
```

Inside the component, after `currentSelection` (line 85) and before `return`, derive the tab list so the pill index is defined by the same array that renders the actions:

```jsx
  const tabs = [
    { value: 'map', label: t('mapTitle'), icon: <MapRoundedIcon sx={{ fontSize: 22 }} /> },
    ...(disableReports
      ? []
      : [{ value: 'reports', label: t('reportTitle'), icon: <DescriptionRoundedIcon sx={{ fontSize: 22 }} /> }]),
    ...(readonly
      ? [{ value: 'logout', label: t('loginLogout'), icon: <ExitToAppRoundedIcon sx={{ fontSize: 22 }} /> }]
      : [
          { value: 'settings', label: t('settingsTitle'), icon: <SettingsRoundedIcon sx={{ fontSize: 22 }} /> },
          { value: 'account', label: t('settingsUser'), icon: <PersonRoundedIcon sx={{ fontSize: 22 }} /> },
        ]),
  ];

  const selection = currentSelection();
  const activeIndex = tabs.findIndex((tab) => tab.value === selection);
```

> Keep the existing per-tab order and visibility gates exactly as they are today: map → reports (hidden when `disableReports`) → settings (hidden when `readonly`) → logout (readonly) / account. The `map` icon keeps its `Badge` wrapper.

Replace `BottomNavigation` children (`BottomMenu.jsx:133-180`) with:

```jsx
      <BottomNavigation
        value={currentSelection()}
        onChange={handleSelection}
        showLabels
        sx={{ backgroundColor: 'transparent', position: 'relative' }}
      >
        <Box
          aria-hidden
          sx={{
            position: 'absolute',
            top: 6,
            left: 0,
            width: `${100 / tabs.length}%`,
            height: 28,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            pointerEvents: 'none',
            opacity: activeIndex < 0 ? 0 : 1,
            transform: `translateX(${Math.max(activeIndex, 0) * 100}%)`,
            transition: `transform ${theme.tokens.motion.duration.base}ms ${theme.tokens.motion.easing}, opacity ${theme.tokens.motion.duration.fast}ms ${theme.tokens.motion.easing}`,
            '@supports (transition-timing-function: linear(0, 1))': {
              transition: `transform ${theme.tokens.motion.spring.standardDuration}ms ${theme.tokens.motion.spring.standard}, opacity ${theme.tokens.motion.duration.fast}ms ${theme.tokens.motion.easing}`,
            },
            '@media (prefers-reduced-motion: reduce)': {
              transitionProperty: 'opacity',
            },
          }}
        >
          <Box
            sx={{
              width: 54,
              height: 28,
              borderRadius: '999px',
              backgroundColor: theme.tokens.accent.soft,
            }}
          />
        </Box>
        {tabs.map(({ value, label, icon }) => (
          <BottomNavigationAction
            key={value}
            label={label}
            icon={
              value === 'map' ? (
                <Badge color="error" variant="dot" overlap="circular" invisible={socket !== false}>
                  {icon}
                </Badge>
              ) : (
                icon
              )
            }
            value={value}
            sx={navActionSx(theme.tokens)}
          />
        ))}
      </BottomNavigation>
```

Notes that make this correct rather than approximate:

- The pill is the first child and `BottomNavigation` is `position: relative`. The actions are already `position: relative` (`navActionSx`), so later positioned siblings paint above the pill; the icon `zIndex: 1` already exists. No extra `zIndex` juggling is needed. Do **not** add `overflow: hidden` — the pill is fully inside the 56px nav box (`top: 6 + height: 28`).
- `translateX(index * 100%)` is relative to the pill's own slot width, so it lands exactly on slot `index` for any tab count (2-5) without measuring DOM or using refs.
- `Math.max(activeIndex, 0)` only keeps the hidden pill parked at slot 0 while `opacity: 0`; the pill is hidden whenever the route matches no tab (`currentSelection()` returns `null`).
- Import `Box` from `@mui/material` in the existing import at `BottomMenu.jsx:3`.
- `aria-hidden` is correct: the pill is decorative, the selected state is already carried by `Mui-selected` and the action's `aria-current`.

### `src/common/theme/components.js` — delete the duplicated pill

Remove the `'&::before'` block and the `'&.Mui-selected::before'` block from `MuiBottomNavigationAction.root`, keeping `defaultProps`, `position: 'relative'`, `fontWeight: 600`, the press rule added by plan `007`, and the `.MuiSvgIcon-root` block. Exact final block (assuming 007 landed):

```js
  MuiBottomNavigationAction: {
    defaultProps: {
      disableRipple: true,
    },
    styleOverrides: {
      root: ({ theme }) => ({
        position: 'relative',
        fontWeight: 600,
        transition: `transform ${theme.tokens.motion.duration.fast}ms ${theme.tokens.motion.easing}, color ${theme.tokens.motion.duration.fast}ms ${theme.tokens.motion.easing}`,
        '&:active:not(:disabled):not(.Mui-disabled)': {
          transform: theme.tokens.press.button,
        },
        '& .MuiSvgIcon-root': {
          position: 'relative',
          zIndex: 1,
          padding: '3px 0',
          boxSizing: 'content-box',
        },
      }),
    },
  },
```

## Repo conventions to follow

- Springs are only `tokens.motion.spring.*` (`src/common/theme/tokens.js:293-306`): `standard` = M3 Standard spatial, damping 0.9 / stiffness 700, paired with `standardDuration: 220` — exactly the token documented for "tabs, toasts, selection". Never hand-roll a spring.
- The legacy-curve-first fallback pattern is the file-level contract in `components.js:4-21` (`heroSpring`/`standardSpring`): legacy `easing` first, `linear()` spring second. In `sx` the same intent is expressed with `@supports`, because MUI `sx` array values mean breakpoints, not fallbacks.
- Token access in components is `theme.tokens.*` / `tok.*` only — no palette, no hex.
- Reduced motion is globally handled by `public/styles.css:316-329` (0.01ms reset) — the plan's extra `transition-property: opacity` only narrows *what* moves; do not add durations there.
- Selection/tonal contract: accent.soft pill + accent.text label (Law 6, `BottomMenu.jsx:17-18`); keep the pill fill `accent.soft` and the selected label weight 700.

## Steps

1. Re-read `src/common/components/BottomMenu.jsx` in full and confirm `navActionSx` still matches the Problem quote at lines 17-55 (007 does not touch this file; if it drifted, STOP).
2. Replace `navActionSx` with the pill-free version.
3. Add `Box` to the `@mui/material` import at line 3.
4. Add the `tabs` array, `selection`, and `activeIndex` derivations after `currentSelection` (line 85).
5. Replace the five hand-written `BottomNavigationAction` children with the shared pill + `tabs.map(...)` block from the Target, preserving order/visibility gates and the map `Badge`.
6. In `src/common/theme/components.js`, delete the `'&::before'` block (466-479) and `'&.Mui-selected::before'` block (486-489) from `MuiBottomNavigationAction.root`; leave the plan-007 additions intact.
7. Grep for leftovers:
   ```bash
   grep -rn "scaleX(0.55)\|Mui-selected::before" src   # expect no output
   ```

## Boundaries

- Do NOT change `currentSelection()`, `handleSelection`, `handleLogout`, routing paths, restriction checks, or the `Badge` socket dot logic.
- Do NOT change the pill's size, radius, top offset, or `accent.soft` fill — this plan changes *how it moves*, not how it looks at rest.
- Do NOT touch other `MuiBottomNavigation*` usages (there are none outside `BottomMenu.jsx`) or other components.
- Do NOT add `overflow: hidden`, refs, `ResizeObserver`, or a measurement effect — the slot math is percentage-based.
- Do NOT add dependencies.
- If the quoted code no longer matches, STOP and report the drift.

## Verification

- **Mechanical**:
  ```bash
  npm run test:smoke && npm run lint && npm run build
  grep -rn "scaleX(0.55)" src    # expect no output
  ```
  Expected: smoke passes, ESLint clean (no unused icon imports — all five are still used), build succeeds.
- **Geometry check** (local Vite, `390×844` and `1280×800`, dark + light): with each tab active, the pill's `getBoundingClientRect()` centre must equal the active action's centre (±1px), and `height` must be 28 with `top` unchanged; no horizontal overflow, no scrollbar, zero `__UNCAUGHT__`.
- **Feel check**: on a phone viewport, tap map → reports → settings → account:
  - One pill travels to the tapped slot; the old slot's pill does not fade out separately and the new one does not fade in from nothing. No blink at either location.
  - Rapid taps reverse the travel from the pill's current position — it never jumps back to zero first.
  - The label colour/weight handoff happens under the arriving pill, and the icon is never covered.
  - DevTools → Animations panel at 10%: the pill's `translateX` is one continuous ease with no overshoot beyond the slot, and `opacity` does not dip mid-travel.
  - Rendering panel → `prefers-reduced-motion: reduce`: the pill changes slot with no visible travel (instant) and no transform animation; labels/icons stay usable.
  - If `readonly` or `disableReports` reduces the tab count, the pill still lands on the active slot (percentage width recalculates from `tabs.length`).
- **Done when**: exactly one `.MuiBottomNavigationAction`-external pill exists in the DOM, no `::before` pill rule remains in either file, and switching tabs plays one 220ms travel instead of two cross-fades.
