// Live port of sim/model.py: quasi static equilibrium of a chain on a driven cog.
// World frame: x forward (towards the chainring), y up, cog axis at the origin,
// cog turns clockwise. Units: mm, N. tests/physics.test.js compares it with Python.

export const P = 12.7; // pitch
export const D1 = 7.75; // roller diameter
export const R = D1 / 2;
const K_LINK = 5e4; // N/mm, one link
const K_W = 3e5; // N/mm per mm of arc, Winkler contact
const DS = 0.05; // spacing of the tooth outline used for contact

export const pitchRadius = (z, p = P) => p / (2 * Math.sin(Math.PI / z));

const unpack = (s) => {
  const b = Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
  return new Int16Array(b.buffer);
};

/** Tooth gap outlines of every cog with wear depth tables computed by sim/export.py. */
export function decodeWear(data) {
  return data.cogs.map((c) => {
    const o = unpack(c.outline);
    const rp = pitchRadius(c.z);
    const x = new Float64Array(c.n);
    const y = new Float64Array(c.n);
    for (let i = 0; i < c.n; i++) {
      x[i] = o[2 * i] / 1000;
      y[i] = o[2 * i + 1] / 1000 + rp;
    }
    const nx = new Float64Array(c.n);
    const ny = new Float64Array(c.n);
    for (let i = 0; i < c.n; i++) {
      const a = Math.max(0, i - 1);
      const b = Math.min(c.n - 1, i + 1);
      const tx = x[b] - x[a];
      const ty = y[b] - y[a];
      const l = Math.hypot(tx, ty);
      nx[i] = ty / l; // into the metal
      ny[i] = -tx / l;
    }
    const raw = unpack(c.depth);
    const depth = Float64Array.from(raw, (v) => v / 10000);
    const three = Float64Array.from(unpack(c.three), (v) => v / 10000);
    let tip = 0;
    for (let i = 0; i < c.n; i++) tip = Math.max(tip, Math.hypot(x[i], y[i]));
    return { z: c.z, n: c.n, x, y, nx, ny, depth, three, levels: data.levels, step: data.step, rp, tip };
  });
}

/** Wear depth along the outline after a chain has been run up to elongation e. */
export function depthAt(cog, e, out = new Float64Array(cog.n)) {
  const f = Math.min(Math.max(e / cog.step, 0), cog.levels - 1);
  const i = Math.min(Math.floor(f), cog.levels - 2);
  const t = f - i;
  for (let j = 0; j < cog.n; j++) {
    out[j] = cog.depth[i * cog.n + j] * (1 - t) + cog.depth[(i + 1) * cog.n + j] * t;
  }
  return out;
}

/** Contact outline (dense polyline + weights) of a cog with the given wear depth. */
export function outline(cog, depth) {
  const px = new Float64Array(cog.n);
  const py = new Float64Array(cog.n);
  for (let j = 0; j < cog.n; j++) {
    px[j] = cog.x[j] + cog.nx[j] * depth[j];
    py[j] = cog.y[j] + cog.ny[j] * depth[j];
  }
  const s = new Float64Array(cog.n);
  for (let j = 1; j < cog.n; j++) s[j] = s[j - 1] + Math.hypot(px[j] - px[j - 1], py[j] - py[j - 1]);
  const len = s[cog.n - 1];
  const m = Math.round(len / DS) + 1;
  const x = new Float64Array(m);
  const y = new Float64Array(m);
  let k = 0;
  for (let i = 0; i < m; i++) {
    const t = (len * i) / (m - 1);
    while (k < cog.n - 2 && s[k + 1] < t) k++;
    const u = (t - s[k]) / (s[k + 1] - s[k]);
    x[i] = px[k] + u * (px[k + 1] - px[k]);
    y[i] = py[k] + u * (py[k + 1] - py[k]);
  }
  return { x, y, m, w: len / (m - 1) };
}

const NMAX = 40;

export class ChainSim {
  constructor() {
    this.T0 = 500;
    this.Ts = 15;
    this.nTight = 3;
    this.nSlack = 2;
    const N = NMAX * 2;
    this.H = new Float64Array(N * 4); // banded, lower half: H[4*i + (i-j)]
    this.L = new Float64Array(N * 4);
    this.g = new Float64Array(N);
    this.s = new Float64Array(N);
    this.X = new Float64Array(N);
    this.Y = new Float64Array(N);
    this.F = new Float64Array(N); // tooth force on each roller
    this.C = new Float64Array(N); // contact point of each roller
    this.T = new Float64Array(NMAX); // link tension
    this.gap = new Int32Array(NMAX);
    this.head = 0; // running id of node 0, grows by one on every shift
  }

