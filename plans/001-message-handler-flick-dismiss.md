# 001 — Swipe-dismissed alert cards must not teleport back to 0px before exit

- **Status**: Done
- **Commit**: `870a3768`
- **Severity**: HIGH
- **Category**: Interrupted / hand-off transitions (swipe → exit)
- **Estimated scope**: 2 files, ~35 lines (`src/common/components/MessageHandler.jsx`, `src/common/theme/tokens.js`)

## Problem

The heads-up alert cards in `MessageHandler` are draggable. When the drag crosses
the dismiss threshold, the handler **clears the inline transform before** removing
the message from the queue:

```jsx
// src/common/components/MessageHandler.jsx:211-218 — current
      if (dismissed) {
        if (swipeCardRef.current) {
          swipeCardRef.current.style.transform = '';
          swipeCardRef.current.style.transition = '';
        }
        dismiss();
        return;
      }
```

`swipeCardRef.current.style.transform = ''` reverts the card to `translateY(0px)`
in the same frame that `dismiss()` unmounts it. The browser paints one frame of
the card snapped back to the centre, then MUI's `Slide` exit starts from *its own*
`translateY` baseline. Result: a visible **flick-back**, then a second, unrelated
exit slide. Two animations where the gesture should have had one continuous
throw.

The card also carries drag offset from `onTouchMove` (`MessageHandler.jsx:196`),
so at dismiss time the element sits at e.g. `translateY(-63.4px)` — this is the
exact position the exit must continue from.

The exit direction already matches the gesture: the event card uses
`direction: 'down'` (`MessageHandler.jsx:266`), so it leaves **upward**; the
action toast uses `direction: 'up'` (`MessageHandler.jsx:384`), leaving
**downward**. `isEventCard` (`MessageHandler.jsx:159`) is the discriminator.

## Target

Replace the reset-and-dismiss with a thrown continuation of the gesture, then
dismiss once the card is off-screen:

```js
// target — child card animates out from its CURRENT drag offset
el.style.transition = `transform ${tok.motion.duration.dismiss}ms ${tok.motion.easing}, opacity ${tok.motion.duration.dismiss}ms ${tok.motion.easing}`;
el.style.transform = `translateY(${isEventCard ? -120 : 120}%)`;
el.style.opacity = '0';
// dismiss() on `transitionend` (transform), with a 180ms setTimeout fallback
```

and suppress the parent `Slide` exit (`exit: 0`) for this one dismissal so the
card is not double-animated by `Slide` after our own throw finished.

- Duration: **160ms** (`tok.motion.duration.dismiss`, new token — see Step 1).
- Curve: **`tok.motion.easing`**, i.e. `cubic-bezier(0.22, 1, 0.36, 1)`. (The
  audit noted `cubic-bezier(0.23, 1, 0.32, 1)`; the two differ by 0.02 on one
  control point — imperceptible. This repo has exactly one easing token; do not
  introduce a second curve for that difference.)
- Opacity: same 160ms/curve, `0`.
- `translateY(-120%)` for `isEventCard` (up), `translateY(120%)` otherwise (down).

## Repo conventions to follow

- **Single motion token source**: `src/common/theme/tokens.js:283-307`. Never
  inline a duration number in a component; add the value to
  `motion.duration` and read it via `theme.tokens` / `tok`.
- **One easing curve**: `motion.easing = 'cubic-bezier(0.22, 1, 0.36, 1)'`
  (`tokens.js:284`). Exits are faster than entrances — `exit: 120`, `fast: 150`,
  `swap: 200` (`tokens.js:286-288`).
- Exemplar of the "render current inline transform, then transition to a target"
  pattern in the same file already exists: the swipe-cancel branch at
  `MessageHandler.jsx:221-224` sets `style.transition` then `style.transform`
  without clearing first.

## Steps

1. **`src/common/theme/tokens.js`** — add a dismiss duration inside
   `motion.duration` (lines 285-292), after `swap`:

   ```js
   swap: 200, // content swap, modal/sheet exit
   dismiss: 160, // swipe-thrown card leaves screen faster than sheet exit
   ```

2. **`src/common/components/MessageHandler.jsx:32`** — add `useEffect` to the
   React import:

   ```js
   import { useEffect, useRef, useState } from 'react';
   ```

3. **`src/common/components/MessageHandler.jsx:162`** — add a guard ref next to
   `swipeCardRef`:

   ```js
   const swipeCardRef = useRef(null);
   const swipeExitedRef = useRef(false);
   ```

