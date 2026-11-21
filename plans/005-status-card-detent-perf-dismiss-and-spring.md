# 005 — Batch detent layout writes, fix dismiss friction, wire the hero spring

- **Status**: Done
- **Commit**: `870a3768`
- **Severity**: MEDIUM (#6, #7, O1)
- **Category**: Forced layout / gesture thresholds / spring motion
- **Estimated scope**: 1 file, ~70 lines (`src/common/components/StatusCard.jsx`)

Three findings share one file and one motion system, so they ride in one plan. Apply
A → B → C in order; each is independently verifiable.

---

## Problem A (#7) — three synchronous forced layouts per detent snap

`applyDetentStyles` (`src/common/components/StatusCard.jsx:765-847`) measures, then
runs three separate read → write → read-back → write sequences, one per box:

`src/common/components/StatusCard.jsx:780-798` (address):

```js
      if (addressWrapRef.current) {
        const curAddrH = addressWrapRef.current.offsetHeight;
        const targetAddrH = nextCollapsed ? 0 : addressFullH;
        if (animate && curAddrH !== targetAddrH) {
          needsSettle = true;
          addressWrapRef.current.style.willChange = 'height, opacity';
          addressWrapRef.current.style.transition = 'none';
          addressWrapRef.current.style.height = `${curAddrH}px`;

          addressWrapRef.current.offsetHeight;
          addressWrapRef.current.style.transition = `height ${detentEase}, opacity ${nextCollapsed ? fast : base}ms ${ease}`;
          addressWrapRef.current.style.height = `${targetAddrH}px`;
          addressWrapRef.current.style.opacity = nextCollapsed ? '0' : '1';
        } else if (!animate) {
          addressWrapRef.current.style.transition = 'none';
          addressWrapRef.current.style.height = nextCollapsed ? '0px' : 'auto';
          addressWrapRef.current.style.opacity = nextCollapsed ? '0' : '1';
          addressWrapRef.current.style.willChange = 'auto';
        }
      }
```

`src/common/components/StatusCard.jsx:801-817` (extra) and `:819-846` (body) each
repeat the identical pattern:

```js
          extraWrapRef.current.style.height = `${curExtraH}px`;

          extraWrapRef.current.offsetHeight;
          extraWrapRef.current.style.transition = `height ${detentEase}, opacity ${fast}ms ${ease}`;
```

```js
          bodyWrapRef.current.style.height = `${currentH}px`;

          bodyWrapRef.current.offsetHeight;
          bodyWrapRef.current.style.transition = `height ${detentEase}`;
          bodyWrapRef.current.style.height = `${targetBodyH}px`;
```

Each bare `offsetHeight` statement is a synchronous layout flush, so one finger
release that changes all three heights costs **3 full-document reflows on the
gesture-release frame** — exactly the frame that must commit the snap. On a
mid-range Android in Safari/Tern this is measurable as a 1-frame hitch between
finger lift and the detent animation starting. `measureSheetHeights`
(`:754-763`) already did one layout flush before this, so the total is 4.

## Problem B (#6) — peek-to-dismiss is the hardest threshold in the family

`src/common/components/StatusCard.jsx:1294` — dismissal (collapsed sheet → gone):

```js
        if (dy > 42 || vy > 0.38) {
          triggerAnimatedDismiss();
          return;
        }
```

Every sibling detent decision uses roughly one third of that velocity:

- `:1285` full-expand ↔ half: `dy > 16 || vy > 0.12`
- `:1300` half → peek: `dy > 18 || vy > 0.15`
- `:1298` peek → half: `dy < -14 || vy < -0.12`

`vy > 0.38` means an ordinary 300ms flick (~0.25 px/ms) does not dismiss; users
learn the sheet is "sticky" and instead hunt for the close affordance. The
`42px` distance is likewise 2.3x the `18px` that already collapses half → peek.

## Problem C (O1) — the hero detent spring is defined but never used here

`tokens.motion.spring.expressive` is the M3 Expressive spatial spring
(`src/common/theme/tokens.js:295-298`):

```js
        // ponytail: M3 Expressive default spatial — damping 0.8, stiffness 380.
        expressive:
          'linear(0.000, 0.035, 0.121, ... 1.003, 1.000)',
        expressiveDuration: 412,
```

It is already wired to hero surfaces via `heroSpring` in
`src/common/theme/components.js:14-17`. `StatusCard` — the hero surface of the app —
uses only `220ms cubic-bezier` (`base`, `src/common/components/StatusCard.jsx:673`)
for the sheet transform (`:1909-1910`, `:1307-1310`). The spring's overshoot is what
sells the detent snapping into place; the linear curve arrives dead-flat.

---

## Target

### Target A — one read batch, one flush, one write batch

Replace `src/common/components/StatusCard.jsx:769-847` (from the
`const { coreFullH ... }` line through the end of the `bodyWrapRef` block) with a
strict four-phase body. Reads first, then `transition: none` + start-height writes,
then **one** forced reflow, then target-height writes. Same final styles, same
`needsSettle` semantics, same `!animate` behaviour.

```js
      const { coreFullH, extraFullH, addressFullH } = measureSheetHeights();
      const targetExtraH = !nextCollapsed && nextExpandedFull && hasExtraMetrics ? extraFullH : 0;
      const detentEase = `${base}ms ${ease}`;
      let needsSettle = false;

      if (!animate && sheetWrapRef.current) {
        sheetWrapRef.current.style.transition = '';
        sheetWrapRef.current.style.transform = '';
        sheetWrapRef.current.style.willChange = 'auto';
      }

      // --- Phase 1: reads only. One layout flush, batched before any write. ---
      const targetAddrH = nextCollapsed ? 0 : addressFullH;
      const curAddrH = addressWrapRef.current?.offsetHeight ?? 0;
      const curExtraH = extraWrapRef.current?.offsetHeight ?? 0;
      const currentH = bodyWrapRef.current?.offsetHeight ?? 0;
      const isBodyHeightChanging =
        nextCollapsed || currentH < coreFullH - 2 || (!hasExtraMetrics && currentH > coreFullH + 2);
      const targetBodyH = nextCollapsed ? 0 : coreFullH + targetExtraH;

      const animateAddr = animate && !!addressWrapRef.current && curAddrH !== targetAddrH;
      const animateExtra = animate && !!extraWrapRef.current && curExtraH !== targetExtraH;
      const animateBody = animate && !!bodyWrapRef.current && isBodyHeightChanging;
      needsSettle = animateAddr || animateExtra || animateBody;

      // --- Phase 2: pin start heights, all writes, no reads. ---
      if (animateAddr) {
        addressWrapRef.current.style.willChange = 'height, opacity';
        addressWrapRef.current.style.transition = 'none';
        addressWrapRef.current.style.height = `${curAddrH}px`;
      } else if (addressWrapRef.current && !animate) {
        addressWrapRef.current.style.transition = 'none';
        addressWrapRef.current.style.height = nextCollapsed ? '0px' : 'auto';
        addressWrapRef.current.style.opacity = nextCollapsed ? '0' : '1';
        addressWrapRef.current.style.willChange = 'auto';
      }

      if (extraWrapRef.current) {
        if (animateExtra) {
          extraWrapRef.current.style.willChange = 'height, opacity';
          extraWrapRef.current.style.transition = 'none';
          extraWrapRef.current.style.height = `${curExtraH}px`;
        } else if (!animate) {
          extraWrapRef.current.style.transition = 'none';
          extraWrapRef.current.style.willChange = 'auto';
        }
      }

      if (bodyWrapRef.current) {
        if (!isBodyHeightChanging) {
          // Between Half Expand and Full Expand: keep bodyWrap height: auto so the bottom
          // button row stays 100% locked to the bottom of the card without ever jumping!
          bodyWrapRef.current.style.transition = 'none';
          bodyWrapRef.current.style.height = 'auto';
          bodyWrapRef.current.style.willChange = 'auto';
        } else if (animateBody) {
          bodyWrapRef.current.style.willChange = 'height';
          bodyWrapRef.current.style.transition = 'none';
          bodyWrapRef.current.style.height = `${currentH}px`;
        } else if (!animate) {
          bodyWrapRef.current.style.transition = 'none';
          bodyWrapRef.current.style.height = nextCollapsed ? '0px' : 'auto';
          bodyWrapRef.current.style.willChange = 'auto';
        }
      }

      // --- Phase 3: a single forced reflow commits every pinned start height. ---
      if (needsSettle) {
        void sheetWrapRef.current?.offsetHeight;
      }

      // --- Phase 4: target heights + transitions, still no reads. ---
      if (animateAddr) {
        addressWrapRef.current.style.transition = `height ${detentEase}, opacity ${nextCollapsed ? fast : base}ms ${ease}`;
        addressWrapRef.current.style.height = `${targetAddrH}px`;
        addressWrapRef.current.style.opacity = nextCollapsed ? '0' : '1';
      }

      if (extraWrapRef.current) {
        if (animateExtra) {
          extraWrapRef.current.style.transition = `height ${detentEase}, opacity ${fast}ms ${ease}`;
        }
        extraWrapRef.current.style.height = `${targetExtraH}px`;
        extraWrapRef.current.style.opacity = targetExtraH > 0 ? '1' : '0';
      }

      if (animateBody) {
        bodyWrapRef.current.style.transition = `height ${detentEase}`;
        bodyWrapRef.current.style.height = `${targetBodyH}px`;
      }
```

Notes the executor must respect:

- `bodyWrapRef` wraps `extraWrapRef` in the DOM (`:2329-2334` holds
  `bodyInnerRef`, `:2623-2625` holds `extraWrapRef`), so `currentH` **must** be read
  in phase 1, before any height write — phase 4 writes `extraWrap` height after
  `bodyWrap`'s start height has been pinned, which is why the pin happens first.
- The `void sheetWrapRef.current?.offsetHeight` flush is the only forced layout.
  If `sheetWrapRef` is somehow `null`, fall back to `void bodyWrapRef.current?.offsetHeight`.
- Do not add `willChange` beyond what is written above — the settle timer at
  `:849-875` resets them to `auto`.

### Target B — dismiss threshold `dy > 32 || vy > 0.2`

`src/common/components/StatusCard.jsx:1294` becomes:

```js
        if (dy > 32 || vy > 0.2) {
```

That is 76% of the `42px` distance and 53% of the `0.38` velocity, so peek-to-dismiss
stays the *least* sensitive gesture in the family (`32 > 18`, `0.2 > 0.15`) — dismissal
is irreversible (the sheet leaves the DOM) and keeps its intent friction — while a
deliberate downward flick now actually dismisses.

### Target C — progressive-enhancement hero spring

Add a `linear()` capability probe + a sheet-spring helper next to the motion
constants at `src/common/components/StatusCard.jsx:671-673`:

```js
  const ease = tok.motion.easing;
  const fast = tok.motion.duration.fast;
  const base = tok.motion.duration.base;
  const supportsLinearEasing =
    typeof CSS !== 'undefined' && typeof CSS.supports === 'function'
      ? CSS.supports('transition-timing-function', 'linear(0, 1)')
      : false;
  // Hero detent spring for imperative DOM writes (single declaration, so probe it):
  // legacy curve when `linear()` is unsupported, M3 Expressive spring otherwise.
  const sheetSpring = supportsLinearEasing
    ? `transform ${tok.motion.spring.expressiveDuration}ms ${tok.motion.spring.expressive}`
    : `transform ${base}ms ${ease}`;
  // Same two declarations for `sx`, which supports CSS-style fallback arrays:
  // the legacy curve is first and is dropped only if the parser rejects `linear()`.
  const sheetSpringFallback = [
    `transform ${base}ms ${ease}`,
    `transform ${tok.motion.spring.expressiveDuration}ms ${tok.motion.spring.expressive}`,
  ];
```

Then:

1. **Sheet entrance / snap-back** — `src/common/components/StatusCard.jsx:1909-1910`:

```js
              transform: `translateY(${sheetTranslateY})`,
              transition: closing
                ? `transform ${fast}ms ${ease}`
                : sheetSpringFallback,
```

2. **Drag-release snap-back to `translateY(0px)`** — `:1307-1310`:

```js
    if (sheetWrapRef.current && sheetWrapRef.current.style.transform) {
      sheetWrapRef.current.style.transition = sheetSpring;
      sheetWrapRef.current.style.transform = 'translateY(0px)';
    }
```

3. **Dismiss stays fast/ease-out** — `:1090-1100` (`triggerAnimatedDismiss`) keeps
   `transform ${fast}ms ${ease}`; do not change it. Dismiss is an exit, not a detent.

Height detents (`detentEase`, `${base}ms ${ease}`) stay on the legacy curve: `height`
is not composited, and a 412ms overshooting `height` would fight the rubric of the
card's bottom-anchored button row. Only **transform** gets the spring.

## Repo conventions to follow

- Single motion token source: `src/common/theme/tokens.js` (`motion.easing`,
  `motion.duration.*`, `motion.spring.expressive`). Never hand-roll a spring —
  `src/common/theme/tokens.js:288-291` says so explicitly.
- The progressive-enhancement pattern (legacy declaration first, `linear()` second;
  or a `CSS.supports` probe) is the house style:
  - `src/common/theme/components.js:9-17` (`heroSpring`, legacy first then spring),
  - `src/main/MainToolbar.jsx:40-50` (`supportsLinearEasing` boolean + fallback).
- Component-local motion constants are read once at the top of the component, e.g.
  `src/common/components/StatusCard.jsx:671-673`.
- Inline `style.transition` on refs is the established imperative-drag idiom
  (`:1186-1250`); keep the same property-string shape.

## Steps

1. Rewrite `applyDetentStyles` body per **Target A** (`src/common/components/StatusCard.jsx:765-847`).
   Change nothing above line 769 or from line 849 down.
2. Change the dismiss threshold at `:1294` per **Target B**.
3. Add `supportsLinearEasing` + `sheetSpring` after `:673` per **Target C**.
4. Update the sheet `sx` transition at `:1909-1910` per Target C step 1.
5. Update the drag-release snap-back transition at `:1308` per Target C step 2.
6. Leave `triggerAnimatedDismiss` (`:1090-1100`) and all `detentEase` height
   transitions untouched.

## Boundaries

- Do NOT touch drag scrubbing (`:1180-1250`), rubber-band math, or the settle timer
  (`:849-875`) other than what Target A states.
- Do NOT change `measureSheetHeights` (`:754-763`), detent geometry
  (`coreFullH`/`extraFullH`/`addressFullH`), or any `useState`/`useEffect`
  dependencies.
- Do NOT change markup, class names, or `willChange` strings not listed.
- Do NOT apply springs to `height`, `opacity`, or any non-composited property.
- Do NOT add dependencies; do NOT introduce a JS spring library.
- If any quoted block no longer matches the source (drift since `870a3768`), STOP and
  report instead of improvising.

## Verification

- **Mechanical**: `npm run test:smoke && npm run lint && npm run build` → all exit 0.
- **Perf check (A)**: DevTools Performance, "Screenshots" on, drag the sheet from
  Half Expand to Peek and release. Record. There must be exactly **one** purple
  "Layout" bar in the release frame's task, not three. `Performance` → Bottom-Up,
  filter `Layout`: total `Layout` calls per detent drop from ~4 to 2 (measure +
  the single forced flush).
- **Feel check (B)** — mandatory on a real device (not DevTools emulation):
  - A short 60px downward flick on the peek bar dismisses the sheet.
  - **Repeat a fast downward flick 5x in a row** from the peek bar and confirm no
    *accidental* dismissal occurs from a scroll attempt inside the body area whose
    `dy` lands between 18 and 32 — i.e. half→peek still needs its own gesture.
  - Dragging the card down 25px and releasing must NOT dismiss (returns to peek).
  - Tap/drag on a button, chip, or input inside the card must never dismiss.
  - Grabbing the map or the FAB must never dismiss.
- **Feel check (C)**:
  - At 10% playback (Animations panel), the sheet entrance overshoots ~1.5% past
    `translateY(0)` and settles — not a dead-flat stop.
  - Drag the peek bar up off-detent and release: it springs back to `0px` with
    overshoot.
  - In DevTools → Rendering → emulate a browser without `linear()` support (or
    temporarily force `CSS.supports` to return `false`) and confirm the sheet still
    moves on the `220ms` legacy curve — no `transition: none`, no stuck sheet.
- **Reduced motion**: Rendering panel → `prefers-reduced-motion: reduce` →
  `public/styles.css:316-330` collapses both curves; snapping between detents must be
  instant with no lingering `will-change` (check `style` attr after 240ms), and the
  sheet must still dismiss (it relies on `transitionend`-free `setTimeout(fast)`).
- **Done when**: one layout flush per detent, a 60px flick dismisses, a 25px drag does
  not, and the entrance/snap-back visibly overshoot at 10% playback.
