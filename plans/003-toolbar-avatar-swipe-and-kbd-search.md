# 003 — Avatar swipe `touchcancel` must not switch vehicles, and `⌘K` search must open instantly

- **Status**: Done
- **Commit**: `870a3768`
- **Severity**: HIGH
- **Category**: Interrupted transitions / repeated-interaction latency
- **Estimated scope**: 1 file, ~30 lines (`src/main/MainToolbar.jsx`)

## Problem A (#3) — `touchcancel` commits a vehicle switch

The selected-vehicle avatar is a swipe-to-cycle control. `onTouchCancel` currently
routes straight into the **commit** path:

```jsx
// src/main/MainToolbar.jsx:534-546 — current
              onTouchCancel={(e) => {
                const st = avatarSwipeRef.current;
                if (!st.active) return;
                const touch = Array.from(e.changedTouches || []).find(
                  (item) => item.identifier === st.touchId,
                );
                if (touch || (e.touches?.length ?? 0) === 0) {
                  finishAvatarSwipe(touch?.clientY);
                }
              }}
```

`finishAvatarSwipe` is the commit path: with ≥2 devices and a past-threshold pull
it dispatches `devicesActions.selectId(nextDevice.id)`, fades the avatar to
`opacity: 0`, waits 85ms, slides the new vehicle in
(`MainToolbar.jsx:341-386`). A `touchcancel` means the gesture was **interrupted**
(scroll takeover, notification shade, call) — committing a vehicle switch there
is a surprise action from a cancelled gesture.

Second defect in the same path: `beginAvatarSwipe` never restores
`style.opacity`:

```js
// src/main/MainToolbar.jsx:273-285 — current
  const beginAvatarSwipe = (clientY, touchId = null) => {
    clearAvatarTimers();
    if (avatarInnerRef.current) {
      avatarInnerRef.current.style.willChange = 'transform, opacity';
    }
    avatarSwipeRef.current = {
      active: true,
      swiping: false,
      touchId,
      startY: clientY,
      lastY: clientY,
      startTime: performance.now(),
    };
  };
```

`clearAvatarTimers()` (defined at `MainToolbar.jsx:226-229`) already kills the
pending 85ms slot-reel timer, so the switch never lands — but the avatar is left
with `opacity: 0` and `willChange` set. Re-grabbing the avatar during that window
keeps it **invisible** for the whole gesture, and because `updateAvatarSwipe`
only writes `transform`, it never comes back until a full slot-reel cycle.

## Target A

- `touchcancel` = spring back, never commit. Use the existing
  `avatarSpringBack(tok)` helper (`MainToolbar.jsx:45-48`) — no new curve.
- `beginAvatarSwipe` resets opacity and transform before the gesture starts, so
  an interrupted slot-reel can be re-grabbed.

```js
// target — new cancel handler
const cancelAvatarSwipe = () => {
  const st = avatarSwipeRef.current;
  if (!st.active) return;
  st.active = false;
  st.swiping = false;
  st.touchId = null;
  clearAvatarTimers();
  const el = avatarInnerRef.current;
  if (!el) return;
  avatarSuppressClickUntilRef.current = performance.now() + 260;
  el.style.opacity = '1';
  el.style.transition = avatarSpringBack(tok);
  el.style.transform = 'translateY(0px) scale(1)';
  const t = setTimeout(() => {
    if (avatarInnerRef.current) avatarInnerRef.current.style.willChange = 'auto';
  }, tok.motion.spring.expressiveFastDuration);
  avatarTimersRef.current.push(t);
};
```

## Problem B (#4) — keyboard shortcut pays the full `Grow` entrance

`/` and `⌘K`/`Ctrl+K` focus the search field (`MainToolbar.jsx:405-426`), which
opens the search `<Popover>` via `InputBase.onFocus` → `setDevicesAnchorEl`
(`MainToolbar.jsx:465`). That Popover has **no** `transitionDuration`, so it
inherits MUI's default `Grow`: `enteringScreen` 225ms (or theme default) plus
`leavingScreen` 195ms:

