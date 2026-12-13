#!/usr/bin/env node
/**
 * Fleet Tracker Material 3 — pre-flight smoke test.
 *
 * Deterministic, dependency-free, <1s. Guards the four failure modes that have
 * actually reached the UI:
 *
 *   1. A device category with no `category*` entry in en.json -> `.sort((a, b)
 *      => a.name.localeCompare(b.name))` threw `Cannot read properties of
 *      undefined (reading 'localeCompare')` and blanked Settings > Device.
 *   2. An attribute definition whose `t('...')` key is missing -> `undefined`
 *      names in AddAttributeDialog (Account/Settings) and a throw on the same
 *      comparator.
 *   3. A semantic token namespace (`accent`, `crimson`, ...) losing a face
 *      (`solid` / `soft` / `border` / `text`) -> `Cannot read properties of
 *      undefined (reading 'solid')` on the contained MuiButton override used by
 *      Account's `color="error"` Log Out button.
 *   4. A relative import pointing at a file that no longer exists, or a
 *      `theme.tokens.<namespace>` typo -> white screen at runtime.
 *
 * Usage: `npm run test:smoke` (or `node scripts/smoke-test.mjs`).
 * Exits non-zero and prints every failure.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SRC = path.join(ROOT, 'src');

// The ESLint flat config only injects browser globals (it matches **/*.{js,jsx}),
// so this Node-only script reaches for its globals explicitly.
const { console, process } = globalThis;

const passes = [];
const failures = [];
let sortedError = '';

const ok = (label) => passes.push(label);
const bad = (label, detail) => failures.push(`${label}${detail ? `\n      ${detail}` : ''}`);
const isText = (value) => typeof value === 'string' && value.trim().length > 0;

const load = (relative) => import(pathToFileURL(path.join(ROOT, relative)).href);

const en = JSON.parse(fs.readFileSync(path.join(SRC, 'resources/l10n/en.json'), 'utf8'));
const t = (key) => en[key];

const EXTENSIONS = [
  '',
  '.js',
  '.jsx',
  '.mjs',
  '.json',
  '.ts',
  '.tsx',
  '.css',
  '.svg',
  '.png',
  '.jpg',
  '.ico',
  '.gif',
  '.mp3',
  '.woff',
  '.woff2',
  '.html',
  '.txt',
];

// ---------------------------------------------------------------------------
// Check 1 — device categories & localization completeness (Settings > Device)
// ---------------------------------------------------------------------------
phase('device categories / en.json');
{
  const categories = (await load('src/common/util/deviceCategories.js')).default;

  // Mirrors DevicePage.jsx's `t(`category${category.replace(/^\w/, c => c.toUpperCase())}`)`
  const rows = categories.map((category) => ({
    id: category,
    name: t(`category${category.replace(/^\w/, (c) => c.toUpperCase())}`),
  }));

  for (const row of rows) {
    if (isText(row.name)) ok(`category.${row.id}`);
    else
      bad(
        `category.${row.id}`,
        `en.json["category${row.id.replace(/^\w/, (c) => c.toUpperCase())}"] is not a non-empty string`,
      );
  }

  // The pre-fix comparator (no `|| ''` guard) is the one that crashed the page.
  const sorted = sortStrict(rows);
  if (sorted) ok(`DevicePage.sort(${rows.length} categories)`);
  else bad('DevicePage.sort', sortedError);
}

// ---------------------------------------------------------------------------
// Check 2 — attribute definitions & AddAttributeDialog sort (Account / Device)
// ---------------------------------------------------------------------------
phase('attribute definitions / AddAttributeDialog');
{
  const dir = path.join(SRC, 'common/attributes');
  const files = fs
    .readdirSync(dir)
    .filter((name) => name.endsWith('.js'))
    .sort();

  let keys = 0;
  for (const file of files) {
    const source = fs.readFileSync(path.join(dir, file), 'utf8');
    const referenced = translationKeys(source);
    for (const key of referenced) {
      keys += 1;
      if (isText(t(key))) ok(`${file}: ${key}`);
      else bad(`${file}: ${key}`, 'referenced translation key is missing from en.json');
    }

    // AddAttributeDialog builds `{ key, name: t(key) }` options and sorts them
    // with the same comparator.
    const options = attributeNames(source).map((name, index) => ({ key: index, name }));
    const sorted = sortGuarded(options);
    if (sorted) ok(`${file}: AddAttributeDialog.sort(${options.length})`);
    else bad(`${file}: AddAttributeDialog.sort`, sortedError);
  }

  if (keys === 0) bad('attribute translation keys', "no t('...') calls found — parser is stale");
}

