import { WebSocketServer } from 'ws';

/**
 * Stateful in-memory Traccar API mock plugin for Vite (`VITE_MOCK_API=1`).
 *
 * Supports `?data=demo|worst|empty` (via URL query / Referer and `POST /api/__mock_mode`)
 * for local `/break-ui` adversarial stress testing. Zero impact on production builds.
 */

const buildDemoState = () => {
  const now = Date.now();
  const iso = (offsetMs) => new Date(now + offsetMs).toISOString();
  // Keep morning/midday demo trips strictly after PKT (UTC+5) midnight so ActivityRibbon is populated at any hour.
  const pktOffsetMs = 5 * 3600 * 1000;
  const pktNow = new Date(now + pktOffsetMs);
  const pktMidnightUtcMs =
    Date.UTC(pktNow.getUTCFullYear(), pktNow.getUTCMonth(), pktNow.getUTCDate()) - pktOffsetMs;
  const elapsedTodayMs = Math.max(20 * 60 * 1000, now - pktMidnightUtcMs);
  const trip1Start = pktMidnightUtcMs + Math.round(elapsedTodayMs * 0.22);
  const trip1End = pktMidnightUtcMs + Math.round(elapsedTodayMs * 0.36);
  const trip2Start = pktMidnightUtcMs + Math.round(elapsedTodayMs * 0.65);
  const trip2End = Math.max(trip2Start + 10 * 60 * 1000, now - 25 * 60 * 1000);
  const tIso = (ms) => new Date(ms).toISOString();

  return {
    server: {
      id: 1,
      registration: false,
      readonly: false,
      deviceReadonly: false,
      map: 'openFreeMap',
      latitude: 24.80795,
      longitude: 67.03684,
      zoom: 16,
      attributes: {
        positionItems: 'speed,power,ignition,dailyDistance,address',
        speedUnit: 'kmh',
      },
    },
    user: {
      id: 2,
      name: 'Hassan',
      email: 'hassan@traccar.local',
      administrator: false,
      readonly: false,
      deviceReadonly: false,
      attributes: {
        darkMode: true,
        map: 'openFreeMap',
      },
    },
    devices: [
      {
        id: 1,
        name: 'My Passo',
        uniqueId: '7000000001',
        status: 'online',
        category: 'car',
        lastUpdate: iso(-2 * 60 * 1000),
        positionId: 101,
        attributes: {
          timezone: 'Asia/Karachi',
          fuelLedger: {
            lastPricePerLiter: 275,
            pending: [
              {
                id: 'pf_tauheed_1',
                stationName: 'Pakistan State Oil - Tauheed Commercial',
                lat: 24.80795,
                lon: 67.03684,
                detectedAt: iso(-2 * 60 * 1000),
                stoppedDurationSec: 90,
                gpsOdometerKm: 14820.4,
                distanceSinceLastKm: 284.6,
                source: 'catalog',
              },
            ],
            entries: [
              {
                id: 'fl_mock_1',
                loggedAt: iso(-7 * 86400 * 1000),
                stationName: 'Shell Shahrah-e-Faisal',
                lat: 24.8615,
                lon: 67.0694,
                totalPkr: 5300,
                liters: 19.2,
                pricePerLiter: 276.0,
                fullTank: true,
                gpsOdometerKm: 14535.8,
                distanceKm: 284.2,
                dashOdometerKm: null,
                kmPerLiter: 14.8,
                costPerKm: 18.65,
              },
              {
                id: 'fl_mock_2',
                loggedAt: iso(-15 * 86400 * 1000),
                stationName: 'PSO Clifton',
                lat: 24.8138,
                lon: 67.0301,
                totalPkr: 4500,
                liters: 16.4,
                pricePerLiter: 274.4,
                fullTank: true,
                gpsOdometerKm: 14251.6,
                distanceKm: 252.6,
                dashOdometerKm: null,
                kmPerLiter: 15.4,
                costPerKm: 17.81,
              },
            ],
            savedPumps: [{ name: 'PSO Clifton', lat: 24.8138, lon: 67.0301 }],
            dismissedStops: [],
          },
        },
      },
    ],
    positions: [
      {
        id: 101,
        deviceId: 1,
        latitude: 24.80795,
        longitude: 67.03684,
        speed: 0,
        course: 90,
        address: 'Tauheed Commercial, Phase 5 DHA, Karachi',
        fixTime: iso(-2 * 60 * 1000),
        deviceTime: iso(-2 * 60 * 1000),
        serverTime: iso(-2 * 60 * 1000),
        attributes: {
          ignition: false,
          power: 12.6,
          batteryLevel: 100,
          totalDistance: 14820400,
          distance: 0,
          status: 4294967295,
        },
      },
    ],
    geofences: [
      {
        id: 10,
        name: 'Home',
        area: 'CIRCLE (24.8615 67.0694, 120)',
        attributes: { kind: 'savedZone' },
      },
    ],
    summary: [
      {
        deviceId: 1,
        distance: 18200,
        endOdometer: 14820400,
        maxSpeed: 31.3,
        engineHours: 2940000,
      },
    ],
    events: [
      { id: 801, deviceId: 1, type: 'ignitionOn', eventTime: tIso(trip1Start) },
      { id: 802, deviceId: 1, type: 'ignitionOff', eventTime: tIso(trip1End) },
      { id: 803, deviceId: 1, type: 'ignitionOn', eventTime: tIso(trip2Start) },
      { id: 804, deviceId: 1, type: 'ignitionOff', eventTime: tIso(trip2End) },
    ],
    trips: [
      {
        deviceId: 1,
        startTime: tIso(trip1Start),
        endTime: tIso(trip1End),
        distance: 11400,
        duration: Math.max(60000, trip1End - trip1Start),
        maxSpeed: 31.3,
      },
      {
        deviceId: 1,
        startTime: tIso(trip2Start),
        endTime: tIso(trip2End),
        distance: 6800,
        duration: Math.max(60000, trip2End - trip2Start),
        maxSpeed: 26.5,
      },
    ],
    stops: [
      {
        deviceId: 1,
        startTime: tIso(trip2End),
        endTime: iso(0),
        duration: Math.max(60000, now - trip2End),
      },
    ],
    replayPositions: Array.from({ length: 64 }, (_, idx) => {
      const progress = idx / 63;
      const fixMs = trip1Start + Math.round(progress * Math.max(600000, trip2End - trip1Start));
      const parkedSeg = idx < 10 || (idx >= 28 && idx <= 36) || idx > 56;
      const wave = Math.max(0, Math.sin(((idx - 10) / 46) * Math.PI * 2.2));
      const speedKnots = parkedSeg ? 0 : Math.round((12 + wave * 20) * 10) / 10;
      return {
        id: 1100 + idx,
        deviceId: 1,
        latitude: 24.80795 - idx * 0.0007,
        longitude: 67.03684 + idx * 0.00045,
        speed: speedKnots,
        course: 145,
        address:
          idx < 32
            ? 'Tauheed Commercial, Phase 5 DHA, Karachi'
            : 'Shahrah-e-Faisal Service Rd, Karachi',
        fixTime: tIso(fixMs),
        deviceTime: tIso(fixMs),
        serverTime: tIso(fixMs),
        attributes: {
          ignition: !parkedSeg,
          power: parkedSeg ? 12.6 : 14.1,
          sat: 18,
          status: 4294967295,
        },
      };
    }),
  };
};