```jsx
// src/main/MainToolbar.jsx:583-593 — current
      <Popover
        open={!!devicesAnchorEl && !devicesOpen}
        anchorEl={devicesAnchorEl}
        onClose={() => setDevicesAnchorEl(null)}
        anchorOrigin={{
          vertical: 'bottom',
          horizontal: 'left',
        }}
        marginThreshold={0}
        slotProps={{
          paper: {
            ref: devicesPaperRef,
```

For a shortcut designed to be hit 100+ times a day, the dropdown must be **there**
when the caret lands. The pointer/touch open should keep its expressive entrance
(`fast: 150` / `exit: 120`, matching `tok.motion.duration.fast` / `.exit`).

## Target B

Track *why* the field got focus in a ref, and zero the popover transition only for
keyboard opens:

```js
// target
const keyboardSearchRef = useRef(false);
// in the window keydown handler, right before focus():
keyboardSearchRef.current = true;
searchInputRef.current?.focus();
// InputBase pointer/typing paths clear it
onPointerDown={() => { keyboardSearchRef.current = false; }}
onBlur={(e) => {
  keyboardSearchRef.current = false;
  ...
}}
```

```jsx
// target
<Popover
  transitionDuration={
    keyboardSearchRef.current
      ? 0
      : { enter: tok.motion.duration.fast, exit: tok.motion.duration.exit }
  }
  ...
```

`transitionDuration={0}` → enter **0ms** and exit **0ms** (MUI applies the scalar
to both directions). The ref is set before `.focus()` in the same synchronous
handler, so the render triggered by `setDevicesAnchorEl` reads `true`.

## Repo conventions to follow

- **All motion values from tokens** — `src/common/theme/tokens.js:283-307`.
  `avatarSpringBack` (`MainToolbar.jsx:45-48`) is the one sanctioned
  hand-off spring: `spring.expressiveFast` + `expressiveFastDuration` (348ms),
  falling back to `duration.modal` (240ms) + `motion.easing` when
  `linear()` CSS transitions are unsupported.
- **Cancel is always a spring-back, never a commit** — the same file already does
  this for short pulls at `MainToolbar.jsx:324-339` (exit 120ms to a 8-12px peak,
  then `avatarSpringBack` to `translateY(0px) scale(1)`).
- **Timer bookkeeping via `avatarTimersRef`** — every `setTimeout` in this path is
  pushed to `avatarTimersRef` and cleared by `clearAvatarTimers`
  (`MainToolbar.jsx:226-229`); unmount cleanup at `MainToolbar.jsx:231-236`.
- **Popover durations**: `src/common/theme/components.js:382-400` sets
  `MuiMenu` `transitionDuration: { enter: 150, exit: 120 }` — mirror those
  numbers, do not invent new ones.
- **Reduced motion** is handled globally in `public/styles.css:316-354`; this
  plan must not add its own media query.

## Steps

1. **`src/main/MainToolbar.jsx:209`** — next to `searchInputRef`, add:

   ```js
   const keyboardSearchRef = useRef(false);
   ```

2. **`src/main/MainToolbar.jsx:420-425`** — inside the window `keydown` handler,
   set the flag before focusing:

   ```js
   event.preventDefault();
   keyboardSearchRef.current = true;
   searchInputRef.current?.focus();
   ```

3. **`src/main/MainToolbar.jsx:273-276`** — in `beginAvatarSwipe`, reset the
   leftover slot-reel state *before* setting `willChange` (keep the existing
   `clearAvatarTimers()` line, which already kills the pending 85ms switch):

   ```js
   const beginAvatarSwipe = (clientY, touchId = null) => {
     clearAvatarTimers();
     if (avatarInnerRef.current) {
       avatarInnerRef.current.style.transition = 'none';
       avatarInnerRef.current.style.opacity = '1';
       avatarInnerRef.current.style.transform = 'translateY(0px) scale(1)';
       avatarInnerRef.current.style.willChange = 'transform, opacity';
     }
   ```

   (Rest of the function unchanged.)

