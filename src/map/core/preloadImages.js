import {
  loadImage,
  prepareIcon,
  prepareMedallionIcon,
  prepareRouteBadgeIcon,
  prepareDirectionPointer,
  prepareGlyphOverlay,
  prepareHeadingCone,
  prepareRouteChevron,
  prepareEmptyGlyph,
  prepareTopDownVehicleMarker,
} from './mapUtil';
import { VEHICLE_PRESETS } from '../../common/util/vehicleModels';

import backgroundSvg from '../../resources/images/background.svg';
import animalSvg from '@material-symbols/svg-600/outlined/pets.svg';
import bicycleSvg from '@material-symbols/svg-600/outlined/directions_bike.svg';
import busSvg from '@material-symbols/svg-600/outlined/directions_bus.svg';
import carSvg from '@material-symbols/svg-600/outlined/directions_car.svg';
import electricCarSvg from '@material-symbols/svg-600/outlined/electric_car.svg';
import taxiSvg from '@material-symbols/svg-600/outlined/local_taxi.svg';
import camperSvg from '@material-symbols/svg-600/outlined/rv_hookup.svg';
import defaultSvg from '@material-symbols/svg-600/outlined/location_on.svg';
import navigationSvg from '@material-symbols/svg-600/outlined/navigation-fill.svg';
import startBadgeSvg from '@material-symbols/svg-600/outlined/play_arrow-fill.svg';
import finishBadgeSvg from '@material-symbols/svg-600/outlined/flag-fill.svg';
import startSvg from '@material-symbols/svg-600/outlined/play_circle.svg';
import finishSvg from '@material-symbols/svg-600/outlined/stop_circle.svg';
import motorcycleSvg from '@material-symbols/svg-600/outlined/motorcycle.svg';
import personSvg from '@material-symbols/svg-600/outlined/person.svg';
import scooterSvg from '@material-symbols/svg-600/outlined/moped.svg';
import truckSvg from '@material-symbols/svg-600/outlined/local_shipping.svg';
import vanSvg from '@material-symbols/svg-600/outlined/airport_shuttle.svg';

import warningSvg from '@material-symbols/svg-600/outlined/warning.svg';
import taskAltSvg from '@material-symbols/svg-600/outlined/task_alt.svg';
import arrowCircleDownSvg from '@material-symbols/svg-600/outlined/arrow_circle_down.svg';
import arrowCircleUpSvg from '@material-symbols/svg-600/outlined/arrow_circle_up.svg';
import bedtimeSvg from '@material-symbols/svg-600/outlined/bedtime.svg';
import cloudOffSvg from '@material-symbols/svg-600/outlined/cloud_off.svg';
import cloudDoneSvg from '@material-symbols/svg-600/outlined/cloud_done.svg';
import speedSvg from '@material-symbols/svg-600/outlined/speed.svg';
import cloudAlertSvg from '@material-symbols/svg-600/outlined/cloud_alert.svg';
import distanceSvg from '@material-symbols/svg-600/outlined/distance.svg';
import powerOffSvg from '@material-symbols/svg-600/outlined/power_off.svg';
import powerSvg from '@material-symbols/svg-600/outlined/power.svg';
import buildSvg from '@material-symbols/svg-600/outlined/build.svg';
import imageSvg from '@material-symbols/svg-600/outlined/image.svg';
import connectWithoutContactSvg from '@material-symbols/svg-600/outlined/connect_without_contact.svg';
import smsSvg from '@material-symbols/svg-600/outlined/sms.svg';

/**
 * Vehicle marker palette — the single source of marker colour, shared by the
 * map (canvas medallions) and the settings previews, so what the user picks in
 * Preferences is literally what is drawn on the map.
 *
 * The old marker was a plain white circle with a 50% tinted glyph: invisible on
 * white light-mode roads, a stark white dot on dark maps. A saturated fill with
 * a white contrast ring fixes both.
 */
export const MARKER_PALETTE = {
  info: { fill: '#3B82F6', ring: '#E8F3FF', glyph: '#FFFFFF', label: 'Sky Azure' },
  twilight: { fill: '#1E4E9E', ring: '#E8F3FF', glyph: '#FFFFFF', label: 'Deep Cobalt' },
  cobalt: { fill: '#4B6488', ring: '#E8F3FF', glyph: '#FFFFFF', label: 'Glacier Slate' },
  success: { fill: '#16A372', ring: '#E8F3FF', glyph: '#FFFFFF', label: 'Nordic Jade' },
  warning: { fill: '#D99B26', ring: '#E8F3FF', glyph: '#FFFFFF', label: 'Champagne Gold' },
  error: { fill: '#D43356', ring: '#E8F3FF', glyph: '#FFFFFF', label: 'Coral Crimson' },
  neutral: { fill: '#526480', ring: '#E8F3FF', glyph: '#FFFFFF', label: 'Twilight Slate' },
};