// ---------------------------------------------------------------------------
// Check 3 — theme token & component override integrity (Login, Account, all UI)
// ---------------------------------------------------------------------------
phase('theme tokens / MuiButton override');
{
  const { buildTokens } = await load('src/common/theme/tokens.js');
  const components = (await load('src/common/theme/components.js')).default;
  const namespaces = ['accent', 'emerald', 'amber', 'crimson', 'red', 'neutral'];
  const faces = ['solid', 'soft', 'border', 'text'];

  for (const dark of [true, false]) {
    const mode = dark ? 'dark' : 'light';
    const tokens = buildTokens(dark);

    for (const space of namespaces) {
      for (const face of faces) {
        if (isText(tokens[space]?.[face])) ok(`tokens.${space}.${face} (${mode})`);
        else
          bad(
            `tokens.${space}.${face} (${mode})`,
            `theme.tokens.${space}.${face} is not a non-empty string`,
          );
      }
    }
    for (const shadowKey of [
      'button',
      'primary',
      'badge',
      'card',
      'menu',
      'modal',
      'upwardSheet',
      'control',
    ]) {
      if (isText(tokens.shadow?.[shadowKey])) ok(`tokens.shadow.${shadowKey} (${mode})`);
      else bad(`tokens.shadow.${shadowKey} (${mode})`, 'missing tactile shadow token');
    }
    for (const pressKey of ['card', 'button', 'icon']) {
      if (isText(tokens.press?.[pressKey])) ok(`tokens.press.${pressKey} (${mode})`);
      else bad(`tokens.press.${pressKey} (${mode})`, 'missing tactile press squeeze token');
    }
    if (isText(tokens.control?.fill) && isText(tokens.control?.thumb) && isText(tokens.lineWidth))
      ok(`tokens.control.fill/thumb & lineWidth (${mode})`);
    else
      bad(
        `tokens.control.fill/thumb & lineWidth (${mode})`,
        'missing tactile control/lineWidth tokens',
      );

    const contained = components.MuiButton?.styleOverrides?.contained;
    if (typeof contained !== 'function') {
      bad('MuiButton.styleOverrides.contained', 'override is missing or not a function');
      continue;
    }
    for (const color of ['primary', 'error']) {
      try {
        const style = contained({ theme: { tokens, palette: { mode } }, ownerState: { color } });
        if (isText(style?.backgroundColor) && isText(style?.color))
          ok(`contained(${color}, ${mode})`);
        else bad(`contained(${color}, ${mode})`, 'returned style has no background/color');
      } catch (error) {
        bad(`contained(${color}, ${mode})`, error.message);
      }
    }
  }

  const tokenKeys = new Set(Object.keys(buildTokens(true)));
  for (const { file, name } of unknownTokenNamespaces(tokenKeys)) {
    bad(
      `${file}: theme.tokens.${name}`,
      `not a namespace returned by buildTokens() (${[...tokenKeys].join(', ')})`,
    );
  }
  ok(`theme.tokens namespaces (${tokenKeys.size})`);
}

// ---------------------------------------------------------------------------
// Check 4 — route & source import graph integrity
// ---------------------------------------------------------------------------
phase('source import graph');
{
  const files = walk(SRC).filter((file) => /\.(jsx?|mjs)$/.test(file));
  let imports = 0;
  for (const file of files) {
    const source = fs.readFileSync(file, 'utf8');
    for (const specifier of importSpecifiers(source)) {
      if (!specifier.startsWith('.')) continue; // bare/virtual specifiers are resolved by Vite
      imports += 1;
      if (resolveSpecifier(path.dirname(file), specifier)) continue;
      bad(
        `${path.relative(ROOT, file)}: import '${specifier}'`,
        'does not resolve to a file on disk',
      );
    }
  }
  ok(`relative imports (${imports} in ${files.length} files)`);
}

