# Agent Index & Lazy-Load Router (`ciel`)

> **Context Discipline:** Keep this file short. Do **not** dump protocol tables or component specs here—lazy-load only the scoped `docs/*.md` file matching your current task.

## Non-Negotiable Session Gates (Read First)

1. **Read `DESIGN.md` & Mockup First for UI Changes:** Before building or changing UI, read [`DESIGN.md`](DESIGN.md). Before editing layout/UI code, create a compact self-contained HTML mockup artifact (`UserFacing: true`, `RequestFeedback: false`) and embed it inline via `<agent-embed src="file:///...">` (per `generative_ui`, never raw ` ```svg ` fenced code blocks which render as source text in chat) and get user agreement on the visual structure.
2. **Never Deploy Blindly (`./deploy/deploy-ui.sh` Gate):**
   - **NEVER** run `./deploy/deploy-ui.sh` or push UI changes to production before running the local QA gate **and** receiving explicit user sign-off (`"LGTM"` / `"ship it"`).
3. **Mandatory Local QA Gate (`npm run build` + Local Vite + Browser `eval`):**
   - Verify every UI change against a local Vite server (`npx vite --port <port> --host 127.0.0.1`) using real Karachi coordinates + worst-case strings (`Parked · 7h 52m`, `12:00:12 AM`).
   - Assert geometry mechanically via `getBoundingClientRect()` (`bottomGapPx === 0`, `centerOffsetPx === 0`, symmetric flank gaps, zero text/card overlap) and inspect real screenshots across states before presenting.
4. **Evidence-First Performance:** Measure bundle chunks, precache size, or frame timings before optimizing. Push back with numbers when a proposed optimization targets code that is already lazy-loaded or fast.

---

## Lazy-Load Documentation Bookmarks

Read **only** the document(s) needed for your active task:

| Task / Domain | Scoped Doc to Read | Primary Source Files |
|---|---|---|
| **Unified Visual Identity (`DESIGN.md` — Web + Android)** | [`DESIGN.md`](DESIGN.md) | `src/common/theme/tokens.js`, `android/app/src/main/java/app/ciel/drive/core/design/CielTokens.kt` |
| **Workflow, Mockups & Local QA Gates** | [`docs/workflow-and-qa.md`](docs/workflow-and-qa.md) | `vite.config.js`, `deploy/deploy-ui.sh` |
| **Ciel Twilight UI, Tokens & GPU Animations** | [`docs/ui-design-system.md`](docs/ui-design-system.md) | `src/common/theme/tokens.js`, `src/common/theme/components.js`, `src/common/components/StatusCard.jsx`, `src/other/ReplayPage.jsx`, `src/other/GaragePage.jsx`, `src/other/GeofencesPage.jsx` |
| **Reports Hub, SWR Cache & Inline Map Previews** | [`docs/ui-design-system.md`](docs/ui-design-system.md) (§4) | `src/reports/CombinedReportPage.jsx`, `src/common/util/reportCache.js`, `src/common/util/commandAuditLog.js` |
| **3D Vehicle Cutouts & Local Fleet Catalog** | [`.agents/skills/vehicle-studio-cutouts/SKILL.md`](.agents/skills/vehicle-studio-cutouts/SKILL.md) | `scripts/vehicles/lift-subject.swift`, `scripts/vehicles/process-vehicle.py`, `src/common/util/vehicleModels.js` |
| **Volumetric Lamp Fog & Ray-Guided Edge Catchlights** | [`.agents/skills/volumetric-lamp-lighting/SKILL.md`](.agents/skills/volumetric-lamp-lighting/SKILL.md) | `src/common/util/lampFog.js`, `src/common/components/LampFog.jsx`, `src/common/components/StatusCard.jsx`, `src/other/GaragePage.jsx` |
| **ST-906L Commands, `RCONF`, Notifications & Tenant Isolation** | [`docs/tracker-protocol-and-backend.md`](docs/tracker-protocol-and-backend.md) | `src/common/components/TrackerCommandPanel.jsx`, `deploy/bootstrap-traccar-config.py`, `deploy/templates/notifications/en/*.vm`, `deploy/scripts/tc-cmd.sh` |
| **Deep Protocol Forensics & Historical Context** | [`docs/context.md`](docs/context.md) | `deploy/scripts/traccar-analyze.py` |
| **VPS Bootstrap, Migration & Rollback Runbook** | [`docs/README.md`](docs/README.md) | `deploy/bootstrap-vps.sh`, `deploy/scripts/toggle-web.sh` |
| **Native Android App (Ciel — Kotlin/Compose)** | [`docs/android-plan.md`](docs/android-plan.md) | `android/`, `.github/workflows/android-release.yml`, `deploy/app-portal/index.html` |
