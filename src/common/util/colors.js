// Cohesive 3-stop telemetry gradient (slow -> fast):
// Ocean Blue #0284C7 -> Sky Cyan #38BDF8 -> Vibrant Emerald #10B981
export const speedGradient = [
  [2, 132, 199],
  [56, 189, 248],
  [16, 185, 129],
];

export const interpolateSpeed = (value) => {
  const t = Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : 0.5;
  const scaled = t * (speedGradient.length - 1);
  const index = Math.min(Math.floor(scaled), speedGradient.length - 2);
  const fraction = scaled - index;
  const from = speedGradient[index];
  const to = speedGradient[index + 1];
  return from.map((channel, i) => Math.round(channel + (to[i] - channel) * fraction));
};

const getSpeedColor = (speed, minSpeed, maxSpeed) => {
  const span = maxSpeed - minSpeed;
  const t = span > 0 ? Math.min(1, Math.max(0, (speed - minSpeed) / span)) : 0.5;

  const [r, g, b] = interpolateSpeed(t);

  return `rgb(${r}, ${g}, ${b})`;
};

export default getSpeedColor;