// ---------------------------------------------------------------------------
// Check 5 — eyebrow & card-header hygiene ([VISUAL-LANG:EYEBROW-HYGIENE])
// ---------------------------------------------------------------------------
phase('visual language / eyebrow hygiene');
{
  const bannedPhrases = [
    'Live Tracker State',
    'GPS Upload Cadence (TIME1',
    'Phone Numbers (U1, U2, U3)',
    'Internal Li-ion cell',
    'Cumulative runtime',
    'Compass bearing',
    '· Telemetry',
    'sets bit 19',
    'hardware bit 19',
    'Hardware Sensors &',
    'Admin & SOS Phone Numbers',
    'Toggle tracker-side alarm reporting',
    'Populated from tracker RCONF',
    'Power & Immobilizer',
    'GPS & Odometer',
    'Cellular & Network',
    'Ignition · External Power',
    'Pull latest UI bundle',
    'Engine Resume (S20',
    'Engine Stop (S20',
    'status bit 27',
    'Awaiting commandResult',
    'Sync tracker configuration (RCONF)',
    'Ignition On (ACC Active)',
    'Power Cut / Battery Disconnected',
  ];
  const uiFiles = [
    'src/common/components/TrackerCommandPanel.jsx',
    'src/common/components/StatusCard.jsx',
    'src/reports/CombinedReportPage.jsx',
    'src/other/PositionPage.jsx',
    'src/other/ReplayPage.jsx',
    'src/settings/PreferencesPage.jsx',
    'src/common/util/commandAuditLog.js',
    'src/common/components/MessageHandler.jsx',
    'src/common/components/SavedZonesCard.jsx',
    'src/other/GeofencesPage.jsx',
  ];
  for (const rel of uiFiles) {
    const source = fs.readFileSync(path.join(ROOT, rel), 'utf8');
    for (const phrase of bannedPhrases) {
      if (source.includes(phrase)) {
        bad(
          `${rel}: "${phrase}"`,
          'banned gratuitous eyebrow/sub-label phrase ([VISUAL-LANG:EYEBROW-HYGIENE])',
        );
      } else {
        ok(`${rel}: no "${phrase}"`);
      }
    }
  }

  const commandResultTemplate = fs.readFileSync(
    path.join(ROOT, 'deploy/templates/notifications/en/commandResult.vm'),
    'utf8',
  );
  for (const phrase of ['#set($digest = "${res}")', 'Config Readback']) {
    if (commandResultTemplate.includes(phrase)) {
      bad(
        `deploy/templates/notifications/en/commandResult.vm: "${phrase}"`,
        'raw RCONF payload leak in push digest ([VISUAL-LANG:EYEBROW-HYGIENE])',
      );
    } else {
      ok(`commandResult.vm: no "${phrase}"`);
    }
  }
}

// ---------------------------------------------------------------------------
// Check 6 — geofence math, Park Watch classification & push templates
// ---------------------------------------------------------------------------
phase('geofencing / Saved Zones & Park Watch');
{
  const {
    PARK_WATCH_KIND,
    parseCircleArea,
    formatCircleArea,
    formatRadiusLabel,
    isParkWatch,
    isPositionInsideGeofence,
    findContainingSavedZones,
    findParkWatchForDevice,
  } = await load('src/common/util/geofenceMath.js');

  const wkt = formatCircleArea(24.813842, 67.030118, 250);
  const parsed = parseCircleArea(wkt);
  if (
    parsed &&
    Math.abs(parsed.latitude - 24.813842) < 1e-5 &&
    Math.abs(parsed.longitude - 67.030118) < 1e-5 &&
    parsed.radius === 250
  ) {
    ok('formatCircleArea <-> parseCircleArea round-trip');
  } else {
    bad('formatCircleArea <-> parseCircleArea round-trip', JSON.stringify({ wkt, parsed }));
  }

  if (parseCircleArea('POLYGON ((0 0, 1 1, 1 0, 0 0))') === null) {
    ok('parseCircleArea rejects non-circle WKT');
  } else {
    bad('parseCircleArea rejects non-circle WKT');
  }

  if (formatRadiusLabel(250) === '250 m' && formatRadiusLabel(1000) === '1 km') {
    ok('formatRadiusLabel formats meters & km');
  } else {
    bad('formatRadiusLabel formats meters & km');
  }

  const home = {
    id: 10,
    name: 'Home',
    area: formatCircleArea(24.8138, 67.0301, 200),
    attributes: {},
  };
  const city = {
    id: 11,
    name: 'Neighborhood',
    area: formatCircleArea(24.8138, 67.0301, 1000),
    attributes: {},
  };
  const watch = {
    id: 12,
    name: 'Park Watch',
    area: formatCircleArea(24.8138, 67.0301, 100),
    attributes: { kind: PARK_WATCH_KIND, deviceId: 1 },
  };
  const map = { 10: home, 11: city, 12: watch };

  if (isParkWatch(watch) && !isParkWatch(home)) {
    ok('isParkWatch distinguishes temporary guard from Saved Zone');
  } else {
    bad('isParkWatch distinguishes temporary guard from Saved Zone');
  }

  const containing = findContainingSavedZones(map, 24.8138, 67.0301);
  if (containing.length === 2 && containing[0].id === 10 && containing[1].id === 11) {
    ok('findContainingSavedZones excludes Park Watch & orders tightest zone first');
  } else {
    bad('findContainingSavedZones', JSON.stringify(containing));
  }

  if (
    findParkWatchForDevice(map, 1)?.id === 12 &&
    isPositionInsideGeofence(watch, 24.8138, 67.0301) &&
    !isPositionInsideGeofence(watch, 24.82, 67.04)
  ) {
    ok('findParkWatchForDevice & Haversine breach detection');
  } else {
    bad('findParkWatchForDevice & Haversine breach detection');
  }

  for (const tpl of ['geofenceEnter.vm', 'geofenceExit.vm']) {
    const tplPath = path.join(ROOT, 'deploy/templates/notifications/en', tpl);
    if (fs.existsSync(tplPath) && fs.readFileSync(tplPath, 'utf8').includes('parkWatch')) {
      ok(`notification template ${tpl} exists with Park Watch branch`);
    } else {
      bad(`notification template ${tpl}`, 'missing file or parkWatch branch');
    }
  }
}

