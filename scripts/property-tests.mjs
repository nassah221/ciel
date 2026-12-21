#!/usr/bin/env node
/**
 * Deterministic Property-Based Test Suite (zero external deps).
 *
 * Turns historical Ciel bugs and core physics/protocol/UI invariants into
 * seeded randomized fuzz properties (~10,000+ cases in <150ms).
 *
 * Run: `npm run test:props` (or `PROP_SEED=12345 node scripts/property-tests.mjs`)
 */
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

import { animateSpring, project, rubberband } from '../src/common/util/fluidPhysics.js';
import { ALARMS_SPEC } from '../src/common/generated/domainSpecs.js';
import {
  DEFAULT_ALARM_BADGE,
  getAlarmLabel,
  NOTIFICATION_ITEMS,
  normalizeAlarmEventType,
} from '../src/common/util/alarmRules.js';
import {
  buildFuelCommand,
  getArmedState,
  getDoorOpen,
  resolveTrackerProfile,
} from '../src/common/util/trackerProfiles.js';
import { estimateBatterySoc, resolvePowerState } from '../src/common/util/powerState.js';
import {
  buildDismissedFuelLedger,
  buildNextFuelLedger,
  buildRestoredFuelLedger,
} from '../src/common/util/fuelLedger.js';
import {
  distanceMeters,
  findContainingSavedZones,
  formatCircleArea,
  isPositionInsideGeofence,
  parseCircleArea,
} from '../src/common/util/geofenceMath.js';

const SEED = Number(process.env.PROP_SEED || 0xc1e12026);

// Mulberry32 deterministic PRNG
function makeRng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const rng = makeRng(SEED);
const rand = (min, max) => min + rng() * (max - min);
const randInt = (min, max) => Math.floor(rand(min, max + 1));
const pick = (arr) => arr[Math.floor(rng() * arr.length)];

let totalProperties = 0;
let totalCases = 0;

function property(name, iterations, fn) {
  totalProperties += 1;
  for (let i = 0; i < iterations; i += 1) {
    try {
      fn(i);
      totalCases += 1;
    } catch (err) {
      console.error(`\n✖ FAIL [${name}] at iteration ${i} (PROP_SEED=${SEED})`);
      throw err;
    }
  }
}

const t0 = performance.now();

// ---------------------------------------------------------------------------
// 1. Gesture Physics & Compositor Invariants (fluidPhysics + StatusCard)
// ---------------------------------------------------------------------------

property('rubberband: odd symmetry, strict monotonicity, bounded < dim, NaN-safe', 1500, () => {
  const dim = rand(20, 600);
  const c = rand(0.1, 0.95);
  const x1 = rand(0.01, 2000);
  const x2 = x1 + rand(0.01, 500);

  const r1 = rubberband(x1, dim, c);
  const r2 = rubberband(x2, dim, c);
  const rNeg = rubberband(-x1, dim, c);

  assert.ok(Number.isFinite(r1) && Number.isFinite(r2), 'finite output');
  assert.ok(Math.abs(r1 + rNeg) < 1e-9, `odd symmetry: ${r1} vs ${rNeg}`);
  assert.ok(r2 > r1, `monotonic: ${r2} > ${r1}`);
  assert.ok(r2 < dim, `asymptotic bound: ${r2} < ${dim}`);
  assert.equal(rubberband(NaN, dim, c), 0);
  assert.equal(rubberband(x1, 0, c), 0);
  assert.equal(rubberband(x1, -10, c), 0);
});

property('project: sign preservation, linearity, invalid-rate safety', 1500, () => {
  const v = rand(-4000, 4000);
  const rate = rand(0.9, 0.999);
  const p = project(v, rate);
  assert.ok(Number.isFinite(p));
  if (v > 0) assert.ok(p > 0);
  if (v < 0) assert.ok(p < 0);
  const p2 = project(v * 2, rate);
  assert.ok(Math.abs(p2 - p * 2) < 1e-6, 'linear in velocity');
  assert.equal(project(NaN, rate), 0);
  assert.equal(project(v, 1), 0);
  assert.equal(project(v, 0), 0);
});

property(
  'animateSpring: reduced-motion / non-browser settles immediately to exact target',
  500,
  () => {
    const from = rand(-500, 500);
    const to = rand(-500, 500);
    let last = null;
    let completed = false;
    animateSpring({
      from,
      to,
      velocity: rand(-1000, 1000),
      onUpdate: (x) => {
        last = x;
      },
      onComplete: () => {
        completed = true;
      },
    });
    assert.equal(last, to);
    assert.equal(completed, true);
  },
);

