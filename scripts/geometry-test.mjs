#!/usr/bin/env node
/**
 * Headless Chrome CDP Geometry & Layout Invariant Gate.
 *
 * Verifies live rendered geometry via `getBoundingClientRect()` on `dev:mock`
 * across mobile (390×844) and desktop (1280×800) viewports in both dark and
 * light modes with worst-case data (`?data=worst`) and demo data (`?data=demo`).
 *
 * Zero new npm dependencies — uses `ws` (already in devDependencies) + local Chrome.
 * Usage: `npm run test:geom` (or `CHROME_PATH=... node scripts/geometry-test.mjs`).
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { WebSocket } from 'ws';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PORT = Number(process.env.GEOM_PORT || 4179);
const BASE_URL = process.env.GEOM_URL || `http://127.0.0.1:${PORT}`;
const SKIP_SERVER = Boolean(process.env.GEOM_URL);

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function findChromeBinary() {
  const candidates = [
    process.env.CHROME_PATH,
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/Applications/Chromium.app/Contents/MacOS/Chromium',
    '/Applications/Google Chrome Canary.app/Contents/MacOS/Google Chrome Canary',
  ].filter(Boolean);
  for (const bin of candidates) {
    if (fs.existsSync(bin)) return bin;
  }
  for (const cmd of ['google-chrome', 'chromium', 'chromium-browser']) {
    const res = spawnSync('which', [cmd], { encoding: 'utf8' });
    if (res.status === 0 && res.stdout.trim()) return res.stdout.trim();
  }
  throw new Error(
    'No Chrome/Chromium binary found. Install Google Chrome or set CHROME_PATH=/path/to/chrome.',
  );
}

async function waitForHttp(url, timeoutMs = 25000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch {
      // Server still starting
    }
    await sleep(200);
  }
  throw new Error(`Timed out waiting for dev server at ${url}`);
}

class CdpClient {
  constructor(wsUrl) {
    this.ws = new WebSocket(wsUrl);
    this.nextId = 1;
    this.pending = new Map();
    this.listeners = new Map();
  }

  async connect() {
    await new Promise((resolve, reject) => {
      this.ws.once('open', resolve);
      this.ws.once('error', reject);
    });
    this.ws.on('message', (raw) => {
      const msg = JSON.parse(String(raw));
      if (msg.id) {
        const entry = this.pending.get(msg.id);
        if (!entry) return;
        this.pending.delete(msg.id);
        if (msg.error) entry.reject(new Error(msg.error.message || JSON.stringify(msg.error)));
        else entry.resolve(msg.result);
      } else if (msg.method) {
        const set = this.listeners.get(msg.method);
        if (set) {
          for (const fn of [...set]) fn(msg.params);
        }
      }
    });
  }

  on(method, fn) {
    if (!this.listeners.has(method)) this.listeners.set(method, new Set());
    this.listeners.get(method).add(fn);
  }

  off(method, fn) {
    this.listeners.get(method)?.delete(fn);
  }

  once(method, fn) {
    const wrapped = (params) => {
      this.off(method, wrapped);
      fn(params);
    };
    this.on(method, wrapped);
    return () => this.off(method, wrapped);
  }

  send(method, params = {}) {
    const id = this.nextId;
    this.nextId += 1;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }

  async evaluate(expression) {
    const res = await this.send('Runtime.evaluate', {
      expression,
      awaitPromise: true,
      returnByValue: true,
    });
    if (res.exceptionDetails) {
      const desc =
        res.exceptionDetails.exception?.description ||
        res.exceptionDetails.text ||
        'Runtime evaluation exception';
      throw new Error(desc);
    }
    return res.result?.value;
  }

  close() {
    try {
      this.ws.close();
    } catch {
      // ignore
    }
  }
}

async function launchChrome(chromeBin, userDataDir) {
  const args = [
    '--headless=new',
    '--use-gl=angle',
    '--use-angle=swiftshader',
    '--enable-webgl',
    '--ignore-gpu-blocklist',
    '--no-first-run',
    '--no-default-browser-check',
    '--disable-background-networking',
    '--disable-default-apps',
    '--mute-audio',
    '--remote-debugging-port=0',
    `--user-data-dir=${userDataDir}`,
    'about:blank',
  ];
  const proc = spawn(chromeBin, args, { stdio: ['ignore', 'pipe', 'pipe'] });
  const wsEndpoint = await new Promise((resolve, reject) => {
    let stderr = '';
    const timer = setTimeout(() => {
      reject(new Error(`Chrome DevTools failed to start.\n${stderr}`));
    }, 15000);
    const onData = (chunk) => {
      stderr += chunk.toString();
      const match = stderr.match(/DevTools listening on (ws:\/\/[^\s]+)/);
      if (match) {
        clearTimeout(timer);
        resolve(match[1]);
      }
    };
    proc.stderr.on('data', onData);
    proc.once('exit', (code) => {
      clearTimeout(timer);
      reject(new Error(`Chrome exited prematurely with code ${code}.\n${stderr}`));
    });
  });

  const parsed = new URL(wsEndpoint);
  const targetsRes = await fetch(`http://127.0.0.1:${parsed.port}/json/list`);
  const targets = await targetsRes.json();
  let pageTarget = targets.find((t) => t.type === 'page');
  if (!pageTarget) {
    const newRes = await fetch(`http://127.0.0.1:${parsed.port}/json/new?about:blank`, {
      method: 'PUT',
    });
    pageTarget = await newRes.json();
  }
  const client = new CdpClient(pageTarget.webSocketDebuggerUrl);
  await client.connect();
  await client.send('Page.enable');
  await client.send('Runtime.enable');
  await client.send('DOM.enable');
  await client.send('Network.enable');
  return { proc, client };
}

function rectsOverlap(a, b, tol = 1) {
  return !(
    a.right <= b.left + tol ||
    b.right <= a.left + tol ||
    a.bottom <= b.top + tol ||
    b.bottom <= a.top + tol
  );
}

const failures = [];
const passes = [];

const check = (name, ok, detail = '') => {
  if (ok) {
    passes.push(name);
    process.stdout.write(`  ✓ ${name}\n`);
  } else {
    const msg = detail ? `${name}: ${detail}` : name;
    failures.push(msg);
    process.stderr.write(`  ✗ ${msg}\n`);
  }
};

async function setViewport(client, width, height, mobile) {
  await client.send('Emulation.setDeviceMetricsOverride', {
    width,
    height,
    deviceScaleFactor: mobile ? 2 : 1,
    mobile,
  });
}

async function waitForSettledCard(client, timeoutMs = 4000, expectedCollapsed = null) {
  const start = Date.now();
  let prev = null;
  while (Date.now() - start < timeoutMs) {
    const cur = await measureRects(client);
    const morphing = await client.evaluate(
      `Boolean(document.querySelector('[data-sheet-morphing="true"]'))`,
    );
    const detentMatches = expectedCollapsed === null || cur.collapsed === expectedCollapsed;
    if (!morphing && detentMatches && cur.card && cur.card.bottom <= cur.innerHeight + 1) {
      if (
        prev &&
        Math.abs(cur.card.top - prev.top) <= 0.5 &&
        Math.abs(cur.card.height - prev.height) <= 0.5
      ) {
        return cur;
      }
      prev = cur.card;
    } else {
      prev = null;
    }
    await sleep(100);
  }
  return measureRects(client);
}

async function navigateAndWait(client, url, diag) {
  const domLoaded = new Promise((resolve) => {
    let cancel = null;
    const timer = setTimeout(() => {
      cancel?.();
      resolve();
    }, 6000);
    cancel = client.once('Page.domContentEventFired', () => {
      clearTimeout(timer);
      resolve();
    });
  });
  await client.send('Page.navigate', { url });
  await domLoaded;
  const ready = await client.evaluate(`
    new Promise((resolve) => {
      const deadline = Date.now() + 20000;
      const poll = () => {
        const handle = document.querySelector('[data-sheet-handle="true"]');
        const controls = document.querySelector('[data-testid="map-location-controls"]');
        if (handle && controls) {
          const card = document.querySelector('[data-testid="status-card"]') || handle.closest('.MuiCard-root');
          if (card && card.getBoundingClientRect().height > 80) {
            resolve({ ok: true });
            return;
          }
        }
        if (Date.now() > deadline) {
          resolve({
            ok: false,
            href: location.href,
            readyState: document.readyState,
            rootHtml: document.getElementById('root')?.innerHTML?.slice(0, 200) || '',
            body: document.body?.innerText?.slice(0, 200) || '',
          });
          return;
        }
        setTimeout(poll, 100);
      };
      poll();
    })
  `);
  if (!ready?.ok) {
    throw new Error(
      `Page failed to mount StatusCard at ${url}: ${JSON.stringify({
        ready,
        runtimeErrors: diag.runtimeErrors.slice(-5),
        consoleErrors: diag.consoleErrors.slice(-8),
        networkErrors: diag.networkErrors.slice(-8),
        viteStderr: diag.viteStderr.slice(-8),
      })}`,
    );
  }
  await waitForSettledCard(client);
}

async function measureRects(client) {
  return client.evaluate(`
    (() => {
      const r = (el) => {
        if (!el) return null;
        const b = el.getBoundingClientRect();
        return {
          left: Math.round(b.left * 10) / 10,
          top: Math.round(b.top * 10) / 10,
          right: Math.round(b.right * 10) / 10,
          bottom: Math.round(b.bottom * 10) / 10,
          width: Math.round(b.width * 10) / 10,
          height: Math.round(b.height * 10) / 10,
        };
      };
      const handle = document.querySelector('[data-sheet-handle="true"]');
      const card = document.querySelector('[data-testid="status-card"]') || handle?.closest('.MuiCard-root') || null;
      const nav = document.querySelector('nav[aria-label="Main navigation"]');
      const controls = document.querySelector('[data-testid="map-location-controls"]');
      const desktopDock = document.querySelector('[data-testid="desktop-collapsed-nav-dock"]');
      return {
        scrollWidth: document.documentElement.scrollWidth,
        innerWidth: window.innerWidth,
        innerHeight: window.innerHeight,
        collapsed: handle?.getAttribute('aria-expanded') === 'false',
        card: r(card),
        handle: r(handle),
        nav: r(nav),
        controls: r(controls),
        desktopDock: r(desktopDock),
      };
    })()
  `);
}

async function runCase(client, diag, { label, width, height, mobile, dark, dataMode, testCycles }) {
  process.stdout.write(`\n[${label}]\n`);
  await setViewport(client, width, height, mobile);
  const url = `${BASE_URL}/?data=${dataMode}&theme=${dark ? 'dark' : 'light'}`;
  await navigateAndWait(client, url, diag);

  const initial = await measureRects(client);

  // G1: Zero horizontal overflow
  check(
    `${label} G1 zero horizontal overflow`,
    initial.scrollWidth <= initial.innerWidth + 1,
    `scrollWidth=${initial.scrollWidth} > innerWidth=${initial.innerWidth}`,
  );

  check(
    `${label} StatusCard & MapLocationControls mounted`,
    Boolean(initial.card && initial.controls),
  );

  if (mobile) {
    const cssSpine = await client.evaluate(`
      (() => {
        const s = getComputedStyle(document.documentElement);
        return {
          ctrlSize: s.getPropertyValue('--ciel-ctrl-size').trim(),
          glassBlurSheet: s.getPropertyValue('--ciel-glass-blur-sheet').trim(),
          pageBg: s.getPropertyValue('--ciel-page-bg').trim(),
        };
      })()
    `);
    check(
      `${label} CSS token spine published on :root`,
      cssSpine.ctrlSize === '44px' && Boolean(cssSpine.glassBlurSheet) && Boolean(cssSpine.pageBg),
      JSON.stringify(cssSpine),
    );
  }

  if (mobile) {
    check(`${label} mobile BottomMenu mounted`, Boolean(initial.nav));
    if (initial.card && initial.nav && initial.controls) {
      check(
        `${label} G2 StatusCard clears floating navbar`,
        initial.card.bottom <= initial.nav.top + 1,
        `card.bottom=${initial.card.bottom} > nav.top=${initial.nav.top}`,
      );
      check(
        `${label} G2 MapLocationControls clear StatusCard`,
        initial.controls.bottom <= initial.card.top + 1,
        `controls.bottom=${initial.controls.bottom} > card.top=${initial.card.top}`,
      );
      check(
        `${label} G2 navbar inside viewport bounds`,
        initial.nav.bottom <= height + 1 && initial.nav.left >= 0 && initial.nav.right <= width + 1,
        JSON.stringify(initial.nav),
      );
    }

    if (testCycles && initial.card) {
      const expandedH = initial.card.height;
      // Collapse to Mini Peek (if card has extra metrics, 1st tap cycles expanded -> expandedFull,
      // 2nd tap cycles expandedFull -> collapsed).
      await client.evaluate(`
        document.querySelector('[data-sheet-handle="true"]')?.click();
      `);
      let col1 = await waitForSettledCard(client, 1500, true);
      if (!col1.collapsed) {
        await client.evaluate(`
          document.querySelector('[data-sheet-handle="true"]')?.click();
        `);
        col1 = await waitForSettledCard(client, 2000, true);
      }
      await sleep(140);
      const col2 = await measureRects(client);

      check(
        `${label} G3 collapse enters peek state`,
        Boolean(col1.collapsed && col1.card && col1.card.height < expandedH - 40),
        `collapsed=${col1.collapsed} peekH=${col1.card?.height} expandedH=${expandedH}`,
      );
      if (col1.card && col2.card && col1.nav && col1.controls) {
        const topDelta = Math.abs(col2.card.top - col1.card.top);
        const hDelta = Math.abs(col2.card.height - col1.card.height);
        check(
          `${label} G3 collapse settle zero spring-back (<=1px)`,
          topDelta <= 1 && hDelta <= 1,
          `topDelta=${topDelta}px hDelta=${hDelta}px`,
        );
        check(
          `${label} G3 collapsed peek clears navbar & controls`,
          col2.card.bottom <= col2.nav.top + 1 && col2.controls.bottom <= col2.card.top + 1,
          `card=${JSON.stringify(col2.card)} nav.top=${col2.nav.top} controls.bottom=${col2.controls.bottom}`,
        );
      }

      // Expand back from Mini Peek
      await client.evaluate(`
        document.querySelector('[data-sheet-handle="true"]')?.click();
      `);
      const exp1 = await waitForSettledCard(client, 2000, false);
      await sleep(140);
      const exp2 = await measureRects(client);

      if (exp1.card && exp2.card && exp2.nav && exp2.controls) {
        const topDelta = Math.abs(exp2.card.top - exp1.card.top);
        const hDelta = Math.abs(exp2.card.height - exp1.card.height);
        check(
          `${label} G3 expand settle zero drift (<=1px)`,
          !exp2.collapsed && topDelta <= 1 && hDelta <= 1,
          `collapsed=${exp2.collapsed} topDelta=${topDelta}px hDelta=${hDelta}px`,
        );
        check(
          `${label} G3 expanded card clears navbar & controls`,
          exp2.card.bottom <= exp2.nav.top + 1 && exp2.controls.bottom <= exp2.card.top + 1,
          `card.bottom=${exp2.card.bottom} nav.top=${exp2.nav.top} controls.bottom=${exp2.controls.bottom}`,
        );
      }

      if (dataMode === 'demo') {
        // G3b: Volumetric lighting animation integrity (zero 2x->1x expand flash, zero permanent sprite will-change, zero running sprites while collapsed)
        await client.evaluate(`
          (() => {
            const btns = Array.from(document.querySelectorAll('button'));
            const b = btns.find((el) => el.textContent && el.textContent.includes('48'));
            if (b) b.click();
          })()
        `);
        await sleep(300);
        await client.evaluate(`document.querySelector('[data-sheet-handle="true"]')?.click();`);
        await waitForSettledCard(client, 2000, true);
        await sleep(100);
        const litAudit = await client.evaluate(`
          (() => {
            const card = document.querySelector('[data-testid="status-card"]');
            const sprites = card ? Array.from(card.querySelectorAll('[data-ambient-anim="true"]')) : [];
            const interiorSprites = card
              ? Array.from(card.querySelectorAll('[data-fog-interior="true"] [data-ambient-anim="true"]'))
              : [];
            const headImgs = card ? Array.from(card.querySelectorAll('[data-testid="lamp-fog-head"] img')) : [];
            const headMistSum = headImgs.length >= 3
              ? parseFloat(getComputedStyle(headImgs[1]).opacity || '0') + parseFloat(getComputedStyle(headImgs[2]).opacity || '0')
              : null;
            return {
              spriteCount: sprites.length,
              willChangeCount: sprites.filter((el) => getComputedStyle(el).willChange !== 'auto').length,
              collapsedInteriorRunning: interiorSprites.filter((el) => getComputedStyle(el).animationPlayState === 'running').length,
              collapsedEdgeRunning: sprites.filter((el) => !el.closest('[data-fog-interior="true"]') && getComputedStyle(el).animationPlayState === 'running').length,
              headMistSum: headMistSum === null ? null : Math.round(headMistSum * 1000) / 1000,
            };
          })()
        `);
        check(
          `${label} G3b interior fog paused when collapsed while edge catchlights stay live with 1.0x mist luminance & zero permanent will-change`,
          litAudit.spriteCount > 0 &&
            litAudit.willChangeCount === 0 &&
            litAudit.collapsedInteriorRunning === 0 &&
            litAudit.collapsedEdgeRunning > 0 &&
            litAudit.headMistSum !== null &&
            litAudit.headMistSum <= 1.02,
          JSON.stringify(litAudit),
        );
        await client.evaluate(`document.querySelector('[data-sheet-handle="true"]')?.click();`);
        await waitForSettledCard(client, 2000, false);
      }

      // G4: Dismiss via Escape and re-open via vehicle center button
      await client.evaluate(`
        window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      `);
      await sleep(450);
      const dismissed = await measureRects(client);
      check(
        `${label} G4 dismiss unmounts card and drops controls cleanly above nav`,
        !dismissed.card &&
          Boolean(
            dismissed.controls &&
            dismissed.nav &&
            dismissed.controls.bottom <= dismissed.nav.top + 1,
          ),
        JSON.stringify({ card: dismissed.card, controls: dismissed.controls, nav: dismissed.nav }),
      );

      await client.evaluate(`
        document.querySelector('[data-testid="map-center-vehicle-btn"]')?.click();
      `);
      await sleep(450);
      const reopened = await waitForSettledCard(client, 3000);
      check(
        `${label} G4 re-open restores valid non-overlapping geometry`,
        Boolean(
          reopened.card &&
          reopened.nav &&
          reopened.controls &&
          reopened.card.bottom <= reopened.nav.top + 1 &&
          reopened.controls.bottom <= reopened.card.top + 1,
        ),
        JSON.stringify({ card: reopened.card, controls: reopened.controls, nav: reopened.nav }),
      );

      if (dataMode === 'demo') {
        await client.evaluate(`
          document.querySelector('[aria-label="More vehicle actions"]')?.click();
        `);
        await sleep(260);
        await client.evaluate(`
          (() => {
            const items = Array.from(document.querySelectorAll('[role="menuitem"]'));
            const rulerItem = items.find((el) => el.textContent?.includes('Measure distance'));
            rulerItem?.click();
          })()
        `);
        const afterRuler = await waitForSettledCard(client, 2000, true);
        const rulerHudRect = await client.evaluate(`
          (() => {
            const el = document.querySelector('[data-testid="map-ruler-hud"]');
            if (!el) return null;
            const b = el.getBoundingClientRect();
            return { left: b.left, top: b.top, right: b.right, bottom: b.bottom };
          })()
        `);
        check(
          `${label} G7 Measure distance mounts HUD and ducks StatusCard into Peek without overlap`,
          Boolean(
            afterRuler.collapsed &&
            rulerHudRect &&
            afterRuler.card &&
            !rectsOverlap(rulerHudRect, afterRuler.card),
          ),
          JSON.stringify({
            collapsed: afterRuler.collapsed,
            rulerHudRect,
            card: afterRuler.card,
          }),
        );
        await client.evaluate(`
          window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
        `);
        await sleep(260);
      }
    }
  } else if (initial.card) {
    // G5: Desktop non-overlap
    if (initial.desktopDock) {
      check(
        `${label} G5 StatusCard does not overlap desktop nav dock`,
        !rectsOverlap(initial.card, initial.desktopDock),
        `card=${JSON.stringify(initial.card)} dock=${JSON.stringify(initial.desktopDock)}`,
      );
    }
    if (initial.controls) {
      check(
        `${label} G5 StatusCard does not overlap desktop MapLocationControls`,
        !rectsOverlap(initial.card, initial.controls),
        `card=${JSON.stringify(initial.card)} controls=${JSON.stringify(initial.controls)}`,
      );
    }
  }
}

async function runSlicedRouteCase(client, diag, { route, selector, label, dark }) {
  const themeName = dark ? 'dark' : 'light';
  const modeLabel = `Mobile 390x844 ${dark ? 'Dark' : 'Light'} ${label}`;
  process.stdout.write(`\n[${modeLabel}]\n`);
  await setViewport(client, 390, 844, true);
  const url = `${BASE_URL}${route}?data=worst&theme=${themeName}`;
  await client.send('Page.navigate', { url });
  const ready = await client.evaluate(`
    new Promise((resolve) => {
      const deadline = Date.now() + 20000;
      const poll = () => {
        const el = document.querySelector(${JSON.stringify(selector)});
        if (el) {
          const rect = el.getBoundingClientRect();
          if (rect.width > 0 && rect.height > 0) {
            resolve({
              ok: true,
              scrollWidth: document.documentElement.scrollWidth,
              innerWidth: window.innerWidth,
            });
            return;
          }
        }
        if (Date.now() > deadline) {
          resolve({
            ok: false,
            href: location.href,
            body: document.body?.innerText?.slice(0, 200) || '',
          });
          return;
        }
        setTimeout(poll, 100);
      };
      poll();
    })
  `);
  check(
    `${modeLabel} mounted cleanly`,
    Boolean(ready?.ok),
    ready?.ok ? '' : JSON.stringify({ ready, runtimeErrors: diag.runtimeErrors.slice(-3) }),
  );
  if (ready?.ok) {
    await sleep(150);
    const overflow = await client.evaluate(`
      ({ scrollWidth: document.documentElement.scrollWidth, innerWidth: window.innerWidth })
    `);
    check(
      `${modeLabel} zero horizontal overflow`,
      overflow.scrollWidth <= overflow.innerWidth + 1,
      `scrollWidth=${overflow.scrollWidth} > innerWidth=${overflow.innerWidth}`,
    );
  }
}

async function main() {
  const chromeBin = findChromeBinary();
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ciel-geom-'));
  let viteProc = null;
  let chromeProc = null;
  let client = null;
  const diag = {
    runtimeErrors: [],
    consoleErrors: [],
    networkErrors: [],
    viteStderr: [],
  };

  const cleanup = () => {
    if (client) client.close();
    if (chromeProc && !chromeProc.killed) {
      try {
        chromeProc.kill('SIGKILL');
      } catch {
        // ignore
      }
    }
    if (viteProc && !viteProc.killed) {
      try {
        process.kill(-viteProc.pid, 'SIGKILL');
      } catch {
        try {
          viteProc.kill('SIGKILL');
        } catch {
          // ignore
        }
      }
    }
    try {
      fs.rmSync(userDataDir, { recursive: true, force: true });
    } catch {
      // ignore
    }
  };

  process.on('SIGINT', () => {
    cleanup();
    process.exit(130);
  });
  process.on('SIGTERM', () => {
    cleanup();
    process.exit(143);
  });

  try {
    if (!SKIP_SERVER) {
      const viteBin = path.join(ROOT, 'node_modules/vite/bin/vite.js');
      viteProc = spawn(
        process.execPath,
        [viteBin, '--host', '127.0.0.1', '--port', String(PORT), '--strictPort'],
        {
          cwd: ROOT,
          env: { ...process.env, VITE_MOCK_API: '1' },
          detached: true,
          stdio: ['ignore', 'pipe', 'pipe'],
        },
      );
      viteProc.stderr.on('data', (chunk) => {
        const line = chunk.toString().trim();
        if (line) diag.viteStderr.push(line);
      });
      await waitForHttp(BASE_URL);
    }

    const launched = await launchChrome(chromeBin, userDataDir);
    chromeProc = launched.proc;
    client = launched.client;

    client.on('Runtime.exceptionThrown', (params) => {
      const msg =
        params?.exceptionDetails?.exception?.description ||
        params?.exceptionDetails?.text ||
        'Unknown runtime error';
      diag.runtimeErrors.push(msg);
    });
    client.on('Runtime.consoleAPICalled', (params) => {
      if (params?.type === 'error' || params?.type === 'warning') {
        const text = (params.args || []).map((a) => a.value ?? a.description ?? '').join(' ');
        if (text) diag.consoleErrors.push(`${params.type}: ${text}`);
      }
    });
    client.on('Network.loadingFailed', (params) => {
      if (params?.errorText) {
        diag.networkErrors.push(`${params.type || 'req'}: ${params.errorText}`);
      }
    });

    await runCase(client, diag, {
      label: 'Mobile 390x844 Dark Worst',
      width: 390,
      height: 844,
      mobile: true,
      dark: true,
      dataMode: 'worst',
      testCycles: true,
    });
    await runCase(client, diag, {
      label: 'Mobile 390x844 Dark Demo',
      width: 390,
      height: 844,
      mobile: true,
      dark: true,
      dataMode: 'demo',
      testCycles: true,
    });
    await runCase(client, diag, {
      label: 'Mobile 390x844 Light Worst',
      width: 390,
      height: 844,
      mobile: true,
      dark: false,
      dataMode: 'worst',
      testCycles: false,
    });
    await runCase(client, diag, {
      label: 'Desktop 1280x800 Dark Worst',
      width: 1280,
      height: 800,
      mobile: false,
      dark: true,
      dataMode: 'worst',
      testCycles: false,
    });
    await runCase(client, diag, {
      label: 'Desktop 1280x800 Light Worst',
      width: 1280,
      height: 800,
      mobile: false,
      dark: false,
      dataMode: 'worst',
      testCycles: false,
    });

    for (const dark of [true, false]) {
      for (const [route, selector, label] of [
        ['/reports/combined', '[data-testid="reports-summary-well"]', 'CombinedReportPage'],
        ['/replay', '[data-testid="replay-controls"]', 'ReplayPage'],
        [
          '/settings/tracker-control',
          '[data-testid="tracker-command-panel"]',
          'TrackerCommandPanel',
        ],
      ]) {
        await runSlicedRouteCase(client, diag, { route, selector, label, dark });
      }
    }

    check(
      'G6 Zero uncaught browser runtime exceptions',
      diag.runtimeErrors.length === 0,
      diag.runtimeErrors.join(' | '),
    );

    process.stdout.write(`\nGeometry Gate: ${passes.length} passed, ${failures.length} failed\n`);
    process.exitCode = failures.length > 0 ? 1 : 0;
  } finally {
    cleanup();
  }
  process.exit(process.exitCode || 0);
}

main().catch((err) => {
  process.stderr.write(`Geometry Gate error: ${err?.stack || err}\n`);
  process.exit(1);
});