/**
 * Ciel perceptually paired Parked -> Driving medallion presets.
 * Keeps existing preset IDs (`auto`, `info`, `cobalt`, `success`, `warning`,
 * `error`) backwards compatible while unifying every map orb with Ciel tones.
 */
export const VEHICLE_COLOR_THEMES = [
  { id: 'auto', label: 'Ciel Default', parked: 'info', driving: 'success' },
  { id: 'info', label: 'Twilight Gold', parked: 'twilight', driving: 'warning' },
  { id: 'cobalt', label: 'Arctic Steel', parked: 'cobalt', driving: 'info' },
  { id: 'success', label: 'Nordic Jade', parked: 'success', driving: 'warning' },
  { id: 'warning', label: 'Champagne', parked: 'warning', driving: 'info' },
  { id: 'error', label: 'Crimson Pearl', parked: 'error', driving: 'success' },
];

export const getVehicleColorTheme = (colorId) =>
  VEHICLE_COLOR_THEMES.find((t) => t.id === colorId) || VEHICLE_COLOR_THEMES[0];

export const resolveMarkerColor = (colorId, { moving = false, online = true, alarm = false }) => {
  if (!online) return 'neutral';
  const theme = getVehicleColorTheme(colorId);
  if (alarm) {
    return theme.parked === 'error' ? 'warning' : 'error';
  }
  return moving ? theme.driving : theme.parked;
};

export const mapIcons = {
  animal: animalSvg,
  bicycle: bicycleSvg,
  bus: busSvg,
  car: carSvg,
  electricCar: electricCarSvg,
  taxi: taxiSvg,
  navigation: navigationSvg,
  pin: defaultSvg,
  camper: camperSvg,
  default: defaultSvg,
  finish: finishBadgeSvg,
  motorcycle: motorcycleSvg,
  person: personSvg,
  scooter: scooterSvg,
  start: startBadgeSvg,
  truck: truckSvg,
  van: vanSvg,
};

export const mapIconKey = (category) => {
  if (!category) return 'car';
  switch (category) {
    case 'offroad':
    case 'pickup':
      return 'car';
    case 'trolleybus':
      return 'bus';
    case 'pin':
      return 'default';
    default:
      return mapIcons.hasOwnProperty(category) ? category : 'car';
  }
};

export const eventIcons = {
  alarm: warningSvg,
  commandResult: taskAltSvg,
  deviceFuelDrop: arrowCircleDownSvg,
  deviceFuelIncrease: arrowCircleUpSvg,
  deviceInactive: bedtimeSvg,
  deviceMoving: startSvg,
  deviceOffline: cloudOffSvg,
  deviceOnline: cloudDoneSvg,
  deviceOverspeed: speedSvg,
  deviceStopped: finishSvg,
  deviceUnknown: cloudAlertSvg,
  driverChanged: personSvg,
  geofenceCrossed: distanceSvg,
  geofenceEnter: distanceSvg,
  geofenceExit: distanceSvg,
  ignitionOff: powerOffSvg,
  ignitionOn: powerSvg,
  maintenance: buildSvg,
  media: imageSvg,
  proximityEnter: connectWithoutContactSvg,
  proximityExit: connectWithoutContactSvg,
  queuedCommandSent: taskAltSvg,
  textMessage: smsSvg,
  unaccompaniedMotion: connectWithoutContactSvg,
};

export const eventIconKey = (type) => (eventIcons.hasOwnProperty(type) ? type : 'alarm');

// Route badges: start is always emerald, finish is always crimson, whatever
// the `*-<color>` key the callers ask for.
const ROUTE_BADGES = {
  start: MARKER_PALETTE.success.fill,
  finish: MARKER_PALETTE.error.fill,
};

export const mapImages = {};

const ESSENTIAL_ICON_KEYS = ['car', 'default', 'start', 'finish'];
let backgroundPromise = null;
const loadedIconPromises = new Map();
const loadedEventPromises = new Map();
let essentialPromise = null;
let idleWarmScheduled = false;

const getBackgroundImage = () => {
  if (!backgroundPromise) {
    backgroundPromise = loadImage(backgroundSvg);
  }
  return backgroundPromise;
};

const getIconImage = (key) => {
  const url = mapIcons[key];
  if (!url) return Promise.resolve(null);
  if (!loadedIconPromises.has(key)) {
    loadedIconPromises.set(key, loadImage(url));
  }
  return loadedIconPromises.get(key);
};

