# Workflow, Iteration & QA Validation Gates

## 1. Mockup-First UI Iteration
- When designing or restructuring any UI surface, **create a compact self-contained `.html` artifact** in the conversation artifact directory (`UserFacing: true`, `RequestFeedback: false`) and embed it inline via `<agent-embed src="file:///...">` before writing component code. Never output raw ` ```svg ` fenced markdown code blocks in chat responses — they render as source text rather than visuals.
- Use side-by-side mockups or interactive view toggles (`Collapsed` vs. `Expanded`, or `Option A` vs. `Option B`) to resolve layout questions (button symmetry, negative space, badge density) in seconds.
- Only write/update the React component once the visual direction is settled with the user.

## 2. Full-File Replacement vs. Surgical Edits
- On large styles/JSX files (`StatusCard.jsx`, `ReplayPage.jsx`, `CombinedReportPage.jsx`), always `read` the exact line range immediately before issuing an `edit`, or use a clean `write` when replacing an entire component.
- Never issue line-targeted `PUT` edits without fresh line numbers from the current file snapshot.

## 3. Mandatory Local QA Gate (Before Presenter Output or Deployment)
Never trust "it compiles" as proof that UI works. Run all 3 steps locally:

1. **Smoke, Lint & Build Gate (enforced by `./deploy/deploy-ui.sh` and `.github/workflows/lint.yml`):**
   ```bash
   npm run test:smoke && npm run lint && npm run build
   ```
   - `npm run test:smoke` (`scripts/smoke-test.mjs`, ~0.2s): 603 checks across (1) all `deviceCategories` entries vs. `en.json` + `.sort(localeCompare)` guard, (2) all attribute translation keys in `src/common/attributes/*.js`, (3) `buildTokens(dark/light)` palette completeness (`crimson`, `emerald`, `amber`, `accent`, `neutral`) and `MuiButton` overrides, and (4) relative import resolution + `theme.tokens.<ns>` + visual hygiene checks across all `src/**/*.{js,jsx}` files.
   - `npm run lint` (`eslint --max-warnings 0 .`): Zero ESLint errors or warnings allowed.
   - `npm run build`: Confirms zero bundler regressions and reports the Workbox PWA precache footprint (`~2.82 MB` / `13 entries`).
2. **Local Vite Mock / Browser QA Gate (`http://127.0.0.1:4177/`):**
   - Start `npm run dev:mock` (`http://127.0.0.1:4177/`) or a temporary Vite server (`npx vite --port <port> --host 127.0.0.1`).
   - Open a `390×844` mobile viewport (and `1280×800` desktop when layout differs) across `/?data=demo`, `/?data=worst`, `/garage`, `/geofences?new=1`, `/replay`, and `/reports/combined`.
   - **Render EVERY surface in BOTH colour schemes.** `light` and `dark` are separate acceptance passes — verify `0.00px` Dark↔Light vehicle cutout size delta and contrast in both schemes.
   - **Mechanical Bounding-Box Assertions (`getBoundingClientRect()`):**
     - Bottom docks & sheets: verify flush anchor (`bottomGapPx === 0` above navbar or intentional `~9–10px` floating StatusCard gap over the floating nav pill), `centerOffsetPx === 0` on centered controls, clean `>= 8px` gap between wrapped StatusCard address and right-side vehicle cutout, and zero overlap on `/geofences?new=1` between `[data-testid="zone-center-pin"]` and the mobile sheet.
     - **Zero Overlap Between Co-Existing Surfaces:** Never mount two independent `position: fixed` bottom cards at `bottom: 56px`. Expandable info drawers must unfold *inside* the active dock (`grid-template-rows: 0fr -> 1fr`) and pan the map camera (`map.easeTo` with vertical offset) so the car marker stays visible in the open map area above the sheet.
     - **Sandbox Note (`webview_browser`):** When the browser sandbox disallows `page.evaluate`, verify fonts/layout strictly via `<head>` font `<link>` tags, network HTTP status codes, host-reported bounding boxes, and visual inspection of `BROWSER_HOST_FACTS` screenshots rather than guessing unmeasured JS properties.
   - **Zero Uncaught Runtime Exceptions:** Verify zero console errors / uncaught page errors across inspected routes (`/?data=demo`, `/?data=worst`, `/garage`, `/geofences?new=1`, `/replay`, `/reports/combined`). Note: harmless MapLibre `net::ERR_ABORTED` entries can appear when zooming cancels low-zoom tiles mid-flight.

3. **User Sign-Off Before Droplet Deployment:**
   - Show the local QA screenshots and geometry metrics to the user first.
   - **Wait for explicit user approval (`"LGTM"`, `"ship it"`, `"less go"`)** before running `./deploy/deploy-ui.sh` and `git push origin master`.

## 4. Performance & Parallel Streams Discipline
- **Parallel Streams:** When the user asks for parallel work streams, spawn concurrent subagents via `task` (and if an external subagent provider hits a DNS/network error, complete the stream inline without stalling).
- **Measure Before Optimizing:** Always measure chunk sizes (`build/assets/*.js`), PWA precache size, and render frame timings (`performance.now()` / `requestAnimationFrame`) before optimizing. Push back if findings show a suspected bottleneck is already lazy-loaded (`React.lazy`) or fast.

## 5. Colour System Rule

- **Never hardcode a hex in a component.** Read `theme.tokens` (see `docs/ui-design-system.md` §0).
- **One accent.** Sky Azure (`accent` in `src/common/theme/tokens.js`: `#60A5FA` dark / `#2563EB` light) is the only interactive/selected hue. Cyan (`#38BDF8` / `#0284C7`) and Indigo are banned; emerald, amber and crimson are reserved for *semantic state* (healthy / warning / immobilised) and must never be used for "selected".
- **New surfaces get tokens first.** If a role does not exist yet (e.g. a new tint), add it to `tokens.js` with both a dark and a light value and record its measured contrast — do not introduce a one-off colour in a component.
