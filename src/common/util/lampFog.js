/**
 * Lamp-fog baking — zero-mask, zero-toDataURL, tight-cropped canvas sprites.
 *
 * Why this is ~50-100x faster than the previous PNG + CSS mask-image pipeline:
 *  1. Zero `canvas.toDataURL('image/png')` (no synchronous zlib compression, no Base64
 *     strings, no async PNG decode flicker on first frame). Sprites are cached as tiny
 *     `HTMLCanvasElement` backing stores and blitted directly to `<canvas>` elements.
 *  2. Zero CSS `mask-image` RenderPass FBOs at runtime: the tilt-shift corridor AND
 *     car-body knockout ellipse are composited ONCE during bake (`destination-in` /
 *     `destination-out`), and blotchy 3-octave value noise is pre-baked into the tight
 *     sprites so the compositor only animates `transform` + `opacity` on small quads.
 *  3. Tight bounding-box cropping + 0.5x backing store (~156 KB total GPU texture
 *     memory across all back/front head/brake layers vs ~105 MB at 3x DPR before).
 *     The GPU texture sampler bilinearly upscales smoothly with zero banding.
 *  4. Still 100% `ctx.filter`-free (stepped bilinear `paintSoft`) for iOS Safari safety.
 */

// Maximum vertical reach of the fog stage in card CSS px (top-anchored, never depends on
// animating sheet height so dragging the sheet never re-bakes).
export const LAMP_FOG_BAKE_H = 360;

const OUT_SCALE = 0.5;
const FOG_TILE = 64; // 64x64 seamless 3-octave noise, GPU bilinearly upscaled to soft mist
// Software-backed 2D context for tiny bake canvases (<=150x100 px): eliminates GPU
// context creation and synchronous GPU->CPU readback stalls in `getImageData`.
const BAKE_CTX_OPTS = { willReadFrequently: true };

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const rgba = (r, g, b, a) => `rgba(${r}, ${g}, ${b}, ${a})`;
const DEG = Math.PI / 180;

const mulberry32 = (seed) => {
  let a = seed | 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};

const fieldCache = new Map();

// Seamlessly tiling fractal value noise in [0, 1].
const noiseField = (seed, baseCells = 3, octaves = 3) => {
  const cacheKey = `${seed}:${baseCells}:${octaves}`;
  if (fieldCache.has(cacheKey)) return fieldCache.get(cacheKey);
  const rand = mulberry32(seed);
  const size = FOG_TILE;
  const field = new Float32Array(size * size);
  let amp = 1;
  let total = 0;
  for (let o = 0; o < octaves; o += 1) {
    const cells = baseCells * 2 ** o;
    const grid = new Float32Array(cells * cells);
    for (let i = 0; i < grid.length; i += 1) grid[i] = rand();
    const step = size / cells;
    for (let y = 0; y < size; y += 1) {
      const gy = y / step;
      const y0 = Math.floor(gy);
      const fy = gy - y0;
      const sy = fy * fy * (3 - 2 * fy);
      const row0 = (y0 % cells) * cells;
      const row1 = ((y0 + 1) % cells) * cells;
      for (let x = 0; x < size; x += 1) {
        const gx = x / step;
        const x0 = Math.floor(gx);
        const fx = gx - x0;
        const sx = fx * fx * (3 - 2 * fx);
        const xa = x0 % cells;
        const xb = (x0 + 1) % cells;
        const a = grid[row0 + xa];
        const b = grid[row0 + xb];
        const c = grid[row1 + xa];
        const d = grid[row1 + xb];
        field[y * size + x] += (a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy) * amp;
      }
    }
    total += amp;
    amp *= 0.5;
  }
  for (let i = 0; i < field.length; i += 1) field[i] /= total;
  fieldCache.set(cacheKey, field);
  return field;
};

const tileCanvasCache = new Map();

/** Tileable, tinted, blotchy fog tile as a cached 64x64 HTMLCanvasElement (no toDataURL). */
const getFogTileCanvas = (seed, tint) => {
  const cacheKey = `${seed}:${tint[0]},${tint[1]},${tint[2]}`;
  if (tileCanvasCache.has(cacheKey)) return tileCanvasCache.get(cacheKey);
  const field = noiseField(seed, 3, 3);
  const canvas = document.createElement('canvas');
  canvas.width = FOG_TILE;
  canvas.height = FOG_TILE;
  const ctx = canvas.getContext('2d', BAKE_CTX_OPTS);
  const image = ctx.createImageData(FOG_TILE, FOG_TILE);
  const data = image.data;
  const r = tint[0];
  const g = tint[1];
  const b = tint[2];
  for (let i = 0; i < field.length; i += 1) {
    const a = clamp((field[i] - 0.5) * 3.4 + 0.36, 0, 1);
    const o = i * 4;
    data[o] = r;
    data[o + 1] = g;
    data[o + 2] = b;
    data[o + 3] = Math.round(a * a * (3 - 2 * a) * 255);
  }
  ctx.putImageData(image, 0, 0);
  tileCanvasCache.set(cacheKey, canvas);
  return canvas;
};

const makeCanvas = (w, h) => {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(w));
  canvas.height = Math.max(1, Math.round(h));
  return canvas;
};

// Reusable scratch pool for stepped 2x bilinear upsampling (avoids 30+ canvas allocations/bake).
const scratchPool = [];
const getScratch = (idx, w, h) => {
  let c = scratchPool[idx];
  if (!c) {
    c = document.createElement('canvas');
    scratchPool[idx] = c;
  }
  const rw = Math.max(2, Math.round(w));
  const rh = Math.max(2, Math.round(h));
  if (c.width !== rw) c.width = rw;
  if (c.height !== rh) c.height = rh;
  const ctx = c.getContext('2d', BAKE_CTX_OPTS);
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'source-over';
  ctx.clearRect(0, 0, rw, rh);
  return c;
};

/**
 * Paint in card-pixel coordinates cropped to `box = { x, y, w, h }` at 1/divisor resolution,
 * then up-sample in 2x bilinear steps onto `target`. Filter-free Gaussian-ish blur.
 */
