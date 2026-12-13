# Ciel Native Android App (`app.ciel.drive`) — Architecture & Roadmap

> **Purpose:** Blueprint for building and shipping **Ciel**, our first-party native Kotlin + Jetpack Compose Android app inside `android/`, coexisting seamlessly with the Traccar 6.17 backend and PWA.

---

## 1. Core Stack & Target Devices

- **Language & UI:** Kotlin + Jetpack Compose + Material 3 Expressive (`minSdk = 26` / Android 8.0+, targeting Android 16/17).
- **Map Engine:** MapLibre Native Android (`org.maplibre.gl:android-sdk`) — zero Google Maps SDK billing; reuses server-rendered 2× Google Night Mode tiles (`GOOGLE_NIGHT_APISTYLE`), Carto/LocationIQ dark vector styles, Google Satellite/Hybrid, zoom policy (`ZOOM_CONTEXT = 16`, `OPEN_MAX = 16`, `FOLLOW_MAX = 17`), and deterministic 4-tier map layers.
- **Primary Test Targets:** Pixel phones running Android 16/17 (full Live Updates `ProgressStyle`, AGSL `RuntimeShader`, Predictive Back) plus mixed Samsung One UI and Xiaomi family phones.
- **Offline-First Storage:** Room SQLite cache (devices, last positions, geofences, fuel ledger, recent trips/stops/events, last `RCONF` snapshot) for `<300ms` cold launch while OkHttp WebSocket reconnects.

---

## 2. Zero-Play-Store Lifecycle & Distribution

1. **Permanent Release Signing Key:** One `ciel-release.jks` keystore stored in GitHub Actions Secrets (`ANDROID_KEYSTORE_BASE64`). Consistent signing guarantees seamless OTA upgrades and builds Play Protect signature reputation.
2. **Play Protect Permission Hygiene:** Request strictly minimal permissions (`INTERNET`, `POST_NOTIFICATIONS`, `VIBRATE`, foreground-only `ACCESS_FINE_LOCATION`, `USE_BIOMETRIC`, `RECEIVE_BOOT_COMPLETED`, `REQUEST_INSTALL_PACKAGES`). Never request `ACCESS_BACKGROUND_LOCATION`, `READ_SMS`, `CALL_PHONE`, or `QUERY_ALL_PACKAGES`.
3. **CI/CD & VPS `/app/` Portal:**
   - `.github/workflows/android-release.yml` runs `./gradlew testDebugUnitTest lintDebug assembleRelease` on `android-v*` tags, signs the R8-minified APK, computes SHA-256, generates `latest.json`, and attaches assets to GitHub Releases.
   - Caddy serves `https://<domain>/app/` from `/srv/app` ([`deploy/app-portal/index.html`](../deploy/app-portal/index.html) + `latest.json` with `no-cache`), providing a 1-tap APK download and family onboarding guide.
4. **Built-In 1-Tap OTA Updater (`core/update/`):** Checks `/app/latest.json`, downloads APK to `cacheDir/updates/`, verifies SHA-256 via `UpdateVerifier` before installation, and installs via `PackageInstaller` / `FileProvider`.

---

## 3. Unified VPS Companion Sidecar (`deploy/scripts/ciel-companion.py`)

Bound strictly to `127.0.0.1:8091` (stdlib Python 3.12):
- **Push Relay (Phase 3):** Receives Traccar `event.forward.url` webhooks + `traccar-fuel-detector.py` pump-stop hooks, enforces strict multi-tenant & `tc_device_notification` permissions, suppresses raw `RCONF` readbacks and initial parked `Park Watch` `geofenceEnter` noise, and sends **high-priority data-only FCM HTTP v1** payloads using a free Firebase Spark project (no Play Console account needed). Tokens live in `user.attributes.cielAndroidTokens` without disturbing `notificationTokens`.
- **Caravan Mode (Phase 5):** Ephemeral `/caravan/*` group convoy sessions authenticated via Traccar session tokens, sharing temporary live positions and destination progress without altering permanent `tc_user_device` isolation.

---

## 4. PWA → Native Translation & Native Superpowers

