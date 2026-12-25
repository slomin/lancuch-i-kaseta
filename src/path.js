// Path of the whole chain loop outside the solved cog region: tight strand, chainring,
// lower strand, tension pulley, guide pulley. Directed circles: o = +1 clockwise, -1 counter clockwise.

const TAU = Math.PI * 2;
const mod = (a, m) => ((a % m) + m) % m;

/** Common tangent travelled from circle a to circle b. */
export function tangent(a, b) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const k = b.r * b.o - a.r * a.o;
  const L = Math.sqrt(Math.max(1e-6, dx * dx + dy * dy - k * k));
  const ang = Math.atan2(dy, dx) + Math.atan2(k, L);
  const ux = Math.cos(ang);
  const uy = Math.sin(ang);
  return { x: a.x - a.r * a.o * uy, y: a.y + a.r * a.o * ux, ux, uy, len: L, ang };
}

/** Segments through a list of directed circles (points have r = 0). */
export function buildPath(circles) {
  const seg = [];
  let prev = null;
  for (let i = 0; i < circles.length - 1; i++) {
    const t = tangent(circles[i], circles[i + 1]);
    const c = circles[i];
    if (prev && c.r > 0) {
      const turn = c.o > 0 ? mod(prev.ang - t.ang, TAU) : mod(t.ang - prev.ang, TAU);
      // length counted in chords of one pitch, the way a chain lies on a sprocket
      const perRad = c.chord ?? c.r;
      seg.push({ arc: true, c, ang: prev.ang, len: turn * perRad, perRad, id: i });
    }
    seg.push({ ...t, id: i });
    prev = t;
  }
  let len = 0;
  for (const s of seg) len += s.len;
  return { seg, len };
}

/** Position at distance s; out = [x, y, segment id, fraction, is arc]. */
export function pointAt(path, s, out) {
  let i = 0;
  while (i < path.seg.length - 1 && s > path.seg[i].len) s -= path.seg[i++].len;
  const g = path.seg[i];
  if (g.arc) {
    const a = g.ang - (g.c.o * s) / g.perRad;
    out[0] = g.c.x - g.c.r * g.c.o * Math.sin(a);
    out[1] = g.c.y + g.c.r * g.c.o * Math.cos(a);
  } else {
    out[0] = g.x + g.ux * s;
    out[1] = g.y + g.uy * s;
  }
  out[2] = g.id;
  out[3] = g.len ? s / g.len : 0;
  out[4] = g.arc ? 1 : 0;
  return out;
}