  setDirections(tight, slack) {
    this.tight = [Math.cos(tight), Math.sin(tight)];
    this.slack = [Math.cos(slack), Math.sin(slack)];
    this.wrap = Math.PI + slack - tight;
    this.topAngle = tight; // the tight strand leaves the cog this far from +y (ccw)
  }

  setCog(cog) {
    this.cog = cog;
    this.z = cog.z;
    this.rp = cog.rp;
    this.tau = (2 * Math.PI) / cog.z;
  }

  setOutline(o) {
    this.o = o;
    let r = 0;
    for (let i = 0; i < o.m; i++) r = Math.max(r, o.x[i] ** 2 + o.y[i] ** 2);
    this.rTip = Math.sqrt(r);
  }

  setElongation(e) {
    this.d = e * P; // radial play added by wear in one joint
  }

  isOuter(i) {
    return (this.head + i) % 2 === 0;
  }

  lmax(i) {
    return this.isOuter(i) ? P + 2 * this.d : P;
  }

  lmin(i) {
    return this.isOuter(i) ? P - 2 * this.d - 0.04 : P;
  }

  /** Lay the chain on the cog. */
  reset(psi = 0) {
    this.psi = psi;
    const { rp, tau, tight, slack } = this;
    // first gap at or behind the point where the tight strand leaves
    const k0 = Math.floor((-this.topAngle - psi) / tau + 0.5);
    const a0 = k0 * tau + psi;
    const ne = Math.round(this.wrap / tau) + 1;
    const X = this.X;
    let i = this.nTight;
    for (let k = 0; k < ne; k++, i++) {
      X[2 * i] = rp * Math.sin(a0 - k * tau);
      X[2 * i + 1] = rp * Math.cos(a0 - k * tau);
    }
    for (let j = 1; j <= this.nTight; j++) {
      const q = this.nTight - j;
      X[2 * q] = X[2 * this.nTight] + P * j * tight[0];
      X[2 * q + 1] = X[2 * this.nTight + 1] + P * j * tight[1];
    }
    const last = i - 1;
    for (let j = 1; j <= this.nSlack; j++, i++) {
      X[2 * i] = X[2 * last] + P * j * slack[0];
      X[2 * i + 1] = X[2 * last + 1] + P * j * slack[1];
    }
    this.n = i;
    const T = this.T0;
    for (let t = 20; t < T; t *= 1.6) {
      this.T0 = t;
      this.relax(400);
    }
    this.T0 = T;
    this.relax(400);
  }