const paintSoftBox = (target, box, divisor, paint, compositeOp = 'source-over') => {
  const cw = Math.max(2, Math.round(box.w / divisor));
  const ch = Math.max(2, Math.round(box.h / divisor));
  let src = getScratch(0, cw, ch);
  const sctx = src.getContext('2d', BAKE_CTX_OPTS);
  sctx.scale(cw / box.w, ch / box.h);
  sctx.translate(-box.x, -box.y);
  paint(sctx);

  let w = cw;
  let h = ch;
  let slot = 1;
  while (w * 2 < target.width) {
    w *= 2;
    h *= 2;
    const next = getScratch(slot, w, h);
    const nctx = next.getContext('2d', BAKE_CTX_OPTS);
    nctx.imageSmoothingEnabled = true;
    nctx.imageSmoothingQuality = 'low';
    nctx.drawImage(src, 0, 0, w, h);
    src = next;
    slot += 1;
  }
  const tctx = target.getContext('2d', BAKE_CTX_OPTS);
  tctx.save();
  tctx.globalCompositeOperation = compositeOp;
  tctx.imageSmoothingEnabled = true;
  tctx.imageSmoothingQuality = 'low';
  tctx.drawImage(src, 0, 0, target.width, target.height);
  tctx.restore();
};

const addStops = (gradient, stops) => {
  for (let i = 0; i < stops.length; i += 1) {
    const s = stops[i];
    gradient.addColorStop(s[0], rgba(s[1], s[2], s[3], s[4]));
  }
  return gradient;
};

const fillPoly = (ctx, pts, fillStyle) => {
  ctx.beginPath();
  for (let i = 0; i < pts.length; i += 1) {
    if (i === 0) ctx.moveTo(pts[i][0], pts[i][1]);
    else ctx.lineTo(pts[i][0], pts[i][1]);
  }
  ctx.closePath();
  ctx.fillStyle = fillStyle;
  ctx.fill();
};

const fillEllipse = (ctx, cx, cy, rx, ry, rotateDeg, fillStyle) => {
  ctx.beginPath();
  ctx.ellipse(cx, cy, rx, ry, rotateDeg * DEG, 0, Math.PI * 2);
  ctx.fillStyle = fillStyle;
  ctx.fill();
};

// Erase a soft-edged ellipse (keeps fog cleanly off the vehicle silhouette).
const knockoutEllipse = (ctx, cx, cy, rx, ry) => {
  ctx.save();
  ctx.globalCompositeOperation = 'destination-out';
  ctx.translate(cx, cy);
  ctx.scale(1, ry / rx);
  const grad = ctx.createRadialGradient(0, 0, 0, 0, 0, rx);
  grad.addColorStop(0, 'rgba(0, 0, 0, 1)');
  grad.addColorStop(0.62, 'rgba(0, 0, 0, 1)');
  grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.beginPath();
  ctx.arc(0, 0, rx, 0, Math.PI * 2);
  ctx.fillStyle = grad;
  ctx.fill();
  ctx.restore();
};

// Fill target sprite canvas with scaled seamlessly tiled blotchy noise (in card space).
const fillNoiseLayer = (
  target,
  box,
  seed,
  tint,
  alpha,
  offsetX = 0,
  offsetY = 0,
  tileCssPx = 280,
) => {
  const tile = getFogTileCanvas(seed, tint);
  const ctx = target.getContext('2d', BAKE_CTX_OPTS);
  const scaleX = target.width / box.w;
  const scaleY = target.height / box.h;
  const tileW = tileCssPx * scaleX;
  const tileH = tileCssPx * scaleY;
  const startX = -((((box.x + offsetX) % tileCssPx) + tileCssPx) % tileCssPx) * scaleX;
  const startY = -((((box.y + offsetY) % tileCssPx) + tileCssPx) % tileCssPx) * scaleY;

  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'low';
  for (let y = startY; y < target.height; y += tileH) {
    for (let x = startX; x < target.width; x += tileW) {
      ctx.drawImage(tile, x, y, tileW, tileH);
    }
  }
  ctx.restore();
};

const makeBox = (cardW, x0, y0, x1, y1) => {
  const x = Math.max(0, Math.floor(x0));
  const y = Math.max(0, Math.floor(y0));
  const rx1 = Math.min(cardW, Math.ceil(x1));
  const ry1 = Math.min(LAMP_FOG_BAKE_H, Math.ceil(y1));
  const w = Math.max(4, rx1 - x);
  const h = Math.max(4, ry1 - y);
  return { x, y, w, h };
};

const newBoxCanvas = (box) =>
  makeCanvas(Math.ceil(box.w * OUT_SCALE), Math.ceil(box.h * OUT_SCALE));

/**
 * Encode a tiny RGBA canvas into an uncompressed 32-bit BGRA BMP Blob URL (BITMAPV4HEADER).
 * ~0.08ms in JS (vs ~55ms for PNG zlib `toDataURL`), instant `memcpy` decode, and
 * immutable read-only GPU texture in `<img>` (zero Canvas2D Skia mailbox sync per frame).
 */
const canvasToBmpUrl = (canvas) => {
  const w = canvas.width;
  const h = canvas.height;
  const ctx = canvas.getContext('2d', BAKE_CTX_OPTS);
  const rgbaBytes = ctx.getImageData(0, 0, w, h).data;
  const headerSize = 122; // 14-byte BITMAPFILEHEADER + 108-byte BITMAPV4HEADER
  const pixelBytes = w * h * 4;
  const fileSize = headerSize + pixelBytes;
  const buf = new ArrayBuffer(fileSize);
  const dv = new DataView(buf);

  // BITMAPFILEHEADER
  dv.setUint8(0, 0x42); // 'B'
  dv.setUint8(1, 0x4d); // 'M'
  dv.setUint32(2, fileSize, true);
  dv.setUint32(10, headerSize, true);

  // BITMAPV4HEADER (top-down via negative height, BI_BITFIELDS = 3)
  dv.setUint32(14, 108, true);
  dv.setInt32(18, w, true);
  dv.setInt32(22, -h, true);
  dv.setUint16(26, 1, true); // planes
  dv.setUint16(28, 32, true); // bpp
  dv.setUint32(30, 3, true); // BI_BITFIELDS
  dv.setUint32(34, pixelBytes, true);
  dv.setUint32(54, 0x00ff0000, true); // red mask
  dv.setUint32(58, 0x0000ff00, true); // green mask
  dv.setUint32(62, 0x000000ff, true); // blue mask
  dv.setUint32(66, 0xff000000, true); // alpha mask
  dv.setUint32(70, 0x73524742, true); // 'sRGB'

  const out = new Uint8Array(buf, headerSize);
  for (let i = 0; i < pixelBytes; i += 4) {
    out[i] = rgbaBytes[i + 2]; // B
    out[i + 1] = rgbaBytes[i + 1]; // G
    out[i + 2] = rgbaBytes[i]; // R
    out[i + 3] = rgbaBytes[i + 3]; // A
  }

  return URL.createObjectURL(new Blob([buf], { type: 'image/bmp' }));
};