const buildWorstCaseState = () => {
  const now = Date.now();
  const iso = (offsetMs) => new Date(now + offsetMs).toISOString();
  const old12dMs = -(12 * 86400 + 4 * 3600 + 18 * 60) * 1000;
  const parked7h52mMs = -(7 * 3600 + 52 * 60) * 1000;
  const offline11moMs = -335 * 86400 * 1000;

  return {
    server: {
      id: 1,
      registration: false,
      readonly: false,
      deviceReadonly: false,
      map: 'openFreeMap',
      latitude: 24.80795,
      longitude: 67.03684,
      zoom: 16,
      attributes: {
        positionItems:
          'speed,power,ignition,dailyDistance,totalDistance,sat,rssi,batteryLevel,hours,course,address',
      },
    },
    user: {
      id: 2,
      name: 'Aleksandra Wiśniewska-Kowalczyk',
      email: 'bartholomew.fitzgerald@northwind-industries-holdings.example.com',
      administrator: true,
      readonly: false,
      deviceReadonly: false,
      attributes: {
        darkMode: true,
        map: 'openFreeMap',
      },
    },
    devices: [
      {
        id: 1,
        name: 'My Passo X-Moda — Aleksandra Wiśniewska-Kowalczyk (Clifton Fleet Unit 01)',
        uniqueId: '359710049284715',
        status: 'online',
        category: 'car',
        phone: '+92-300-5550199',
        model: 'SinoTrack ST-906L 4G LTE OBD/Hardwired Tracker (Rev 4.2)',
        contact: 'aleksandra.wisniewska-kowalczyk@northwind-industries-holdings.example.com',
        lastUpdate: iso(old12dMs),
        positionId: 101,
        attributes: {
          timezone: 'Asia/Karachi',
          fuelSchedule: { enabled: true, cutTime: '23:30', restoreTime: '06:00' },
          fuelLedger: {
            lastPricePerLiter: 275.5,
            pending: [
              {
                id: 'pf_worst_1',
                stationName:
                  'PSO & Shell Flagship Service Complex — Shahrah-e-Faisal Block-6 Terminal',
                lat: 24.80795,
                lon: 67.03684,
                detectedAt: iso(old12dMs),
                stoppedDurationSec: 480,
                gpsOdometerKm: 987654.3,
                distanceSinceLastKm: 1284.7,
                source: 'catalog',
              },
              {
                id: 'pf_worst_2',
                stationName: 'Total Parco Clifton Block 4',
                lat: 24.8157,
                lon: 67.0312,
                detectedAt: iso(-1 * 86400 * 1000),
                stoppedDurationSec: 210,
                gpsOdometerKm: 986369.6,
                distanceSinceLastKm: 312.4,
                source: 'catalog',
              },
              {
                id: 'pf_worst_3',
                stationName: 'Attock Petroleum Sakhi Hasan',
                lat: 24.8615,
                lon: 67.0694,
                detectedAt: iso(-2 * 86400 * 1000),
                stoppedDurationSec: 185,
                gpsOdometerKm: 986057.2,
                distanceSinceLastKm: 275.0,
                source: 'catalog',
              },
              {
                id: 'pf_worst_4',
                stationName: 'Hascol Service Station Gulshan',
                lat: 24.9204,
                lon: 67.0942,
                detectedAt: iso(-3 * 86400 * 1000),
                stoppedDurationSec: 240,
                gpsOdometerKm: 985782.2,
                distanceSinceLastKm: 290.5,
                source: 'catalog',
              },
              {
                id: 'pf_worst_5',
                stationName: 'Caltex Karsaz Express',
                lat: 24.8788,
                lon: 67.0815,
                detectedAt: iso(-4 * 86400 * 1000),
                stoppedDurationSec: 195,
                gpsOdometerKm: 985491.7,
                distanceSinceLastKm: 260.1,
                source: 'catalog',
              },
              {
                id: 'pf_worst_6',
                stationName: 'Shell Rashid Minhas Road',
                lat: 24.9125,
                lon: 67.1102,
                detectedAt: iso(-5 * 86400 * 1000),
                stoppedDurationSec: 170,
                gpsOdometerKm: 985231.6,
                distanceSinceLastKm: 244.8,
                source: 'catalog',
              },
            ],
            entries: [
              {
                id: 'fl_worst_1',
                loggedAt: iso(-7 * 86400 * 1000),
                stationName: 'Shell Shahrah-e-Faisal',
                lat: 24.8615,
                lon: 67.0694,
                totalPkr: 15500,
                liters: 56.26,
                pricePerLiter: 275.5,
                fullTank: true,
                gpsOdometerKm: 986369.6,
                distanceKm: 785.4,
                dashOdometerKm: null,
                kmPerLiter: 13.96,
                costPerKm: 19.74,
              },
            ],
            savedPumps: [{ name: 'PSO Clifton', lat: 24.8138, lon: 67.0301 }],
            dismissedStops: [],
          },
        },
      },
      {
        id: 2,
        name: 'X',
        uniqueId: '7000000003',
        status: 'offline',
        category: 'motorcycle',
        lastUpdate: iso(offline11moMs),
        positionId: 102,
        attributes: {
          timezone: 'Asia/Karachi',
        },
      },
      {
        id: 3,
        name: '🚐 Đặng Thị Ngọc Hân — Delivery Sprinter',
        uniqueId: '864290041239876',
        status: 'online',
        category: 'van',
        phone: '+92-321-5550144',
        model: 'SinoTrack-ST-906L-GPS-GPRS-4G-LTE-Vehicle-Tracker-Waterproof-Relay-Edition',
        contact: 'bartholomew.fitzgerald@northwind-industries-holdings.example.com',
        lastUpdate: iso(parked7h52mMs),
        positionId: 103,
        attributes: {
          timezone: 'Asia/Karachi',
          fuelLedger: {
            lastPricePerLiter: 275,
            pending: [
              {
                id: 'pf_worst_7',
                stationName: 'PSO Defence Phase VI',
                lat: 24.8138,
                lon: 67.0301,
                detectedAt: iso(-8 * 3600 * 1000),
                stoppedDurationSec: 200,
                gpsOdometerKm: 41250.8,
                distanceSinceLastKm: 318.2,
                source: 'catalog',
              },
              {
                id: 'pf_worst_8',
                stationName: 'Total Gizri Boulevard',
                lat: 24.8211,
                lon: 67.0419,
                detectedAt: iso(-2 * 86400 * 1000),
                stoppedDurationSec: 165,
                gpsOdometerKm: 40932.6,
                distanceSinceLastKm: 289.4,
                source: 'catalog',
              },
              {
                id: 'pf_worst_9',
                stationName: 'Shell Teen Talwar',
                lat: 24.8321,
                lon: 67.0329,
                detectedAt: iso(-4 * 86400 * 1000),
                stoppedDurationSec: 190,
                gpsOdometerKm: 40643.2,
                distanceSinceLastKm: 264.0,
                source: 'catalog',
              },
            ],
            entries: [],
            savedPumps: [],
            dismissedStops: [],
          },
        },
      },
      {
        id: 4,
        name: 'نور الهدى عبد الرحمن — <b>Fleet &amp; Ops</b>',
        uniqueId: '7000000004',
        status: 'online',
        category: 'truck',
        phone: '+92-333-5550188',
        model: 'ST-906L',
        contact: 'ops@sub.department.region.example.test',
        lastUpdate: iso(parked7h52mMs),
        positionId: 104,
        attributes: {
          timezone: 'Asia/Karachi',
          fuelLedger: {
            lastPricePerLiter: 275,
            pending: [
              {
                id: 'pf_worst_10',
                stationName: 'PSO Korangi Industrial Area Sector 15',
                lat: 24.892,
                lon: 67.081,
                detectedAt: iso(-9 * 3600 * 1000),
                stoppedDurationSec: 260,
                gpsOdometerKm: 8500.0,
                distanceSinceLastKm: 412.5,
                source: 'catalog',
              },
              {
                id: 'pf_worst_11',
                stationName: 'Byco Landhi Crossing',
                lat: 24.865,
                lon: 67.152,
                detectedAt: iso(-3 * 86400 * 1000),
                stoppedDurationSec: 220,
                gpsOdometerKm: 8087.5,
                distanceSinceLastKm: 390.1,
                source: 'catalog',
              },
              {
                id: 'pf_worst_12',
                stationName: 'Shell Baloch Colony',
                lat: 24.859,
                lon: 67.074,
                detectedAt: iso(-6 * 86400 * 1000),
                stoppedDurationSec: 180,
                gpsOdometerKm: 7697.4,
                distanceSinceLastKm: 355.0,
                source: 'catalog',
              },
            ],
            entries: [],
            savedPumps: [],
            dismissedStops: [],
          },
        },
      },
    ],
    positions: [
      {
        id: 101,
        deviceId: 1,
        latitude: 24.80795,
        longitude: 67.03684,
        speed: 74.5,
        course: 315,
        address:
          'شیل پمپ، بلاک ۴ کلفٹن — Pakistan State Oil - Tauheed Commercial, Tauheed Commercial Area, Karachi 74700',
        fixTime: iso(old12dMs),
        deviceTime: iso(old12dMs),
        serverTime: iso(old12dMs),
        geofenceIds: [10],
        attributes: {
          ignition: false,
          power: 11.8,
          batteryLevel: 22,
          charge: false,
          sat: 18,
          rssi: 29,
          alarm: 'lowPower,vibration',
          totalDistance: 987654300,
          distance: 1284700,
          hours: 4622400000,
          status: 4294967295,
        },
      },
      {
        id: 102,
        deviceId: 2,
        latitude: 24.8615,
        longitude: 67.0694,
        speed: 0,
        course: 0,
        address: null,
        fixTime: iso(offline11moMs),
        deviceTime: iso(offline11moMs),
        serverTime: iso(offline11moMs),
        attributes: {
          totalDistance: 0,
          status: 4294967295,
        },
      },
      {
        id: 103,
        deviceId: 3,
        latitude: 24.8138,
        longitude: 67.0301,
        speed: 0,
        course: 180,
        address: 'Plot 14-C, Khayaban-e-Ittehad, Phase VI Defence Housing Authority, Karachi',
        fixTime: iso(parked7h52mMs),
        deviceTime: iso(parked7h52mMs),
        serverTime: iso(parked7h52mMs),
        attributes: {
          ignition: false,
          power: 4.2,
          batteryLevel: 58,
          charge: true,
          sat: 5,
          rssi: 12,
          totalDistance: 41250800,
          distance: 0,
          status: 4160749567,
        },
      },
      {
        id: 104,
        deviceId: 4,
        latitude: 24.892,
        longitude: 67.081,
        speed: 0,
        course: 45,
        address: 'کورنگی انڈسٹریل ایریا، سیکٹر 15 — <b>Korangi Sector 15</b> &amp; Depot',
        fixTime: iso(parked7h52mMs),
        deviceTime: iso(parked7h52mMs),
        serverTime: iso(parked7h52mMs),
        attributes: {
          ignition: false,
          power: 13.8,
          batteryLevel: 95,
          sat: 12,
          rssi: 24,
          totalDistance: 8500000,
          distance: 0,
          status: 4294967295,
        },
      },
    ],
    geofences: [
      {
        id: 10,
        name: 'Clifton Block 4 & Tauheed Commercial Station Commercial Zone (<b>Main</b>)',
        area: 'CIRCLE (24.80795 67.03684, 250)',
        attributes: { kind: 'savedZone' },
      },
      {
        id: 11,
        name: 'Park Watch',
        area: 'CIRCLE (24.88500 67.07500, 100)',
        attributes: { kind: 'parkWatch', deviceId: 4, armedAt: iso(-3600 * 1000) },
      },
    ],
    summary: [
      {
        deviceId: 1,
        distance: 1284700,
        endOdometer: 987654300,
        maxSpeed: 74.5,
        engineHours: 46224000,
      },
    ],
    events: [
      { id: 901, deviceId: 1, type: 'ignitionOn', eventTime: iso(-13 * 3600 * 1000) },
      { id: 902, deviceId: 1, type: 'ignitionOff', eventTime: iso(parked7h52mMs) },
    ],
    trips: [
      {
        deviceId: 1,
        startTime: iso(-13 * 3600 * 1000),
        endTime: iso(parked7h52mMs),
        distance: 1284700,
        duration: 18480000,
        maxSpeed: 74.5,
      },
    ],
    stops: [
      {
        deviceId: 1,
        startTime: iso(parked7h52mMs),
        endTime: iso(0),
        duration: Math.abs(parked7h52mMs),
      },
    ],
    replayPositions: Array.from({ length: 1050 }, (_, idx) => {
      const parkedChapter = idx < 450;
      const tOffset = parkedChapter
        ? parked7h52mMs + Math.round((idx / 449) * (7 * 3600 + 52 * 60) * 1000)
        : -60 * 60 * 1000 + Math.round(((idx - 450) / 599) * 59 * 60 * 1000);
      return {
        id: 2000 + idx,
        deviceId: 1,
        latitude: 24.80795 + idx * 0.00005,
        longitude: 67.03684 + idx * 0.00005,
        speed: parkedChapter ? 0 : 74.5,
        course: 315,
        address:
          'شیل پمپ، بلاک ۴ کلفٹن — Pakistan State Oil - Tauheed Commercial, Tauheed Commercial Area, Karachi 74700',
        fixTime: iso(tOffset),
        deviceTime: iso(tOffset),
        serverTime: iso(tOffset),
        attributes: {
          ignition: !parkedChapter,
          power: parkedChapter ? 12.1 : 14.2,
          sat: 18,
          status: 4294967295,
        },
      };
    }),
  };
};

