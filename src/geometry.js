import * as THREE from 'three';
import { P, D1, pitchRadius } from './physics.js';

/** ISO 606 gap outline (middle of the tolerance envelope), used for chainring and pulleys. */
export function isoGap(z, tip = 0.5, ds = 0.45) {
  const rp = pitchRadius(z);
  const ri = 0.505 * D1 + 0.5 * 0.069 * Math.cbrt(D1);
  const a = ((130 - 90 / z) * Math.PI) / 360;
  const re = 0.5 * (0.12 * D1 * (z + 2) + 0.008 * D1 * (z * z + 180));
  const lo = 2 * rp + P * (1 - 1.6 / z) - D1;
  const hi = 2 * rp + 1.25 * P - D1;
  const ra = 0.5 * (lo + tip * (hi - lo));
  const cy = rp - D1 / 2 + ri;
  const right = [];
  for (let i = 0; i <= 9; i++) right.push([ri * Math.sin((a * i) / 9), cy - ri * Math.cos((a * i) / 9)]);
  const [tx, ty] = right[9];
  const nx = Math.sin(a);
  const ny = -Math.cos(a);
  const half = Math.PI / z;
  for (let i = 1; i < 99; i++) {
    const b = (i * ds) / re;
    const c = Math.cos(b);
    const s = Math.sin(b);
    const x = tx + re * nx - re * (nx * c + ny * s);
    const y = ty + re * ny - re * (ny * c - nx * s);
    if (Math.hypot(x, y) >= ra || Math.atan2(x, y) >= half) break;
    right.push([x, y]);
  }
  const e = right[right.length - 1];
  const a0 = Math.atan2(e[0], e[1]);
  const r0 = Math.hypot(e[0], e[1]);
  for (let i = 1; i <= 3; i++) {
    const t = a0 + ((half - a0) * i) / 3;
    right.push([r0 * Math.sin(t), r0 * Math.cos(t)]);
  }
  const left = right.slice(1).reverse().map(([x, y]) => [-x, y]);
  const all = [...left, ...right];
  return { x: Float64Array.from(all, (p) => p[0]), y: Float64Array.from(all, (p) => p[1]), n: all.length };
}

/**
 * One gap of a toothed ring, to be instanced z times. The outline can be moved
 * inwards by a wear depth at any time with update(); wear also tints the steel.
 */
export class SectorGeometry extends THREE.BufferGeometry {
  constructor({ x, y, n, z, inner, thickness, bevel = 0.18, tint = null }) {
    super();
    Object.assign(this, { ox: x, oy: y, count: n, inner, thickness, bevel, tint });
    // back face, back bevel, wall, front bevel, front face; rows are doubled where
    // the normal changes, and the faces have an extra row close to the rim for the tint
    this.rows = 10;
    const v = n * this.rows;
    this.setAttribute('position', new THREE.BufferAttribute(new Float32Array(v * 3), 3));
    this.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(v * 3), 3));
    if (tint) this.setAttribute('color', new THREE.BufferAttribute(new Float32Array(v * 3), 3));
    const idx = [];
    const strip = (a, b) => {
      for (let i = 0; i < n - 1; i++) {
        const p = a * n + i;
        const q = b * n + i;
        idx.push(p, p + 1, q, q, p + 1, q + 1);
      }
    };
    strip(8, 0); // back face
    strip(1, 8);
    strip(3, 2); // back bevel
    strip(4, 3); // wall
    strip(5, 4); // front bevel
    strip(9, 6); // front face
    strip(7, 9);
    this.setIndex(idx);
    this.zTeeth = z;
    this.update(null);
  }

  update(depth, nx, ny) {
    const { ox, oy, count: n, inner, thickness, bevel, tint } = this;
    const pos = this.attributes.position.array;
    const nor = this.attributes.normal.array;
    const col = tint && this.attributes.color.array;
    const X = new Float32Array(n);
    const Y = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      X[i] = ox[i] + (depth ? nx[i] * depth[i] : 0);
      Y[i] = oy[i] + (depth ? ny[i] * depth[i] : 0);
    }
    const h = thickness / 2;
    const c = [0, 0, 0];
    for (let i = 0; i < n; i++) {
      const a = Math.max(0, i - 1);
      const b = Math.min(n - 1, i + 1);
      const l = Math.hypot(X[b] - X[a], Y[b] - Y[a]) || 1;
      const ux = -(Y[b] - Y[a]) / l; // away from the metal
      const uy = (X[b] - X[a]) / l;
      const th = Math.atan2(X[i], Y[i]);
      const ix = inner * Math.sin(th);
      const iy = inner * Math.cos(th);
      const ex = X[i] - ux * bevel;
      const ey = Y[i] - uy * bevel;
      const put = (r, x, y, zz, px, py, pz) => {
        const k = (r * n + i) * 3;
        pos[k] = x; pos[k + 1] = y; pos[k + 2] = zz;
        nor[k] = px; nor[k + 1] = py; nor[k + 2] = pz;
      };
      put(0, ix, iy, -h, 0, 0, -1);
      put(1, ex, ey, -h, 0, 0, -1);
      put(2, ex, ey, -h, ux * 0.5, uy * 0.5, -0.86);
      put(3, X[i], Y[i], -h + bevel, ux, uy, 0);
      put(4, X[i], Y[i], h - bevel, ux, uy, 0);
      put(5, ex, ey, h, ux * 0.5, uy * 0.5, 0.86);
      put(6, ex, ey, h, 0, 0, 1);
      put(7, ix, iy, h, 0, 0, 1);
      const kx = ex - ux * 0.35;
      const ky = ey - uy * 0.35;
      put(8, kx, ky, -h, 0, 0, -1);
      put(9, kx, ky, h, 0, 0, 1);
      if (col) {
        for (let r = 0; r < 10; r++) {
          const k = (r * n + i) * 3;
          tint(r === 0 || r > 6 || !depth ? 0 : depth[i], c);
          col[k] = c[0]; col[k + 1] = c[1]; col[k + 2] = c[2];
        }
      }
    }
    this.attributes.position.needsUpdate = true;
    this.attributes.normal.needsUpdate = true;
    if (col) this.attributes.color.needsUpdate = true;
    if (!this.boundingSphere) this.boundingSphere = new THREE.Sphere(new THREE.Vector3(), Math.max(...Y) + 20);
  }
}

