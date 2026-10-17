# Frontend UX Modernization — Design Spec (ux-plan.md)

Date: 2026-10-17 · Fork base: `traccar/traccar-web` @ `master`
Scope: popup UX, state-driven marker colors, user-customizable icons, zero-conflict fork structure.

**Upstream file-map note:** `src/map/MapPositions.js` **does not exist** upstream (HTTP 404). Position markers live in `src/map/MapPositionMarkers.jsx` (builds marker objects: `image: ${mapIconKey(category)}-${color}`, `rotation: position.course`) rendered by `src/map/MapMarkers.js` (MapLibre symbol layers). The fork file we touch is therefore **`MapPositionMarkers.jsx`**, plus `src/map/core/preloadImages.js` (icon pre-render into `mapImages`) and `src/map/core/mapUtil.js` (`prepareIcon(background, icon, color)` composites the pin background + glyph).

---

## Part 1 — Popup positioning: 2-state HUD Pill / Follow-mode Callout

Problem being solved: the Sinotrack app's card is rich but locks the camera to the vehicle; Traccar's default `StatusCard` (348 lines, `src/common/components/StatusCard.jsx`) is a **screen-fixed** ~288×400 px card (`popupMaxWidth: 288`, `cardContentMaxHeight: 40vh`, `dimensions.js` L14–17) blocking the map, rendered from `MainPage.jsx` ~L150–156 *outside* `MapView` — it has no map-transform awareness at all. Neither is good.

### How follow works today (exact anchors)

- `src/map/main/MapSelectedDevice.js` **L19–21**: `selectZoom` (`web.selectZoom`, 10) and `mapFollow` (`mapFollow`, **false by default**). **L30–48** effect: on select or new position (with `mapFollow: true`) runs `map.easeTo({ center, zoom: Math.max(map.getZoom(), selectZoom), offset: [0, -dimensions.popupMapOffset / 2] })` — `popupMapOffset = 300` (`src/common/theme/dimensions.js` L14), so the eased center sits 150 px above the car, reserving ~300 px for the card below.
- `StatusCard.jsx` **L77–94** `root` class: `position: fixed, left: 50%, transform: translateX(-50%)`, mobile `bottom: calc(24px + 56px bottomBarHeight)`, desktop `bottom: 3`, `left: calc(50% + 360/2)` (drawerWidthDesktop). **L155–168**: wrapped in `<Rnd>` draggable by header only, never resized → effectively a **static screen-fixed bottom-center card**.
- **The upstream mismatch:** follow (`mapFollow` attribute) fights the user — a manual drag does not cancel it, so the next position fix snaps the camera back (the effect has no `dragstart` listener).

### Why pin-anchored popups jump vs why Sinotrack's doesn't

A coordinate-anchored bubble's screen position is `map.project([lon, lat])`. Every fix (30 s parked, sub-10 s moving) changes lat/lon → the projected point steps → implemented via `map.project + setState` the bubble teleports in discrete hops *and* re-renders React per fix. Sinotrack stays still because its camera is **locked to the vehicle while the callout is open**: camera center == car ⇒ the car's screen position is constant ⇒ the anchor is constant. The callout rides the map transform — glued, not detached.

### Recommended architecture

**Mode 1 (default, ship first) — 2-tier HUD pill → expanded card, screen-fixed:**

- New `src/common/components/StatusPill.jsx`: one-line ~44 px pill reusing the exact `root` fixed bottom-center style (L77–94) — `name · status dot (Part 2 color) · speed · battery · truncated address · [expand ▴]`. Data sources identical to StatusCard (`devices.items[deviceId]`, `session.positions[deviceId]`, `usePositionAttributes`).
- Tap ⬆ renders the **existing `StatusCard` body** (Card/table/actions, L171+) — reuse, don't rewrite; the pill hides while the card shows and vice versa.
- **Auto-collapse on pan:** in `MainMap.jsx` add `map.on('dragstart', () => collapseCard())` (map instance exported from `MapView.jsx`). The same flag also suppresses `MapSelectedDevice`'s easeTo so follow doesn't re-steal the camera after a manual pan.
- Why best: zero anchoring math, zero jitter by construction (screen-fixed like today), smallest diff (one new component + one listener + one flag), identical behavior on mobile/desktop.

