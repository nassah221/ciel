import dayjs from 'dayjs';

export const BASE_INTERVAL_MS = 500;
export const SEEK_SECONDS = 5;
export const SPEED_CYCLE = [1, 2, 4, 8];
export const PARKED_MIN_MS = 5 * 60 * 1000; // 5 minutes threshold for Parked chapters

export const COMPASS_DIRS = [
  { code: 'N', word: 'North', arrow: '↑' },
  { code: 'NE', word: 'North-East', arrow: '↗' },
  { code: 'E', word: 'East', arrow: '→' },
  { code: 'SE', word: 'South-East', arrow: '↘' },
  { code: 'S', word: 'South', arrow: '↓' },
  { code: 'SW', word: 'South-West', arrow: '↙' },
  { code: 'W', word: 'West', arrow: '←' },
  { code: 'NW', word: 'North-West', arrow: '↖' },
];

export const getCompassCardinal = (deg) => {
  if (deg == null || Number.isNaN(Number(deg))) return COMPASS_DIRS[0];
  const idx = Math.round((((Number(deg) % 360) + 360) % 360) / 45) % 8;
  return COMPASS_DIRS[idx];
};

export const isPositionAtRest = (pos) => {
  if (!pos) return false;
  // While ACC (ignition) is ON, the vehicle is in an active driving trip even if stopped in traffic
  if (pos.attributes?.ignition === true) return false;
  const speedKmh = (pos.speed || 0) * 1.852;
  return pos.attributes?.ignition === false || speedKmh < 1.5;
};

export const formatDurationShort = (ms) => {
  const totalMin = Math.max(1, Math.round(ms / 60000));
  if (totalMin < 60) return `${totalMin}m`;
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  return m > 0 ? `${h}h ${m}m` : `${h}h`;
};

export const formatReplayDateLabel = (isoFrom) => {
  const d = isoFrom ? dayjs(isoFrom) : dayjs();
  if (!d.isValid()) return 'Today';
  const today = dayjs().startOf('day');
  const target = d.startOf('day');
  const diffDays = today.diff(target, 'day');
  if (diffDays === 0) return `Today · ${d.format('MMM D')}`;
  if (diffDays === 1) return `Yesterday · ${d.format('MMM D')}`;
  return d.format('ddd, MMM D');
};

export const buildReplayChapters = (positions) => {
  if (!Array.isArray(positions) || positions.length < 2) {
    return { chapters: [], parkedChapters: [] };
  }

  const parkedChapters = [];
  let i = 0;
  while (i < positions.length) {
    if (!isPositionAtRest(positions[i])) {
      i += 1;
      continue;
    }
    const startIdx = i;
    while (i + 1 < positions.length && isPositionAtRest(positions[i + 1])) {
      i += 1;
    }
    const endIdx = i;
    const startMs = new Date(positions[startIdx].fixTime).getTime();
    const endMs = new Date(positions[endIdx].fixTime).getTime();
    const durationMs = endMs - startMs;

    if (durationMs >= PARKED_MIN_MS && endIdx > startIdx) {
      parkedChapters.push({
        type: 'parked',
        startIdx,
        endIdx,
        resumeIdx: Math.min(endIdx + 1, positions.length - 1),
        startTime: positions[startIdx].fixTime,
        endTime: positions[endIdx].fixTime,
        durationMs,
      });
    }
    i += 1;
  }

  const chapters = [];
  let cursor = 0;
  parkedChapters.forEach((park) => {
    if (park.startIdx > cursor) {
      const driveStart = cursor;
      const driveEnd = park.startIdx - 1;
      const durationMs =
        new Date(positions[driveEnd].fixTime).getTime() -
        new Date(positions[driveStart].fixTime).getTime();
      chapters.push({
        type: 'drive',
        startIdx: driveStart,
        endIdx: driveEnd,
        startTime: positions[driveStart].fixTime,
        endTime: positions[driveEnd].fixTime,
        durationMs: Math.max(0, durationMs),
      });
    }
    chapters.push(park);
    cursor = park.endIdx + 1;
  });

  if (cursor < positions.length) {
    const driveStart = cursor;
    const driveEnd = positions.length - 1;
    const durationMs =
      new Date(positions[driveEnd].fixTime).getTime() -
      new Date(positions[driveStart].fixTime).getTime();
    chapters.push({
      type: 'drive',
      startIdx: driveStart,
      endIdx: driveEnd,
      startTime: positions[driveStart].fixTime,
      endTime: positions[driveEnd].fixTime,
      durationMs: Math.max(0, durationMs),
    });
  }

  return { chapters, parkedChapters };
};