// ---------------------------------------------------------------------------
// Check 7 — bottom sheet & floating HUD safe-area-inset-bottom parity
// ---------------------------------------------------------------------------
phase('bottom sheet & navbar safe-area-inset-bottom parity');
{
  const appSrc = fs.readFileSync(path.join(ROOT, 'src/App.jsx'), 'utf8');
  const dimensionsSrc = fs.readFileSync(path.join(ROOT, 'src/common/theme/dimensions.js'), 'utf8');
  const bottomMenuSrc = fs.readFileSync(
    path.join(ROOT, 'src/common/components/BottomMenu.jsx'),
    'utf8',
  );
  const statusCardSrc = fs.readFileSync(
    path.join(ROOT, 'src/common/components/StatusCard.jsx'),
    'utf8',
  );
  const replaySrc = fs.readFileSync(path.join(ROOT, 'src/other/ReplayPage.jsx'), 'utf8');
  const mainPageSrc = fs.readFileSync(path.join(ROOT, 'src/main/MainPage.jsx'), 'utf8');

  if (dimensionsSrc.includes('env(safe-area-inset-bottom')) {
    ok('dimensions.js defines floatingNavBottomCss with env(safe-area-inset-bottom)');
  } else {
    bad(
      'dimensions.js: missing env(safe-area-inset-bottom)',
      'Floating bottom offset tokens must incorporate env(safe-area-inset-bottom)',
    );
  }

  if (
    bottomMenuSrc.includes('env(safe-area-inset-bottom') ||
    appSrc.includes('env(safe-area-inset-bottom') ||
    appSrc.includes('floatingNavBottomCss')
  ) {
    for (const [label, src] of [
      ['App.jsx', appSrc],
      ['StatusCard.jsx', statusCardSrc],
      ['ReplayPage.jsx', replaySrc],
      ['MainPage.jsx', mainPageSrc],
    ]) {
      if (
        src.includes('env(safe-area-inset-bottom') ||
        src.includes('floatingSheetBottomCss') ||
        src.includes('floatingNavBottomCss')
      ) {
        ok(`${label} anchors above BottomMenu safe-area-inset-bottom`);
      } else {
        bad(
          `${label}: missing safe-area bottom offset`,
          'BottomMenu includes floatingNavBottomCss safe-area offset, so bottom sheets/FABs must offset by it',
        );
      }
    }
  }

  if (
    statusCardSrc.includes('stopScheduledMove(true)') &&
    statusCardSrc.includes("touchAction: 'none'") &&
    !statusCardSrc.includes("addEventListener('pointercancel'") &&
    statusCardSrc.includes('paddingTop: 4') &&
    statusCardSrc.includes('traccar-collapse-sheet')
  ) {
    ok(
      'StatusCard gesture tracking flushes rAF on release, avoids address margin collapse, and ducks on measure',
    );
  } else {
    bad('StatusCard gesture tracking', 'missing rAF flush, address paddingTop, or collapse event');
  }

  const mapRulerSrc = fs.readFileSync(path.join(ROOT, 'src/map/control/MapRuler.jsx'), 'utf8');
  if (
    mapRulerSrc.includes('traccar-toggle-ruler') &&
    mapRulerSrc.includes('traccar-collapse-sheet') &&
    mapRulerSrc.includes('hudClosing')
  ) {
    ok('MapRuler HUD listens for menu trigger, animates exit, and ducks StatusCard');
  } else {
    bad('MapRuler HUD choreography', 'missing menu trigger event, exit transition, or sheet duck');
  }
}

