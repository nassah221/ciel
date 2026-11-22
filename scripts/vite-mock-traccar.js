import { WebSocketServer } from 'ws';

/**
 * Stateful in-memory Traccar API mock plugin for Vite (`VITE_MOCK_API=1`).
 *
 * Eliminates `502 Bad Gateway` errors when running local UI dev/QA without a
 * live Traccar backend on `localhost:8082`. Zero impact on production builds
 * or normal proxy mode when `VITE_MOCK_API` is unset.
 */

const buildInitialState = () => {
  const now = Date.now();
  const iso = (offsetMs) => new Date(now + offsetMs).toISOString();

  return {
    server: {
      id: 1,
      registration: false,
      readonly: false,
      deviceReadonly: false,
      map: 'openFreeMap',
      latitude: 24.95546,
      longitude: 67.04731,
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
    devices: [
      {
        id: 1,
        name: 'My Passo',
        uniqueId: '7026244941',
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
                id: 'pf_highfly_1',
                stationName: 'Highfly Shell Filling Station',
                lat: 24.95546,
                lon: 67.04731,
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
        latitude: 24.95546,
        longitude: 67.04731,
        speed: 0,
        course: 90,
        address: 'Highfly Shell, C-181 Block J North Nazimabad, Karachi',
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
  };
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
  const state = buildInitialState();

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

      if (url === '/api/positions') return sendJson(res, state.positions);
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

      // Reports, groups, drivers, notifications, commands, etc. -> clean empty arrays
      return sendJson(res, []);
    });
  };

  const attachSocket = (httpServer) => {
    if (!httpServer) return;
    const wss = new WebSocketServer({ noServer: true });
    httpServer.on('upgrade', (req, socket, head) => {
      const path = (req.url || '').split('?')[0];
      if (!path.endsWith('/api/socket')) return;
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
