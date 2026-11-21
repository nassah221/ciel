# 008 — Keep the hardware switch mounted and crossfade the Sync icon while busy

- **Status**: Done
- **Commit**: `870a3768`
- **Severity**: MEDIUM (#12)
- **Category**: Loading-state continuity (no unmount, no layout jump)
- **Estimated scope**: 1 file (`src/common/components/TrackerCommandPanel.jsx`), ~55 lines changed

## Problem

Both "busy" states in the Tracker Command Panel replace a control with a spinner by unmounting it. The result is a visible pop: the control disappears for the whole round-trip, the layout column changes width, and the accessible target (plus the 44px hit box) vanishes mid-interaction.

### (a) Hardware switch busy state

`src/common/components/TrackerCommandPanel.jsx:1753-1773` — current:

```jsx
                  {busyHwKey === hw.rconfKey ? (
                    <Box
                      sx={{
                        width: 46,
                        height: 26,
                        display: 'inline-flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        flexShrink: 0,
                      }}
                    >
                      <CircularProgress size={18} />
                    </Box>
                  ) : (
                    <Switch
                      checked={isOn}
                      onChange={(e) => handleToggleHardwareSwitch(hw, e.target.checked)}
                      slotProps={{ input: { 'aria-label': hw.label } }}
                      sx={SWITCH_44}
                    />
                  )}
```

`SWITCH_44` (`TrackerCommandPanel.jsx:90-106`) is what gives the 24px-tall track a WCAG-compliant 44px touch target:

```jsx
const SWITCH_44 = {
  '&.MuiSwitch-root': {
    position: 'relative',
    /* MUI clips the switch root (overflow: hidden) — unclip it so the
       transparent hit area below is not cropped. */
    overflow: 'visible',
    '&::after': {
      content: '""',
      position: 'absolute',
      top: '50%',
      left: '50%',
      width: 'max(100%, 44px)',
      height: 44,
      transform: 'translate(-50%, -50%)',
    },
  },
};
```

While `busyHwKey === hw.rconfKey`, this whole element is swapped for a `46×26` box holding an 18px spinner: the switch (and its 44px hit area) unmounts, the row's right column changes width, and when the command returns the switch pops back in already in its new state. There is no way to see which control is busy beyond the spinner appearing where the switch used to be — and the spinner is a `CircularProgress` that fades in from nothing.

### (b) Sync button busy state

`src/common/components/TrackerCommandPanel.jsx:1418-1423` — current:

```jsx
              {reading ? (
                <CircularProgress size={16} sx={{ color: tok.accent.text }} />
              ) : (
                <SyncRoundedIcon sx={{ fontSize: 16 }} />
              )}
              <span>{reading ? 'Syncing…' : 'Sync'}</span>
```

The icon and spinner hard-swap in the same `display: inline-flex` row. The 16px box is correct in both states, but the swap reflows the label (`Syncing…` is wider than `Sync`) and reads as a flicker rather than a state change.

Local easing/duration already in scope at `TrackerCommandPanel.jsx:407-410`:

```jsx
  const ease = tok.motion?.easing || 'cubic-bezier(0.22, 1, 0.36, 1)';
  const fast = tok.motion?.duration?.fast || 150;
```

Use these (`ease`, `fast`) — do not introduce new literals.

## Target

### (a) Switch stays mounted inside its 44px hit box, spinner overlays it

Replace the conditional block with one stable `Box` wrapper. The `<Switch>` is always rendered; `disabled` while busy keeps it from firing a second command; the spinner fades in on top with `pointerEvents: 'none'` so the hit box still belongs to the switch. Exact replacement for `1753-1773`:

```jsx
                  <Box
                    aria-busy={busyHwKey === hw.rconfKey || undefined}
                    sx={{
                      position: 'relative',
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      flexShrink: 0,
                      minWidth: 46,
                      minHeight: 26,
                    }}
                  >
                    <Switch
                      checked={isOn}
                      disabled={busyHwKey === hw.rconfKey}
                      onChange={(e) => handleToggleHardwareSwitch(hw, e.target.checked)}
                      slotProps={{ input: { 'aria-label': hw.label } }}
                      sx={{
                        ...SWITCH_44,
                        opacity: busyHwKey === hw.rconfKey ? 0.45 : 1,
                        transition: `opacity ${fast}ms ${ease}`,
                      }}
                    />
                    <CircularProgress
                      size={18}
                      sx={{
                        position: 'absolute',
                        top: '50%',
                        left: '50%',
                        mt: '-9px',
                        ml: '-9px',
                        color: tok.accent.text,
                        opacity: busyHwKey === hw.rconfKey ? 1 : 0,
                        pointerEvents: 'none',
                        transition: `opacity ${fast}ms ${ease}`,
                      }}
                    />
                  </Box>
```

Why this shape:

- The switch never unmounts → the 44px `::after` hit box (`SWITCH_44`) is continuous, the checked state never snaps, and the control keeps its identity for screen readers.
- `disabled` prevents a second toggle while the command is in flight (same guard the old unmount provided) and MUI dims the switch itself; the explicit `opacity: 0.45` transition makes the dim a 150ms ease instead of an instant style application.
- The spinner is `pointerEvents: 'none'` and only fades — it is decorative; `aria-busy` announces the busy state.
- `minWidth: 46, minHeight: 26` keeps the column width identical to the old busy box, so the row does not reflow when the spinner appears.

### (b) Sync icon and spinner stacked in a fixed 16×16 box

Replace `1418-1423` with:

```jsx
              <Box
                sx={{
                  width: 16,
                  height: 16,
                  display: 'inline-grid',
                  placeItems: 'center',
                  flexShrink: 0,
                }}
              >
                <SyncRoundedIcon
                  sx={{
                    gridArea: '1 / 1',
                    fontSize: 16,
                    opacity: reading ? 0 : 1,
                    transform: reading ? 'scale(0.9)' : 'scale(1)',
                    transition: `opacity ${fast}ms ${ease}, transform ${fast}ms ${ease}`,
                  }}
                />
                <CircularProgress
                  size={16}
                  sx={{
                    gridArea: '1 / 1',
                    color: tok.accent.text,
                    opacity: reading ? 1 : 0,
                    transform: reading ? 'scale(1)' : 'scale(0.9)',
                    transition: `opacity ${fast}ms ${ease}, transform ${fast}ms ${ease}`,
                  }}
                />
              </Box>
              <span>{reading ? 'Syncing…' : 'Sync'}</span>
```

The 16×16 grid cell is fixed, so neither state changes the button's leading-box width; the two elements crossfade over each other (`opacity` + `scale(0.9→1)`) in 150ms on the local `ease`. `CircularProgress` stays mounted with `opacity: 0`, so its rotation keeps running and does not restart from angle 0 on every press.

## Repo conventions to follow

- Motion values come from `theme.tokens.motion` with a local fallback exactly as the file already does (`TrackerCommandPanel.jsx:407-410`): `const ease = tok.motion?.easing || 'cubic-bezier(0.22, 1, 0.36, 1)'; const fast = tok.motion?.duration?.fast || 150;`. Do not add new curves or durations.
- Loading continuity exemplar already in this file: the `reading` button keeps its `transition: pressTransition` and `&:disabled { opacity: 0.6 }` while busy (`TrackerCommandPanel.jsx:1392-1424`) — the control persists, only its content changes. Keep those outer button props untouched.
- Busy state is cleared by `setBusyHwKey(null)` in the `handleToggleHardwareSwitch` flow, so `disabled` reverts automatically; do not add timers.
- MUI `CircularProgress` under `prefers-reduced-motion: reduce` is deliberately exempted from the freeze in `public/styles.css:343-345`, so the spinner keeps rotating; the opacity/scale transitions are reduced to 0.01ms by the global reset (`public/styles.css:316-329`) — acceptable, the state still changes.
- Keep token colors: `tok.accent.text`, never `theme.palette.*` or a hex.

## Steps

1. In the hardware-switch map (`TrackerCommandPanel.jsx:1753-1773`), delete the `{busyHwKey === hw.rconfKey ? … : …}` ternary and insert the single `Box` from Target §(a). Keep `checked={isOn}`, `onChange`, `slotProps`, and `SWITCH_44` spreading exactly as shown.
2. Confirm `busyHwKey` is not referenced elsewhere in that map (it is currently only at line 1753; the state is at line 341 and cleared after the command resolves) so the new `disabled`/`opacity`/`aria-busy` expressions use the same key comparison.
3. In the Sync button (`TrackerCommandPanel.jsx:1418-1423`), replace the ternary with the two stacked elements from Target §(b). Leave the outer `<Box component="button">` props, `HIT_44`, `tonalShell`, `pressTransition`, and the `<span>` label logic unchanged.
4. Verify `Box`, `Switch`, `CircularProgress`, `SyncRoundedIcon` are all already imported in this file (they are: `Box`/`Switch`/`CircularProgress` from `@mui/material`, `SyncRoundedIcon` at line 18) — no import edits.

## Boundaries

- Motion/state presentation only. Do NOT change `handleToggleHardwareSwitch`, `readConfig`, `busyHwKey` lifecycle, command payloads, or any SMS/TCP behaviour.
- Do NOT change the outer Sync button's press feedback, hit box, or label text (`Sync` / `Syncing…` stay verbatim).
- Do NOT change `SWITCH_44` itself or any other `sx={SWITCH_44}` call site (`TrackerCommandPanel.jsx:1208, 1462, 1651`).
- Do NOT add new dependencies or a second easing curve.
- If the quoted code does not match (drift since `870a3768`), STOP and report instead of improvising.

## Verification

- **Mechanical**:
  ```bash
  npm run test:smoke && npm run lint && npm run build
  ```
  Expected: all pass, zero ESLint warnings, `vite build` succeeds.
- **Feel check**: open a device → Tracker Command Panel, expand the hardware switches card and the Sync row.
  - Tap a hardware switch: the switch dims in place over 150ms, an 18px spinner fades in over it, and the switch never disappears or shifts; when the command returns, the spinner fades out and the switch is already in its new position. No row reflow.
  - Tap the switch twice quickly: the second tap does nothing (it is `disabled`), and no second command is sent.
  - Tap Sync: the 16px icon fades/scales out while the spinner fades/scales in at the same center; the `Sync` label changes to `Syncing…` with no icon gap and no spinner restart flicker.
  - DevTools → Animations panel set to 10%: both crossfades are monotonic opacity ramps with a single scale ease, never a two-phase snap; the spinner is already rotating before its opacity starts (no restart).
  - Rendering panel → `prefers-reduced-motion: reduce`: busy swaps become instant, the spinner still rotates, the switch stays mounted and disabled.
- **Done when**: no `<Switch>` is unmounted during a command, the hardware row's geometry is identical busy vs idle (measured `getBoundingClientRect()` on the switch wrapper), and the Sync leading box is `16×16` in both states.