const buildEmptyState = () => ({
  server: {
    id: 1,
    registration: false,
    readonly: false,
    deviceReadonly: false,
    map: 'openFreeMap',
    latitude: 24.80795,
    longitude: 67.03684,
    zoom: 16,
    attributes: {
      positionItems: 'speed,power,ignition,dailyDistance,address',
    },
  },
  user: {
    id: 2,
    name: 'Hassan',
    email: 'hassan@traccar.local',
    administrator: false,
    readonly: false,
    deviceReadonly: false,
    attributes: {
      darkMode: true,
      map: 'openFreeMap',
    },
  },
  devices: [],
  positions: [],
  geofences: [],
  summary: [],
  events: [],
  trips: [],
  stops: [],
  replayPositions: [],
});

const buildStateForMode = (mode) => {
  if (mode === 'worst') return buildWorstCaseState();
  if (mode === 'empty') return buildEmptyState();
  return buildDemoState();
};

const extractModeFromHeaderUrl = (raw) => {
  if (!raw || typeof raw !== 'string') return null;
  try {
    const parsed = new URL(raw, 'http://127.0.0.1');
    const val = parsed.searchParams.get('data');
    if (val === 'demo' || val === 'worst' || val === 'empty') return val;
  } catch {
    // ignore malformed referer
  }
  return null;
};