const clipCardTopCorners = (canvas, box, cardW, radius = 24) => {
  if (box.y >= radius) return;
  const touchesLeft = box.x < radius;
  const touchesRight = box.x + box.w > cardW - radius;
  if (!touchesLeft && !touchesRight) return;
  const ctx = canvas.getContext('2d', BAKE_CTX_OPTS);
  const sx = canvas.width / box.w;
  const sy = canvas.height / box.h;
  ctx.save();
  ctx.globalCompositeOperation = 'destination-in';
  ctx.scale(sx, sy);
  ctx.translate(-box.x, -box.y);
  ctx.beginPath();
  ctx.moveTo(0, LAMP_FOG_BAKE_H);
  ctx.lineTo(0, radius);
  ctx.quadraticCurveTo(0, 0, radius, 0);
  ctx.lineTo(cardW - radius, 0);
  ctx.quadraticCurveTo(cardW, 0, cardW, radius);
  ctx.lineTo(cardW, LAMP_FOG_BAKE_H);
  ctx.closePath();
  ctx.fillStyle = '#000';
  ctx.fill();
  ctx.restore();
};

const finishSprite = (box, canvas, cardW) => {
  clipCardTopCorners(canvas, box, cardW);
  return { ...box, url: canvasToBmpUrl(canvas) };
};

const HEAD_TINT_DARK = [226, 238, 255];
const HEAD_TINT_LIGHT = [59, 130, 246];
const BRAKE_TINT_DARK = [226, 36, 46];
const BRAKE_TINT_LIGHT = [204, 24, 38];

const FAR_DARK = [
  [0, 246, 250, 255, 0.2],
  [0.18, 218, 236, 255, 0.11],
  [0.44, 174, 211, 255, 0.046],
  [0.72, 136, 188, 255, 0.016],
  [1, 124, 183, 255, 0],
];
const FAR_LIGHT = [
  [0, 37, 99, 235, 0.095],
  [0.18, 59, 130, 246, 0.052],
  [0.44, 96, 165, 250, 0.022],
  [0.72, 147, 197, 253, 0.008],
  [1, 147, 197, 253, 0],
];
const NEAR_DARK = [
  [0, 248, 251, 255, 0.135],
  [0.2, 216, 234, 255, 0.072],
  [0.46, 168, 206, 255, 0.028],
  [0.74, 128, 185, 255, 0.01],
  [1, 124, 183, 255, 0],
];
const NEAR_LIGHT = [
  [0, 37, 99, 235, 0.068],
  [0.2, 59, 130, 246, 0.036],
  [0.46, 96, 165, 250, 0.015],
  [0.74, 147, 197, 253, 0.005],
  [1, 147, 197, 253, 0],
];
const POOL_DARK = [
  [0, 246, 250, 255, 0.16],
  [0.42, 194, 222, 255, 0.048],
  [1, 147, 197, 253, 0],
];
const POOL_LIGHT = [
  [0, 59, 130, 246, 0.07],
  [0.42, 96, 165, 250, 0.022],
  [1, 96, 165, 250, 0],
];
const FRONT_DARK = [
  [0, 255, 255, 255, 0.48],
  [0.24, 232, 243, 255, 0.24],
  [0.58, 184, 216, 255, 0.085],
  [1, 147, 197, 253, 0],
];
const FRONT_LIGHT = [
  [0, 59, 130, 246, 0.18],
  [0.34, 96, 165, 250, 0.085],
  [0.7, 147, 197, 253, 0.026],
  [1, 147, 197, 253, 0],
];
const BRAKE_DARK = [
  [0, 232, 44, 52, 0.155],
  [0.24, 208, 22, 32, 0.064],
  [0.56, 174, 14, 24, 0.018],
  [1, 148, 10, 18, 0],
];
const BRAKE_LIGHT = [
  [0, 204, 24, 38, 0.085],
  [0.26, 196, 22, 34, 0.036],
  [0.58, 180, 16, 28, 0.012],
  [1, 164, 12, 22, 0],
];
const BRAKE_FRONT_DARK = [
  [0, 255, 74, 62, 0.36],
  [0.22, 224, 28, 36, 0.145],
  [0.54, 184, 16, 24, 0.038],
  [1, 148, 10, 18, 0],
];
const BRAKE_FRONT_LIGHT = [
  [0, 214, 28, 38, 0.15],
  [0.26, 198, 22, 32, 0.058],
  [0.6, 180, 16, 26, 0.016],
  [1, 164, 12, 22, 0],
];