// ---------------------------------------------------------------------------
// Check 8 — fuelLedger pure calculations & loggedAt entry sorting
// ---------------------------------------------------------------------------
phase('fuelLedger pure calculations');
{
  const {
    computeDistanceSinceLastFillKm,
    computeFuelStats,
    buildNextFuelLedger,
    buildDismissedFuelLedger,
    buildRestoredFuelLedger,
  } = await load('src/common/util/fuelLedger.js');

  const ledger = {
    entries: [{ id: 'e1', loggedAt: '2026-11-28T10:00:00.000Z', gpsOdometerKm: 1000 }],
  };
  if (
    computeDistanceSinceLastFillKm(ledger, 1200, { distanceSinceLastKm: 185.44 }) === 185.4 &&
    computeDistanceSinceLastFillKm(ledger, 1142.6) === 142.6 &&
    computeDistanceSinceLastFillKm(ledger, 1000.1) === null &&
    computeDistanceSinceLastFillKm({ entries: [] }, 1100) === null
  ) {
    ok('computeDistanceSinceLastFillKm prefers frozen distance and checks delta > 0.2');
  } else {
    bad('computeDistanceSinceLastFillKm', 'unexpected distance delta calculation');
  }

  const emptyStats = computeFuelStats([]);
  const nowIso = new Date().toISOString();
  const prevYearIso = '2025-01-15T10:00:00.000Z';
  const stats = computeFuelStats([
    { loggedAt: nowIso, totalPkr: 3000, kmPerLiter: 12.4, costPerKm: 20.1 },
    { loggedAt: nowIso, totalPkr: 1500, kmPerLiter: 14.6, costPerKm: 18.3 },
    { loggedAt: prevYearIso, totalPkr: 5000, kmPerLiter: 10.0, costPerKm: 25.0 },
  ]);
  if (
    emptyStats.avgKmPerLiter === null &&
    emptyStats.thisMonthPkr === 0 &&
    stats.thisMonthPkr === 4500 &&
    stats.lastKmPerLiter === 12.4 &&
    stats.avgKmPerLiter === 12.3 &&
    stats.avgCostPerKm === 21.1
  ) {
    ok('computeFuelStats aggregates monthly spend and efficiency');
  } else {
    bad('computeFuelStats', JSON.stringify({ emptyStats, stats }));
  }

  const device = {
    id: 1,
    attributes: {
      fuelLedger: {
        lastPricePerLiter: 275,
        entries: [{ id: 'newer', loggedAt: '2026-11-28T12:00:00.000Z', gpsOdometerKm: 1500 }],
        pending: [
          {
            id: 'p-old',
            detectedAt: '2026-11-27T08:00:00.000Z',
            stationName: 'PSO',
            lat: 24.9,
            lon: 67.0,
            distanceSinceLastKm: 120,
          },
        ],
        savedPumps: [],
        dismissedStops: [],
      },
    },
  };
  const nextLedger = buildNextFuelLedger({
    device,
    pendingItem: device.attributes.fuelLedger.pending[0],
    totalPkr: 2750,
    liters: 10,
  });
  if (
    nextLedger.entries.length === 2 &&
    nextLedger.entries[0].id === 'newer' &&
    nextLedger.entries[1].loggedAt === '2026-11-27T08:00:00.000Z' &&
    nextLedger.pending.length === 0 &&
    nextLedger.savedPumps.length === 1
  ) {
    ok('buildNextFuelLedger keeps newer entry at index 0 when resolving older pending stop');
  } else {
    bad('buildNextFuelLedger sorting', JSON.stringify(nextLedger.entries));
  }

  const dismissedLedger = buildDismissedFuelLedger(device, device.attributes.fuelLedger.pending[0]);
  const restoredLedger = buildRestoredFuelLedger(
    { ...device, attributes: { ...device.attributes, fuelLedger: dismissedLedger } },
    device.attributes.fuelLedger.pending[0],
  );
  if (
    dismissedLedger.pending.length === 0 &&
    dismissedLedger.dismissedStops.length === 1 &&
    restoredLedger.pending.length === 1 &&
    restoredLedger.pending[0].id === 'p-old' &&
    restoredLedger.dismissedStops.length === 0
  ) {
    ok('buildDismissedFuelLedger and buildRestoredFuelLedger round-trip pending stops cleanly');
  } else {
    bad(
      'buildDismissedFuelLedger / buildRestoredFuelLedger',
      JSON.stringify({ dismissedLedger, restoredLedger }),
    );
  }
}

// ---------------------------------------------------------------------------
// Check 9 — reportCache trip coalescing & continuous ignition timing
// ---------------------------------------------------------------------------
phase('reportCache trip coalescing & ignition timing');
{
  const { coalesceTripsAndStops, computeContinuousIgnitionTiming } = await load(
    'src/common/util/reportCache.js',
  );

  const coalesced = coalesceTripsAndStops(
    [
      {
        startTime: '2026-11-28T08:00:00.000Z',
        endTime: '2026-11-28T08:20:00.000Z',
        distance: 5000,
      },
      {
        startTime: '2026-11-28T08:22:00.000Z',
        endTime: '2026-11-28T08:40:00.000Z',
        distance: 3000,
      },
      {
        startTime: '2026-11-28T08:50:00.000Z',
        endTime: '2026-11-28T09:10:00.000Z',
        distance: 4000,
      },
    ],
    [
      { startTime: '2026-11-28T08:10:00.000Z', endTime: '2026-11-28T08:16:00.000Z' },
      { startTime: '2026-11-28T08:20:00.000Z', endTime: '2026-11-28T08:22:00.000Z' },
      { startTime: '2026-11-28T08:40:00.000Z', endTime: '2026-11-28T08:50:00.000Z' },
    ],
    [
      { type: 'ignitionOn', eventTime: '2026-11-28T08:00:00.000Z' },
      { type: 'ignitionOff', eventTime: '2026-11-28T08:20:00.000Z' },
      { type: 'ignitionOn', eventTime: '2026-11-28T08:22:00.000Z' },
      { type: 'ignitionOff', eventTime: '2026-11-28T08:40:00.000Z' },
      { type: 'ignitionOn', eventTime: '2026-11-28T08:50:00.000Z' },
    ],
  );
  if (
    coalesced.trips.length === 2 &&
    coalesced.trips[0].distance === 4000 &&
    coalesced.trips[1].distance === 8000 &&
    coalesced.stops.length === 1 &&
    coalesced.stops[0].startTime === '2026-11-28T08:40:00.000Z'
  ) {
    ok('coalesceTripsAndStops merges <5m gaps, splits >=5m gaps, and filters inside stops');
  } else {
    bad('coalesceTripsAndStops', JSON.stringify(coalesced));
  }

  const timingBridge = computeContinuousIgnitionTiming([
    { type: 'ignitionOn', eventTime: '2026-11-28T08:00:00.000Z' },
    { type: 'ignitionOff', eventTime: '2026-11-28T08:20:00.000Z' },
    { type: 'ignitionOn', eventTime: '2026-11-28T08:23:00.000Z' },
  ]);
  const timingSplit = computeContinuousIgnitionTiming([
    { type: 'ignitionOn', eventTime: '2026-11-28T08:00:00.000Z' },
    { type: 'ignitionOff', eventTime: '2026-11-28T08:20:00.000Z' },
    { type: 'ignitionOn', eventTime: '2026-11-28T08:26:00.000Z' },
  ]);
  if (
    timingBridge.continuousDriveStart === '2026-11-28T08:00:00.000Z' &&
    timingSplit.continuousDriveStart === '2026-11-28T08:26:00.000Z'
  ) {
    ok('computeContinuousIgnitionTiming bridges <5m ACC-off and stops at >=5m ACC-off');
  } else {
    bad('computeContinuousIgnitionTiming', JSON.stringify({ timingBridge, timingSplit }));
  }
}

