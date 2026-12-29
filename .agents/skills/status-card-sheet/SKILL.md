---
name: status-card-sheet
description: >-
  Architectural invariants for Ciel's StatusCard detent sheet physics, dismiss
  teardown, and Redux sheetCommand re-open flow (DetentSheetShell.jsx,
  sheetFrameMath.js, MainPage.jsx). Use before editing StatusCard drag,
  collapse/expand, dismiss, or vehicle-selection sheet transitions.
---

# StatusCard Detent Sheet Invariants (`DetentSheetShell.jsx`)

Structural anti-flash checks (`glassPlateRef`, zero `clipPath`/`scaleY`/`offsetWidth`/ancestor opacity, `cancelActiveSpring({ keepLive: true })`) are enforced by `scripts/smoke-test.mjs`.

## 1. Never Tear Down Motion Lock Inside `triggerAnimatedDismiss`
During a drag or spring morph, `enterMotionLock` fixes `cardRef.style.height` to `lockH` (full expanded height) and shifts the visible slice downward via `translate3d(0, lockH - visH, 0)` on `cardMoverRef`, `glassPlateRef`, `upperShadowMoverRef`, and `upperRimMoverRef`.
- Calling `cancelActiveSpring()` without `{ keepLive: true }` invokes `exitMotionLock()`, clearing those `translate3d` offsets back to `0px` while `cardRef` is still `lockH` tall — teleporting a collapsed Mini Peek bar `265–305 px` upward into screen middle on release.
- Always call `cancelActiveSpring({ keepLive: true })`, read `wasLockedMotion` and `visH = Math.max(e.peekH, Math.min(e.h, e.lockH))`, and keep motion-lock transforms frozen through unmount.
- Compute `targetY` from the rest-relative bottom gap (`window.innerHeight - (wrapRect.bottom - currentY) + visH + 24`) so the sheet clears the viewport bottom regardless of drag distance `currentY`.
- While `closing === true`, let WAAPI (`wrap.animate` / sibling `el.animate` with `fill: 'forwards'`) be the **sole** driver of transform and opacity — keep CSS `transition: 'none'` and never let `useLayoutEffect([hidden, closing])` re-enable competing CSS transitions.

## 2. Seed `lastCommandSeqRef` From Redux on Mount
Vehicle clicks after dismiss (`MapPositionMarkers`, `MainToolbar`, `MainPage`) dispatch both `devicesActions.selectId(id)` and `uiActions.requestExpandSheet(id)` in the same turn.
- Always initialize `lastCommandSeqRef = useRef(sheetCommand?.seq ?? 0)` — never `useRef(0)`.
- Initializing to `0` causes `useEffect([sheetCommand])` to replay the already-dispatched (or stale) `expand` command on Mount Frame 0, synchronously calling `setEntered(true)` before the offscreen `entered === false` start frame paints and killing the slide-up entrance animation.
