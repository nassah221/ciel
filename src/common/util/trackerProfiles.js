/**
 * Protocol & hardware capability registry.
 *
 * Auto-detects tracker family from Traccar's `position.protocol` (with optional
 * `device.attributes.trackerProtocol` / `device.attributes.trackerModel` /
 * `device.model` overrides) so ST-906L (`h02`) and MiCODUS (`jt808`) devices
 * seamlessly render only their supported controls and alerts.
 */

import { TRACKERS_SPEC } from '../generated/domainSpecs.js';

const MICODUS_PROTOCOLS = new Set(TRACKERS_SPEC.micodusProtocols);
const MICODUS_MODEL_RE = new RegExp(TRACKERS_SPEC.micodusModelTokens.join('|'), 'i');
const MV810_MODEL_RE = new RegExp(TRACKERS_SPEC.mv810ModelTokens.join('|'), 'i');
const { jt808DoorMask, jt808ArmedMask } = TRACKERS_SPEC.bitmasks;
const { micodus: MICODUS_FUEL_CMD, h02: H02_FUEL_CMD } = TRACKERS_SPEC.fuelCommands;

export const resolveTrackerProfile = (device, position) => {
  const attrs = device?.attributes || {};
  const explicitProto = String(attrs.trackerProtocol || '')
    .trim()
    .toLowerCase();
  const posProto = String(position?.protocol || '')
    .trim()
    .toLowerCase();
  const rawProto = explicitProto || posProto;
  const protocol = rawProto === 'huabao' ? 'jt808' : rawProto;
  const modelHint = [attrs.trackerModel, device?.model].filter(Boolean).join(' ');

  if (MICODUS_PROTOCOLS.has(protocol) || MICODUS_MODEL_RE.test(modelHint)) {
    const isMv810 = MV810_MODEL_RE.test(modelHint);
    return {
      id: isMv810 ? 'mv810g' : 'mv710g',
      family: 'micodus',
      protocol: protocol || 'jt808',
      commandAdapter: 'micodus',
      supportsRconf: false,
      supportsDoor: true,
      supportsArmed: true,
      supportsMovement: true,
      supportsSos: isMv810,
    };
  }

  return {
    id: 'st906l',
    family: 'h02',
    protocol: protocol || 'h02',
    commandAdapter: 'h02',
    supportsRconf: true,
    supportsDoor: false,
    supportsArmed: false,
    supportsMovement: false,
    supportsSos: false,
  };
};

export const getDoorOpen = (position) => {
  const attrs = position?.attributes;
  if (!attrs) return null;
  if (typeof attrs.door === 'boolean') return attrs.door;
  const proto = String(position?.protocol || '').toLowerCase();
  if (MICODUS_PROTOCOLS.has(proto) && typeof attrs.status === 'number') {
    return (attrs.status & jt808DoorMask) !== 0;
  }
  return null;
};

export const getArmedState = (position) => {
  const attrs = position?.attributes;
  if (!attrs) return null;
  if (typeof attrs.armed === 'boolean') return attrs.armed;
  const proto = String(position?.protocol || '').toLowerCase();
  if (MICODUS_PROTOCOLS.has(proto) && typeof attrs.status === 'number') {
    return (attrs.status & jt808ArmedMask) !== 0;
  }
  return null;
};

/**
 * Build the Traccar `/api/commands/send` payload (minus `deviceId`) for fuel cut/restore.
 *
 * MiCODUS JT808 devices (e.g. MV710G_ED_V3) ignore Traccar's default `engineStop` (`0x8105` `0xf0`)
 * and instead execute `0x8500` Vehicle Control (`outputControl` with `index: 1` cut / `0` restore).
 */
export const buildFuelCommand = (device, position, cut) => {
  const profile = resolveTrackerProfile(device, position);
  if (profile.family === 'micodus') {
    return {
      type: MICODUS_FUEL_CMD.type,
      attributes: {
        index: cut ? MICODUS_FUEL_CMD.cutIndex : MICODUS_FUEL_CMD.resumeIndex,
      },
    };
  }
  return {
    type: cut ? H02_FUEL_CMD.cutType : H02_FUEL_CMD.resumeType,
  };
};