// ---------------------------------------------------------------------------
// Check 10 — linkedSessions parsing & revocation, and duration formatting
// ---------------------------------------------------------------------------
phase('linkedSessions & duration helpers');
{
  const { parseLinkedSessions, isSessionRevoked } = await load('src/common/util/linkedSessions.js');
  const { formatDurationMs } = await load('src/common/util/duration.js');

  const fromJson = parseLinkedSessions({
    attributes: { linkedSessions: '[{"id":"s1","label":"Mac"},{"label":"no-id"}]' },
  });
  const fromArray = parseLinkedSessions({
    attributes: { linkedSessions: [{ id: 's2' }, null, {}] },
  });
  const fromInvalid = parseLinkedSessions({ attributes: { linkedSessions: '{bad-json' } });
  if (
    fromJson.length === 1 &&
    fromJson[0].id === 's1' &&
    fromArray.length === 1 &&
    fromArray[0].id === 's2' &&
    fromInvalid.length === 0
  ) {
    ok('parseLinkedSessions handles JSON string, array, and invalid JSON');
  } else {
    bad('parseLinkedSessions', JSON.stringify({ fromJson, fromArray, fromInvalid }));
  }

  const prevWindow = globalThis.window;
  const store = new Map([
    ['traccar_session_id_42', 'sess_local'],
    ['sessionEpoch_42', 'epoch-1'],
  ]);
  globalThis.window = {
    localStorage: {
      getItem: (k) => (store.has(k) ? store.get(k) : null),
      setItem: (k, v) => store.set(k, String(v)),
      removeItem: (k) => store.delete(k),
    },
  };
  try {
    const active = isSessionRevoked({
      id: 42,
      attributes: {
        sessionEpoch: 'epoch-1',
        linkedSessionsInitialized: true,
        linkedSessions: [{ id: 'sess_local' }],
      },
    });
    const wrongEpoch = isSessionRevoked({
      id: 42,
      attributes: {
        sessionEpoch: 'epoch-2',
        linkedSessionsInitialized: true,
        linkedSessions: [{ id: 'sess_local' }],
      },
    });
    const missingLocal = isSessionRevoked({
      id: 42,
      attributes: {
        sessionEpoch: 'epoch-1',
        linkedSessionsInitialized: true,
        linkedSessions: [{ id: 'sess_other' }],
      },
    });
    if (!active && wrongEpoch && missingLocal) {
      ok('isSessionRevoked checks sessionEpoch mismatch and missing local session');
    } else {
      bad('isSessionRevoked', JSON.stringify({ active, wrongEpoch, missingLocal }));
    }
  } finally {
    if (prevWindow === undefined) delete globalThis.window;
    else globalThis.window = prevWindow;
  }

  if (
    formatDurationMs(0) === '0m' &&
    formatDurationMs(30 * 60000) === '30m' &&
    formatDurationMs(90 * 60000) === '1h 30m' &&
    formatDurationMs(25 * 3600000) === '1d 1h'
  ) {
    ok('formatDurationMs formats minutes, hours, and days');
  } else {
    bad('formatDurationMs', 'unexpected formatted duration');
  }
}

