import { parse, stringify } from 'wellknown';
import turfCircle from '@turf/circle';
import gcoord from 'gcoord';
import { getMap } from './mapInstance';
import { formatRadiusLabel, isParkWatch, parseCircleArea } from '../../common/util/geofenceTypes';

const READ_CTX_OPTS = { willReadFrequently: true };

const coordinateSystem = (id) => {
  switch (id) {
    case 'gcj02':
      return gcoord.GCJ02;
    default:
      return gcoord.WGS84;
  }
};

export const toMapCoordinates = (longitude, latitude) => {
  const cs = getMap()?.coordinateSystem;
  return cs
    ? gcoord.transform([longitude, latitude], gcoord.WGS84, coordinateSystem(cs))
    : [longitude, latitude];
};

export const fromMapCoordinates = (longitude, latitude) => {
  const cs = getMap()?.coordinateSystem;
  return cs
    ? gcoord.transform([longitude, latitude], coordinateSystem(cs), gcoord.WGS84)
    : [longitude, latitude];
};

const transformGeometry = (geometry, from, to) =>
  gcoord.transform(structuredClone(geometry), from, to);

export const loadImage = (url) =>
  new Promise((imageLoaded) => {
    const image = new Image();
    image.onload = () => imageLoaded(image);
    image.src = url;
  });

const canvasTintImage = (image, color) => {
  const canvas = document.createElement('canvas');
  canvas.width = image.width * devicePixelRatio;
  canvas.height = image.height * devicePixelRatio;
  canvas.style.width = `${image.width}px`;
  canvas.style.height = `${image.height}px`;

  const context = canvas.getContext('2d', READ_CTX_OPTS);

  context.save();
  context.fillStyle = color;
  context.globalAlpha = 1;
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.globalCompositeOperation = 'destination-atop';
  context.globalAlpha = 1;
  context.drawImage(image, 0, 0, canvas.width, canvas.height);
  context.restore();

  return canvas;
};

export const prepareIcon = (background, icon, color) => {
  const canvas = document.createElement('canvas');
  canvas.width = background.width * devicePixelRatio;
  canvas.height = background.height * devicePixelRatio;
  canvas.style.width = `${background.width}px`;
  canvas.style.height = `${background.height}px`;

  const context = canvas.getContext('2d', READ_CTX_OPTS);
  context.drawImage(background, 0, 0, canvas.width, canvas.height);

  if (icon) {
    const iconRatio = 0.5;
    const imageWidth = canvas.width * iconRatio;
    const imageHeight = canvas.height * iconRatio;
    context.drawImage(
      canvasTintImage(icon, color),
      (canvas.width - imageWidth) / 2,
      (canvas.height - imageHeight) / 2,
      imageWidth,
      imageHeight,
    );
  }

  return context.getImageData(0, 0, canvas.width, canvas.height);
};

const glyphBoundsCache = new WeakMap();

const drawCenteredGlyph = (context, icon, glyphHex, center, maxRadius) => {
  const tinted = canvasTintImage(icon, glyphHex);
  const { width, height } = tinted;
  let bounds = glyphBoundsCache.get(icon);
  if (!bounds) {
    const { data } = tinted.getContext('2d', READ_CTX_OPTS).getImageData(0, 0, width, height);
    let minX = width;
    let maxX = 0;
    let minY = height;
    let maxY = 0;
    for (let y = 0; y < height; y += 1) {
      for (let x = 0; x < width; x += 1) {
        if (data[(y * width + x) * 4 + 3] > 32) {
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
        }
      }
    }
    if (minX <= maxX) {
      const bx = (minX + maxX + 1) / 2;
      const by = (minY + maxY + 1) / 2;
      let maxR2 = 0;
      for (let y = minY; y <= maxY; y += 1) {
        for (let x = minX; x <= maxX; x += 1) {
          if (data[(y * width + x) * 4 + 3] > 32) {
            const dx = x + 0.5 - bx;
            const dy = y + 0.5 - by;
            const r2 = dx * dx + dy * dy;
            if (r2 > maxR2) maxR2 = r2;
          }
        }
      }
      bounds = { bx, by, radius: Math.sqrt(maxR2) || width / 2 };
    } else {
      bounds = null;
    }
    glyphBoundsCache.set(icon, bounds);
  }
  if (!bounds) return;
  const { bx, by, radius } = bounds;
  const scale = maxRadius / radius;
  context.drawImage(
    tinted,
    center - bx * scale,
    center - by * scale,
    width * scale,
    height * scale,
  );
};