const prepareIconFamily = async (key) => {
  const icon = await getIconImage(key);
  if (!icon) return;
  const badge = ROUTE_BADGES[key];
  if (!badge && !mapImages[`glyph-${key}`]) {
    mapImages[`glyph-${key}`] = prepareGlyphOverlay(icon, '#FFFFFF');
  }
  Object.entries(MARKER_PALETTE).forEach(([color, palette]) => {
    const id = `${key}-${color}`;
    if (!mapImages[id]) {
      mapImages[id] = badge
        ? prepareRouteBadgeIcon(icon, badge, key)
        : prepareMedallionIcon(icon, palette.fill, palette.ring, palette.glyph);
    }
  });
};

const prepareEventIcon = async (key) => {
  if (mapImages[key]) return mapImages[key];
  const url = eventIcons[key];
  if (!url) return null;
  if (!loadedEventPromises.has(key)) {
    loadedEventPromises.set(
      key,
      Promise.all([getBackgroundImage(), loadImage(url)]).then(([bg, icon]) => {
        if (!mapImages[key]) {
          mapImages[key] = prepareIcon(bg, icon, MARKER_PALETTE.neutral.fill);
        }
        return mapImages[key];
      }),
    );
  }
  return loadedEventPromises.get(key);
};

export const ensureMapImage = async (id) => {
  if (!id) return null;
  if (mapImages[id]) return mapImages[id];
  if (Object.prototype.hasOwnProperty.call(eventIcons, id)) {
    return prepareEventIcon(id);
  }
  if (id.startsWith('glyph-')) {
    const key = id.slice(6);
    if (Object.prototype.hasOwnProperty.call(mapIcons, key)) {
      await prepareIconFamily(key);
      return mapImages[id] || null;
    }
  }
  const dashIdx = id.lastIndexOf('-');
  if (dashIdx > 0) {
    const key = id.slice(0, dashIdx);
    const color = id.slice(dashIdx + 1);
    if (
      Object.prototype.hasOwnProperty.call(mapIcons, key) &&
      Object.prototype.hasOwnProperty.call(MARKER_PALETTE, color)
    ) {
      await prepareIconFamily(key);
      return mapImages[id] || null;
    }
  }
  return null;
};

const scheduleIdleWarmup = () => {
  if (idleWarmScheduled || typeof window === 'undefined') return;
  idleWarmScheduled = true;
  const remainingIcons = Object.keys(mapIcons).filter((k) => !ESSENTIAL_ICON_KEYS.includes(k));
  const remainingEvents = Object.keys(eventIcons);
  const queue = [
    ...remainingIcons.map((k) => () => prepareIconFamily(k)),
    ...remainingEvents.map((k) => () => prepareEventIcon(k)),
  ];

  const runSlice = (deadline) => {
    const batch = [];
    while (queue.length > 0 && batch.length < 3) {
      if (
        deadline &&
        typeof deadline.timeRemaining === 'function' &&
        deadline.timeRemaining() < 4
      ) {
        break;
      }
      batch.push(queue.shift()());
    }
    Promise.all(batch)
      .catch(() => {})
      .finally(() => {
        if (queue.length > 0) {
          if (typeof window.requestIdleCallback === 'function') {
            window.requestIdleCallback(runSlice, { timeout: 3000 });
          } else {
            window.setTimeout(() => runSlice(null), 120);
          }
        }
      });
  };

  if (typeof window.requestIdleCallback === 'function') {
    window.requestIdleCallback(runSlice, { timeout: 4000 });
  } else {
    window.setTimeout(() => runSlice(null), 1500);
  }
};

export default () => {
  if (essentialPromise) return essentialPromise;
  essentialPromise = (async () => {
    const background = await getBackgroundImage();
    mapImages.background = await prepareIcon(background);
    mapImages.direction = prepareDirectionPointer();
    Object.entries(MARKER_PALETTE).forEach(([color, palette]) => {
      mapImages[`direction-${color}`] = prepareDirectionPointer(palette.fill, palette.ring);
    });
    mapImages['route-chevron'] = prepareRouteChevron();
    mapImages['user-heading-cone-dark'] = prepareHeadingCone('#60A5FA');
    mapImages['user-heading-cone-light'] = prepareHeadingCone('#2563EB');
    mapImages['empty-glyph'] = prepareEmptyGlyph();

    await Promise.all([
      ...VEHICLE_PRESETS.filter((preset) => preset.topDarkSrc || preset.topSrc).map((preset) =>
        loadImage(preset.topDarkSrc || preset.topSrc)
          .then((img) => {
            mapImages[`vehicle-top-${preset.id}-idle`] = prepareTopDownVehicleMarker(img, {
              state: 'idle',
            });
            mapImages[`vehicle-top-${preset.id}-active`] = prepareTopDownVehicleMarker(img, {
              state: 'active',
            });
          })
          .catch(() => {}),
      ),
      ...ESSENTIAL_ICON_KEYS.map((key) => prepareIconFamily(key)),
    ]);

    scheduleIdleWarmup();
  })();
  return essentialPromise;
};