4. **`src/main/MainToolbar.jsx:305`** — above `finishAvatarSwipe`, add
   `cancelAvatarSwipe` exactly as in **Target A** (`clearAvatarTimers()` is called
   so a stale slot-reel enter timer cannot fire mid spring-back).

5. **`src/main/MainToolbar.jsx:534-546`** — replace the `onTouchCancel` body:

   ```jsx
              onTouchCancel={() => cancelAvatarSwipe()}
   ```

6. **`src/main/MainToolbar.jsx:460-470`** — on `InputBase`, clear the keyboard
   flag on any pointer interaction and on blur, so a later pointer open keeps the
   150ms entrance:

   ```jsx
         <InputBase
           className={classes.searchInput}
           inputRef={searchInputRef}
           placeholder={t('sharedSearchDevices')}
           value={keyword}
           onChange={(e) => setKeyword(e.target.value)}
           onPointerDown={() => {
             keyboardSearchRef.current = false;
           }}
           onFocus={() => setDevicesAnchorEl(toolbarRef.current)}
           onBlur={(e) => {
             keyboardSearchRef.current = false;
             if (!devicesPaperRef.current?.contains(e.relatedTarget)) {
               setDevicesAnchorEl(null);
             }
           }}
         />
   ```

   Note: `onPointerDown` fires **before** `onFocus`, so a pointer-into-field open
   renders with the flag already `false`.

7. **`src/main/MainToolbar.jsx:587`** — add `transitionDuration` to the search
   `Popover` (`<Popover open={!!devicesAnchorEl && !devicesOpen} …>`), directly
   after the `onClose` prop:

   ```jsx
         transitionDuration={
           keyboardSearchRef.current
             ? 0
             : { enter: tok.motion.duration.fast, exit: tok.motion.duration.exit }
         }
   ```

   Leave the second `Popover` (`filterAnchorEl`, `MainToolbar.jsx:622`) alone.

## Boundaries

- Do NOT change `finishAvatarSwipe`'s threshold math, the 85ms slot-reel, the
  `map.easeTo` calls, or `handleAvatarMouseDown` — mouse-up is a real release and
  must keep committing.
- Do NOT remove `avatarSuppressClickUntilRef` bookkeeping.
- Do NOT add a second spring/curve or any dependency; reuse `avatarSpringBack`.
- Do NOT touch `public/styles.css` (reduced-motion is already global) or the
  filter Popover.
- If `onTouchCancel` / `beginAvatarSwipe` / the search `Popover` are not where this
  plan says at the target commit, STOP and report drift.

## Verification

- **Mechanical**: `npm run test:smoke && npm run lint && npm run build` — clean,
  no new warnings.
- **Feel check** — with ≥2 vehicles selected, on a touch viewport (or DevTools
  device emulation):
  - Drag the avatar a long way, then fire `touchcancel` (DevTools → Sensors →
    start a synthetic gesture, or background the tab mid-drag): the avatar must
    spring back to rest and the **vehicle must not change**.
  - Mid slot-reel (the 85ms window right after a successful swipe), grab the
    avatar again: it must be **visible immediately** at full opacity and follow
    the finger — never a ghost drag.
  - A normal release past the threshold still switches vehicles; a short pull
    still does the elastic nudge-return.
  - Press `/` and `⌘K`/`Ctrl+K`: the dropdown must be fully painted in the same
    frame as the caret (no 225ms Grow). Click into the field with the pointer:
    the dropdown must still grow in over ~150ms. Esc/close must exit in ~120ms
    for pointer opens, instantly for keyboard opens.
  - DevTools Animations panel at **10% playback**: keyboard open = zero frames of
    Grow; pointer open = one 150ms scale+fade.
  - Rendering panel → `prefers-reduced-motion: reduce`: avatar spring-back and
    popover entrance both become instant, and the avatar still returns to
    `opacity: 1` (inline styles must not leave it transparent).
- **Done when**: an interrupted avatar gesture never switches vehicles, a
  re-grab during the slot-reel is visible, and the keyboard-opened search
  dropdown appears with no transition while pointer opens keep theirs.
