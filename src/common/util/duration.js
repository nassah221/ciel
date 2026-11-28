export const snackBarDurationShortMs = 1500;
export const snackBarDurationLongMs = 2750;

export const formatDurationMs = (ms) => {
  if (!ms || ms <= 0) return '0m';
  const totalMin = Math.max(1, Math.round(ms / 60000));
  if (totalMin < 60) return `${totalMin}m`;
  const hr = Math.floor(totalMin / 60);
  const remMin = totalMin % 60;
  if (hr < 24) return remMin > 0 ? `${hr}h ${remMin}m` : `${hr}h`;
  const days = Math.floor(hr / 24);
  const remHr = hr % 24;
  return remHr > 0 ? `${days}d ${remHr}h` : `${days}d`;
};