// ---------------------------------------------------------------------------
// Check 9 — power-cut & tracker backup state resolution (formatter.js)
// ---------------------------------------------------------------------------
phase('power state & backup battery resolution');
{
  const { estimateBatterySoc, resolvePowerState } = await load('src/common/util/powerState.js');

  if (
    estimateBatterySoc(0) === null &&
    estimateBatterySoc(4.9) === null &&
    estimateBatterySoc(12.5) === 80
  ) {
    ok('estimateBatterySoc returns null below 5.0V and computes SoC above 5.0V');
  } else {
    bad('estimateBatterySoc', 'unexpected SoC calculation');
  }

  const gr150 = resolvePowerState({
    protocol: 'h02',
    attributes: {
      power: 0.0,
      io7: '0',
      batteryLevel: 59,
      io8: '59',
      alarm: 'powerCut',
      status: 4294441983,
      ignition: false,
    },
  });
  if (
    gr150.isPowerCut === true &&
    gr150.estSoc === null &&
    gr150.deckPrimary === 'Unplugged' &&
    gr150.deckSub === 'Tracker 59%' &&
    gr150.bannerText?.includes('59% tracker backup') &&
    gr150.peekLabel === 'Power cut · 59% backup' &&
    gr150.rowPillLabel === 'Unplugged · 59%'
  ) {
    ok('resolvePowerState surfaces GR-150 disconnected battery and 59% tracker backup');
  } else {
    bad('resolvePowerState GR-150', JSON.stringify(gr150));
  }

  const critical = resolvePowerState({
    protocol: 'h02',
    attributes: { power: 0.0, batteryLevel: 18, ignition: false },
  });
  if (
    critical.isPowerCut === true &&
    critical.isBackupLow === true &&
    critical.deckSub === 'Tracker 18% · Low' &&
    critical.bannerText === 'Battery disconnected · Tracker backup low (18%)'
  ) {
    ok('resolvePowerState flags critical <=25% tracker backup');
  } else {
    bad('resolvePowerState critical', JSON.stringify(critical));
  }

  const passo = resolvePowerState({
    protocol: 'h02',
    attributes: { power: 12.5, batteryLevel: 100, ignition: false },
  });
  if (
    passo.isPowerCut === false &&
    passo.estSoc === 80 &&
    passo.deckPrimary === '12.5 V' &&
    passo.deckSub === 'Healthy · ~80%' &&
    passo.bannerText === null
  ) {
    ok('resolvePowerState keeps normal 12.5V vehicle state intact');
  } else {
    bad('resolvePowerState normal', JSON.stringify(passo));
  }

  const altoCut = resolvePowerState({
    protocol: 'jt808',
    attributes: { power: 0.0, ignition: false },
  });
  if (
    altoCut.isPowerCut === true &&
    altoCut.backupPct === null &&
    altoCut.deckSub === '0.0 V ext' &&
    altoCut.bannerText === 'External battery disconnected'
  ) {
    ok('resolvePowerState handles trackers without internal backupPct');
  } else {
    bad('resolvePowerState no-backup', JSON.stringify(altoCut));
  }
}

// ---------------------------------------------------------------------------
// Check 11 — mobile-safe volumetric fog (no live SVG filters / mix-blend-mode)
// ---------------------------------------------------------------------------
phase('mobile-safe volumetric fog (no SVG filters / mix-blend-mode)');
{
  const uiDirs = [path.join(SRC, 'common/components'), path.join(SRC, 'other')];
  const banned = /<feTurbulence\b|<feGaussianBlur\b|\bmixBlendMode\b|\bmix-blend-mode\b/g;
  const hits = [];
  for (const dir of uiDirs) {
    for (const file of walk(dir).filter((name) => /\.(jsx?|mjs)$/.test(name))) {
      const code = stripComments(fs.readFileSync(file, 'utf8'));
      const matches = [...code.matchAll(banned)].map((m) => m[0]);
      if (matches.length) {
        hits.push(`${path.relative(ROOT, file)} (${[...new Set(matches)].join(', ')})`);
      }
    }
  }
  if (hits.length === 0) {
    ok('UI components have zero live SVG filters or mix-blend-mode');
  } else {
    bad('mobile-safe volumetric fog', `banned live filter/blend-mode in: ${hits.join('; ')}`);
  }
}