  energy(X, grad) {
    const { n, g, H, z, psi, tau, o } = this;
    const N = 2 * n;
    let E = 0;
    if (grad) {
      g.fill(0, 0, N);
      H.fill(0, 0, N * 4);
    }
    for (let i = 0; i < n - 1; i++) {
      const a = 2 * i;
      const dx = X[a + 2] - X[a];
      const dy = X[a + 3] - X[a + 1];
      const L = Math.sqrt(dx * dx + dy * dy);
      let L0 = this.lmax(i);
      if (L <= L0) {
        L0 = this.lmin(i);
        if (L >= L0) continue;
      }
      const e = L - L0;
      E += 0.5 * K_LINK * e * e;
      if (!grad) continue;
      const ux = dx / L;
      const uy = dy / L;
      const f = K_LINK * e;
      g[a] -= f * ux;
      g[a + 1] -= f * uy;
      g[a + 2] += f * ux;
      g[a + 3] += f * uy;
      const geo = Math.max(0, K_LINK * (1 - L0 / L));
      const hxx = K_LINK * ux * ux + geo * (1 - ux * ux);
      const hyy = K_LINK * uy * uy + geo * (1 - uy * uy);
      const hxy = (K_LINK - geo) * ux * uy;
      H[4 * a] += hxx;
      H[4 * (a + 1)] += hyy;
      H[4 * (a + 1) + 1] += hxy;
      H[4 * (a + 2)] += hxx;
      H[4 * (a + 3)] += hyy;
      H[4 * (a + 3) + 1] += hxy;
      H[4 * (a + 2) + 2] -= hxx; // (a+2, a)
      H[4 * (a + 2) + 1] -= hxy; // (a+2, a+1)
      H[4 * (a + 3) + 3] -= hxy; // (a+3, a)
      H[4 * (a + 3) + 2] -= hyy; // (a+3, a+1)
    }
    const { x: ox, y: oy, m, w } = o;
    const kk = K_W * w;
    const R2 = R * R;
    for (let i = 0; i < n; i++) {
      const x = X[2 * i];
      const y = X[2 * i + 1];
      if (Math.sqrt(x * x + y * y) > this.rTip + R + 0.01) continue;
      const q = (Math.atan2(x, y) - psi) / tau;
      const k0 = Math.round(q);
      const off = q - k0;
      const kA = off < -0.12 ? k0 - 1 : k0;
      const kB = off > 0.12 ? k0 + 1 : k0;
      for (let k = kA; k <= kB; k++) {
        const an = k * tau + psi;
        const ca = Math.cos(an);
        const sa = Math.sin(an);
        const lx = ca * x - sa * y;
        const ly = sa * x + ca * y;
        let gx = 0;
        let gy = 0;
        let hxx = 0;
        let hyy = 0;
        let hxy = 0;
        for (let j = 0; j < m; j++) {
          const dx = lx - ox[j];
          if (dx > R || dx < -R) continue;
          const dy = ly - oy[j];
          const d2 = dx * dx + dy * dy;
          if (d2 >= R2) continue;
          const d = Math.sqrt(d2);
          const pen = R - d;
          E += 0.5 * kk * pen * pen;
          if (!grad) continue;
          const nx = dx / d;
          const ny = dy / d;
          gx -= kk * pen * nx;
          gy -= kk * pen * ny;
          const c = (0.5 * kk * pen) / d;
          hxx += kk * nx * nx - c * (1 - nx * nx);
          hyy += kk * ny * ny - c * (1 - ny * ny);
          hxy += (kk + c) * nx * ny;
        }
        if (grad && (gx !== 0 || gy !== 0)) {
          const a = 2 * i;
          g[a] += ca * gx + sa * gy;
          g[a + 1] += -sa * gx + ca * gy;
          const t00 = ca * hxx + sa * hxy;
          const t01 = ca * hxy + sa * hyy;
          const t10 = -sa * hxx + ca * hxy;
          const t11 = -sa * hxy + ca * hyy;
          H[4 * a] += t00 * ca + t01 * sa;
          H[4 * (a + 1)] += -t10 * sa + t11 * ca;
          H[4 * (a + 1) + 1] += t10 * ca + t11 * sa;
        }
      }
    }
    const e = N - 2;
    E -= this.T0 * (this.tight[0] * X[0] + this.tight[1] * X[1]);
    E -= this.Ts * (this.slack[0] * X[e] + this.slack[1] * X[e + 1]);
    if (grad) {
      g[0] -= this.T0 * this.tight[0];
      g[1] -= this.T0 * this.tight[1];
      g[e] -= this.Ts * this.slack[0];
      g[e + 1] -= this.Ts * this.slack[1];
    }
    return E;
  }

  /** Banded Cholesky (half bandwidth 3). Returns false when not positive definite. */
  factor(N, lam) {
    const { H, L } = this;
    for (let i = 0; i < N; i++) {
      for (let b = Math.min(3, i); b >= 0; b--) {
        const j = i - b;
        let v = H[4 * i + b] + (b === 0 ? lam : 0);
        for (let k = Math.max(0, i - 3); k < j; k++) v -= L[4 * i + i - k] * L[4 * j + j - k];
        if (b === 0) {
          if (v <= 1e-9) return false;
          L[4 * i] = Math.sqrt(v);
        } else L[4 * i + b] = v / L[4 * j];
      }
    }
    return true;
  }

  solveStep(N) {
    const { L, g, s } = this;
    for (let i = 0; i < N; i++) {
      let v = -g[i];
      for (let k = Math.max(0, i - 3); k < i; k++) v -= L[4 * i + i - k] * s[k];
      s[i] = v / L[4 * i];
    }
    for (let i = N - 1; i >= 0; i--) {
      let v = s[i];
      for (let k = i + 1; k <= Math.min(N - 1, i + 3); k++) v -= L[4 * k + k - i] * s[k];
      s[i] = v / L[4 * i];
    }
  }

  /** Damped Newton. itmax limits the work per frame; a snap then plays out over frames. */
  relax(itmax = 60, tol = 0.05) {
    const N = 2 * this.n;
    const { X, Y, g, s } = this;
    let lam = 1;
    let E = this.energy(X, true);
    let it = 0;
    for (; it < itmax; it++) {
      let res = 0;
      for (let i = 0; i < N; i++) res = Math.max(res, Math.abs(g[i]));
      this.res = res;
      if (res < tol) break;
      while (!this.factor(N, lam)) lam = Math.max(lam * 10, 1);
      this.solveStep(N);
      let big = 0;
      for (let i = 0; i < N; i++) big = Math.max(big, Math.abs(s[i]));
      const c = big > 0.25 ? 0.25 / big : 1;
      for (let i = 0; i < N; i++) Y[i] = X[i] + c * s[i];
      const En = this.energy(Y, false);
      if (En <= E + 1e-9 * Math.abs(E)) {
        for (let i = 0; i < N; i++) X[i] = Y[i];
        E = this.energy(X, true);
        lam = Math.max(lam * 0.25, 1e-3);
      } else {
        lam *= 6;
        if (lam > 1e12) break;
      }
    }
    this.iterations = it;
    return this.res;
  }

