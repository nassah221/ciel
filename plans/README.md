# Animation Improvement Plans (`traccar-sinotrack`)

Base commit: `870a3768`  
Scope: High-leverage card & main touch-surface motion fixes (`#1–#7`, `#9–#12`), additive M3 Expressive craft (`O1`, `O2`), plus EventsDrawer reveal fix (`010`), Preferences Accordion border-flicker fix (`011`), and smooth MapLibre vehicle cursor interpolation (`012`).  
Bar: `review-animations` (`STANDARDS.md`) + `docs/ui-design-system.md` (M3 Expressive intact, zero new dependencies).

## Execution Order & Dependencies

Execute in order below, or in parallel across non-overlapping files (noted in **Touches**).

| Order | Plan | Severity / Type | Touches | Depends On | Status |
| 01 | [`001-message-handler-flick-dismiss.md`](./001-message-handler-flick-dismiss.md) | HIGH | `src/common/components/MessageHandler.jsx`, `src/common/theme/tokens.js` | None | Done |
| 02 | [`002-reduced-motion-feedback-carveouts.md`](./002-reduced-motion-feedback-carveouts.md) | HIGH | `public/styles.css` | None | Done |
| 03 | [`003-toolbar-avatar-swipe-and-kbd-search.md`](./003-toolbar-avatar-swipe-and-kbd-search.md) | HIGH | `src/main/MainToolbar.jsx` | None | Done |
| 04 | [`004-main-page-list-origin.md`](./004-main-page-list-origin.md) | MEDIUM | `src/main/MainPage.jsx` | None | Done |
| 05 | [`005-status-card-detent-perf-dismiss-and-spring.md`](./005-status-card-detent-perf-dismiss-and-spring.md) | MEDIUM | `src/common/components/StatusCard.jsx` | None | Done |
| 06 | [`006-combined-report-tab-keyframes-and-map-switch.md`](./006-combined-report-tab-keyframes-and-map-switch.md) | MEDIUM | `src/reports/CombinedReportPage.jsx` | None | Done |
| 07 | [`007-mui-theme-motion-cleanup.md`](./007-mui-theme-motion-cleanup.md) | MEDIUM | `src/common/theme/components.js`, `public/styles.css` | `002` | Done |
| 08 | [`008-tracker-command-panel-busy-transitions.md`](./008-tracker-command-panel-busy-transitions.md) | MEDIUM | `src/common/components/TrackerCommandPanel.jsx` | None | Done |
| 09 | [`009-bottom-menu-travelling-pill.md`](./009-bottom-menu-travelling-pill.md) | OPPORTUNITY | `src/common/components/BottomMenu.jsx`, `src/common/theme/components.js` | `007` | Done |
| 10 | [`010-events-drawer-smooth-reveal.md`](./010-events-drawer-smooth-reveal.md) | HIGH (Live bug) | `src/main/EventsDrawer.jsx`, `src/common/theme/components.js` | `007` | Done |
| 11 | [`011-accordion-expand-border-flicker.md`](./011-accordion-expand-border-flicker.md) | HIGH (Live bug) | `src/common/theme/components.js`, `src/settings/**` (20 `pt: 0` accordion sites across 8 files) | `007` | Done |
| 12 | [`012-smooth-map-car-cursor.md`](./012-smooth-map-car-cursor.md) | OPPORTUNITY | `src/map/core/mapUtil.js`, `src/map/core/useSmoothMarker.js` (new), `src/map/MapMarkers.js`, `src/map/MapPositionMarkers.jsx`, `src/other/ReplayPage.jsx`, `src/main/MainMap.jsx` | None | Done |

## Verification Gate (Per Plan)

Every plan must pass:
1. `npm run test:smoke && npm run lint && npm run build`
2. Local Vite headless QA (`390×844` + `1280×800`, dark + light, zero `__UNCAUGHT__`, `getBoundingClientRect()` geometry intact)
3. Feel check at 10% animation speed (Chrome DevTools Animations panel) + `prefers-reduced-motion: reduce`
4. Post-execution review against `review-animations` `STANDARDS.md`
