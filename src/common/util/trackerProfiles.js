/**
 * Protocol & hardware capability registry.
 *
 * Auto-detects tracker family from Traccar's `position.protocol` (with optional
 * `device.attributes.trackerProtocol` / `device.attributes.trackerModel` /
 * `device.model` overrides) so ST-906L (`h02`) and MiCODUS (`jt808`) devices
 * seamlessly render only their supported controls and alerts.
 */

const MICODUS_PROTOCOLS = new Set(['jt808', 'huabao', 'gt06']);
const MICODUS_MODEL_RE = /mv710|mv810|m710|m810|micodus|jt808|huabao/i;
const MV810_MODEL_RE = /mv810|m810/i;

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
  if ((proto === 'jt808' || proto === 'huabao') && typeof attrs.status === 'number') {
    return (attrs.status & 65536) !== 0;
  }
  return null;
};

export const getArmedState = (position) => {
  const attrs = position?.attributes;
  if (!attrs) return null;
  if (typeof attrs.armed === 'boolean') return attrs.armed;
  const proto = String(position?.protocol || '').toLowerCase();
  if ((proto === 'jt808' || proto === 'huabao') && typeof attrs.status === 'number') {
    return (attrs.status & 64) !== 0;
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
      type: 'outputControl',
      attributes: { index: cut ? 1 : 0 },
    };
  }
  return {
    type: cut ? 'engineStop' : 'engineResume',
  };
};
