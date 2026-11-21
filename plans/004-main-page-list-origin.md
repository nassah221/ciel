# 004 — Scale the device list from the search pill instead of screen centre

- **Status**: Done
- **Commit**: `870a3768`
- **Severity**: MEDIUM (#5)
- **Category**: Transform origin / spatial continuity
- **Estimated scope**: 1 file, 1 line (`src/main/MainPage.jsx`)

## Problem

`contentList` is a full-height, full-width layer stacked over the map on the same
CSS grid cell. When the device list opens, it animates
`translateY(-14px) scale(0.985)` → `translateY(0) scale(1)`. Because no
`transform-origin` is set, the browser default `50% 50%` applies, so the list
grows *out of the middle of the screen*. The search pill that triggers it lives
at the top of the sidebar header, so the motion visibly disconnects from its
cause: the top edge of the list slides 14px down while the panel simultaneously
expands from its centre, making the header/toolbar row appear to shift on its own.

`src/main/MainPage.jsx:115-129` — current:

```js
    contentList: {
      pointerEvents: devicesOpen ? 'auto' : 'none',
      gridArea: '1 / 1',
      zIndex: 4,
      display: 'flex',
      minHeight: 0,
      opacity: devicesOpen ? 1 : 0,
      transform: devicesOpen ? 'translateY(0) scale(1)' : 'translateY(-14px) scale(0.985)',
      visibility: devicesOpen ? 'visible' : 'hidden',
      transition: devicesOpen
        ? `opacity 240ms ${EASE}, transform 260ms ${EASE}, visibility 0ms`
        : `opacity 150ms ${EASE}, transform 160ms ${EASE}, visibility 0ms linear 160ms`,
      [theme.breakpoints.down('md')]: {
        paddingTop: 0,
      },
    },
```

The layer starts directly below the header `Paper` (`src/main/MainPage.jsx:236-271`),
which contains `MainToolbar` (search pill, `src/main/MainPage.jsx:243`). Its
vertical position is then offset by `desktopPadding`/sheet offsets, but the
*top* edge is always the edge adjacent to the trigger.

## Target

The list expands downward from its top edge, i.e. from the search pill:

```js
    contentList: {
      pointerEvents: devicesOpen ? 'auto' : 'none',
      gridArea: '1 / 1',
      zIndex: 4,
      display: 'flex',
      minHeight: 0,
      transformOrigin: '50% 0%',
      opacity: devicesOpen ? 1 : 0,
      transform: devicesOpen ? 'translateY(0) scale(1)' : 'translateY(-14px) scale(0.985)',
      visibility: devicesOpen ? 'visible' : 'hidden',
      transition: devicesOpen
        ? `opacity 240ms ${EASE}, transform 260ms ${EASE}, visibility 0ms`
        : `opacity 150ms ${EASE}, transform 160ms ${EASE}, visibility 0ms linear 160ms`,
      [theme.breakpoints.down('md')]: {
        paddingTop: 0,
      },
    },
```

Values are unchanged: only the origin moves from `50% 50%` to `50% 0%`. Horizontal
centre is kept so the panel does not skew left/right; vertical origin is pinned to
the trigger edge.

## Repo conventions to follow

- Motion constants come from the single token source `src/common/theme/tokens.js`
  (`tokens.motion.easing`, `tokens.motion.duration.*`). This file already reads
  `const EASE = tok.motion.easing;` at `src/main/MainPage.jsx:25` — do not hand-roll
  a new curve or duration.
- Inline style objects in tss-react `makeStyles` blocks are the norm here; the
  neighbouring `headerBg` (`src/main/MainPage.jsx:91-100`) and `footer`
  (`:101-106`) already use the same `transition: ... ${EASE}` shape.
- Exemplar of a transform-origin pinned to a trigger edge in this repo:
  `transformOrigin: 'bottom'` on the Daily chart bars,
  `src/reports/CombinedReportPage.jsx:2177` (bars grow up from the baseline).

## Steps

1. In `src/main/MainPage.jsx`, inside the `contentList` style block, insert
   `transformOrigin: '50% 0%',` immediately above the `opacity` line (line 122).
   Do not touch the `transform` or `transition` values.

## Boundaries

- Do NOT touch `headerBg`, `footer`, `contentMap`, or `middle` styles.
- Do NOT change the durations, easing, `translateY(-14px)` offset, or `scale(0.985)`.
- Do NOT change JSX/markup in `MainPage` (`DeviceList`, `MainToolbar`, `Paper`).
- Do NOT add dependencies.
- If `contentList` no longer matches the code quoted above (drift since `870a3768`),
  STOP and report instead of improvising.

## Verification

- **Mechanical**: `npm run lint && npm run build` → both exit 0, no new warnings.
- **Feel check**: open the device list on a narrow viewport (<= `md`) where the list
  overlays the map:
  - The list's top edge stays glued under the search pill for the whole 260ms; the
    panel grows downward. It must NOT expand outward from mid-screen.
  - In DevTools Animations panel at 10% playback, confirm the top-left/top-right
    corners of the list move the least and the bottom corners travel furthest.
  - Toggle the list 5x quickly: the opening/closing edges must not visibly jump, and
    the header row must not appear to slide independently.
  - Rendering panel → `prefers-reduced-motion: reduce`: the panel appears/disappears
    with opacity only (the global reset in `public/styles.css:316-330` collapses the
    transform); nothing must remain half-open or invisible.
- **Done when**: with the list animating, the top edge is stationary relative to the
  toolbar and the bottom edge travels the full list height.