/** Tube with arbitrary inner and outer outline r(theta), flat caps and small chamfers. */
export class TubeGeometry2 extends THREE.BufferGeometry {
  constructor(z0, z1, seg = 48, cham = 0.12) {
    super();
    Object.assign(this, { z0, z1, seg, cham });
    const v = (seg + 1) * 10;
    this.setAttribute('position', new THREE.BufferAttribute(new Float32Array(v * 3), 3));
    this.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(v * 3), 3));
    const idx = [];
    const w = seg + 1;
    const strip = (a, b) => {
      for (let i = 0; i < seg; i++) {
        const p = a * w + i;
        const q = b * w + i;
        idx.push(p, p + 1, q, q, p + 1, q + 1);
      }
    };
    strip(0, 1); strip(2, 3); strip(4, 5); strip(6, 7); strip(8, 9);
    this.setIndex(idx);
    this.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 10);
  }

  shape(outer, inner) {
    const { z0, z1, seg, cham } = this;
    const pos = this.attributes.position.array;
    const nor = this.attributes.normal.array;
    const w = seg + 1;
    for (let i = 0; i <= seg; i++) {
      const t = (i / seg) * Math.PI * 2;
      const c = Math.cos(t);
      const s = Math.sin(t);
      const ro = outer(t);
      const ri = inner ? inner(t) : 0;
      const put = (r, rad, z, nr, nz) => {
        const k = (r * w + i) * 3;
        pos[k] = rad * c; pos[k + 1] = rad * s; pos[k + 2] = z;
        nor[k] = nr * c; nor[k + 1] = nr * s; nor[k + 2] = nz;
      };
      put(0, ro, z0, 1, 0);
      put(1, ro, z1 - cham, 1, 0);
      put(2, ro, z1 - cham, 0.7, 0.7);
      put(3, ro - cham, z1, 0.7, 0.7);
      put(4, ro - cham, z1, 0, 1);
      put(5, ri, z1, 0, 1);
      put(6, ri, z1, -1, 0);
      put(7, ri, z0, -1, 0);
      put(8, ri, z0, 0, -1);
      put(9, ro, z0, 0, -1);
    }
    this.attributes.position.needsUpdate = true;
    this.attributes.normal.needsUpdate = true;
    return this;
  }
}

/** Flat ribbon along an arc or polyline, a line with real width in mm. */
export function ribbon(points, width, z = 0) {
  const n = points.length;
  const pos = new Float32Array(n * 6);
  for (let i = 0; i < n; i++) {
    const a = points[Math.max(0, i - 1)];
    const b = points[Math.min(n - 1, i + 1)];
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    const nx = (-(b[1] - a[1]) / l) * width * 0.5;
    const ny = ((b[0] - a[0]) / l) * width * 0.5;
    pos.set([points[i][0] + nx, points[i][1] + ny, z, points[i][0] - nx, points[i][1] - ny, z], i * 6);
  }
  const idx = [];
  for (let i = 0; i < n - 1; i++) idx.push(2 * i, 2 * i + 1, 2 * i + 2, 2 * i + 2, 2 * i + 1, 2 * i + 3);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setIndex(idx);
  return g;
}
