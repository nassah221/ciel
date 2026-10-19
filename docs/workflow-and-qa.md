# Workflow, Iteration & QA Validation Gates

## 1. Mockup-First UI Iteration
- When designing or restructuring any UI surface, **present an inline ` ```svg ` mockup first** before writing component code.
- Use side-by-side mockups (`Collapsed` vs. `Expanded`, or `Option A` vs. `Option B`) to resolve layout questions (button symmetry, negative space, badge density) in seconds.
- Only write/update the React component once the visual direction is settled with the user.

## 2. Full-File Replacement vs. Surgical Edits
- On large styles/JSX files (`SinotrackStatusCard.jsx`, `ReplayPage.jsx`, `CombinedReportPage.jsx`), always `read` the exact line range immediately before issuing an `edit`, or use a clean `write` when replacing an entire component.
- Never issue line-targeted `PUT` edits without fresh line numbers from the current file snapshot.

## 3. Mandatory Local QA Gate (Before Presenter Output or Deployment)
Never trust "it compiles" as proof that UI works. Run all 3 steps locally:

1. **Build Gate:**
   ```bash
   npm run build
   ```
   Confirms zero syntax, import, or bundler regressions and reports the Workbox PWA precache footprint (`~3.36 MB` / `152 entries`).

2. **Local Vite + Headless Browser Gate (`eval`):**
   - Start a local Vite server (`npx vite --port 3005 --host 127.0.0.1`).
   - Open a `390×844` mobile viewport (and `1280×800` desktop when layout differs) with `openFreeMap` tiles, a visible vehicle marker (`My Passo`), a multi-segment route in Karachi, and **realistic long telemetry strings** (e.g. `Parked · 7h 52m` + `12:00:12 AM`).
   - **Mechanical Bounding-Box Assertions (`getBoundingClientRect()`):**
     - `bottomGapPx === 0`: Bottom sheets (`SinotrackStatusCard`, `ReplayPage` dock) must sit flush against `.MuiBottomNavigation-root` (`bottom: ${theme.dimensions.bottomBarHeight}px`, never `calc(56px + env(safe-area-inset-bottom))`).
     - `centerOffsetPx === 0`: Centered transport controls (`Play/Pause`) must sit at `50%` of the card width with equalized flank pill widths (`minWidth: 58px`).
     - `leftHeaderPadPx === rightHeaderPadPx`: Right-aligned header buttons must have proper right padding (`clamp(14px, 4.2cqi, 18px)`) matching the card's left padding and inner instrument well.
     - **Zero Overlap Between Co-Existing Surfaces:** Never mount two independent `position: fixed` bottom cards at `bottom: 56px`. Expandable info drawers must unfold *inside* the active dock (`grid-template-rows: 0fr -> 1fr`) and pan the map camera (`map.easeTo` with vertical offset) so the car marker stays visible in the open map area above the sheet.
   - **Kill the temporary local Vite server** (`write proc://<name>/kill`) once screenshots and assertions pass.

3. **User Sign-Off Before Droplet Deployment:**
   - Show the local QA screenshots and geometry metrics to the user first.
   - **Wait for explicit user approval (`"LGTM"`, `"ship it"`, `"less go"`)** before running `./deploy/deploy-ui.sh` and `git push origin master`.

## 4. Performance & Parallel Streams Discipline
- **Parallel Streams:** When the user asks for parallel work streams, spawn concurrent subagents via `task` (and if an external subagent provider hits a DNS/network error, complete the stream inline without stalling).
- **Measure Before Optimizing:** Always measure chunk sizes (`build/assets/*.js`), PWA precache size, and render frame timings (`performance.now()` / `requestAnimationFrame`) before optimizing. Push back if findings show a suspected bottleneck is already lazy-loaded (`React.lazy`) or fast.
