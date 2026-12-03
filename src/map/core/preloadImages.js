import {
  loadImage,
  prepareIcon,
  prepareMedallionIcon,
  prepareRouteBadgeIcon,
  prepareDirectionPointer,
  prepareGlyphOverlay,
  prepareHeadingCone,
  prepareRouteChevron,
} from './mapUtil';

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
  info: { fill: '#1E54A8', ring: '#E8F3FF', glyph: '#FFFFFF', label: 'Ciel Azure' },
  cobalt: { fill: '#2563EB', ring: '#E8F3FF', glyph: '#FFFFFF', label: 'Stratosphere' },
  success: { fill: '#0F8A5F', ring: '#E8F3FF', glyph: '#FFFFFF', label: 'Nordic Jade' },
  warning: { fill: '#B87414', ring: '#E8F3FF', glyph: '#FFFFFF', label: 'Champagne Gold' },
  error: { fill: '#C81E45', ring: '#E8F3FF', glyph: '#FFFFFF', label: 'Coral Crimson' },
  orange: { fill: '#D95D1E', ring: '#E8F3FF', glyph: '#FFFFFF', label: 'Tangerine' },
  violet: { fill: '#6D4AFF', ring: '#E8F3FF', glyph: '#FFFFFF', label: 'Royal Violet' },
  teal: { fill: '#0E8A7E', ring: '#E8F3FF', glyph: '#FFFFFF', label: 'Seafoam Teal' },
  neutral: { fill: '#475569', ring: '#E8F3FF', glyph: '#FFFFFF', label: 'Slate' },
};

/**
 * OKLCH perceptually paired Parked → Driving color themes (ΔH 130°–175°).
 * Every custom color keeps unmistakable at-a-glance Parked vs. Driving state
 * without stealing Crimson alarm semantics for normal driving.
 */
export const VEHICLE_COLOR_THEMES = [
  { id: 'auto', label: 'Auto', parked: 'info', driving: 'success' },
  { id: 'info', label: 'Ocean', parked: 'info', driving: 'warning' },
  { id: 'cobalt', label: 'Cobalt', parked: 'cobalt', driving: 'orange' },
  { id: 'success', label: 'Emerald', parked: 'success', driving: 'violet' },
  { id: 'warning', label: 'Amber', parked: 'warning', driving: 'cobalt' },
  { id: 'error', label: 'Crimson', parked: 'error', driving: 'teal' },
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

export default async () => {
  const background = await loadImage(backgroundSvg);
  mapImages.background = await prepareIcon(background);
  mapImages.direction = prepareDirectionPointer();
  Object.entries(MARKER_PALETTE).forEach(([color, palette]) => {
    mapImages[`direction-${color}`] = prepareDirectionPointer(palette.fill, palette.ring);
  });
  mapImages['route-chevron'] = prepareRouteChevron();
  mapImages['user-heading-cone-dark'] = prepareHeadingCone('#60A5FA');
  mapImages['user-heading-cone-light'] = prepareHeadingCone('#2563EB');

  const icons = {};
  await Promise.all(
    Object.entries(mapIcons).map(async ([key, url]) => {
      icons[key] = await loadImage(url);
    }),
  );

  Object.entries(icons).forEach(([key, icon]) => {
    const badge = ROUTE_BADGES[key];
    if (!badge) {
      mapImages[`glyph-${key}`] = prepareGlyphOverlay(icon, '#FFFFFF');
    }
    Object.entries(MARKER_PALETTE).forEach(([color, palette]) => {
      mapImages[`${key}-${color}`] = badge
        ? prepareRouteBadgeIcon(icon, badge, key)
        : prepareMedallionIcon(icon, palette.fill, palette.ring, palette.glyph);
    });
  });

  await Promise.all(
    Object.keys(eventIcons).map((key) =>
      loadImage(eventIcons[key]).then((icon) => {
        mapImages[key] = prepareIcon(background, icon, MARKER_PALETTE.neutral.fill);
      }),
    ),
  );
};
