# Ciel Agent Guide

1. **UI Mockup-First Gate:** Before redesigning or restructuring layout/UI, create a compact self-contained HTML mockup artifact (`UserFacing: true`, `RequestFeedback: false`), embed it inline with `<agent-embed src="file:///...">` (never raw ` ```svg ` blocks), and get user agreement before editing components.
2. **No Blind Production Deploys:** Never run `./deploy/deploy-ui.sh` or push changes without passing local QA and receiving explicit user sign-off (`"LGTM"` / `"ship it"`).
3. **Local QA Gate:** Run `npm run test:smoke && npm run test:backend && npm run lint && npm run build`. Verify UI changes locally (`npm run dev:mock` at `390×844` and `1280×800`) in **both** dark and light modes using worst-case strings (`Parked · 7h 52m`, `12:00:12 AM`) and `getBoundingClientRect()` geometry checks.
4. **Evidence-First Performance:** Measure chunk sizes, precache footprint, or frame timings before optimizing.

## Scoped References (Do Not Pre-Load — Open Only When Relevant)

| Read Only When Working On | File |
|---|---|
| New screens, major UI redesigns, layout hierarchy, or copy craft | [`DESIGN.md`](DESIGN.md) |
| ST-906L / MiCODUS firmware quirks, JEXL attributes, or VPS/DB caveats | [`docs/hardware-and-ops.md`](docs/hardware-and-ops.md) |
| Generating or extracting vehicle cutouts (Nano Banana 3 + Apple Vision) | [`.agents/skills/vehicle-studio-cutouts/SKILL.md`](.agents/skills/vehicle-studio-cutouts/SKILL.md) |
| Tuning or extending vehicle lamp fog, optics, or edge catchlights | [`.agents/skills/volumetric-lamp-lighting/SKILL.md`](.agents/skills/volumetric-lamp-lighting/SKILL.md) |
