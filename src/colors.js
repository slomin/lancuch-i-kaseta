// Steel temper colours: the oxide tints of heated steel, light straw to blue.
// Used as the scale for wear depth, 0 to 0.35 mm.
export const DEPTH_MAX = 0.35;
const stops = [
  [0, [0.86, 0.71, 0.37]],
  [0.33, [0.7, 0.4, 0.16]],
  [0.66, [0.45, 0.18, 0.36]],
  [1, [0.12, 0.23, 0.5]],
];
const srgb = (v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);

export function temper(depth) {
  const t = Math.min(1, Math.max(0, depth / DEPTH_MAX));
  let i = 0;
  while (i < stops.length - 2 && t > stops[i + 1][0]) i++;
  const [a, ca] = stops[i];
  const [b, cb] = stops[i + 1];
  const u = (t - a) / (b - a);
  return ca.map((v, k) => v + (cb[k] - v) * u);
}

export const css = (c) => `rgb(${c.map((v) => Math.round(v * 255)).join(' ')})`;

const STEEL = [0.62, 0.635, 0.62];
/** Linear vertex colour for a point of a tooth, steel where nothing is worn. */
export function tintSteel(depth, out) {
  const k = Math.min(1, depth / 0.02);
  if (k <= 0) {
    out[0] = STEEL[0]; out[1] = STEEL[1]; out[2] = STEEL[2];
    return out;
  }
  const c = temper(depth);
  for (let i = 0; i < 3; i++) out[i] = STEEL[i] * (1 - k) + srgb(c[i]) * k;
  return out;
}