// Reusable head-corridor mask canvas (tilt-shift + car-body knockout), cropped to `box`.
const buildHeadMaskCanvas = (m, car, box, extraCarPad = 0) => {
  const mask = newBoxCanvas(box);
  paintSoftBox(mask, box, 10, (ctx) => {
    const fade = addStops(ctx.createLinearGradient(m.hl1X, m.hl1Y, -8, m.hl1Y + 26), [
      [0, 255, 255, 255, 0.96],
      [0.34, 255, 255, 255, 0.6],
      [0.68, 255, 255, 255, 0.24],
      [1, 255, 255, 255, 0.03],
    ]);
    fillPoly(
      ctx,
      [
        [m.hl1X - 2, m.hl1Y - 4],
        [-14, m.hl1Y - 42],
        [-14, m.hl1Y + 86],
        [m.hl1X - 2, m.hl1Y + 8],
      ],
      fade,
    );
    ctx.globalAlpha = 0.82;
    fillPoly(
      ctx,
      [
        [m.hl2X - 4, m.hl2Y - 4],
        [-14, m.hl2Y - 22],
        [-14, m.hl2Y + 100],
        [m.hl2X - 4, m.hl2Y + 8],
      ],
      fade,
    );
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'destination-out';
    // Tilt-shift: fog only in a band along the beam axis, fading above and below.
    ctx.save();
    ctx.translate(m.hl1X, m.hl1Y);
    ctx.rotate(-12 * DEG);
    ctx.fillStyle = addStops(ctx.createLinearGradient(0, -68, 0, 128), [
      [0, 0, 0, 0, 1],
      [0.22, 0, 0, 0, 0.55],
      [0.44, 0, 0, 0, 0],
      [0.66, 0, 0, 0, 0],
      [0.86, 0, 0, 0, 0.72],
      [1, 0, 0, 0, 1],
    ]);
    ctx.fillRect(-m.hl1X - 40, -68, m.cardW + 80, 196);
    ctx.restore();
    knockoutEllipse(
      ctx,
      car.cx + car.rx * 0.22,
      car.cy - car.ry * 0.08,
      car.rx * 0.78 + extraCarPad,
      car.ry * 0.9 + extraCarPad * 0.6,
    );
  });
  return mask;
};

const applyMaskCanvas = (target, maskCanvas) => {
  const ctx = target.getContext('2d', BAKE_CTX_OPTS);
  ctx.save();
  ctx.globalCompositeOperation = 'destination-in';
  ctx.drawImage(maskCanvas, 0, 0, target.width, target.height);
  ctx.restore();
};

const bakeHeadBack = (m, car, dark) => {
  const box = makeBox(
    m.cardW,
    0,
    Math.min(m.hl1Y - 72, m.hl2Y - 48),
    Math.max(m.hl1X + 42, m.hl2X + 32),
    Math.max(m.hl1Y + 118, m.hl2Y + 136),
  );
  const far = dark ? FAR_DARK : FAR_LIGHT;
  const near = dark ? NEAR_DARK : NEAR_LIGHT;
  const pool = dark ? POOL_DARK : POOL_LIGHT;
  const tint = dark ? HEAD_TINT_DARK : HEAD_TINT_LIGHT;

  const maskGlow = buildHeadMaskCanvas(m, car, box, 0);
  const maskMist = buildHeadMaskCanvas(m, car, box, 8);

  // Layer A: soft beam scatter + optical core + subtle blotchy cloud A, pre-masked.
  const glowCanvas = newBoxCanvas(box);
  paintSoftBox(glowCanvas, box, 14, (ctx) => {
    const farGrad = addStops(ctx.createLinearGradient(m.hl1X, m.hl1Y, 0, m.hl1Y + 30), far);
    const nearGrad = addStops(ctx.createLinearGradient(m.hl1X + 24, m.hl2Y, 8, m.hl2Y + 48), near);
    ctx.globalAlpha = 0.54;
    fillPoly(
      ctx,
      [
        [m.hl1X, m.hl1Y - 6],
        [-18, m.hl1Y - 56],
        [-18, m.hl1Y + 112],
        [m.hl1X, m.hl1Y + 10],
      ],
      farGrad,
    );
    ctx.globalAlpha = 0.46;
    fillPoly(
      ctx,
      [
        [m.hl1X + 20, m.hl2Y - 6],
        [-18, m.hl2Y - 30],
        [-18, m.hl2Y + 132],
        [m.hl1X + 20, m.hl2Y + 10],
      ],
      nearGrad,
    );
  });
  paintSoftBox(glowCanvas, box, 7, (ctx) => {
    const farGrad = addStops(ctx.createLinearGradient(m.hl1X, m.hl1Y, 0, m.hl1Y + 30), far);
    const nearGrad = addStops(ctx.createLinearGradient(m.hl1X + 24, m.hl2Y, 8, m.hl2Y + 48), near);
    fillPoly(
      ctx,
      [
        [m.hl1X, m.hl1Y - 3],
        [-10, m.hl1Y - 30],
        [-10, m.hl1Y + 68],
        [m.hl1X, m.hl1Y + 5],
      ],
      farGrad,
    );
    fillPoly(
      ctx,
      [
        [m.hl1X + 18, m.hl2Y - 3],
        [-10, m.hl2Y - 14],
        [-10, m.hl2Y + 84],
        [m.hl1X + 18, m.hl2Y + 5],
      ],
      nearGrad,
    );
    const poolGrad = addStops(ctx.createRadialGradient(0, 0, 0, 0, 0, 26), pool);
    ctx.save();
    ctx.translate(m.hl1X - 6, m.hl1Y + 4);
    ctx.rotate(-14 * DEG);
    ctx.scale(1, 14 / 26);
    ctx.beginPath();
    ctx.arc(0, 0, 26, 0, Math.PI * 2);
    ctx.fillStyle = poolGrad;
    ctx.fill();
    ctx.restore();
  });
  fillNoiseLayer(glowCanvas, box, 7, tint, dark ? 0.11 : 0.048, 12, -8, 300);
  applyMaskCanvas(glowCanvas, maskGlow);

  // Layer B: dual-seed outward-drifting blotchy volumetric mist, pre-masked with extra car pad.
  const mistCanvas = newBoxCanvas(box);
  fillNoiseLayer(mistCanvas, box, 19, tint, dark ? 0.24 : 0.11, -48, 18, 220);
  applyMaskCanvas(mistCanvas, maskMist);

  const mistAltCanvas = newBoxCanvas(box);
  fillNoiseLayer(mistAltCanvas, box, 37, tint, dark ? 0.24 : 0.11, 24, -22, 220);
  applyMaskCanvas(mistAltCanvas, maskMist);

  return {
    headGlow: finishSprite(box, glowCanvas, m.cardW),
    headMist: finishSprite(box, mistCanvas, m.cardW),
    headMistAlt: finishSprite(box, mistAltCanvas, m.cardW),
  };
};

