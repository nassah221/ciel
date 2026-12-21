import { VEHICLES_SPEC } from '../generated/domainSpecs.js';

export const VEHICLE_PRESETS = VEHICLES_SPEC;

export const VEHICLE_CATALOG = Object.fromEntries(VEHICLE_PRESETS.map((p) => [p.id, p]));

const preloadedImages = new Map();

export const preloadVehicleImage = (src) => {
  if (!src || typeof window === 'undefined') return null;
  if (preloadedImages.has(src)) return preloadedImages.get(src);
  const img = new window.Image();
  img.decoding = 'async';
  img.src = src;
  if (typeof img.decode === 'function') {
    img.decode().catch(() => {});
  }
  preloadedImages.set(src, img);
  return img;
};

export const preloadAllVehicleImages = () => {
  if (typeof window === 'undefined') return;
  VEHICLE_PRESETS.forEach((preset) => {
    preloadVehicleImage(preset.lightSrc);
    if (preset.darkSrc && preset.darkSrc !== preset.lightSrc) {
      preloadVehicleImage(preset.darkSrc);
    }
    if (preset.litSrc) preloadVehicleImage(preset.litSrc);
    if (preset.brakeSrc) preloadVehicleImage(preset.brakeSrc);
    if (preset.topSrc) preloadVehicleImage(preset.topSrc);
  });
};

export const getUserVehicleModelsMap = (user) => {
  const raw = user?.attributes?.vehicleModels;
  if (!raw) return {};
  if (typeof raw === 'string') {
    try {
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
    } catch {
      return {};
    }
  }
  return typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
};

export const getUserVehicleModelValue = (device, user) => {
  if (!device) return 'auto';
  const userMap = getUserVehicleModelsMap(user);
  const userPref = device.id != null ? userMap[String(device.id)] : undefined;
  if (userPref) return userPref;
  return device.attributes?.vehicleModel || 'auto';
};

export const resolveVehiclePreset = (device, user = null) => {
  if (!device) return null;

  // 1. Per-user, per-device saved preference (takes priority over shared device attributes)
  const userMap = getUserVehicleModelsMap(user);
  const userPref = device.id != null ? userMap[String(device.id)] : undefined;
  if (userPref === 'none') return null;
  if (userPref && VEHICLE_CATALOG[userPref]) {
    return VEHICLE_CATALOG[userPref];
  }

  // 2. Device-level attribute fallback (e.g. set in Settings -> Device)
  const attr = device.attributes?.vehicleModel;
  if (attr === 'none') return null;
  if (attr && VEHICLE_CATALOG[attr]) {
    return VEHICLE_CATALOG[attr];
  }

  // 3. Smart tenant & device-name defaults
  const name = (device.name || '').toLowerCase();
  const userKey = `${user?.email || ''} ${user?.name || ''}`.toLowerCase();
  const isGr150 = name.includes('gr-150') || name.includes('gr 150') || name.includes('gr150');

  if (isGr150 && VEHICLE_CATALOG['suzuki-gr-150']) {
    return VEHICLE_CATALOG['suzuki-gr-150'];
  }
  if (name.includes('hana') || (name.includes('member2') && !isGr150)) {
    return VEHICLE_CATALOG['passo-2014-hana-mauve'];
  }
  if (name.includes('member3')) {
    return VEHICLE_CATALOG['honda-city-2014-silver'];
  }
  if (name.includes('member4')) {
    return VEHICLE_CATALOG['suzuki-alto-vxl-white'];
  }
  if (
    name.includes('member5') ||
    (name.includes('alto') && (name.includes('2012') || userKey.includes('member5')))
  ) {
    return VEHICLE_CATALOG['suzuki-alto-2012-silver'];
  }
  if (name.includes('passo')) {
    return VEHICLE_CATALOG['passo-2017-xls-red'];
  }
  if (name.includes('alto')) {
    return VEHICLE_CATALOG['suzuki-alto-vxl-white'];
  }
  if (name.includes('city') && name.includes('2014')) {
    return VEHICLE_CATALOG['honda-city-2014-silver'];
  }
  if (name.includes('city')) {
    return VEHICLE_CATALOG['honda-city-2017-gray'];
  }
  if (name.includes('corolla') && name.includes('2012')) {
    return VEHICLE_CATALOG['toyota-corolla-2012-white'];
  }
  if (name.includes('corolla') || name.includes('altis') || name.includes('grande')) {
    return VEHICLE_CATALOG['toyota-corolla-2017-white'];
  }
  if (name.includes('crr') || name.includes('ccr') || name.includes('united')) {
    return VEHICLE_CATALOG['united-crr-150-grey'];
  }

  // Fallback by signed-in tenant if device was renamed
  if (userKey.includes('member2')) {
    return VEHICLE_CATALOG['passo-2014-hana-mauve'];
  }
  if (userKey.includes('member3')) {
    return VEHICLE_CATALOG['honda-city-2014-silver'];
  }
  if (userKey.includes('member4')) {
    return VEHICLE_CATALOG['suzuki-alto-vxl-white'];
  }
  if (userKey.includes('member5')) {
    return VEHICLE_CATALOG['suzuki-alto-2012-silver'];
  }

  return null;
};

export const getVehicleImageSrc = (preset, darkMode, { lit = false } = {}) => {
  if (!preset) return null;
  if (lit && preset.litSrc) return preset.litSrc;
  return darkMode ? preset.darkSrc : preset.lightSrc;
};

export const getVehicleTopImageSrc = (preset) => preset?.topSrc || null;

export default VEHICLE_CATALOG;
