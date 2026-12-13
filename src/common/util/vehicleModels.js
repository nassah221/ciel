export const VEHICLE_PRESETS = [
  {
    id: 'passo-2017-xls-red',
    make: 'Toyota',
    model: 'Passo XLS',
    year: 2017,
    colorName: 'Crimson Red',
    swatch: '#B91C1C',
    subtitle: 'Passo XLS · 2017 · Crimson Red',
    shortLabel: 'Passo XLS',
    tankLiters: 36,
    avgKmPerL: 15.1,
    lightSrc: '/vehicles/passo-2017-xls-red.webp',
    darkSrc: '/vehicles/passo-2017-xls-red-dark.webp',
    litSrc: '/vehicles/passo-2017-xls-red-lit.webp',
    brakeSrc: '/vehicles/passo-2017-xls-red-brake.webp',
    topSrc: '/vehicles/passo-2017-xls-red-top.webp',
    topDarkSrc: '/vehicles/passo-2017-xls-red-top-dark.webp',
    optics: {
      side: {
        hl1: [0.0714, 0.4681],
        hl2: [0.3752, 0.5032],
        brake: [0.9554, 0.3288],
      },
    },
  },
  {
    id: 'passo-2014-hana-mauve',
    make: 'Toyota',
    model: 'Passo +Hana C',
    year: 2014,
    colorName: 'Pearlescent Mauve',
    swatch: '#7E5A7B',
    subtitle: 'Passo +Hana C · 2014 · Mauve',
    shortLabel: 'Passo +Hana C',
    tankLiters: 38,
    avgKmPerL: 14.6,
    lightSrc: '/vehicles/passo-2014-hana-mauve.webp',
    darkSrc: '/vehicles/passo-2014-hana-mauve.webp',
  },
  {
    id: 'honda-city-2017-gray',
    make: 'Honda',
    model: 'City',
    year: 2017,
    colorName: 'Modern Steel Gray',
    swatch: '#5A6472',
    subtitle: 'Honda City · 2017 · Modern Steel',
    shortLabel: 'Honda City',
    tankLiters: 40,
    avgKmPerL: 13.8,
    lightSrc: '/vehicles/honda-city-2017-gray.webp',
    darkSrc: '/vehicles/honda-city-2017-gray.webp',
  },
  {
    id: 'honda-city-2014-silver',
    make: 'Honda',
    model: 'City',
    year: 2014,
    colorName: 'Alabaster Silver',
    swatch: '#A6B0BD',
    subtitle: 'Honda City · 2014 · Alabaster Silver',
    shortLabel: 'Honda City',
    tankLiters: 42,
    avgKmPerL: 13.5,
    lightSrc: '/vehicles/honda-city-2014-silver.webp',
    darkSrc: '/vehicles/honda-city-2014-silver.webp',
  },
  {
    id: 'toyota-corolla-2017-white',
    make: 'Toyota',
    model: 'Corolla Altis',
    year: 2017,
    colorName: 'Super White',
    swatch: '#EEF2F6',
    subtitle: 'Toyota Corolla Altis · 2017 · Super White',
    shortLabel: 'Corolla Altis',
    tankLiters: 55,
    avgKmPerL: 12.5,
    lightSrc: '/vehicles/toyota-corolla-2017-white.webp',
    darkSrc: '/vehicles/toyota-corolla-2017-white.webp',
  },
  {
    id: 'toyota-corolla-2012-white',
    make: 'Toyota',
    model: 'Corolla GLi',
    year: 2012,
    colorName: 'Super White',
    swatch: '#EEF2F6',
    subtitle: 'Toyota Corolla GLi · 2012 · Super White',
    shortLabel: 'Corolla GLi',
    tankLiters: 55,
    avgKmPerL: 12.2,
    lightSrc: '/vehicles/toyota-corolla-2012-white.webp',
    darkSrc: '/vehicles/toyota-corolla-2012-white.webp',
  },
  {
    id: 'suzuki-alto-vxl-white',
    make: 'Suzuki',
    model: 'Alto VXL',
    year: 2022,
    colorName: 'Pearl White',
    swatch: '#E8EEF5',
    subtitle: 'Suzuki Alto VXL · 660cc · Pearl White',
    shortLabel: 'Suzuki Alto',
    tankLiters: 27,
    avgKmPerL: 20.5,
    lightSrc: '/vehicles/suzuki-alto-vxl-white.webp',
    darkSrc: '/vehicles/suzuki-alto-vxl-white.webp',
    litSrc: '/vehicles/suzuki-alto-vxl-white-lit.webp',
    topSrc: '/vehicles/suzuki-alto-vxl-white-top.webp',
  },
  {
    id: 'suzuki-alto-2012-silver',
    make: 'Suzuki',
    model: 'Alto VXR',
    year: 2012,
    colorName: 'Silky Silver',
    swatch: '#B4BCC6',
    subtitle: 'Suzuki Alto VXR · 2012 · Silky Silver',
    shortLabel: 'Suzuki Alto VXR',
    tankLiters: 35,
    avgKmPerL: 14.5,
    lightSrc: '/vehicles/suzuki-alto-2012-silver.webp',
    darkSrc: '/vehicles/suzuki-alto-2012-silver.webp',
  },
  {
    id: 'suzuki-gr-150',
    make: 'Suzuki',
    model: 'GR 150',
    year: 2023,
    colorName: 'Jet Black',
    swatch: '#1E242B',
    subtitle: 'Suzuki GR 150 · 150cc · Jet Black',
    shortLabel: 'Suzuki GR 150',
    tankLiters: 12.5,
    avgKmPerL: 42,
    lightSrc: '/vehicles/suzuki-gr-150.webp',
    darkSrc: '/vehicles/suzuki-gr-150.webp',
  },
  {
    id: 'united-crr-150-grey',
    make: 'United',
    model: 'CRR 150',
    year: 2024,
    colorName: 'Gunmetal Grey',
    swatch: '#4B525A',
    subtitle: 'United CRR 150 · 150cc · Gunmetal Grey',
    shortLabel: 'United CRR 150',
    tankLiters: 13,
    avgKmPerL: 38,
    lightSrc: '/vehicles/united-crr-150-grey.webp',
    darkSrc: '/vehicles/united-crr-150-grey.webp',
  },
];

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