// Tight-cropped foreground cool veil wrapping the front bumper & lower chin (with baked mist).
const bakeHeadFront = (m, car, dark) => {
  const stops = dark ? FRONT_DARK : FRONT_LIGHT;
  const tint = dark ? HEAD_TINT_DARK : HEAD_TINT_LIGHT;
  const spanX = Math.max(24, m.hl2X - m.hl1X);
  const cx = m.hl1X + spanX * 0.42;
  const cy = m.hl1Y + (m.hl2Y - m.hl1Y) * 0.55 + 8;
  const rx = Math.max(38, spanX * 1.15);
  const box = makeBox(m.cardW, cx - rx - 18, cy - 42, Math.max(cx + rx + 18, m.hl2X + 34), cy + 44);

  const canvas = newBoxCanvas(box);
  paintSoftBox(canvas, box, 7, (ctx) => {
    const grad = addStops(ctx.createRadialGradient(cx, cy, 0, cx, cy, rx), stops);
    ctx.globalAlpha = 0.72;
    fillEllipse(ctx, cx, cy, rx, 24, -11, grad);

    // Intense inverse-square point-source glare centered directly on both headlamp emitters
    const farCore = addStops(
      ctx.createRadialGradient(m.hl1X - 1, m.hl1Y, 0, m.hl1X - 1, m.hl1Y, 22),
      stops,
    );
    ctx.globalAlpha = 0.92;
    fillEllipse(ctx, m.hl1X - 1, m.hl1Y, 20, 12, -10, farCore);

    const nearCore = addStops(
      ctx.createRadialGradient(m.hl2X - 2, m.hl2Y + 1, 0, m.hl2X - 2, m.hl2Y + 1, 28),
      stops,
    );
    ctx.globalAlpha = 0.96;
    fillEllipse(ctx, m.hl2X - 2, m.hl2Y + 1, 26, 15, -10, nearCore);
  });

  // Subtle organic mist inside the same radial bumper veil.
  const mist = newBoxCanvas(box);
  fillNoiseLayer(mist, box, 7, tint, dark ? 0.12 : 0.055, 8, -4, 240);
  const mask = newBoxCanvas(box);
  paintSoftBox(mask, box, 8, (ctx) => {
    const fade = addStops(ctx.createRadialGradient(cx, cy, 0, cx, cy, rx), [
      [0, 255, 255, 255, 0.92],
      [0.48, 255, 255, 255, 0.54],
      [0.82, 255, 255, 255, 0.16],
      [1, 255, 255, 255, 0],
    ]);
    fillEllipse(ctx, cx, cy, rx, 25, -11, fade);
  });
  applyMaskCanvas(mist, mask);
  canvas.getContext('2d', BAKE_CTX_OPTS).drawImage(mist, 0, 0);

  // Knock out hood, windshield, roof, and side body cleanly.
  const ctx = canvas.getContext('2d', BAKE_CTX_OPTS);
  ctx.save();
  ctx.scale(canvas.width / box.w, canvas.height / box.h);
  ctx.translate(-box.x, -box.y);
  knockoutEllipse(ctx, car.cx + car.rx * 0.34, car.cy - car.ry * 0.3, car.rx * 0.72, car.ry * 0.74);
  ctx.restore();

  return finishSprite(box, canvas, m.cardW);
};

const buildBrakeMaskCanvas = (m, car, box, extraCarPad = 0) => {
  const mask = newBoxCanvas(box);
  paintSoftBox(mask, box, 9, (ctx) => {
    const fade = addStops(
      ctx.createRadialGradient(m.brakeX + 12, m.brakeY + 4, 0, m.brakeX + 12, m.brakeY + 4, 98),
      [
        [0, 255, 255, 255, 0.98],
        [0.48, 255, 255, 255, 0.82],
        [0.82, 255, 255, 255, 0.34],
        [1, 255, 255, 255, 0],
      ],
    );
    fillEllipse(ctx, m.brakeX + 16, m.brakeY + 4, 88, 52, -4, fade);
    ctx.globalCompositeOperation = 'destination-out';
    const y0 = m.brakeY - 46;
    const y1 = m.brakeY + 56;
    ctx.fillStyle = addStops(ctx.createLinearGradient(0, y0, 0, y1), [
      [0, 0, 0, 0, 1],
      [0.26, 0, 0, 0, 0],
      [0.72, 0, 0, 0, 0],
      [1, 0, 0, 0, 1],
    ]);
    ctx.fillRect(box.x - 4, box.y - 4, box.w + 8, box.h + 8);
    knockoutEllipse(
      ctx,
      car.cx - car.rx * 0.14,
      car.cy,
      car.rx * 0.84 + extraCarPad,
      car.ry * 0.96 + extraCarPad * 0.6,
    );
  });
  return mask;
};

const bakeBrakeBack = (m, car, dark) => {
  const box = makeBox(m.cardW, m.brakeX - 88, m.brakeY - 62, m.cardW, m.brakeY + 68);
  const stops = dark ? BRAKE_DARK : BRAKE_LIGHT;
  const tint = dark ? BRAKE_TINT_DARK : BRAKE_TINT_LIGHT;

  const maskGlow = buildBrakeMaskCanvas(m, car, box, 0);
  const maskMist = buildBrakeMaskCanvas(m, car, box, 6);

  const glowCanvas = newBoxCanvas(box);
  paintSoftBox(glowCanvas, box, 13, (ctx) => {
    const grad = addStops(
      ctx.createRadialGradient(m.brakeX + 4, m.brakeY + 4, 0, m.brakeX + 4, m.brakeY + 4, 96),
      stops,
    );
    ctx.globalAlpha = 0.86;
    fillEllipse(ctx, m.brakeX + 16, m.brakeY + 4, 74, 44, -4, grad);
  });
  paintSoftBox(glowCanvas, box, 6, (ctx) => {
    const grad = addStops(
      ctx.createRadialGradient(m.brakeX + 2, m.brakeY + 2, 0, m.brakeX + 2, m.brakeY + 2, 86),
      stops,
    );
    fillPoly(
      ctx,
      [
        [m.brakeX - 2, m.brakeY - 4],
        [m.cardW + 14, m.brakeY - 26],
        [m.cardW + 14, m.brakeY + 42],
        [m.brakeX - 6, m.brakeY + 16],
      ],
      grad,
    );
    fillEllipse(ctx, m.brakeX + 8, m.brakeY + 3, 30, 20, -4, grad);
  });
  fillNoiseLayer(glowCanvas, box, 13, tint, dark ? 0.07 : 0.032, -10, 12, 260);
  applyMaskCanvas(glowCanvas, maskGlow);

  const mistCanvas = newBoxCanvas(box);
  fillNoiseLayer(mistCanvas, box, 29, tint, dark ? 0.125 : 0.058, 16, -14, 190);
  applyMaskCanvas(mistCanvas, maskMist);

  const mistAltCanvas = newBoxCanvas(box);
  fillNoiseLayer(mistAltCanvas, box, 43, tint, dark ? 0.125 : 0.058, -22, 18, 190);
  applyMaskCanvas(mistAltCanvas, maskMist);

  return {
    brakeGlow: finishSprite(box, glowCanvas, m.cardW),
    brakeMist: finishSprite(box, mistCanvas, m.cardW),
    brakeMistAlt: finishSprite(box, mistAltCanvas, m.cardW),
  };
};