// ---------------------------------------------------------------------------
// Check 12 — graphite-slate surfaces & vehicle silhouette grounding
// ---------------------------------------------------------------------------
phase('graphite-slate UI chrome & vehicle cutout grounding');
{
  const uiChromeDirs = [
    path.join(SRC, 'common'),
    path.join(SRC, 'other'),
    path.join(SRC, 'main'),
    path.join(SRC, 'reports'),
    path.join(SRC, 'settings'),
  ];
  const legacyNavy = /#(?:0C1322|131E33|192742|1D2E4D|09101D)\b/gi;
  const navyHits = [];
  for (const dir of uiChromeDirs) {
    for (const file of walk(dir).filter((name) => /\.(jsx?|mjs)$/.test(name))) {
      const code = stripComments(fs.readFileSync(file, 'utf8'));
      const matches = [...code.matchAll(legacyNavy)].map((m) => m[0].toUpperCase());
      if (matches.length) {
        navyHits.push(`${path.relative(ROOT, file)} (${[...new Set(matches)].join(', ')})`);
      }
    }
  }
  if (navyHits.length === 0) {
    ok('UI chrome has zero legacy blue-navy surface hexes');
  } else {
    bad('legacy blue-navy surfaces', `found in: ${navyHits.join('; ')}`);
  }

  const heroFiles = [
    path.join(SRC, 'common/components/StatusCard.jsx'),
    path.join(SRC, 'other/GaragePage.jsx'),
  ];
  const dropHits = [];
  for (const file of heroFiles) {
    const code = stripComments(fs.readFileSync(file, 'utf8'));
    if (/\bdrop-shadow\s*\(/.test(code)) {
      dropHits.push(path.relative(ROOT, file));
    }
  }
  if (dropHits.length === 0) {
    ok('StatusCard and GaragePage use bottom-masked tire shadows (no drop-shadow())');
  } else {
    bad('vehicle drop-shadow ban', `found drop-shadow() in: ${dropHits.join(', ')}`);
  }
}

// ---------------------------------------------------------------------------
// helpers
// ---------------------------------------------------------------------------
function stripComments(source) {
  return source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');
}
function phase(name) {
  process.stdout.write(`\n${name}\n`);
}

function sortStrict(rows) {
  try {
    return [...rows].sort((a, b) => a.name.localeCompare(b.name));
  } catch (error) {
    sortedError = error.message;
    return undefined;
  }
}
function sortGuarded(rows) {
  try {
    return [...rows].sort((a, b) => String(a.name || '').localeCompare(String(b.name || '')));
  } catch (error) {
    sortedError = error.message;
    return undefined;
  }
}

/** Every literal key passed to `t('...')` / `t("...")` / `t(`...`)`. */
function translationKeys(source) {
  const found = new Set();
  for (const match of source.matchAll(/\bt\(\s*(['"`])((?:(?!\1)[^\\]|\\.)*)\1/g)) {
    const key = match[2];
    if (!key.includes('${') && key.trim()) found.add(key);
  }
  return found;
}

/** Every `name: t('...')` an attribute hook feeds into AddAttributeDialog. */
function attributeNames(source) {
  const names = [];
  const pattern = /name:\s*t\(\s*(['"`])((?:(?!\1)[^\\]|\\.)*)\1\s*\)/g;
  for (const match of source.matchAll(pattern)) names.push(t(match[2]));
  // Hooks that build names some other way still get their keys sorted.
  return names.length ? names : [...translationKeys(source)].map(t);
}

/** `import ... from 'x'`, `import 'x'`, `import('x')` and `export ... from 'x'`. */
function importSpecifiers(source) {
  const found = new Set();
  const patterns = [
    /\bfrom\s*(['"])([^'"]+)\1/g,
    /\bimport\s*\(\s*(['"])([^'"]+)\1\s*\)/g,
    /(?:^|[\s;{(])import\s+(['"])([^'"]+)\1/g,
  ];
  for (const pattern of patterns) {
    for (const match of source.matchAll(pattern)) found.add(match[2]);
  }
  return found;
}

/** Resolves a Vite-style relative specifier (query/hash stripped) to a real file. */
function resolveSpecifier(fromDir, specifier) {
  const clean = specifier.replace(/[?#].*$/, '');
  const target = path.resolve(fromDir, clean);
  for (const extension of EXTENSIONS) {
    const candidate = target + extension;
    if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) return candidate;
  }
  for (const extension of ['.js', '.jsx', '.json']) {
    const candidate = path.join(target, `index${extension}`);
    if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) return candidate;
  }
  return undefined;
}

function walk(dir) {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walk(full));
    else out.push(full);
  }
  return out;
}

/** `theme.tokens.<name>` references whose namespace buildTokens() does not return. */
function unknownTokenNamespaces(tokenKeys) {
  const violations = [];
  for (const file of walk(SRC).filter((name) => /\.(jsx?|mjs)$/.test(name))) {
    const source = fs.readFileSync(file, 'utf8');
    for (const match of source.matchAll(/theme\.tokens\.([A-Za-z_$][\w$]*)/g)) {
      if (!tokenKeys.has(match[1]))
        violations.push({ file: path.relative(ROOT, file), name: match[1] });
    }
  }
  return violations;
}

// ---------------------------------------------------------------------------
// report
// ---------------------------------------------------------------------------
for (const label of failures) console.error(`  ✖ ${label}`);
console.log(
  `\n${failures.length ? '✖ FAIL' : '✔ PASS'} — ${passes.length} checks passed, ${failures.length} failed`,
);
process.exit(failures.length ? 1 : 0);