const readBody = (req) =>
  new Promise((resolve) => {
    let data = '';
    req.on('data', (chunk) => {
      data += chunk;
    });
    req.on('end', () => resolve(data));
  });

const sendJson = (res, payload, status = 200) => {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json');
  res.end(JSON.stringify(payload));
};

export default function viteMockTraccar() {
  let activeMode = 'demo';
  let state = buildStateForMode(activeMode);

  const syncMode = (nextMode) => {
    if (!nextMode || nextMode === activeMode) return;
    if (nextMode !== 'demo' && nextMode !== 'worst' && nextMode !== 'empty') return;
    activeMode = nextMode;
    state = buildStateForMode(activeMode);
  };

  const attachMiddleware = (middlewares) => {
    middlewares.use(async (req, res, next) => {
      const rawPath = (req.url || '').split('?')[0];
      const apiIdx = rawPath.indexOf('/api/');
      if (apiIdx < 0 && rawPath !== '/api') {
        next();
        return;
      }
      const url = apiIdx >= 0 ? rawPath.slice(apiIdx) : rawPath;
      const method = (req.method || 'GET').toUpperCase();

      if (url === '/api/__mock_mode') {
        if (method === 'POST') {
          const raw = await readBody(req);
          const body = JSON.parse(raw || '{}');
          if (body?.mode) syncMode(body.mode);
          return sendJson(res, { mode: activeMode });
        }
        return sendJson(res, { mode: activeMode });
      }

      const refMode = extractModeFromHeaderUrl(req.headers.referer);
      if (refMode) syncMode(refMode);

      if (url === '/api/server') return sendJson(res, state.server);
      if (url === '/api/session') return sendJson(res, state.user);

      if (url === '/api/devices' && method === 'GET') {
        return sendJson(res, state.devices);
      }

      const deviceMatch = url.match(/^\/api\/devices\/(\d+)$/);
      if (deviceMatch) {
        const id = Number(deviceMatch[1]);
        if (method === 'PUT') {
          const raw = await readBody(req);
          const updated = JSON.parse(raw || '{}');
          state.devices = state.devices.map((d) => (d.id === id ? { ...d, ...updated, id } : d));
          return sendJson(res, state.devices.find((d) => d.id === id) || updated);
        }
        return sendJson(res, state.devices.find((d) => d.id === id) || {});
      }

      if (url === '/api/positions') {
        if ((req.url || '').includes('from=')) {
          return sendJson(res, state.replayPositions);
        }
        return sendJson(res, state.positions);
      }
      if (url === '/api/geofences') {
        if (method === 'POST') {
          const raw = await readBody(req);
          const created = { id: Date.now(), ...JSON.parse(raw || '{}') };
          state.geofences.push(created);
          return sendJson(res, created);
        }
        return sendJson(res, state.geofences);
      }

      if (url.startsWith('/api/geofences/') && method === 'DELETE') {
        const id = Number(url.split('/').pop());
        state.geofences = state.geofences.filter((g) => g.id !== id);
        res.statusCode = 204;
        return res.end();
      }

      if (url === '/api/permissions') {
        res.statusCode = 204;
        return res.end();
      }

      if (url.startsWith('/api/users/') && method === 'PUT') {
        const raw = await readBody(req);
        const body = JSON.parse(raw || '{}');
        const nextAttrs = { ...(body.attributes || {}) };
        delete nextAttrs.linkedSessions;
        delete nextAttrs.linkedSessionsInitialized;
        state.user = { ...state.user, ...body, attributes: nextAttrs };
        return sendJson(res, state.user);
      }

      if (url === '/api/reports/summary') return sendJson(res, state.summary);
      if (url === '/api/reports/events') return sendJson(res, state.events);
      if (url === '/api/reports/trips') return sendJson(res, state.trips);
      if (url === '/api/reports/stops') return sendJson(res, state.stops);
      if (url === '/api/reports/route') return sendJson(res, state.replayPositions);

      return sendJson(res, []);
    });
  };

  const attachSocket = (httpServer) => {
    if (!httpServer) return;
    const wss = new WebSocketServer({ noServer: true });
    httpServer.on('upgrade', (req, socket, head) => {
      const path = (req.url || '').split('?')[0];
      if (!path.endsWith('/api/socket')) return;
      const refMode = extractModeFromHeaderUrl(req.headers.referer);
      if (refMode) syncMode(refMode);
      wss.handleUpgrade(req, socket, head, (ws) => {
        ws.send(JSON.stringify({ devices: state.devices, positions: state.positions }));
      });
    });
  };

  return {
    name: 'vite-mock-traccar',
    configureServer(server) {
      attachMiddleware(server.middlewares);
      attachSocket(server.httpServer);
    },
    configurePreviewServer(server) {
      attachMiddleware(server.middlewares);
      attachSocket(server.httpServer);
    },
  };
}