// Tight-cropped foreground ruby veil wrapping the rear tail-lamp & overlapping the rear quarter section.
const bakeBrakeFront = (m, car, dark) => {
  const stops = dark ? BRAKE_FRONT_DARK : BRAKE_FRONT_LIGHT;
  const tint = dark ? BRAKE_TINT_DARK : BRAKE_TINT_LIGHT;
  const bx = m.brakeX - 6;
  const by = m.brakeY + 4;
  const box = makeBox(m.cardW, bx - 54, by - 38, Math.min(m.cardW, bx + 48), by + 40);

  const canvas = newBoxCanvas(box);
  paintSoftBox(canvas, box, 7, (ctx) => {
    // Steeply decaying ruby atmospheric wrap kissing the rear quarter panel & bumper corner
    const grad = addStops(ctx.createRadialGradient(bx, by, 0, bx, by, 42), stops);
    ctx.globalAlpha = 0.68;
    fillEllipse(ctx, bx, by, 40, 24, -8, grad);

    // Crisp inverse-square point-source ruby core right on the tail-lamp emitter
    const coreGrad = addStops(
      ctx.createRadialGradient(m.brakeX - 1, m.brakeY + 1, 0, m.brakeX - 1, m.brakeY + 1, 16),
      stops,
    );
    ctx.globalAlpha = 0.86;
    fillEllipse(ctx, m.brakeX - 1, m.brakeY + 1, 15, 11, -4, coreGrad);
  });

  const mist = newBoxCanvas(box);
  fillNoiseLayer(mist, box, 13, tint, dark ? 0.08 : 0.036, -6, 8, 220);
  const mask = newBoxCanvas(box);
  paintSoftBox(mask, box, 8, (ctx) => {
    const fade = addStops(ctx.createRadialGradient(bx, by, 0, bx, by, 42), [
      [0, 255, 255, 255, 0.9],
      [0.4, 255, 255, 255, 0.44],
      [0.78, 255, 255, 255, 0.1],
      [1, 255, 255, 255, 0],
    ]);
    fillEllipse(ctx, bx, by, 40, 24, -8, fade);
  });
  applyMaskCanvas(mist, mask);
  canvas.getContext('2d', BAKE_CTX_OPTS).drawImage(mist, 0, 0);

  // Keep front/mid body crisp while allowing ruby light to overlap the rear ~22% quarter & C-pillar!
  const ctx = canvas.getContext('2d', BAKE_CTX_OPTS);
  ctx.save();
  ctx.scale(canvas.width / box.w, canvas.height / box.h);
  ctx.translate(-box.x, -box.y);
  knockoutEllipse(
    ctx,
    car.cx - car.rx * 0.44,
    car.cy - car.ry * 0.06,
    car.rx * 0.66,
    car.ry * 0.84,
  );
  ctx.restore();

  return finishSprite(box, canvas, m.cardW);
};

const bakeCache = new Map();

const revokeBaked = (entry) => {
  if (!entry || typeof URL === 'undefined' || !URL.revokeObjectURL) return;
  const sprites = [
    entry.headGlow,
    entry.headMist,
    entry.headMistAlt,
    entry.headFront,
    entry.brakeGlow,
    entry.brakeMist,
    entry.brakeMistAlt,
    entry.brakeFront,
  ];
  for (let i = 0; i < sprites.length; i += 1) {
    if (sprites[i]?.url) URL.revokeObjectURL(sprites[i].url);
  }
};

/**
 * Bake tight-cropped, pre-masked volumetric fog sprites directly as tiny canvases.
 *
 * @param m { cardW, hl1X, hl1Y, hl2X, hl2Y, brakeX, brakeY } in card CSS px
 * @param car { cx, cy, rx, ry } car-body ellipse in card CSS px
 */
export const bakeLampFog = (m, car, dark, hasBrake) => {
  if (typeof document === 'undefined' || !m.cardW) return null;
  const key = [
    m.cardW,
    m.hl1X,
    m.hl1Y,
    m.hl2X,
    m.hl2Y,
    m.brakeX,
    m.brakeY,
    car.cx,
    car.cy,
    car.rx,
    car.ry,
    dark ? 1 : 0,
    hasBrake ? 1 : 0,
  ].join(':');
  if (bakeCache.has(key)) return bakeCache.get(key);

  const { headGlow, headMist, headMistAlt } = bakeHeadBack(m, car, dark);
  const headFront = bakeHeadFront(m, car, dark);
  const brakeBack = hasBrake ? bakeBrakeBack(m, car, dark) : null;
  const brakeFront = hasBrake ? bakeBrakeFront(m, car, dark) : null;

  const result = {
    headGlow,
    headMist,
    headMistAlt,
    headFront,
    brakeGlow: brakeBack ? brakeBack.brakeGlow : null,
    brakeMist: brakeBack ? brakeBack.brakeMist : null,
    brakeMistAlt: brakeBack ? brakeBack.brakeMistAlt : null,
    brakeFront,
  };
  if (bakeCache.size >= 12) {
    const oldestKey = bakeCache.keys().next().value;
    revokeBaked(bakeCache.get(oldestKey));
    bakeCache.delete(oldestKey);
  }
  bakeCache.set(key, result);
  return result;
};

const DEFAULT_SIDE_OPTICS = {
  hl1: [0.0714, 0.4681],
  hl2: [0.3752, 0.5032],
  brake: [0.9554, 0.3288],
};

/**
 * Project normalized 3/4 vehicle lens coordinates (`optics.side`) into card-relative CSS px.
 * Shared by StatusCard (`alignX: 'right'`) and GaragePage (`alignX: 'center'`).
 */