**Mode 2 (opt-in, later) — pin-anchored callout coupled to `mapFollow`:**

- Implement as a **MapLibre `Marker` with custom DOM** (`new maplibregl.Marker({ element, anchor: 'bottom', offset }), setLngLat` per fix) — markers ride the camera transform natively: no React re-render, no hop, exactly Sinotrack's glued feel. NEVER `map.project + setState`.
- With `mapFollow: true`, keep `MapSelectedDevice`'s easeTo (L40–45): car stays ~150 px below center, the bubble above it is effectively stationary while the map pans underneath.
- **On user `dragstart`:** remove the marker callout, fall back to the Mode-1 docked pill — never fight the user. Optional CSS transition re-dock before unmount.
- Cost: card markup duplicated inside a DOM marker (no free MUI Tooltip/Menu), more state sync — gate behind a `calloutFollow` user attribute.

**Verdict:** ship Mode 1 as default UX; Mode 2 as the `mapFollow`+Marker opt-in.

---

## Part 2 — Dynamic state-driven marker colors

Upstream already colors markers via `getStatusColor(device.status)` in `MapPositionMarkers.buildMarker` — statuses: `online` (success/green), `offline` (neutral/grey), `unknown` (error/red). We extend the semantic mapping so color answers "what is the car doing", not just "is the server seeing it":

| Vehicle state | Trigger (client-side, from latest position + attributes) | Color (MUI palette key, matches `prepareIcon` contract) |
|---|---|---|
| Moving | `speed > 0` (or > 3 km/h threshold to kill GPS noise) | `success` — green |
| ACC On / idling | `speed == 0 && attributes.ignition == true` | `success` — green (accented: keep green; state shown in pill text) |
| Parked | `speed == 0 && attributes.ignition == false` | `info` — blue |
| Fuel-cut / immobilized | `attributes.cutoff == true` (or custom `outage` attr synced from `S20` command result) | `error` — red |
| Offline / stale | `device.status == 'offline'` or last fix older than 2× TIME1 | `neutral` — grey |