### Direct Parity & Shared Schemas
- **Ciel Twilight Tokens & 12 Visual Laws (`core/design/`):** Exact dark/light Sky Azure (`#60A5FA` / `#2563EB`), Nordic Jade, Champagne Gold, Coral-Crimson, Twilight surfaces (`#0C1322` / `#131E33` / `#09101D` / `#1D2E4D`), bundled **Geist** font (`400–800`, `fontFeatureSettings = "tnum"`), Concentric Radii (`16dp → 12dp → 8dp`), and M3 Expressive spring specs (`0.8/380`, `0.6/800`, `0.9/700`, `0.9/1400`).
- **3D Vehicle Cutouts & `VehicleVisualRig` (`core/domain/VehicleCatalog.kt`):** Gradle `syncVehicleAssets` auto-syncs `public/vehicles/*.webp` into `res/drawable-nodpi/vehicle_*.webp`, paired with normalized `[0f..1f]` anchor coordinates for headlights, rear brake spill, wheels, and door zone.
- **Hardware Protocols & Attributes:** Exact Kotlin compatibility with `H02` (`ST-906L` `RCONF` live hydration, `TIME1/2`, `U1–U3`, timezone) and `JT808` (`MiCODUS` `door`/`armed`/`movement`/`sos` bits), plus `device.attributes.fuelLedger`, `device.attributes.fuelSchedule`, `user.attributes.vehicleModels`, and `Park Watch` `CIRCLE` geofences.

### Native Enhancements Beyond the PWA
1. **4 Custom Notification Channels + Shade Actions:** `critical_security` (custom siren, optional DND bypass, Track Live / Cut Fuel), `fuel_prompt` (inline `Rs 2k` / `Rs 5k` + `RemoteInput` custom PKR quick-log), `vehicle_activity`, and `live_trip`.
2. **Android 16/17 Live Updates (`ProgressStyle`):** Ongoing live trip pill (speed, distance, elapsed time, area) and Phase 5 Caravan convoy bar.
3. **Jetpack Glance Widgets & Quick Settings Tile:** `2×2` Compact card, `4×2` Command Deck (range bar + Park Watch + Navigate), and `ParkWatchTileService`.
4. **Biometric Command Guard:** `BiometricPrompt` gate before `engineStop` (Fuel Cut) or `RESTART`.
5. **Living Vehicle Hero:** GPU/AGSL dual headlight beams, Coral-Crimson brake-lamp glow bouncing off the frosted card border when `ACC ON && speed == 0`, speed-proportional wheel rotation, and animated MiCODUS open-door state.
6. **Storytelling Trips & Footprint Heatmap:** 7D/30D/60D MapLibre route heatmap, narrative trip summaries, and 1-tap shareable story cards.

---

## 5. Phased Delivery Roadmap

| Phase | Scope | Exit Gate |
|---|---|---|
| **Phase 0** *(current)* | Local JDK 21 + `android` CLI/SDK, `android/` scaffold, Ciel Twilight tokens + Geist + synced cutouts + `VehicleVisualRig`, OTA verifier/installer stub, `.github/workflows/android-release.yml`, `/app/` portal | `./gradlew testDebugUnitTest lintDebug assembleDebug` + `npm run lint` pass |
| **Phase 1 (`v0.1`)** | Auth + `EncryptedSharedPreferences`, Room cache, WebSocket, MapLibre (`GOOGLE_NIGHT_APISTYLE` + 4-tier layers), 3-detent `StatusSheet`, Follow FAB, Floating Nav, Living Vehicle Hero Stage 1 | `<300ms` cold start, 60/120Hz live map |
| **Phase 2 (`v0.2`)** | Garage (`Security \| Fuel \| Relay`), `BiometricPrompt` Fuel Cut + Schedule, Park Watch + Saved Zones Studio, 5s Fuel Log, `TrackerControl` (`RCONF` + `JT808`), Account | Full bidirectional sync with PWA |
| **Phase 3 (`v0.3`)** | `ciel-companion.py` FCM HTTP v1 relay, 4 notification channels + inline `RemoteInput` fuel log, Live Trip Updates, Glance 2×2 & 4×2 widgets, `ParkWatchTileService` | Doze-mode push `<2s`, shade quick-log works |
| **Phase 4 (`v1.0`)** | Storytelling Trips Hub + Footprint Heatmap + Story Cards, 120fps Replay with haptic chapter ticks, Living Vehicle Hero Stage 2 (AGSL beams, wheel spin, open door), signed OTA rollout | End-to-end OTA upgrade verified on Pixel |
| **Phase 5 (`v1.1`)** | Caravan Mode (ephemeral group convoys, invite links, spacing, Live Caravan notification) | Multi-device convoy test verified |