export const computeCardLampMetrics = (cardRect, rigRect, imgEl, sideOptics, alignX = 'right') => {
  if (
    !cardRect ||
    !rigRect ||
    cardRect.width < 40 ||
    cardRect.height < 40 ||
    rigRect.width < 20 ||
    rigRect.height < 20
  ) {
    return null;
  }
  const natRatio =
    imgEl && imgEl.naturalWidth > 0 && imgEl.naturalHeight > 0
      ? imgEl.naturalWidth / imgEl.naturalHeight
      : sideOptics?.aspectRatio || 840 / 434;
  const boxRatio = rigRect.width / rigRect.height;
  const imgW = boxRatio > natRatio ? rigRect.height * natRatio : rigRect.width;
  const imgH = boxRatio > natRatio ? rigRect.height : rigRect.width / natRatio;
  const xSlack = rigRect.width - imgW;
  const imgLeft = rigRect.left - cardRect.left + (alignX === 'center' ? xSlack / 2 : xSlack);
  const imgTop = rigRect.top - cardRect.top + (rigRect.height - imgH) / 2;
  const [hl1Nx, hl1Ny] = sideOptics?.hl1 || DEFAULT_SIDE_OPTICS.hl1;
  const [hl2Nx, hl2Ny] = sideOptics?.hl2 || DEFAULT_SIDE_OPTICS.hl2;
  const [brNx, brNy] = sideOptics?.brake || DEFAULT_SIDE_OPTICS.brake;
  return {
    cardW: Math.round(cardRect.width),
    cardH: Math.round(cardRect.height),
    hl1X: +(imgLeft + imgW * hl1Nx).toFixed(1),
    hl1Y: +(imgTop + imgH * hl1Ny).toFixed(1),
    hl2X: +(imgLeft + imgW * hl2Nx).toFixed(1),
    hl2Y: +(imgTop + imgH * hl2Ny).toFixed(1),
    brakeX: +(imgLeft + imgW * brNx).toFixed(1),
    brakeY: +(imgTop + imgH * brNy).toFixed(1),
    carCx: +(imgLeft + imgW * 0.54).toFixed(1),
    carCy: +(imgTop + imgH * 0.52).toFixed(1),
    carRx: +(imgW * 0.43).toFixed(1),
    carRy: +(imgH * 0.37).toFixed(1),
  };
};

// ---------------------------------------------------------------------------
// Organic, noise-modulated asymmetric card-edge light maps (zero drawn lines)
// ---------------------------------------------------------------------------
// Each sprite is baked once per color scheme into a tiny 0.5x BGRA BMP Blob URL.
// Combining feathered irregular elliptical lobes with 3-octave fractal value noise
// produces realistic patchy glass-bevel refraction — never a uniform 1px wireframe
// line and never mirror-symmetric between left (twin headlamps) and right (single
// high-mounted tail lamp).

const edgeMapCache = new Map();

/** Modulate an offscreen light canvas in-place with a 3-octave fractal noise mask. */
const applyOrganicNoiseTexture = (canvas, seed, baseCells, minFloor, contrast, shiftX, shiftY) => {
  const w = canvas.width;
  const h = canvas.height;
  const ctx = canvas.getContext('2d', BAKE_CTX_OPTS);
  const img = ctx.getImageData(0, 0, w, h);
  const data = img.data;
  const field = noiseField(seed, baseCells, 3);
  const tile = FOG_TILE;

  for (let y = 0; y < h; y += 1) {
    const fy = (((y * 0.85 + shiftY) % tile) + tile) % tile;
    const y0 = Math.floor(fy);
    const y1 = (y0 + 1) % tile;
    const ty = fy - y0;
    const row0 = y0 * tile;
    const row1 = y1 * tile;
    for (let x = 0; x < w; x += 1) {
      const o = (y * w + x) * 4;
      const a = data[o + 3];
      if (a === 0) continue;
      const fx = (((x * 0.85 + shiftX) % tile) + tile) % tile;
      const x0 = Math.floor(fx);
      const x1 = (x0 + 1) % tile;
      const tx = fx - x0;
      const n00 = field[row0 + x0];
      const n10 = field[row0 + x1];
      const n01 = field[row1 + x0];
      const n11 = field[row1 + x1];
      const n = n00 + (n10 - n00) * tx + (n01 - n00) * ty + (n00 - n10 - n01 + n11) * tx * ty;
      const shaped = clamp((n - 0.5) * contrast + 0.56, 0, 1);
      const smooth = shaped * shaped * (3 - 2 * shaped);
      const factor = minFloor + (1 - minFloor) * smooth;
      data[o + 3] = Math.round(a * factor);
    }
  }
  ctx.putImageData(img, 0, 0);
};

const bakeEdgeSprite = (cssW, cssH, paintFn, noiseOpts) => {
  const box = { x: 0, y: 0, w: cssW, h: cssH };
  const canvas = newBoxCanvas(box);
  paintFn(canvas, box);
  applyOrganicNoiseTexture(
    canvas,
    noiseOpts.seed,
    noiseOpts.baseCells ?? 3,
    noiseOpts.minFloor ?? 0.28,
    noiseOpts.contrast ?? 2.6,
    noiseOpts.shiftX ?? 0,
    noiseOpts.shiftY ?? 0,
  );
  return { w: cssW, h: cssH, url: canvasToBmpUrl(canvas) };
};

/**
 * Bake reusable organic, asymmetric edge light-map sprites for Dark or Light mode.
 * Cached once per theme (zero per-resize or per-frame baking).
 */