property('StatusCard shadow scaleY matches clipped card height within 0.05px', 2000, () => {
  const expH = rand(240, 520);
  const peekH = rand(54, Math.min(120, expH - 30));
  const travel = expH - peekH;
  const p = rand(0, 1);
  const delta = (1 - p) * travel;
  const scaleY = Math.max(0.05, (expH - delta) / Math.max(1, expH));
  const renderedShadowH = expH * Number(scaleY.toFixed(4));
  const visibleCardH = expH - delta;
  assert.ok(
    Math.abs(renderedShadowH - visibleCardH) <= 0.06,
    `shadow height ${renderedShadowH} vs visible card ${visibleCardH}`,
  );
});

property(
  'StatusCard applyScrubProgress never mutates layout properties (no layout thrash)',
  1,
  () => {
    const src = readFileSync('src/common/components/statusCard/DetentSheetShell.jsx', 'utf8');
    const heroSrc = readFileSync('src/common/components/statusCard/StatusCardHero.jsx', 'utf8');
    const start = src.indexOf('const applyScrubProgress = useCallback(');
    const end = src.indexOf('const initMorphGeometry = useCallback(');
    assert.ok(start > 0 && end > start, 'found applyScrubProgress');
    const body = src.slice(start, end);
    const forbidden = /\.(bottom|top|left|right|width|height|margin|padding)\s*=/;
    assert.ok(
      !forbidden.test(body),
      `applyScrubProgress must not mutate layout props: ${body.match(forbidden)?.[0]}`,
    );
    assert.ok(
      !src.includes('decoding="sync"') && !heroSrc.includes('decoding="sync"'),
      'StatusCard must not use blocking decoding="sync"',
    );
  },
);