4. **`src/common/components/MessageHandler.jsx:159`** — no
   change needed; `isEventCard` is already in scope for the handlers below.

5. **`src/common/components/MessageHandler.jsx:211-218`** — replace the whole
   `if (dismissed) { ... }` block with:

   ```js
   if (dismissed) {
     const el = swipeCardRef.current;
     if (!el) {
       dismiss();
       return;
     }
     const direction = isEventCard ? -1 : 1;
     el.style.transition = `transform ${tok.motion.duration.dismiss}ms ${tok.motion.easing}, opacity ${tok.motion.duration.dismiss}ms ${tok.motion.easing}`;
     // Continue from the drag offset just written by onTouchMove — never reset to 0 first.
     el.style.transform = `translateY(${direction * 120}%)`;
     el.style.opacity = '0';
     let done = false;
     let fallback;
     let onEnd;
     const finish = () => {
       if (done) return;
       done = true;
       clearTimeout(fallback);
       el.removeEventListener('transitionend', onEnd);
       swipeExitedRef.current = true;
       dismiss();
     };
     onEnd = (event) => {
       if (event.target === el && event.propertyName === 'transform') finish();
     };
     el.addEventListener('transitionend', onEnd);
     fallback = setTimeout(finish, 180);
     return;
   }
   ```

6. **`src/common/components/MessageHandler.jsx`** — after the handlers (before
   `detailsLink`, around line 230) add a reset so a repeated identical
   `key={`${severity}:${message}`}` cannot re-mount the card still invisible /
   off-screen, and so the next message starts from a clean transform. Also
   clears the `Slide` suppression flag:

   ```js
   useEffect(() => {
     swipeExitedRef.current = false;
     const el = swipeCardRef.current;
     if (el) {
       el.style.transition = '';
       el.style.transform = '';
       el.style.opacity = '';
     }
   }, [activeMessage]);
   ```

7. **`src/common/components/MessageHandler.jsx:265-269`** (event-card
   `slotProps.transition`) — suppress the `Slide` exit only when our throw already
   took the card off-screen:

   ```jsx
   transition: {
     direction: 'down',
     timeout: { enter: 220, exit: swipeExitedRef.current ? 0 : 140 },
     easing: tok.motion.easing,
   },
   ```

8. **`src/common/components/MessageHandler.jsx:383-387`** (action-toast
   `slotProps.transition`) — the same change, `direction: 'up'`:

   ```jsx
   transition: {
     direction: 'up',
     timeout: { enter: 220, exit: swipeExitedRef.current ? 0 : 140 },
     easing: tok.motion.easing,
   },
   ```

## Boundaries

- Do NOT touch the `Dialog` block in this file, the `CloseAction` component, or
  the non-swipe `handleClose` path.
- Do NOT change markup or add wrapper elements; inline styles on the existing
  `Box` only.
- Do NOT add dependencies or a second easing curve.
- Do NOT "fix" this by setting `exit: 0` unconditionally — pointer/tap dismissals
  and auto-hide must keep the 140ms `Slide` exit.
- If `dismissed`/`onTouchEnd` is not at `MessageHandler.jsx:198-223` at the target
  commit, STOP and report drift instead of improvising.

## Verification

- **Mechanical**: `npm run test:smoke && npm run lint && npm run build` — all
  clean, no new lint warnings in the two touched files.
- **Feel check** — open the app, trigger a heads-up alert (or a long error toast),
  then:
  - Swipe the event card **up** past 28px (or flick faster than 0.11 px/ms):
    the card must keep travelling **upward** from where the finger released it.
    There must be **no** frame where it snaps back to centre.
  - Swipe the action toast **down**: same continuity, downward.
  - Record with DevTools → Rendering → "Paint flashing" (or screen-record at
    240fps). Step through the dismissal frame-by-frame: exactly one motion, from
    the release offset to off-screen, ~160ms, no second slide.
  - In DevTools Animations panel set playback to **10%**: the card's throw must
    read as a single 160ms ease-out with the opacity fade locked to it.
  - Tap the card's close button and let a short toast auto-hide: these must still
    use the normal 140ms `Slide` exit (regression check for the `exit: 0` guard).
  - Fire the same alert text twice in a row: the second card must be fully
    visible (proves the `activeMessage` reset).
  - Rendering panel → emulate `prefers-reduced-motion: reduce`: the card must
    disappear without travelling (universal 0.01ms reset still wins), and must
    still be dismissible.
- **Done when**: swipe dismissal shows no flick-back frame, no double animation,
  and a repeated identical message renders a visible card.