  /** Turn the cog clockwise by dpsi; the chain is carried along and then relaxed. */
  advance(dpsi, itmax) {
    const { X, n, rp } = this;
    this.psi += dpsi;
    const c = Math.cos(dpsi);
    const s = Math.sin(dpsi);
    const v = rp * dpsi;
    for (let i = 0; i < n; i++) {
      const x = X[2 * i];
      const y = X[2 * i + 1];
      if (Math.sqrt(x * x + y * y) < rp + 3) {
        X[2 * i] = c * x + s * y;
        X[2 * i + 1] = -s * x + c * y;
      } else if (i < n / 2) {
        X[2 * i] += v * this.tight[0];
        X[2 * i + 1] += v * this.tight[1];
      } else {
        X[2 * i] -= v * this.slack[0];
        X[2 * i + 1] -= v * this.slack[1];
      }
    }
    const res = this.relax(itmax);
    // keep a constant window of the chain: drop a leading roller, add a trailing one
    while (X[0] * this.tight[0] + X[1] * this.tight[1] > (this.nTight + 0.5) * P) this.shift();
    return res;
  }

  shift() {
    const { X, n } = this;
    for (let i = 0; i < 2 * (n - 1); i++) X[i] = X[i + 2];
    this.head++;
    const L = this.isOuter(n - 2) ? P + 2 * this.d : P;
    X[2 * n - 2] = X[2 * n - 4] + L * this.slack[0];
    X[2 * n - 1] = X[2 * n - 3] + L * this.slack[1];
  }

  /** Chain travel minus cog travel in mm. Constant while the chain is seated, one pitch more after every skip. */
  slip() {
    return this.head * P + this.X[0] * this.tight[0] + this.X[1] * this.tight[1] - this.psi * this.rp;
  }

  /** Tooth forces, contact points, link tensions of the current state. */
  readout() {
    const { X, n, z, psi, tau, o, F, C, T, gap } = this;
    let peak = 0;
    let climb = -9;
    for (let i = 0; i < n - 1; i++) {
      const L = Math.hypot(X[2 * i + 2] - X[2 * i], X[2 * i + 3] - X[2 * i + 1]);
      T[i] = L > this.lmax(i) ? K_LINK * (L - this.lmax(i)) : 0;
    }
    const kk = K_W * o.w;
    for (let i = 0; i < n; i++) {
      const x = X[2 * i];
      const y = X[2 * i + 1];
      const k0 = Math.round((Math.atan2(x, y) - psi) / tau);
      gap[i] = k0;
      let fx = 0;
      let fy = 0;
      let cx = 0;
      let cy = 0;
      let sum = 0;
      for (let k = k0 - 1; k <= k0 + 1; k++) {
        const an = k * tau + psi;
        const ca = Math.cos(an);
        const sa = Math.sin(an);
        const lx = ca * x - sa * y;
        const ly = sa * x + ca * y;
        for (let j = 0; j < o.m; j++) {
          const dx = lx - o.x[j];
          const dy = ly - o.y[j];
          const d2 = dx * dx + dy * dy;
          if (d2 >= R * R) continue;
          const d = Math.sqrt(d2);
          const f = kk * (R - d);
          const ax = (f * dx) / d;
          const ay = (f * dy) / d;
          fx += ca * ax + sa * ay;
          fy += -sa * ax + ca * ay;
          cx += f * (ca * o.x[j] + sa * o.y[j]);
          cy += f * (-sa * o.x[j] + ca * o.y[j]);
          sum += f;
        }
      }
      F[2 * i] = fx;
      F[2 * i + 1] = fy;
      C[2 * i] = sum ? cx / sum : 0;
      C[2 * i + 1] = sum ? cy / sum : 0;
      const N = Math.hypot(fx, fy);
      peak = Math.max(peak, N);
      if (N > 0.05 * this.T0) climb = Math.max(climb, Math.hypot(x, y) - this.rp);
    }
    this.peak = peak / this.T0;
    this.climb = climb;
    return this;
  }
}
