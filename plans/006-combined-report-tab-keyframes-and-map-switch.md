# 006 — Stop tab keyframes replaying; make card-map switch a handoff, not a hollow box

- **Status**: Done
- **Commit**: `870a3768`
- **Severity**: MEDIUM (#9, #10)
- **Category**: Repeated entrance motion / unmount-during-collapse / rAF budget
- **Estimated scope**: 1 file, ~35 lines (`src/reports/CombinedReportPage.jsx`)

Two independent findings in the same file. Apply A then B; each is independently
verifiable.

---

## Problem A (#9) — `sectionReveal` / `barGrowUp` replay from zero on every tab flip

All four tab bodies carry the same inline animation, and every tab body unmounts when
`activeTab` changes (`{!loading && activeTab === 'trips' && (...)}`), so each flip
re-triggers the keyframe from its `from` state:

`src/reports/CombinedReportPage.jsx:1823-1829` (Trips):

```jsx
          {!loading && activeTab === 'trips' && (
            <Box
              className="card-stack"
              sx={{
                animation: 'sectionReveal 220ms cubic-bezier(0.22, 1, 0.36, 1) both',
              }}
            >
```

Identical blocks at `:2072-2078` (Daily), `:2403-2409` (Stops), `:2505-2511`
(Events). The Daily chart bars additionally replay and re-stagger:

`src/reports/CombinedReportPage.jsx:2172-2185`:

```jsx
                              sx={{
                                width: '100%',
                                maxWidth: 28,
                                height: `${pct}%`,
                                borderRadius: '6px',
                                // One accent per chart: ordinary days stay quiet
                                // neutral, only today carries the accent.
                                backgroundColor: isToday ? tok.accent.fill : tok.neutral.fill,
                                transformOrigin: 'bottom',
                                animation: 'barGrowUp 240ms cubic-bezier(0.22, 1, 0.36, 1) both',
                                animationDelay: `${Math.min(i, 8) * 25}ms`,
                              }}
```

Keyframes are in `public/styles.css:449-469`:

```css
@keyframes sectionReveal {
  from {
    opacity: 0;
    transform: translateY(6px) scale(0.992);
  }
  to {
    opacity: 1;
    transform: translateY(0) scale(1);
  }
}

@keyframes barGrowUp {
  from {
    transform: scaleY(0.08);
    opacity: 0.35;
  }
  to {
    transform: scaleY(1);
    opacity: 1;
  }
}
```

Effect: `Trips → Daily → Trips` costs ~880ms of re-staggered bars and three 220ms
fade-slides on data the user has already looked at. What is meant as a first-paint
"content arrived" cue reads as the page being rebuilt on every tab press, and the
jerking `translateY(6px)` on a 6-card stack is the loudest motion on the page. On the
Daily tab it is worse: the bar re-stagger delays the *height* change the user is
actually comparing (25ms × 8 = 175ms before the last bar even starts).

## Problem B (#10) — card-to-card map switch collapses a box whose canvas is already gone

There is exactly **one** MapLibre canvas instance in this view, guarded by
`renderedMapKey`:

`src/reports/CombinedReportPage.jsx:251-253`:

```js
  // Inline card map sub-container state (openMapKey controls 0fr<->1fr; renderedMapKey stays alive during 280ms close)
  const [openMapKey, setOpenMapKey] = useState(null);
  const [renderedMapKey, setRenderedMapKey] = useState(null);
```

`src/reports/CombinedReportPage.jsx:259-275`:

```js
  const toggleCardMap = (cardKey, { trip = null, pin = null }) => {
    clearTimeout(closeMapTimerRef.current);
    if (openMapKey === cardKey) {
      setOpenMapKey(null);
      closeMapTimerRef.current = setTimeout(() => {
        setRenderedMapKey(null);
        ...
      }, 280);
    } else {
      setSelectedTrip(trip);
      setSelectedPin(pin);
      setRenderedMapKey(cardKey);
      setOpenMapKey(cardKey);
    }
  };
```

Tapping card B while card A's map is open takes the `else` branch: `renderedMapKey`
jumps `A → B`, so card A's `<MapView>` unmounts **immediately**, while card A's
subcontainer still has `grid-template-rows 0fr` animating over **200ms**
(`src/reports/CombinedReportPage.jsx:1105-1108`):

```js
          transition: isOpen
            ? 'grid-template-rows 280ms cubic-bezier(0.22, 1, 0.36, 1), opacity 210ms cubic-bezier(0.22, 1, 0.36, 1)'
            : 'grid-template-rows 200ms cubic-bezier(0.22, 1, 0.36, 1), opacity 150ms cubic-bezier(0.22, 1, 0.36, 1)',
```

with `gridTemplateRows: isOpen ? '1fr' : '0fr'` (`:1103`). The result is a 200ms
**hollow collapsing box** (border-radius 12px, `clamp(230px, 34vh, 285px)` tall at
`:1117-1120`) sliding shut where the map used to be, while card B's box opens over
280ms. Nothing is rendered inside it — just a rounded empty panel collapsing.

Second half of the same finding — the resize loop is hard-coded to 310ms regardless
of direction:

`src/reports/CombinedReportPage.jsx:304-317`:

```js
  // Continuously resize MapLibre canvas during the 280ms expand/collapse transition
  useEffect(() => {
    if (!renderedMapKey) return undefined;
    let rafId;
    const start = performance.now();
    const tick = (now) => {
      map.resize();
      if (now - start < 310) {
        rafId = requestAnimationFrame(tick);
      }
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [openMapKey, renderedMapKey]);
```

Closing takes 200ms, opening 280ms; 310 is the padded open budget applied to both, so
~110ms of `map.resize()` calls run against a fully settled 0-height container on every
close. `map.resize()` is not free.

---

## Target

### Target A — play keyframes once per dataset

Insert immediately after the existing `loading` state
(`src/reports/CombinedReportPage.jsx:241`), or anywhere above `tabIndex` (line 1091):

```js
  // Keyframe gate: the tab bodies unmount on every flip, which replayed
  // `sectionReveal` / `barGrowUp` from zero. Play them once per dataset instead.
  const revealedDatasetsRef = useRef(new Set());
  const datasetKey = `${activeTab}|${period}|${stepOffset}|${customFrom}|${customTo}|${loading}`;
  const revealDataset = useMemo(() => {
    if (loading) return false;
    if (revealedDatasetsRef.current.has(datasetKey)) return false;
    revealedDatasetsRef.current.add(datasetKey);
    return true;
  }, [datasetKey, loading]);
```

`useMemo` (not a bare ref read in the render body) is load-bearing: it freezes the
decision for the lifetime of the dataset, so an unrelated re-render at t=60ms (map
pin select, hover, follow-mode toggle) does not wipe `animation` mid-flight. It is
keyed on `datasetKey` + `loading`, so a *new* dataset (different tab, different
period, or the `loading: true → false` hand-off) recomputes and gets its entrance.
Tab flips back to a seen dataset get `false` → `animation: 'none'` → content appears
immediately at its resting state.

`loading` is included in the key on purpose: the tab body only mounts once
`!loading`, so the `true → false` transition would otherwise consume the reveal
before there is anything to reveal.

Then:

1. At `:1827`, `:2076`, `:2407`, `:2509` replace the `animation` line:

```js
                animation: revealDataset
                  ? 'sectionReveal 220ms cubic-bezier(0.22, 1, 0.36, 1) both'
                  : 'none',
```

2. At `:2178-2180` (Daily chart bars):

```js
                                animation: revealDataset
                                  ? 'barGrowUp 240ms cubic-bezier(0.22, 1, 0.36, 1) both'
                                  : 'none',
                                animationDelay: revealDataset ? `${Math.min(i, 8) * 25}ms` : '0ms',
```

When suppressed the explicit `'none'` (not a missing key) is required: MUI's `sx` is
applied to a fresh DOM node on remount, so omission would just inherit nothing and
still replay if any other rule supplies it. `'none'` guarantees a quiet mount.

### Target B — snap the outgoing card's box closed, cap the resize loop by direction

B1 — add a short-lived switch marker. After `:253`:

```js
  const [switchingMapKey, setSwitchingMapKey] = useState(null);
```

Next to `closeMapTimerRef` (`:257`):

```js
  const switchMapTimerRef = useRef(null);
```

Extend the existing unmount cleanup (`:277-282`) to clear it too.

`toggleCardMap` else-branch (`:269-274`) becomes:

```js
    } else {
      if (openMapKey && openMapKey !== cardKey) {
        // Card -> card handoff: only one MapLibre canvas exists, so the outgoing
        // card's <MapView> unmounts this same commit. Snap its box shut instead of
        // animating a 200ms hollow collapse (MEDIUM #10).
        setSwitchingMapKey(openMapKey);
        clearTimeout(switchMapTimerRef.current);
        switchMapTimerRef.current = setTimeout(() => setSwitchingMapKey(null), 80);
      }
      setSelectedTrip(trip);
      setSelectedPin(pin);
      setRenderedMapKey(cardKey);
      setOpenMapKey(cardKey);
    }
```

B2 — in `renderInlineMapSubcontainer` (`:1093-1109`):

```js
    const isOpen = openMapKey === cardKey;
    const isRendered = renderedMapKey === cardKey;
    const isSwitchingOut = switchingMapKey === cardKey;
```

and the `transition` triple:

```js
          transition: isSwitchingOut
            ? 'grid-template-rows 0ms linear, opacity 0ms linear'
            : isOpen
              ? 'grid-template-rows 280ms cubic-bezier(0.22, 1, 0.36, 1), opacity 210ms cubic-bezier(0.22, 1, 0.36, 1)'
              : 'grid-template-rows 200ms cubic-bezier(0.22, 1, 0.36, 1), opacity 150ms cubic-bezier(0.22, 1, 0.36, 1)',
```

`gridTemplateRows` / `opacity` values (`'1fr' : '0fr'`, `1 : 0`) are unchanged — only
the transition is bypassed for the outgoing card. Do **not** fade it: the canvas is
already gone from that node, so an 80ms opacity fade would animate an empty rounded
rectangle. Keep the normal 200ms/150ms collapse for the real close path
(`toggleCardMap`'s `openMapKey === cardKey` branch, `:261-268`) and Escape (`:284-302`)
— those are genuine collapses with a live map inside.

B3 — resize budget (`:304-317`):

```js
  // Resize the single MapLibre canvas for exactly as long as the box animates:
  // 280ms open (+ margin) vs 200ms close (+ margin).
  useEffect(() => {
    if (!renderedMapKey) return undefined;
    const budget = openMapKey ? 300 : 210;
    let rafId;
    const start = performance.now();
    const tick = (now) => {
      map.resize();
      if (now - start < budget) {
        rafId = requestAnimationFrame(tick);
      }
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [openMapKey, renderedMapKey]);
```

`openMapKey` is already a dependency (`:317`), and card-to-card switches change
`renderedMapKey` too, so the loop restarts with the correct budget in every case.
Leave the 280ms `setRenderedMapKey(null)` teardown timers (`:263`, `:292`) alone.

## Repo conventions to follow

- One easing curve + one duration family, never hand-rolled:
  `cubic-bezier(0.22, 1, 0.36, 1)` is `tokens.motion.easing`
  (`src/common/theme/tokens.js:293`); the durations used here are
  `duration.slow` (280) / `duration.swap` (200) / `duration.base` (220).
  Keep the literal strings already in this file — do not start a mixed token/literal
  style inside the same block.
- Card subcontainer motion is inline-styled on a plain `div` (`:1096-1109`); the tab
  bodies use MUI `sx` on `Box` (`:1825-1829`). Keep those idioms.
- Exemplar of a state-driven collapse elsewhere in this file: the Quick Command
  drawer / `grid-template-rows` pattern at `:1745-1750` uses
  `tokens.motion.spring.standardDuration`; do not change it.
- Existing cleanup-on-unmount for the close timer is at `:277-282` — extend it rather
  than adding a second effect.

## Steps

1. Add `revealedDatasetsRef` / `datasetKey` / `revealDataset` above the render
   (Target A snippet). Ensure `useMemo` and `useRef` are already imported (both are:
   `:1745` uses tokens, `:257` uses `useRef`).
2. Swap the `animation` at `:1827`, `:2076`, `:2407`, `:2509`.
3. Swap the `animation` + `animationDelay` at `:2178-2180`.
4. Add `switchingMapKey` state (`:253` area) and `switchMapTimerRef` (`:257` area).
5. Extend the unmount cleanup (`:277-282`) with
   `clearTimeout(switchMapTimerRef.current)`.
6. Add the switch branch to `toggleCardMap` (`:269-274`).
7. Add `isSwitchingOut` and the three-way `transition` in
   `renderInlineMapSubcontainer` (`:1093-1109`).
8. Change the rAF `310` at `:311` to the `budget` constant.

## Boundaries

- Only `src/reports/CombinedReportPage.jsx`. Do NOT edit `public/styles.css` (the
  keyframes stay; the gate is in JS).
- Do NOT change `<MapView>` mounting rules, `renderedMapKey` teardown timers (280ms),
  `closeMapTimerRef` behaviour, or the Escape handler.
- Do NOT change keyframe durations (220ms / 240ms / 25ms stagger) or curves.
- Do NOT change `gridTemplateRows` / `opacity` values — transitions only.
- Do NOT add dependencies.
- If any quoted block no longer matches the source (drift since `870a3768`), STOP and
  report instead of improvising.

## Verification

- **Mechanical**: `npm run test:smoke && npm run lint && npm run build` → all exit 0.
- **Feel check (A)**: open Reports, wait for Trips.
  - First view: cards slide in once (220ms), Daily bars stagger once (240ms + 25ms×i).
  - Flip `Daily → Trips → Daily → Stops`: content must appear at its resting state
    with **zero** re-slide and **zero** bar re-grow on the repeats.
  - In DevTools → Animations panel, record during the repeat flips: no
    `sectionReveal` / `barGrowUp` entries should be recorded.
  - Change the date range / step back a period: the reveal IS expected to play again
    once for the new dataset, and not again when returning to that same period.
  - Watch for the "cut mid-animation" failure mode: during the first-view reveal,
    hover a card or click a pin at ~60ms — the reveal must finish, not freeze at
    opacity 0.6 / `translateY(3px)`.
- **Feel check (B)**:
  - Open card A's map, then tap card B while A is still open: A's box must disappear
    in the same frame the map vanishes (no 200ms empty rounded panel collapsing), and
    B's box expands 280ms with the map already inside it. Repeat A↔B 5x quickly.
  - Tap the same card twice (open → close): closing still animates 200ms with the map
    visible, and the map tears down 280ms later.
  - Press Escape with a card open: same 200ms collapse, map still visible.
  - In the Performance panel, count `map.resize()`-driven "Recalculate Style"/"Layout"
    activity after a close: it must stop at ~210ms, not ~310ms, with no further rAF
    callbacks once the box is at 0 height.
- **Reduced motion**: Rendering panel → `prefers-reduced-motion: reduce`
  (`public/styles.css:316-330`) collapses all of this to instant. Confirm tab content
  still mounts (the gate must not leave `opacity: 0` anywhere), and the card map still
  opens/closes with the map present.
- **Done when**: repeat tab flips record no CSS animations, a card-to-card switch shows
  no hollow collapse, and the resize loop stops at 210ms on close / 300ms on open.