Resolution order (mirrors upstream's `position.attributes.color ||` chain, extended): `position.attributes.color` override → offline grey → fuel-cut/alarm red → moving/ignition green → parked blue → fallback `neutral`.

Drop-in helper (replaces the `color` line in `buildMarker`, ~L40-62 of `MapPositionMarkers.jsx`; upstream `getStatusColor` maps online→green/offline→error/unknown→neutral — it colors by *server* status only, which is exactly why a parked car shows green):

```js
const getVehicleColor = (device, position) => {
  if (position.attributes.color) return position.attributes.color;   // user override wins
  if (device.status === 'offline') return 'neutral';                  // grey
  const st = position.attributes.status || 0;                          // h02 status bitmask
  if (position.attributes.alarm || (st > 0 && (st & 0x08000000) === 0)) return 'error'; // fuel cut / immobilized / alarm
  if (position.attributes.ignition || position.speed > 1) return 'success';           // moving / engine on
  return 'info';                                                       // parked, engine off, online
};
```

All 4 color variants (`info|success|error|neutral` — blue/green/red/grey) are ALREADY pre-rendered for every category key by `preloadImages.js`, so **zero pre-render work is needed for colors**. Direction arrow stays gated by the `mapDirection` preference; optionally extend the `all` case to `position.course > 0 || position.speed > 1` so moving vehicles always show heading.

---

## Part 3 — User-customizable vehicle icons

Three layers, cheapest-first:

1. **Built-in categories (already free):** `preloadImages.mapIcons` ships `car`, `motorcycle`, `van`, `truck`, `bus`, `scooter`, `bicycle`, …; `mapIconKey(category)` maps device `category` → icon. Per-device category is settable today via device settings. Nothing to build.
2. **Badge vs Silhouette (per-device `device.attributes.iconStyle`: `badge` default | `silhouette`):** in `preloadImages.js` add a second pre-render pass *without* the circle background — simplest: use a transparent SVG of the same dimensions as `background.svg` as the background for silhouette variants, so the tinted glyph renders full-bleed, centered, no circle: `mapImages[`${key}-silhouette-${color}`]`. Then `buildMarker`:
   ```js
   const style = device.attributes?.iconStyle === 'silhouette' ? '-silhouette' : '';
   image: `${mapIconKey(device.category)}${style}-${color}`,
   ```
   Rotate silhouettes directly in the `MapMarkers.js` main layer:
   ```js
   layout: { ..., 'icon-rotate': ['case', ['==', ['get', 'rotate'], true], ['get', 'rotation'], 0],
             'icon-rotation-alignment': 'map' }
   ```
   (set `rotate: showDirection` as a marker property; the separate direction-arrow layer stays for badge style). Existing `icon-rotate: ['get','rotation']` + `icon-rotation-alignment: 'map'` on the direction layer is the in-codebase proof this works per-feature. Material-symbols outlined icons are side-view; for true top-down, add 1–2 top-down SVG resources (car/bike) — the only real asset work.
3. **Per-device accent hex `device.attributes.iconColor`:** pre-render can't cover unbounded hexes; add a lazy runtime helper next to the preloader:
   ```js
   export const ensureIcon = async (key, hex) => {
     const id = `${key}-${hex}`;
     if (!mapImages[id]) {
       const background = await loadImage(backgroundSvg);
       mapImages[id] = prepareIcon(background, await loadImage(mapIcons[key]), hex);
     }
     return id;
   };
   ```

Also existing today: `DevicePage.jsx` category SelectField (~L130–141) from `deviceCategories`; `handleFileInput` (~L36–49) already `POST /api/devices/${id}/image` and stores the path in `attributes.deviceImage` (server-served marker image). `mapDirection`/`iconScale`/`mapCluster` are already per-user `useAttributePreference` knobs — no new user-level machinery needed.

UI: append an "Icon & Marker" section to `DevicePage.jsx`: iconStyle Select (badge/silhouette), iconColor picker. Both persist via the existing `EditAttributesAccordion`/`EditItemView` generic-attributes `PUT /api/devices/:id` — **no server change**. Also note: no `suv` key upstream (`pickup→car` alias); `scooter`/`motorcycle`/`van`/`truck` all exist.

---

## Part 4 — Zero-conflict fork structure

Goal: minimal, isolated diff against upstream so `git merge upstream/master` stays clean.

| Fork file | Change type | Contents |
|---|---|---|
| `src/common/components/StatusPill.jsx` | **new** | HUD pill (Mode 1) + expanded-card toggle. No upstream file touched except the two listeners below. |
| `src/map/main/MapSelectedDevice.js` | **small edit** | `dragstart` listener + suppress-follow flag so manual pan isn't re-stolen by `easeTo`. |
| `src/map/MapPositionMarkers.jsx` | **small edit** (upstream `MapPositions.js` does not exist — HTTP 404) | Replace the `color = … getStatusColor(device.status)` line with `getVehicleColor(device, position)` (Part 2); add `iconStyle` suffix + per-device override resolution (Part 3). ~15-line diff. |
| `src/map/MapMarkers.js` | **additive** | `icon-rotate` case-expression for silhouette rotation on the main symbol layer. |
| `src/map/core/preloadImages.js` | **additive** | Silhouette pre-render pass (transparent background) + `ensureIcon(key, hex)` lazy helper + optional top-down SVG imports. Zero modification of existing exports. |
| `src/settings/DevicePage.jsx` | **additive section** | "Icon & Marker" (iconStyle, iconColor) appended to Extra accordion; no existing blocks edited. |

Rules that keep merges clean:

- No renames, no deletions, no signature changes of exported upstream functions — only additive imports and single-call-site substitutions inside `buildMarker`.
- All new logic lives in new files (`StatusPill.jsx`, `getVehicleColor` helper, `ensureIcon`) so upstream churn can't collide.

---

## Verification checklist (for the build phase)

- [ ] Pill appears on device select; viewport-anchored (resize window, pan map — pill must not move).
- [ ] Follow-mode (`mapFollow`) camera eases (no jump-cut); manual pan (`dragstart`) collapses the card and stops follow from re-stealing the camera.
- [ ] Color matrix: drive with ACC off (blue), ignition on stationary (green), moving (green), send `S20` fuel-cut while online (red), power tracker off (grey after status sync).
- [ ] Silhouette icon rotates with course while driving; badge style unchanged (direction arrow still shown).
- [ ] Per-device `iconColor` hex override survives reload (stored server-side).
- [ ] `git merge upstream/master` applies with no conflicts in touched files.