const MEDALLION_GLASS_ALPHA = 0.88;

const hexToRgba = (hex, alpha) => {
  if (!hex || typeof hex !== 'string' || !hex.startsWith('#')) return hex;
  const clean = hex.slice(1);
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean;
  if (full.length !== 6) return hex;
  const r = Number.parseInt(full.slice(0, 2), 16);
  const g = Number.parseInt(full.slice(2, 4), 16);
  const b = Number.parseInt(full.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
};

const drawSpecularDome = (context, center, radius, dpr) => {
  context.save();
  context.beginPath();
  context.arc(center, center, radius, 0, 2 * Math.PI);
  context.clip();

  // 0. Frosted luminous core: adds translucent glass depth behind the white glyph.
  const frost = context.createRadialGradient(
    center,
    center - radius * 0.25,
    radius * 0.08,
    center,
    center,
    radius,
  );
  frost.addColorStop(0, 'rgba(255, 255, 255, 0.28)');
  frost.addColorStop(0.55, 'rgba(255, 255, 255, 0.07)');
  frost.addColorStop(1, 'rgba(15, 23, 42, 0.16)');
  context.fillStyle = frost;
  context.fillRect(center - radius, center - radius, radius * 2, radius * 2);

  // 1. Upper-hemisphere glass sheen: keeps lower half rich and saturated for white glyph contrast.
  const sheen = context.createLinearGradient(
    center,
    center - radius,
    center,
    center + radius * 0.28,
  );
  sheen.addColorStop(0, 'rgba(255, 255, 255, 0.44)');
  sheen.addColorStop(0.62, 'rgba(255, 255, 255, 0.12)');
  sheen.addColorStop(1, 'rgba(255, 255, 255, 0)');
  context.fillStyle = sheen;
  context.fillRect(center - radius, center - radius, radius * 2, radius * 1.3);

  // 2. Top-arc specular catchlight.
  const catchlight = context.createLinearGradient(center - radius, center, center + radius, center);
  catchlight.addColorStop(0, 'rgba(255, 255, 255, 0)');
  catchlight.addColorStop(0.5, 'rgba(255, 255, 255, 0.92)');
  catchlight.addColorStop(1, 'rgba(255, 255, 255, 0)');
  context.beginPath();
  context.arc(center, center, radius - 0.9 * dpr, -Math.PI * 0.82, -Math.PI * 0.18);
  context.lineWidth = 1.45 * dpr;
  context.lineCap = 'round';
  context.strokeStyle = catchlight;
  context.stroke();

  // 3. Subtle lower bounce rim.
  context.beginPath();
  context.arc(center, center, radius - 0.9 * dpr, Math.PI * 0.22, Math.PI * 0.78);
  context.lineWidth = 0.9 * dpr;
  context.lineCap = 'round';
  context.strokeStyle = 'rgba(255, 255, 255, 0.28)';
  context.stroke();

  context.restore();
};

const renderMedallion = (icon, fillHex, ringHex, glyphHex, size, radius, ringWidth) => {
  const dpr = devicePixelRatio;
  const canvas = document.createElement('canvas');
  canvas.width = size * dpr;
  canvas.height = size * dpr;
  canvas.style.width = `${size}px`;
  canvas.style.height = `${size}px`;

  const context = canvas.getContext('2d', READ_CTX_OPTS);
  const center = canvas.width / 2;
  const r = radius * dpr;
  const ring = ringWidth * dpr;

  // Ambient Ciel radar aura around the precision medallion.
  context.beginPath();
  context.arc(center, center, r + 4.5 * dpr, 0, 2 * Math.PI);
  context.fillStyle = hexToRgba(fillHex, 0.2);
  context.fill();

  context.save();
  context.shadowColor = 'rgba(11, 17, 30, 0.42)';
  context.shadowBlur = 4.5 * dpr;
  context.shadowOffsetY = 1.5 * dpr;
  context.beginPath();
  context.arc(center, center, r, 0, 2 * Math.PI);
  context.fillStyle = hexToRgba(fillHex, MEDALLION_GLASS_ALPHA);
  context.fill();
  context.restore();

  // Subtle dark outer edge keeps slender 1.5px glacier halo legible on white light-mode roads.
  context.beginPath();
  context.arc(center, center, r + ring / 2 + 0.45 * dpr, 0, 2 * Math.PI);
  context.lineWidth = 0.75 * dpr;
  context.strokeStyle = 'rgba(11, 17, 30, 0.24)';
  context.stroke();

  context.beginPath();
  context.arc(center, center, r, 0, 2 * Math.PI);
  context.lineWidth = ring;
  context.strokeStyle = ringHex === '#FFFFFF' ? '#E8F3FF' : ringHex;
  context.stroke();

  drawSpecularDome(context, center, r - ring / 2, dpr);

  if (icon) {
    drawCenteredGlyph(context, icon, glyphHex, center, (size / MEDALLION_SIZE) * 10.5 * dpr);
  }

  return context.getImageData(0, 0, canvas.width, canvas.height);
};

const MEDALLION_SIZE = 44;

// Ciel Precision Medallion: saturated fill + soft ambient halo + slender 1.5px glacier ring.
export const prepareMedallionIcon = (icon, fillHex, ringHex = '#E8F3FF', glyphHex = '#FFFFFF') =>
  renderMedallion(icon, fillHex, ringHex, glyphHex, MEDALLION_SIZE, 15.5, 1.5);

// Replay Start/Finish Corridor Nodes: concentric Nordic Jade departure ring & Coral Arrival beacon.
const ROUTE_BADGE_SIZE = 36;

export const prepareRouteBadgeIcon = (icon, fillHex, kind) => {
  if (kind !== 'start' && kind !== 'finish') {
    return renderMedallion(icon, fillHex, '#E8F3FF', '#FFFFFF', ROUTE_BADGE_SIZE, 12.5, 1.5);
  }

  const dpr = devicePixelRatio;
  const size = ROUTE_BADGE_SIZE;
  const canvas = document.createElement('canvas');
  canvas.width = size * dpr;
  canvas.height = size * dpr;
  canvas.style.width = `${size}px`;
  canvas.style.height = `${size}px`;

  const context = canvas.getContext('2d', READ_CTX_OPTS);
  const center = canvas.width / 2;

  if (kind === 'start') {
    context.beginPath();
    context.arc(center, center, 13 * dpr, 0, 2 * Math.PI);
    context.fillStyle = 'rgba(74, 222, 154, 0.22)';
    context.fill();

    context.save();
    context.shadowColor = 'rgba(11, 17, 30, 0.45)';
    context.shadowBlur = 4 * dpr;
    context.shadowOffsetY = 1.2 * dpr;
    context.beginPath();
    context.arc(center, center, 8.5 * dpr, 0, 2 * Math.PI);
    context.fillStyle = '#0D1017';
    context.fill();
    context.restore();

    context.lineWidth = 2.2 * dpr;
    context.strokeStyle = '#4ADE9A';
    context.stroke();

    context.beginPath();
    context.arc(center, center, 3.2 * dpr, 0, 2 * Math.PI);
    context.fillStyle = '#4ADE9A';
    context.fill();
    return context.getImageData(0, 0, canvas.width, canvas.height);
  }

  // kind === 'finish': Coral-Crimson diamond arrival beacon
  context.beginPath();
  context.arc(center, center, 13.5 * dpr, 0, 2 * Math.PI);
  context.fillStyle = 'rgba(244, 114, 138, 0.22)';
  context.fill();

  context.save();
  context.shadowColor = 'rgba(11, 17, 30, 0.45)';
  context.shadowBlur = 4 * dpr;
  context.shadowOffsetY = 1.2 * dpr;
  context.beginPath();
  context.arc(center, center, 9 * dpr, 0, 2 * Math.PI);
  context.fillStyle = '#0D1017';
  context.fill();
  context.restore();

  context.lineWidth = 1.8 * dpr;
  context.strokeStyle = '#E8F3FF';
  context.stroke();

  context.save();
  context.translate(center, center);
  context.rotate(Math.PI / 4);
  const half = 3.6 * dpr;
  context.fillStyle = '#F4728A';
  context.fillRect(-half, -half, half * 2, half * 2);
  context.restore();

  return context.getImageData(0, 0, canvas.width, canvas.height);
};

export const prepareEmptyGlyph = () => {
  const canvas = document.createElement('canvas');
  canvas.width = 2;
  canvas.height = 2;
  return canvas.getContext('2d', READ_CTX_OPTS).getImageData(0, 0, 2, 2);
};

// Studio orthographic top-down vehicle marker pointing strictly North (0 deg),
// Prepares a clean top-down vehicle marker for MapLibre with subtle ambient
// grounding and feathered ACC-reactive headlamp + tail-lamp glow (no compass bezel).
export const prepareTopDownVehicleMarker = (image, { state = 'idle', active = false } = {}) => {
  const mode = state || (active ? 'active' : 'idle');
  const isLit = mode === 'active' || mode === 'moving';

  const dpr = devicePixelRatio;
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(size * dpr);
  canvas.height = Math.round(size * dpr);
  canvas.style.width = `${size}px`;
  canvas.style.height = `${size}px`;

  const context = canvas.getContext('2d', READ_CTX_OPTS);
  const cx = canvas.width / 2;
  const cy = canvas.height / 2 + (isLit ? 4 * dpr : 0);

  // 1. Subtle soft ambient halo so the vehicle stays legible on any map tile
  const haloR = 34 * dpr;
  const halo = context.createRadialGradient(cx, cy, 8 * dpr, cx, cy, haloR);
  if (isLit) {
    halo.addColorStop(0, 'rgba(96, 165, 250, 0.16)');
    halo.addColorStop(0.55, 'rgba(74, 222, 154, 0.06)');
    halo.addColorStop(1, 'rgba(96, 165, 250, 0)');
  } else {
    halo.addColorStop(0, 'rgba(11, 15, 23, 0.42)');
    halo.addColorStop(0.6, 'rgba(96, 165, 250, 0.06)');
    halo.addColorStop(1, 'rgba(11, 15, 23, 0)');
  }
  context.beginPath();
  context.arc(cx, cy, haloR, 0, Math.PI * 2);
  context.fillStyle = halo;
  context.fill();

  // 2. Subtle Gaussian-feathered twin forward headlight glow (ACC On)
  if (isLit) {
    const beamLen = 36 * dpr;
    const beamSpread = 16 * dpr;
    [-8.5 * dpr, 8.5 * dpr].forEach((offsetX) => {
      const lx = cx + offsetX;
      const ly = cy - 18 * dpr;
      const g = context.createRadialGradient(
        lx,
        ly,
        1.5 * dpr,
        lx + offsetX * 0.45,
        ly - beamLen * 0.5,
        beamLen,
      );
      g.addColorStop(0, 'rgba(232, 244, 255, 0.34)');
      g.addColorStop(0.35, 'rgba(154, 198, 255, 0.12)');
      g.addColorStop(1, 'rgba(96, 165, 250, 0)');
      context.save();
      context.filter = `blur(${4 * dpr}px)`;
      context.beginPath();
      context.moveTo(lx - 3.5 * dpr, ly);
      context.lineTo(lx - beamSpread, ly - beamLen);
      context.quadraticCurveTo(lx, ly - beamLen - 5 * dpr, lx + beamSpread, ly - beamLen);
      context.lineTo(lx + 3.5 * dpr, ly);
      context.closePath();
      context.fillStyle = g;
      context.fill();
      context.restore();
    });

    // 3. Subtle rear ruby tail-lamp glow alongside headlamps when ACC On
    const rubyWash = context.createRadialGradient(
      cx,
      cy + 21 * dpr,
      2 * dpr,
      cx,
      cy + 24 * dpr,
      20 * dpr,
    );
    rubyWash.addColorStop(0, 'rgba(255, 42, 68, 0.24)');
    rubyWash.addColorStop(0.5, 'rgba(220, 24, 52, 0.08)');
    rubyWash.addColorStop(1, 'rgba(184, 15, 40, 0)');
    context.beginPath();
    context.arc(cx, cy + 22 * dpr, 20 * dpr, 0, Math.PI * 2);
    context.fillStyle = rubyWash;
    context.fill();
  }

  // 4. Grounded top-down vehicle silhouette
  const targetHeight = 48 * dpr;
  const aspect = image.width / Math.max(1, image.height);
  const drawHeight = targetHeight;
  const drawWidth = targetHeight * aspect;

  context.save();
  context.shadowColor = 'rgba(0, 0, 0, 0.62)';
  context.shadowBlur = 6 * dpr;
  context.shadowOffsetY = 2 * dpr;
  context.drawImage(image, cx - drawWidth / 2, cy - drawHeight / 2, drawWidth, drawHeight);
  context.restore();

  // 5. Subtle on-car headlamp & tail-lamp cores (ACC On)
  if (isLit) {
    [-8.5 * dpr, 8.5 * dpr].forEach((ox) => {
      const hx = cx + ox;
      const hy = cy - drawHeight * 0.41;
      const led = context.createRadialGradient(hx, hy, 0.5 * dpr, hx, hy, 4.5 * dpr);
      led.addColorStop(0, 'rgba(255, 255, 255, 0.92)');
      led.addColorStop(0.45, 'rgba(218, 238, 255, 0.55)');
      led.addColorStop(1, 'rgba(147, 197, 253, 0)');
      context.beginPath();
      context.arc(hx, hy, 4.5 * dpr, 0, Math.PI * 2);
      context.fillStyle = led;
      context.fill();

      const tx = cx + ox;
      const ty = cy + drawHeight * 0.44;
      const tail = context.createRadialGradient(tx, ty, 0.5 * dpr, tx, ty, 4.5 * dpr);
      tail.addColorStop(0, 'rgba(255, 130, 146, 0.88)');
      tail.addColorStop(0.45, 'rgba(255, 36, 62, 0.5)');
      tail.addColorStop(1, 'rgba(220, 20, 44, 0)');
      context.beginPath();
      context.arc(tx, ty, 4.5 * dpr, 0, Math.PI * 2);
      context.fillStyle = tail;
      context.fill();
    });
  }

  return context.getImageData(0, 0, canvas.width, canvas.height);
};

const DIRECTION_SIZE = 56;

// Ciel Precision Medallion + detached orbital heading chevron pointing North (-PI/2),
// rotated by MapLibre around the center while the upright glyph overlay stays horizontal.
export const prepareDirectionPointer = (fillHex = '#1E54A8', ringHex = '#E8F3FF') => {
  const dpr = devicePixelRatio;
  const size = DIRECTION_SIZE;
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(size * dpr);
  canvas.height = Math.round(size * dpr);
  canvas.style.width = `${size}px`;
  canvas.style.height = `${size}px`;

  const context = canvas.getContext('2d', READ_CTX_OPTS);
  const center = canvas.width / 2;
  const r = 15.5 * dpr;
  const ring = 1.5 * dpr;
  const innerR = 12.2 * dpr;

  // Ambient radar halo around medallion.
  context.beginPath();
  context.arc(center, center, r + 5.5 * dpr, 0, 2 * Math.PI);
  context.fillStyle = hexToRgba(fillHex, 0.22);
  context.fill();

  context.save();
  context.shadowColor = 'rgba(11, 17, 30, 0.44)';
  context.shadowBlur = 5 * dpr;
  context.shadowOffsetY = 1.5 * dpr;
  context.beginPath();
  context.arc(center, center, r, 0, 2 * Math.PI);
  context.fillStyle = hexToRgba(fillHex, MEDALLION_GLASS_ALPHA);
  context.fill();
  context.restore();

  context.beginPath();
  context.arc(center, center, r + ring / 2 + 0.45 * dpr, 0, 2 * Math.PI);
  context.lineWidth = 0.75 * dpr;
  context.strokeStyle = 'rgba(11, 17, 30, 0.26)';
  context.stroke();

  context.beginPath();
  context.arc(center, center, r, 0, 2 * Math.PI);
  context.lineWidth = ring;
  context.strokeStyle = ringHex === '#FFFFFF' ? '#E8F3FF' : ringHex;
  context.stroke();

  // Concentric inner precision well ring.
  context.beginPath();
  context.arc(center, center, innerR, 0, 2 * Math.PI);
  context.fillStyle = 'rgba(11, 17, 30, 0.16)';
  context.fill();
  context.lineWidth = 0.9 * dpr;
  context.strokeStyle = 'rgba(232, 243, 255, 0.34)';
  context.stroke();

  // Detached orbital heading arrow floating cleanly outside the halo.
  const tipY = center - 24 * dpr;
  const baseY = center - 18.2 * dpr;
  const wingX = 4.4 * dpr;
  context.beginPath();
  context.moveTo(center, tipY);
  context.lineTo(center + wingX, baseY);
  context.lineTo(center, baseY - 1.3 * dpr);
  context.lineTo(center - wingX, baseY);
  context.closePath();
  context.lineJoin = 'round';
  context.lineWidth = 1.6 * dpr;
  context.strokeStyle = 'rgba(11, 17, 30, 0.52)';
  context.stroke();
  context.fillStyle = '#E8F3FF';
  context.fill();

  return context.getImageData(0, 0, canvas.width, canvas.height);
};

export const prepareColorSwatchIcon = (parkedHex, drivingHex, size = 34) => {
  const dpr = devicePixelRatio;
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(size * dpr);
  canvas.height = Math.round(size * dpr);
  const context = canvas.getContext('2d', READ_CTX_OPTS);
  const center = canvas.width / 2;
  const r = size * 0.4 * dpr;
  const ring = 2.1 * dpr;

  context.save();
  context.shadowColor = 'rgba(15, 23, 42, 0.32)';
  context.shadowBlur = 3.5 * dpr;
  context.shadowOffsetY = 1.2 * dpr;
  context.beginPath();
  context.arc(center, center, r, 0, 2 * Math.PI);
  context.fillStyle = hexToRgba(parkedHex, MEDALLION_GLASS_ALPHA);
  context.fill();
  context.restore();

  // Hard-edged 135-deg diagonal split (Parked top-left / Driving bottom-right)
  context.save();
  context.beginPath();
  context.arc(center, center, r, 0, 2 * Math.PI);
  context.clip();

  context.fillStyle = hexToRgba(parkedHex, MEDALLION_GLASS_ALPHA);
  context.fillRect(0, 0, canvas.width, canvas.height);

  context.beginPath();
  context.moveTo(canvas.width, 0);
  context.lineTo(canvas.width, canvas.height);
  context.lineTo(0, canvas.height);
  context.closePath();
  context.fillStyle = hexToRgba(drivingHex, MEDALLION_GLASS_ALPHA);
  context.fill();

  context.beginPath();
  context.moveTo(center + r, center - r);
  context.lineTo(center - r, center + r);
  context.lineWidth = 0.75 * dpr;
  context.strokeStyle = 'rgba(255, 255, 255, 0.45)';
  context.stroke();
  context.restore();

  context.beginPath();
  context.arc(center, center, r + ring / 2 + 0.35 * dpr, 0, 2 * Math.PI);
  context.lineWidth = 0.7 * dpr;
  context.strokeStyle = 'rgba(15, 23, 42, 0.24)';
  context.stroke();

  context.beginPath();
  context.arc(center, center, r, 0, 2 * Math.PI);
  context.lineWidth = ring;
  context.strokeStyle = 'rgba(255, 255, 255, 0.94)';
  context.stroke();

  drawSpecularDome(context, center, r - ring / 2, dpr);

  return context.getImageData(0, 0, canvas.width, canvas.height);
};

export const prepareHeadingCone = (fillHex = '#60A5FA', size = 112) => {
  const dpr = devicePixelRatio;
  const pxSize = Math.round(size * dpr);
  const canvas = document.createElement('canvas');
  canvas.width = pxSize;
  canvas.height = pxSize;
  const context = canvas.getContext('2d', READ_CTX_OPTS);
  const imgData = context.createImageData(pxSize, pxSize);
  const data = imgData.data;

  const clean = fillHex.replace('#', '');
  const baseR = parseInt(clean.slice(0, 2), 16) || 96;
  const baseG = parseInt(clean.slice(2, 4), 16) || 165;
  const baseB = parseInt(clean.slice(4, 6), 16) || 250;
  // Subtle optical core highlight blended along the center heading axis near the pin.
  const isLightTint = (baseR * 299 + baseG * 587 + baseB * 114) / 1000 > 140;
  const coreR = isLightTint ? 224 : 147;
  const coreG = isLightTint ? 242 : 197;
  const coreB = isLightTint ? 254 : 253;
  const peakAlpha = isLightTint ? 0.56 : 0.44;

  const center = pxSize / 2;
  const innerR = 6.5 * dpr;
  const rampR = 9.5 * dpr;
  const outerR = size * 0.45 * dpr;
  const maxHalfAngle = (34 * Math.PI) / 180;

  // Single continuous optically feathered cone pointing North (-PI/2):
  // smooth cos^2.35 angular feathering eliminates hard lateral seams & double-cone steps,
  // while (1 - t)^1.95 radial attenuation dissolves naturally into the basemap.
  for (let y = 0; y < pxSize; y += 1) {
    const dy = y + 0.5 - center;
    // Cone only lives in the upper half (North = -y)
    if (dy > innerR) continue;
    for (let x = 0; x < pxSize; x += 1) {
      const dx = x + 0.5 - center;
      const r = Math.hypot(dx, dy);
      if (r <= innerR || r >= outerR) continue;

      const angle = Math.abs(Math.atan2(dx, -dy));
      if (angle >= maxHalfAngle) continue;

      const u = angle / maxHalfAngle;
      const angFalloff = Math.cos(u * Math.PI * 0.5) ** 2.35;

      const t = (r - innerR) / (outerR - innerR);
      const radFalloff = (1 - t) ** 1.95;
      const innerSoft = r < rampR ? (r - innerR) / (rampR - innerR) : 1;

      const alpha = peakAlpha * angFalloff * radFalloff * innerSoft;
      if (alpha <= 0.002) continue;

      const coreMix = (1 - t) ** 2.2 * Math.cos(u * Math.PI * 0.5) ** 3 * 0.55;
      const idx = (y * pxSize + x) * 4;
      data[idx] = Math.round(baseR + (coreR - baseR) * coreMix);
      data[idx + 1] = Math.round(baseG + (coreG - baseG) * coreMix);
      data[idx + 2] = Math.round(baseB + (coreB - baseB) * coreMix);
      data[idx + 3] = Math.min(255, Math.round(alpha * 255));
    }
  }

  return imgData;
};

export const prepareGlyphOverlay = (icon, glyphHex = '#FFFFFF') => {
  const dpr = devicePixelRatio;
  const size = DIRECTION_SIZE;
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(size * dpr);
  canvas.height = Math.round(size * dpr);
  canvas.style.width = `${size}px`;
  canvas.style.height = `${size}px`;
  const context = canvas.getContext('2d', READ_CTX_OPTS);
  const center = canvas.width / 2;

  drawSpecularDome(context, center, 12.2 * dpr, dpr);

  if (icon) {
    drawCenteredGlyph(context, icon, glyphHex, center, 10.5 * dpr);
  }
  return context.getImageData(0, 0, canvas.width, canvas.height);
};

const ROUTE_CHEVRON_SIZE = 20;

// Direction-of-travel chevron for route lines (white with a dark halo, so it
// holds on both the cyan drive segments and the amber parked ones).
export const prepareRouteChevron = (fillHex = '#FFFFFF', size = ROUTE_CHEVRON_SIZE) => {
  const dpr = devicePixelRatio;
  const canvas = document.createElement('canvas');
  canvas.width = size * dpr;
  canvas.height = size * dpr;
  canvas.style.width = `${size}px`;
  canvas.style.height = `${size}px`;

  const context = canvas.getContext('2d', READ_CTX_OPTS);
  context.lineJoin = 'round';
  context.lineCap = 'round';

  context.beginPath();
  context.moveTo(10 * dpr, 4.5 * dpr);
  context.lineTo(15.2 * dpr, 14.5 * dpr);
  context.lineTo(10 * dpr, 11.8 * dpr);
  context.lineTo(4.8 * dpr, 14.5 * dpr);
  context.closePath();

  context.lineWidth = 2.8 * dpr;
  context.strokeStyle = 'rgba(15, 23, 42, 0.72)';
  context.stroke();

  context.fillStyle = fillHex;
  context.fill();

  return context.getImageData(0, 0, canvas.width, canvas.height);
};

export const reverseCoordinates = (it) => {
  if (!it) {
    return it;
  }
  if (Array.isArray(it)) {
    if (it.length === 2 && typeof it[0] === 'number' && typeof it[1] === 'number') {
      return [it[1], it[0]];
    }
    return it.map((it) => reverseCoordinates(it));
  }
  return {
    ...it,
    coordinates: reverseCoordinates(it.coordinates),
  };
};

export const geofenceToFeature = (theme, item) => {
  const parkWatch = isParkWatch(item);
  const circle = parseCircleArea(item.area);

  let geometry;
  if (circle) {
    const polygon = turfCircle(toMapCoordinates(circle.longitude, circle.latitude), circle.radius, {
      steps: 64,
      units: 'meters',
    });
    geometry = polygon.geometry;
  } else {
    geometry = reverseCoordinates(parse(item.area));
    const cs = getMap()?.coordinateSystem;
    if (cs) {
      geometry = transformGeometry(geometry, gcoord.WGS84, coordinateSystem(cs));
    }
  }

  const color = parkWatch
    ? theme.tokens.amber.solid
    : item.attributes?.color || theme.tokens.accent.solid;
  const label = parkWatch
    ? `Park Watch · ${formatRadiusLabel(circle?.radius || 100)}`
    : circle
      ? `${item.name} · ${formatRadiusLabel(circle.radius)}`
      : item.name;

  return {
    id: item.id,
    type: 'Feature',
    geometry,
    properties: {
      name: item.name,
      label,
      color,
      dashed: parkWatch,
      fillOpacity: parkWatch ? 0.11 : 0.12,
      width: item.attributes?.mapLineWidth || 2,
      opacity: item.attributes?.mapLineOpacity || 0.9,
    },
  };
};

export const geometryToArea = (geometry) => {
  const cs = getMap()?.coordinateSystem;
  const normalized = cs
    ? transformGeometry(geometry, coordinateSystem(cs), gcoord.WGS84)
    : geometry;
  return stringify(reverseCoordinates(normalized));
};

export const findFonts = (map) => {
  const { glyphs } = map.getStyle();
  if (glyphs.startsWith('https://tiles.openfreemap.org')) {
    return ['Noto Sans Regular'];
  }
  if (glyphs.startsWith('https://api.os.uk')) {
    return ['Source Sans Pro Regular'];
  }
  return ['Open Sans Regular', 'Arial Unicode MS Regular'];
};

// --- Smooth map cursor -------------------------------------------------------
// Small, dependency-free geodesy used by useSmoothMarker. All functions are pure.

const EARTH_RADIUS_M = 6371008.8;
const toRadians = (degrees) => (degrees * Math.PI) / 180;

// Equirectangular approximation: exact enough for the 500 m teleport guard.
export const distanceMeters = (lat1, lon1, lat2, lon2) => {
  const dLat = toRadians(lat2 - lat1);
  const dLon = toRadians(lon2 - lon1) * Math.cos(toRadians((lat1 + lat2) / 2));
  return Math.hypot(dLat, dLon) * EARTH_RADIUS_M;
};

// Signed shortest turn from `fromDeg` to `toDeg`, in (-180, 180].
// 355° -> 5° = +10°, 5° -> 355° = -10°.
export const shortestAngleDelta = (fromDeg, toDeg) => ((toDeg - fromDeg + 540) % 360) - 180;

export const easeOutCubic = (t) => 1 - Math.pow(1 - t, 3);

// Exact critically damped (zeta = 1) angular spring: no overshoot, shortest arc.
// Steps `currentDeg` toward `targetDeg` for `dtSec` at natural frequency `omega`
// (rad/s), carrying `velocityDegPerSec` across frames. Returns the new angle
// normalised to [0, 360), the new velocity, and whether it has settled.
const ANGULAR_MAX_STEP_SEC = 0.05;
const ANGULAR_SNAP_DEG = 0.25;
const ANGULAR_SNAP_VELOCITY = 1.0;

export const stepAngularSpring = (currentDeg, velocityDegPerSec, targetDeg, dtSec, omega) => {
  const dt = Math.min(ANGULAR_MAX_STEP_SEC, Math.max(0, dtSec));
  // x0 is the error in the unwrapped frame: current - target in (-180, 180].
  const x0 = -shortestAngleDelta(currentDeg, targetDeg);
  const v0 = velocityDegPerSec;
  const exp = Math.exp(-omega * dt);
  let x = (x0 + (v0 + omega * x0) * dt) * exp;
  let v = (v0 - (v0 + omega * x0) * omega * dt) * exp;
  if (Math.abs(x) < ANGULAR_SNAP_DEG && Math.abs(v) < ANGULAR_SNAP_VELOCITY) {
    x = 0;
    v = 0;
  }
  const angle = (((targetDeg + x) % 360) + 360) % 360;
  return { angle, velocity: v, settled: x === 0 && v === 0 };
};

export const bearingDegrees = (lat1, lon1, lat2, lon2) =>
  (Math.atan2(
    Math.cos(toRadians(lat2)) * Math.sin(toRadians(lon2 - lon1)),
    Math.cos(toRadians(lat1)) * Math.sin(toRadians(lat2)) -
      Math.sin(toRadians(lat1)) * Math.cos(toRadians(lat2)) * Math.cos(toRadians(lon2 - lon1)),
  ) *
    180) /
  Math.PI;

// Linear position lerp + shortest-arc heading slerp.
// `from`/`to` are { latitude, longitude, course? }. A missing course falls back
// to the bearing of the segment, so a device that reports `course: null` never
// spins through north.
export const interpolatePosition = (from, to, t) => {
  const progress = Math.min(1, Math.max(0, t));
  const latitude = from.latitude + (to.latitude - from.latitude) * progress;
  const longitude = from.longitude + (to.longitude - from.longitude) * progress;
  const fromCourse = Number.isFinite(from.course)
    ? from.course
    : bearingDegrees(from.latitude, from.longitude, to.latitude, to.longitude);
  const toCourse = Number.isFinite(to.course) ? to.course : fromCourse;
  const rotation = fromCourse + shortestAngleDelta(fromCourse, toCourse) * progress;
  return { latitude, longitude, course: ((rotation % 360) + 360) % 360 };
};