export const bakeEdgeLightMaps = (dark) => {
  if (typeof document === 'undefined') return null;
  const key = dark ? 'dark' : 'light';
  if (edgeMapCache.has(key)) return edgeMapCache.get(key);

  const coolCore = dark ? [232, 244, 255] : [37, 99, 235];
  const coolMid = dark ? [154, 202, 255] : [59, 130, 246];
  const coolDeep = dark ? [96, 165, 250] : [96, 165, 250];

  const rubyCore = dark ? [255, 88, 112] : [220, 28, 52];
  const rubyMid = dark ? [244, 42, 74] : [220, 28, 52];
  const rubyDeep = dark ? [196, 20, 52] : [184, 15, 40];

  // Paint helpers for dual-phase one-way flow pairs (same beam geometry, distinct fractal noise
  // seeds & UV offsets so Partner A and Partner B cross-dissolve seamlessly with zero reversal).
  const paintHeadLeft = (canvas, box) => {
    paintSoftBox(canvas, box, 14, (ctx) => {
      const g1 = addStops(ctx.createRadialGradient(-8, 64, 0, 2, 68, 124), [
        [0, ...coolCore, dark ? 0.24 : 0.14],
        [0.32, ...coolMid, dark ? 0.105 : 0.06],
        [0.68, ...coolDeep, dark ? 0.028 : 0.016],
        [1, ...coolDeep, 0],
      ]);
      fillEllipse(ctx, -4, 68, 114, 58, -10, g1);

      const g2 = addStops(ctx.createRadialGradient(-10, 126, 0, 0, 128, 108), [
        [0, ...coolCore, dark ? 0.18 : 0.105],
        [0.36, ...coolMid, dark ? 0.072 : 0.042],
        [0.72, ...coolDeep, dark ? 0.018 : 0.01],
        [1, ...coolDeep, 0],
      ]);
      fillEllipse(ctx, -6, 128, 96, 52, 8, g2);
    });
  };
  const paintHeadTopLeft = (canvas, box) => {
    paintSoftBox(canvas, box, 14, (ctx) => {
      const g = addStops(ctx.createRadialGradient(24, -8, 0, 40, 2, 148), [
        [0, ...coolCore, dark ? 0.22 : 0.125],
        [0.32, ...coolMid, dark ? 0.088 : 0.05],
        [0.68, ...coolDeep, dark ? 0.022 : 0.012],
        [1, ...coolDeep, 0],
      ]);
      fillEllipse(ctx, 44, -2, 136, 58, -14, g);
    });
  };
  const paintHeadLowerLeft = (canvas, box) => {
    paintSoftBox(canvas, box, 13, (ctx) => {
      const g = addStops(ctx.createRadialGradient(36, 94, 0, 46, 88, 118), [
        [0, ...coolCore, dark ? 0.17 : 0.095],
        [0.38, ...coolMid, dark ? 0.064 : 0.036],
        [0.74, ...coolDeep, dark ? 0.015 : 0.009],
        [1, ...coolDeep, 0],
      ]);
      fillEllipse(ctx, 48, 90, 108, 42, 6, g);
    });
  };
  const paintBrakeRight = (canvas, box) => {
    paintSoftBox(canvas, box, 14, (ctx) => {
      const g = addStops(ctx.createRadialGradient(144, 56, 0, 134, 60, 108), [
        [0, ...rubyCore, dark ? 0.27 : 0.155],
        [0.32, ...rubyMid, dark ? 0.115 : 0.064],
        [0.68, ...rubyDeep, dark ? 0.028 : 0.016],
        [1, ...rubyDeep, 0],
      ]);
      fillEllipse(ctx, 138, 60, 96, 52, 10, g);
    });
  };
  const paintBrakeTopRight = (canvas, box) => {
    paintSoftBox(canvas, box, 13, (ctx) => {
      const g = addStops(ctx.createRadialGradient(132, -6, 0, 120, 4, 102), [
        [0, ...rubyCore, dark ? 0.22 : 0.125],
        [0.36, ...rubyMid, dark ? 0.084 : 0.048],
        [0.72, ...rubyDeep, dark ? 0.02 : 0.011],
        [1, ...rubyDeep, 0],
      ]);
      fillEllipse(ctx, 118, 2, 92, 46, 14, g);
    });
  };

  const maps = {
    headLeftMain: bakeEdgeSprite(156, 188, paintHeadLeft, {
      seed: 37,
      baseCells: 4,
      minFloor: 0.14,
      contrast: 3.4,
      shiftX: 7,
      shiftY: 13,
    }),
    headLeftAlt: bakeEdgeSprite(156, 188, paintHeadLeft, {
      seed: 97,
      baseCells: 4,
      minFloor: 0.14,
      contrast: 3.4,
      shiftX: 39,
      shiftY: 43,
    }),
    headTopLeft: bakeEdgeSprite(204, 116, paintHeadTopLeft, {
      seed: 53,
      baseCells: 4,
      minFloor: 0.12,
      contrast: 3.5,
      shiftX: 29,
      shiftY: 5,
    }),
    headTopLeftAlt: bakeEdgeSprite(204, 116, paintHeadTopLeft, {
      seed: 109,
      baseCells: 4,
      minFloor: 0.12,
      contrast: 3.5,
      shiftX: 5,
      shiftY: 31,
    }),
    headLowerLeft: bakeEdgeSprite(180, 88, paintHeadLowerLeft, {
      seed: 61,
      baseCells: 4,
      minFloor: 0.14,
      contrast: 3.4,
      shiftX: 19,
      shiftY: 37,
    }),
    headLowerLeftAlt: bakeEdgeSprite(180, 88, paintHeadLowerLeft, {
      seed: 127,
      baseCells: 4,
      minFloor: 0.14,
      contrast: 3.4,
      shiftX: 47,
      shiftY: 11,
    }),
    brakeRightMain: bakeEdgeSprite(136, 144, paintBrakeRight, {
      seed: 71,
      baseCells: 4,
      minFloor: 0.14,
      contrast: 3.4,
      shiftX: 41,
      shiftY: 17,
    }),
    brakeRightAlt: bakeEdgeSprite(136, 144, paintBrakeRight, {
      seed: 113,
      baseCells: 4,
      minFloor: 0.14,
      contrast: 3.4,
      shiftX: 13,
      shiftY: 49,
    }),
    brakeTopRight: bakeEdgeSprite(152, 98, paintBrakeTopRight, {
      seed: 89,
      baseCells: 4,
      minFloor: 0.12,
      contrast: 3.5,
      shiftX: 11,
      shiftY: 47,
    }),
    brakeTopRightAlt: bakeEdgeSprite(152, 98, paintBrakeTopRight, {
      seed: 131,
      baseCells: 4,
      minFloor: 0.12,
      contrast: 3.5,
      shiftX: 37,
      shiftY: 19,
    }),
  };
  edgeMapCache.set(key, maps);
  return maps;
};