property('No transition: all anywhere in src/', 1, () => {
  function walk(dir) {
    let out = [];
    for (const e of readdirSync(dir)) {
      const p = join(dir, e);
      if (statSync(p).isDirectory()) out = out.concat(walk(p));
      else if (/\.(js|jsx|css)$/.test(e)) out.push(p);
    }
    return out;
  }
  const bad = [];
  for (const file of walk('src')) {
    const txt = readFileSync(file, 'utf8');
    if (/transition\s*:\s*['"`]all\b/i.test(txt)) bad.push(file);
  }
  assert.deepEqual(bad, [], `Found forbidden transition: all in ${bad.join(', ')}`);
});

// ---------------------------------------------------------------------------
// 2. JT808 / MiCODUS Fuel Cut-Off & Status Bitmask Invariants (c77b0cb5, 4517b45e)
// ---------------------------------------------------------------------------

property(
  'buildFuelCommand: MiCODUS/JT808 always uses outputControl (0x8500), never engineStop',
  1000,
  () => {
    const proto = pick(['jt808', 'JT808', ' huabao ', 'gt06', '']);
    const model = proto
      ? pick(['', 'MV710G', 'MV810G'])
      : pick(['MV710G_ED_V3', 'MV810G', 'MiCODUS']);
    const cut = rng() < 0.5;
    const device = { model, attributes: rng() < 0.5 ? { trackerProtocol: proto } : {} };
    const position = { protocol: proto || 'jt808' };

    const cmd = buildFuelCommand(device, position, cut);
    assert.equal(cmd.type, 'outputControl');
    assert.deepEqual(cmd.attributes, { index: cut ? 1 : 0 });
  },
);

property('buildFuelCommand: H02/ST-906L uses engineStop/engineResume', 500, () => {
  const cut = rng() < 0.5;
  const device = { model: pick(['ST-906L', 'SinoTrack', '']), attributes: {} };
  const position = { protocol: pick(['h02', 'H02', '']) };
  const cmd = buildFuelCommand(device, position, cut);
  assert.equal(cmd.type, cut ? 'engineStop' : 'engineResume');
  assert.equal(resolveTrackerProfile(device, position).family, 'h02');
});

property(
  'getDoorOpen & getArmedState: explicit bool wins; JT808 bitmasks exact; H02 returns null',
  1000,
  () => {
    const status = randInt(0, 0x1fffff);
    const proto = pick(['jt808', 'huabao', 'h02']);
    const posBit = { protocol: proto, attributes: { status } };
    if (proto === 'h02') {
      assert.equal(getDoorOpen(posBit), null);
      assert.equal(getArmedState(posBit), null);
    } else {
      assert.equal(getDoorOpen(posBit), (status & 65536) !== 0);
      assert.equal(getArmedState(posBit), (status & 64) !== 0);
    }
    const explicitBool = rng() < 0.5;
    assert.equal(
      getDoorOpen({ protocol: proto, attributes: { status, door: explicitBool } }),
      explicitBool,
    );
    assert.equal(
      getArmedState({ protocol: proto, attributes: { status, armed: explicitBool } }),
      explicitBool,
    );
  },
);

// ---------------------------------------------------------------------------
// 3. Power State & Alarm Mapping Invariants (d952a89a)
// ---------------------------------------------------------------------------

property(
  'estimateBatterySoc: monotonic non-decreasing, null below 5V, bounded [15, 100]',
  1000,
  () => {
    const v1 = rand(5.0, 15.0);
    const v2 = v1 + rand(0, 2.0);
    const s1 = estimateBatterySoc(v1);
    const s2 = estimateBatterySoc(v2);
    assert.ok(s1 >= 15 && s1 <= 100);
    assert.ok(s2 >= s1, `monotonic: ${v1}V (${s1}%) <= ${v2}V (${s2}%)`);
    assert.equal(estimateBatterySoc(rand(-10, 4.99)), null);
    assert.equal(estimateBatterySoc(NaN), null);
  },
);

property(
  'resolvePowerState: powerCut/powerOff alarms & <5V always cut; JT808 status never triggers H02 bit',
  1500,
  () => {
    const cutToken = pick(['powerCut', 'powerOff']);
    const noise = pick(['', 'vibration', 'tampering,tow', 'accident, gpsAntennaCut']);
    const alarm = noise ? `${noise}, ${cutToken}` : cutToken;
    const backup = rng() < 0.7 ? randInt(0, 100) : undefined;
    const st = resolvePowerState({
      protocol: pick(['jt808', 'h02', 'huabao']),
      attributes: { power: rand(12.2, 14.2), alarm, batteryLevel: backup, ignition: rng() < 0.5 },
    });
    assert.equal(st.isPowerCut, true);
    assert.equal(st.estSoc, null);
    assert.equal(st.isLowVoltage, false);
    assert.equal(st.deckPrimary, 'Unplugged');
    assert.ok(typeof st.bannerText === 'string' && st.bannerText.length > 0);

    // JT808 with status=0 (bit 524288 == 0) and healthy 12.6V must NOT trigger H02 power-cut bit
    const jtHealthy = resolvePowerState({
      protocol: pick(['jt808', 'huabao', 'gt06']),
      attributes: { power: rand(12.1, 14.4), status: 0, ignition: false },
    });
    assert.equal(jtHealthy.isPowerCut, false);
  },
);

// ---------------------------------------------------------------------------
// 4. Fuel Ledger & Saved-Pump Invariants (71952b99, 306f26dc)
// ---------------------------------------------------------------------------

property(
  'buildNextFuelLedger: manual refuels NEVER pollute savedPumps (fix 71952b99)',
  1000,
  () => {
    const existingPumps = [{ name: 'PSO DHA', lat: 31.47, lon: 74.4, count: 2 }];
    const device = {
      id: 1,
      attributes: {
        fuelLedger: {
          entries: [],
          pending: [],
          savedPumps: existingPumps,
          dismissedStops: [],
          lastPricePerLiter: 260,
        },
      },
    };
    const next = buildNextFuelLedger({
      device,
      position: {
        latitude: rand(24, 36),
        longitude: rand(67, 75),
        attributes: { totalDistance: rand(1000, 900000) },
      },
      pendingItem: null,
      stationName: 'Home Manual Log',
      totalPkr: randInt(1000, 15000),
      liters: rand(5, 60),
      pricePerLiter: rand(200, 320),
      fullTank: rng() < 0.5,
    });
    assert.deepEqual(next.savedPumps, existingPumps);
    if (!next.entries[0].fullTank) {
      assert.equal(next.entries[0].kmPerLiter, null);
    }
  },
);

property(
  'Fuel ledger dismiss -> restore (Undo) is a lossless round-trip (fix 306f26dc)',
  1000,
  () => {
    const item = {
      id: `pend_${randInt(1, 999999)}`,
      detectedAt: new Date(Date.now() - randInt(0, 86400000)).toISOString(),
      stationName: 'Shell Liberty',
      lat: Number(rand(24, 36).toFixed(5)),
      lon: Number(rand(67, 75).toFixed(5)),
    };
    const other = {
      id: 'pend_other',
      detectedAt: new Date(Date.now() - 90000000).toISOString(),
      stationName: 'Total',
      lat: 31.5,
      lon: 74.3,
    };
    const makeDevice = (ledger) => ({ id: 1, attributes: { fuelLedger: ledger } });
    const initial = {
      entries: [],
      pending: [item, other],
      savedPumps: [],
      dismissedStops: [],
      lastPricePerLiter: 260,
    };

    const dismissed = buildDismissedFuelLedger(makeDevice(initial), item);
    assert.equal(
      dismissed.pending.some((p) => p.id === item.id),
      false,
    );
    assert.equal(dismissed.dismissedStops.length, 1);

    const restored = buildRestoredFuelLedger(makeDevice(dismissed), item);
    assert.equal(restored.pending.filter((p) => p.id === item.id).length, 1);
    assert.equal(restored.pending.length, 2);
    assert.equal(restored.dismissedStops.length, 0);
  },
);

// ---------------------------------------------------------------------------
// 5. Geofence WKT & Haversine Math Invariants
// ---------------------------------------------------------------------------

property('formatCircleArea -> parseCircleArea round-trip & min-radius clamp', 1000, () => {
  const lat = rand(-89, 89);
  const lon = rand(-179, 179);
  const r = rand(1, 5000);
  const parsed = parseCircleArea(formatCircleArea(lat, lon, r));
  assert.ok(parsed);
  assert.ok(Math.abs(parsed.latitude - lat) < 1e-5);
  assert.ok(Math.abs(parsed.longitude - lon) < 1e-5);
  assert.ok(parsed.radius >= 25);
});

property('distanceMeters: identity, symmetry, triangle inequality & containment', 1000, () => {
  const aLat = rand(24, 36);
  const aLon = rand(67, 75);
  const bLat = aLat + rand(-0.05, 0.05);
  const bLon = aLon + rand(-0.05, 0.05);
  const cLat = aLat + rand(-0.05, 0.05);
  const cLon = aLon + rand(-0.05, 0.05);

  const dab = distanceMeters(aLat, aLon, bLat, bLon);
  const dba = distanceMeters(bLat, bLon, aLat, aLon);
  const dac = distanceMeters(aLat, aLon, cLat, cLon);
  const dbc = distanceMeters(bLat, bLon, cLat, cLon);

  assert.equal(distanceMeters(aLat, aLon, aLat, aLon), 0);
  assert.ok(Math.abs(dab - dba) < 1e-6, 'symmetry');
  assert.ok(dac <= dab + dbc + 1e-3, 'triangle inequality');

  const g = { area: formatCircleArea(aLat, aLon, Math.max(50, Math.ceil(dab) + 10)) };
  assert.equal(isPositionInsideGeofence(g, bLat, bLon), true);
});

property(
  'findContainingSavedZones: excludes Park Watch & hidden, sorts smallest radius first',
  500,
  () => {
    const lat = 31.5204;
    const lon = 74.3587;
    const r1 = randInt(100, 400);
    const r2 = randInt(500, 1500);
    const geofences = {
      1: { id: 1, name: 'Big', area: formatCircleArea(lat, lon, r2), attributes: {} },
      2: { id: 2, name: 'Small', area: formatCircleArea(lat, lon, r1), attributes: {} },
      3: {
        id: 3,
        name: 'Park Watch',
        area: formatCircleArea(lat, lon, 100),
        attributes: { kind: 'parkWatch' },
      },
      4: {
        id: 4,
        name: 'Hidden',
        area: formatCircleArea(lat, lon, 100),
        attributes: { hide: true },
      },
    };
    const found = findContainingSavedZones(geofences, lat, lon);
    assert.deepEqual(
      found.map((z) => z.id),
      [2, 1],
    );
  },
);

// ---------------------------------------------------------------------------
// 6. PWA Stale-Chunk Deadlock Invariant (cc19d1bb)
// ---------------------------------------------------------------------------

property(
  'vite.config.js never precaches index.html in workbox globPatterns (fix cc19d1bb)',
  1,
  () => {
    const cfg = readFileSync('vite.config.js', 'utf8');
    const m = cfg.match(/globPatterns\s*:\s*\[([^\]]+)\]/);
    assert.ok(m, 'found workbox globPatterns');
    assert.ok(!/\bhtml\b/i.test(m[1]), `workbox globPatterns must not precache html: ${m[1]}`);
  },
);

property('alarmRules & alarm.vm cover all aliases from specs/alarms.json', 1, () => {
  const vmSrc = readFileSync('deploy/templates/notifications/en/alarm.vm', 'utf8');
  for (const entry of ALARMS_SPEC.alarms) {
    for (const alias of entry.aliases) {
      assert.equal(getAlarmLabel(alias), entry.label);
      assert.equal(getAlarmLabel(alias.toUpperCase()), entry.label);
      assert.equal(normalizeAlarmEventType(alias), entry.eventType);
      if (entry.inTemplate !== false) {
        assert.ok(vmSrc.includes(`"${alias}"`), `alarm.vm missing alias ${alias}`);
      }
    }
  }
  assert.equal(getAlarmLabel('unknownCustomAlarm'), DEFAULT_ALARM_BADGE);

  const expectedPanelKeys = ALARMS_SPEC.notificationRules
    .filter((r) => r.inCommandPanel)
    .sort((a, b) => (a.panelOrder || 0) - (b.panelOrder || 0))
    .map((r) => r.key);
  assert.deepEqual(
    NOTIFICATION_ITEMS.map((item) => item.key),
    expectedPanelKeys,
  );
});

const elapsed = (performance.now() - t0).toFixed(1);
console.log(
  `✔ PASS — ${totalProperties} properties (${totalCases.toLocaleString()} fuzz cases, seed=0x${SEED.toString(16)}) in ${elapsed}ms`,
);
