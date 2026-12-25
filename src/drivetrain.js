import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import partsUrl from './assets/parts.glb?inline';
import { tintSteel } from './colors.js';
import { isoGap, ribbon, SectorGeometry, TubeGeometry2 } from './geometry.js';
import { buildPath, pointAt, tangent } from './path.js';
import { ChainSim, depthAt, outline, P, pitchRadius, R } from './physics.js';

// --- the bike: Shimano CS-HG41-8 11-32, 42T ring, 13T/15T pulleys ---------------------
export const COGS = [11, 13, 15, 18, 21, 24, 28, 32];
const COG_PITCH = 4.8; // axial spacing, 8 speed
const COG_T = 1.8; // cog thickness
const RING_Z = 42;
const RING = { x: 424, y: -70, z: 0 }; // 430 mm chainstay, 70 mm bottom bracket drop
const GUIDE_Z = 13;
const TENSION_Z = 15;
const CAGE = 78;
const LINKS = 110;
const SLACK = (165 * Math.PI) / 180; // travel direction of the slack strand
const FREE = 42; // length of that strand
const CUT = COG_T / 2; // section plane, flush with the cog face
const PIN_R = 1.8;
const BORE_R = 1.815;
const COLLAR_R = 2.5;

const TAU = Math.PI * 2;
const mod = (a, m) => ((a % m) + m) % m;
export const cogZ = (i) => (3.5 - i) * COG_PITCH;

const M = new THREE.Matrix4();
const Q = new THREE.Quaternion();
const V = new THREE.Vector3();
const S = new THREE.Vector3(1, 1, 1);
const ZAX = new THREE.Vector3(0, 0, 1);
const setInst = (mesh, i, x, y, z, rot, sx = 1, sy = 1) => {
  Q.setFromAxisAngle(ZAX, rot);
  M.compose(V.set(x, y, z), Q, S.set(sx, sy, 1));
  mesh.setMatrixAt(i, M);
};

export class Drivetrain {
  constructor(cogs) {
    this.cogs = cogs;
    this.root = new THREE.Group();
    this.sim = new ChainSim();
    this.ref = new ChainSim(); // a new chain on a new cog, for comparison
    this.gear = 2;
    this.eChain = 0;
    this.eCog = 0;
    this.T0 = 500;
    this.pos = new Float32Array(LINKS * 3);
    this.from = null;
    this.morph = 1;
    this.near = 1; // opacity of everything in front of the section plane
    this.others = 1; // visibility of the parts that are not in focus
    this.tmp = [0, 0, 0, 0, 0];
    this.ringAngle = 0;
    this.guideAngle = 0;
    this.tensionAngle = 0;
    this.time = 0;
  }

  async load() {
    const gltf = await new GLTFLoader().loadAsync(partsUrl);
    this.parts = {};
    gltf.scene.traverse((o) => {
      if (o.isMesh) this.parts[o.name] = o.geometry;
    });
    this.materials();
    this.buildCassette();
    this.buildChain();
    this.buildCrank();
    this.buildDerailleur();
    this.buildOverlay();
    this.applyCogWear();
    this.layoutGear();
    this.resetSim();
    this.update(0, 0);
    return this;
  }

  materials() {
    const m = (color, metalness, roughness, extra) => new THREE.MeshStandardMaterial({ color, metalness, roughness, ...extra });
    const side = THREE.DoubleSide;
    this.mat = {
      cog: m(0xffffff, 0.92, 0.36, { vertexColors: true, side }),
      cogDim: m(0xffffff, 0.9, 0.42, { vertexColors: true, side, transparent: true }),
      body: m(new THREE.Color(0.62, 0.635, 0.62), 0.92, 0.36, { side }),
      outer: m(0xc2c4bd, 0.95, 0.27),
      inner: m(0x8f938c, 0.95, 0.33),
      outerNear: m(0xc2c4bd, 0.95, 0.27, { transparent: true }),
      innerNear: m(0x8f938c, 0.95, 0.33, { transparent: true }),
      roller: m(0xd9dbd4, 0.9, 0.24, { side }),
      collar: m(0x8b918b, 0.8, 0.42, { side }),
      pin: m(0x4a524c, 0.75, 0.4, { side }),
      rollerNear: m(0xd9dbd4, 0.9, 0.24, { side, transparent: true }),
      pinNear: m(0xb4b7b0, 0.9, 0.3, { side, transparent: true }),
      gap: new THREE.MeshBasicMaterial({ color: 0xc23b1a }),
      black: m(0x23271f, 0.35, 0.42, { side }),
      dark: m(0x3b4038, 0.55, 0.4, { side }),
      ring: m(0x6d716a, 0.85, 0.4, { side }),
      plastic: m(0x1d201a, 0, 0.55, { side }),
    };
  }

  // --- cassette ------------------------------------------------------------------------
  buildCassette() {
    this.cassette = new THREE.Group();
    this.root.add(this.cassette);
    this.cogGroups = this.cogs.map((cog, i) => {
      const g = new THREE.Group();
      g.position.z = cogZ(i);
      // every third point of the 0.1 mm outline is plenty for the eye, all are used for contact
      const pick = [];
      for (let j = 0; j < cog.n; j += 3) pick.push(j);
      if (pick[pick.length - 1] !== cog.n - 1) pick.push(cog.n - 1);
      const take = (a) => Float64Array.from(pick, (j) => a[j]);
      const root = cog.rp - R;
      const inner = Math.max(root - 4.2, 16.2);
      const geo = new SectorGeometry({ x: take(cog.x), y: take(cog.y), n: pick.length, z: cog.z, inner, thickness: COG_T, tint: tintSteel });
      const teeth = new THREE.InstancedMesh(geo, this.mat.cogDim, cog.z);
      for (let k = 0; k < cog.z; k++) setInst(teeth, k, 0, 0, 0, (-k * TAU) / cog.z);
      teeth.frustumCulled = false;
      g.add(teeth);
      const body = new THREE.Mesh(this.cogBody(inner + 0.02, i), this.mat.body);
      body.position.z = -COG_T / 2 + 0.12;
      g.add(body);
      this.cassette.add(g);
      return { group: g, teeth, geo, pick, body, nx: take(cog.nx), ny: take(cog.ny), depth: new Float64Array(cog.n) };
    });
    // spacers, lockring, axle
    const spacer = new THREE.CylinderGeometry(16.9, 16.9, COG_PITCH - COG_T, 48, 1, true).rotateX(Math.PI / 2);
    this.hub = new THREE.Group();
    for (let i = 0; i < 7; i++) {
      const s = new THREE.Mesh(spacer, this.mat.black);
      s.position.z = cogZ(i) - COG_PITCH / 2;
      this.hub.add(s);
    }
    const lock = new THREE.Mesh(this.parts.lockring, this.mat.dark);
    lock.position.z = cogZ(0) + 1.8;
    const axle = new THREE.Mesh(this.parts.axle, this.mat.ring);
    axle.position.z = cogZ(0) + 1;
    this.hub.add(lock, axle);
    this.cassette.add(this.hub);
  }

  cogBody(rOut, i) {
    const s = new THREE.Shape();
    s.absarc(0, 0, rOut, 0, TAU, false);
    const bore = new THREE.Path();
    bore.absarc(0, 0, 14.6, 0, TAU, true);
    s.holes.push(bore);
    const width = rOut - 20;
    if (width > 7) {
      const n = rOut > 48 ? 8 : 6;
      const r0 = 21.5;
      const r1 = rOut - 1.6;
      for (let k = 0; k < n; k++) {
        const a = (k / n) * TAU + i * 0.21;
        const w0 = TAU / n / 2 - 3.6 / r0;
        const w1 = TAU / n / 2 - 2.6 / r1;
        const h = new THREE.Path();
        h.absarc(0, 0, r1, a - w1, a + w1, false);
        h.absarc(0, 0, r0, a + w0, a - w0, true);
        h.closePath();
        s.holes.push(h);
      }
    }
    return new THREE.ExtrudeGeometry(s, { depth: COG_T - 0.24, bevelEnabled: false, curveSegments: 40 });
  }

  // --- chain ---------------------------------------------------------------------------
  buildChain() {
    const half = LINKS / 2;
    const inst = (geo, mat, n) => {
      const m = new THREE.InstancedMesh(geo, mat, n);
      m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      m.frustumCulled = false;
      this.chain.add(m);
      return m;
    };
    this.chain = new THREE.Group();
    this.root.add(this.chain);
    const { mat, parts } = this;
    this.pinFar = new TubeGeometry2(-3.55, CUT, 48, 0.08);
    this.pinNearGeo = new TubeGeometry2(CUT, 3.55, 20, 0.3);
    this.collarGeo = new TubeGeometry2(-1.19, CUT, 48, 0.05);
    const roller = new TubeGeometry2(-1.1, CUT, 40, 0.1).shape(() => R, () => COLLAR_R + 0.06);
    const rollerNear = new TubeGeometry2(CUT, 1.1, 24, 0.1).shape(() => R, () => COLLAR_R + 0.06);
    this.gapGeo = new THREE.CircleGeometry(COLLAR_R - 0.1, 40);
    this.im = {
      outerFar: inst(parts.plate_outer, mat.outer, half),
      outerNear: inst(parts.plate_outer, mat.outerNear, half),
      innerFar: inst(parts.plate_inner, mat.inner, half),
      innerNear: inst(parts.plate_inner, mat.innerNear, half),
      pin: inst(this.pinFar, mat.pin, LINKS),
      pinNear: inst(this.pinNearGeo, mat.pinNear, LINKS),
      collar: inst(this.collarGeo, mat.collar, LINKS),
      gap: inst(this.gapGeo, mat.gap, LINKS),
      roller: inst(roller, mat.roller, LINKS),
      rollerNear: inst(rollerNear, mat.rollerNear, LINKS),
    };
    this.shapeJoint();
  }

  /** Worn pin and bushing: the play is split evenly between the two. */
  shapeJoint() {
    const d = this.eChain * P;
    const c = d / 2;
    const cut = (r) => (t) => c * Math.cos(t) + Math.sqrt(r * r - (c * Math.sin(t)) ** 2);
    const worn = cut(PIN_R);
    this.pinFar.shape((t) => Math.min(PIN_R, worn(t)), null);
    this.pinNearGeo.shape(() => PIN_R, null);
    this.collarGeo.shape(
      () => COLLAR_R,
      (t) => Math.max(BORE_R, -c * Math.cos(t) + Math.sqrt(BORE_R ** 2 - (c * Math.sin(t)) ** 2)),
    );
  }

  // --- crank and derailleur ----------------------------------------------------------------
  toothedWheel(z, thickness, inner, mat, tip) {
    const o = isoGap(z, tip);
    const geo = new SectorGeometry({ ...o, z, inner, thickness });
    const m = new THREE.InstancedMesh(geo, mat, z);
    for (let k = 0; k < z; k++) setInst(m, k, 0, 0, 0, (-k * TAU) / z);
    m.frustumCulled = false;
    return m;
  }

  buildCrank() {
    this.crank = new THREE.Group();
    this.crank.position.set(RING.x, RING.y, RING.z);
    const ring = this.toothedWheel(RING_Z, 2, 60, this.mat.ring, 0.4);
    this.crank.add(ring, new THREE.Mesh(this.parts.spider, this.mat.black), new THREE.Mesh(this.parts.crank, this.mat.black));
    this.root.add(this.crank);
  }

  buildDerailleur() {
    const { mat, parts } = this;
    const add = (g, geo, m) => {
      const o = new THREE.Mesh(geo, m);
      g.add(o);
      return o;
    };
    this.derailleur = new THREE.Group();
    this.root.add(this.derailleur);
    this.cage = new THREE.Group();
    add(this.cage, parts.cage_outer, mat.dark);
    add(this.cage, parts.cage_inner, mat.ring);
    this.guide = this.toothedWheel(GUIDE_Z, 2, 4, mat.plastic, 0.5);
    this.tension = this.toothedWheel(TENSION_Z, 2, 4, mat.plastic, 0.5);
    const bolt = new THREE.CylinderGeometry(3.4, 3.4, 13, 20).rotateX(Math.PI / 2);
    for (const x of [0, CAGE]) add(this.cage, bolt, mat.ring).position.x = x;
    this.tension.position.x = CAGE;
    this.cage.add(this.tension);
    this.derailleur.add(this.cage, this.guide);
    this.pKnuckle = add(this.derailleur, parts.knuckle_p, mat.black);
    this.bKnuckle = add(this.derailleur, parts.knuckle_b, mat.black);
    this.bKnuckle.position.set(9, -31, cogZ(0) + 15);
    this.bars = [0, 1].map(() => add(this.derailleur, parts.link_bar, mat.dark));
  }

  // --- drawn on top of the parts: circles, new outline, removed metal, forces --------------
  buildOverlay() {
    this.overlay = new THREE.Group();
    this.root.add(this.overlay);
    const flat = (color, extra) => new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide, transparent: true, ...extra });
    this.inkMat = flat(0x20261d);
    this.wornMat = flat(0xc23b1a);
    this.forceMat = flat(0x14407d);
    this.nominal = new THREE.Mesh(new THREE.BufferGeometry(), this.inkMat);
    this.actual = new THREE.Mesh(new THREE.BufferGeometry(), this.wornMat);
    this.nominal.renderOrder = 3;
    this.actual.renderOrder = 4;
    this.ghost = new THREE.Group();
    this.overlay.add(this.nominal, this.actual, this.ghost);
    const dot = new THREE.CircleGeometry(0.42, 20);
    this.dots = new THREE.InstancedMesh(dot, this.wornMat, 40);
    this.dots.frustumCulled = false;
    this.dots.renderOrder = 6;
    const s = new THREE.Shape();
    // unit arrow along +x, stretched to the force
    s.moveTo(0, -0.5); s.lineTo(0.68, -0.5); s.lineTo(0.68, -1.35); s.lineTo(1, 0);
    s.lineTo(0.68, 1.35); s.lineTo(0.68, 0.5); s.lineTo(0, 0.5);
    this.arrows = new THREE.InstancedMesh(new THREE.ShapeGeometry(s), this.forceMat, 40);
    this.arrows.frustumCulled = false;
    this.arrows.renderOrder = 5;
    this.overlay.add(this.dots, this.arrows);
    this.show = { circles: false, ghost: false, forces: false, dots: false };
  }

  buildGhost() {
    const cog = this.cogs[this.gear];
    for (const m of this.ghost.children) m.geometry.dispose();
    this.ghost.clear();
    // the original outline of the loaded half of the gap; the space up to it is lost metal
    const from = cog.n >> 1;
    const to = cog.n - 1;
    const line = [];
    for (let j = from - 20; j <= to; j += 2) line.push([cog.x[j], cog.y[j]]);
    const geo = ribbon(line, 0.07, 0);
    const b = new THREE.InstancedMesh(geo, this.inkMat, cog.z);
    for (let i = 0; i < cog.z; i++) {
      setInst(b, i, 0, 0, 0, (-i * TAU) / cog.z);
    }
    b.frustumCulled = false;
    b.renderOrder = 3;
    this.ghost.add(b);
  }

  buildCircles() {
    const { rp } = this.cogs[this.gear];
    const ring = (r, w) => {
      const pts = [];
      for (let i = 0; i <= 240; i++) pts.push([r * Math.cos((i / 240) * TAU), r * Math.sin((i / 240) * TAU)]);
      return ribbon(pts, w);
    };
    this.nominal.geometry.dispose();
    this.actual.geometry.dispose();
    this.nominal.geometry = ring(rp, 0.09);
    this.actual.geometry = ring(rp * (1 + this.eChain), 0.09);
  }

  // --- state -----------------------------------------------------------------------------
  layoutGear() {
    const cog = this.cogs[this.gear];
    const rg = pitchRadius(GUIDE_Z);
    const ux = Math.cos(SLACK);
    const uy = Math.sin(SLACK);
    const k = cog.rp + rg;
    this.guideTo = { x: -(FREE * ux + k * uy), y: -(FREE * uy - k * ux), z: cogZ(this.gear) };
    this.guidePos ??= { ...this.guideTo };
    this.guideFrom = { ...this.guidePos };
    const t = tangent({ x: 0, y: 0, r: cog.rp, o: 1 }, { x: RING.x, y: RING.y, r: pitchRadius(RING_Z), o: 1 });
    for (const s of [this.sim, this.ref]) {
      s.setDirections(t.ang, SLACK - Math.PI);
      s.setCog(cog);
    }
    this.tightLen = t.len;
    this.cogGroups.forEach((g, i) => (g.teeth.material = i === this.gear ? this.mat.cog : this.mat.cogDim));
    this.overlay.position.z = cogZ(this.gear) + CUT + 0.05;
    this.buildCircles();
    this.buildGhost();
  }

  applyCogWear() {
    this.cogs.forEach((cog, i) => {
      const g = this.cogGroups[i];
      if (this.threeChains) g.depth.set(cog.three);
      else depthAt(cog, this.eCog, g.depth);
      g.geo.update(Float64Array.from(g.pick, (j) => g.depth[j]), g.nx, g.ny);
    });
  }

  resetSim() {
    const psi = this.sim.psi ?? 0;
    const cog = this.cogs[this.gear];
    this.sim.T0 = this.T0;
    this.sim.setOutline(outline(cog, this.cogGroups[this.gear].depth));
    this.sim.setElongation(this.eChain);
    const keep = this.pos.slice();
    const had = this.placed;
    this.sim.head = 0;
    this.sim.reset(psi);
    this.place();
    if (had) {
      // keep every roller close to where it was on the chainring
      const at = (a) => {
        let best = 0;
        for (let i = 1; i < LINKS; i++) if (a[3 * i] > a[3 * best]) best = i;
        return best;
      };
      const shift = mod(at(keep) - at(this.pos), LINKS);
      this.sim.head = shift;
      this.sim.relax(300);
      this.place();
    }
    this.placed = true;
    this.ref.head = this.sim.head;
    this.ref.setOutline(outline(cog, new Float64Array(cog.n)));
    this.ref.setElongation(0);
    this.ref.reset(psi);
    this.skips = 0;
    this.slipRef = this.sim.slip();
  }

  setGear(i) {
    if (i === this.gear) return;
    this.from = this.pos.slice();
    this.gear = i;
    this.morph = 0;
    this.layoutGear();
    this.resetSim();
  }

  setWear({ eChain = this.eChain, eCog = this.eCog, three = false }, hard = false) {
    const chain = eChain !== this.eChain;
    const cog = eCog !== this.eCog || three !== !!this.threeChains;
    if (!chain && !cog && !hard) return;
    this.eChain = eChain;
    this.eCog = eCog;
    this.threeChains = three;
    if (cog) {
      this.applyCogWear();
      this.sim.setOutline(outline(this.cogs[this.gear], this.cogGroups[this.gear].depth));
      this.buildGhost();
    }
    if (chain) {
      this.sim.setElongation(eChain);
      this.shapeJoint();
      this.buildCircles();
    }
    if (hard || cog) this.resetSim();
    else this.sim.relax(200);
  }

  setLoad(T0) {
    if (T0 === this.T0) return;
    this.T0 = T0;
    this.sim.T0 = T0;
    this.resetSim();
  }

  // --- frame -------------------------------------------------------------------------------
  /** Rollers of the solved region plus the rest of the loop. */
  place() {
    const { sim, pos } = this;
    const n = sim.n;
    const zc = cogZ(this.gear);
    const put = (i, x, y, z) => {
      const k = 3 * mod(sim.head + i, LINKS);
      pos[k] = x; pos[k + 1] = y; pos[k + 2] = z;
    };
    for (let i = 0; i < n; i++) {
      const x = sim.X[2 * i];
      put(i, x, sim.X[2 * i + 1], zc + (sim.X[2 * i + 1] > 0 && x > 0 ? (RING.z - zc) * (x / this.tightLen) : 0));
    }
    const e = this.eChain;
    const chord = (z) => (P * z) / TAU;
    const g = this.guidePos;
    const head = { x: sim.X[0], y: sim.X[1], r: 0, o: 1 };
    const tail = { x: sim.X[2 * n - 2], y: sim.X[2 * n - 1], r: 0, o: 1 };
    const ring = { x: RING.x, y: RING.y, r: pitchRadius(RING_Z) * (1 + e), o: 1, chord: chord(RING_Z) * (1 + e) };
    const guide = { x: g.x, y: g.y, r: pitchRadius(GUIDE_Z), o: -1, chord: chord(GUIDE_Z) };
    const tension = { x: 0, y: 0, r: pitchRadius(TENSION_Z), o: 1, chord: chord(TENSION_Z) };
    const rest = LINKS - n;
    let need = 0;
    for (let i = -1; i >= -(rest + 1); i--) need += sim.isOuter(i + 2 * LINKS) ? P * (1 + 2 * e) : P;
    // the cage swings until the loop is exactly as long as the chain
    const make = (a) => {
      tension.x = g.x + CAGE * Math.cos(a);
      tension.y = g.y + CAGE * Math.sin(a);
      return buildPath([head, ring, tension, guide, tail]);
    };
    let lo = (-205 * Math.PI) / 180; // cage swung back, long path
    let hi = (-5 * Math.PI) / 180; // cage swung forward, short path
    for (let i = 0; i < 22; i++) {
      const m = (lo + hi) / 2;
      if (make(m).len > need) lo = m;
      else hi = m;
    }
    this.cageAngle = (lo + hi) / 2;
    const path = make(this.cageAngle);
    this.path = path;
    const o = this.tmp;
    let s = 0;
    let onRing = -1;
    for (let i = -1; i >= -rest; i--) {
      s += sim.isOuter(i + 2 * LINKS) ? P * (1 + 2 * e) : P;
      pointAt(path, s, o);
      let z = zc;
      if (o[2] === 0) z = zc + (RING.z - zc) * Math.min(1, o[0] / this.tightLen);
      else if (o[2] === 1) z = o[4] ? RING.z : RING.z + (zc - RING.z) * o[3];
      put(i, o[0], o[1], z);
      if (o[2] === 1 && o[4] && onRing < 0) onRing = Math.atan2(o[0] - RING.x, o[1] - RING.y);
      if (o[2] === 2 && o[4]) this.tensionPhase = Math.atan2(o[0] - tension.x, o[1] - tension.y);
      if (o[2] === 3 && o[4]) this.guidePhase = Math.atan2(o[0] - g.x, o[1] - g.y);
    }
    const follow = (cur, phase, z) => {
      const t = TAU / z;
      return cur + mod(phase - cur + t / 2, t) - t / 2;
    };
    this.ringAngle = follow(this.ringAngle, onRing, RING_Z);
    this.tensionAngle = follow(this.tensionAngle, this.tensionPhase ?? 0, TENSION_Z);
    this.guideAngle = follow(this.guideAngle, this.guidePhase ?? 0, GUIDE_Z);
  }

  /** dt in seconds, speed in teeth of the current cog per second. */
  update(dt, speed) {
    const { sim, ref } = this;
    this.time += dt;
    if (this.morph < 1) this.morph = Math.min(1, this.morph + dt / 0.9);
    const w = this.morph * this.morph * (3 - 2 * this.morph);
    if (this.guideFrom) {
      for (const k of ['x', 'y', 'z']) this.guidePos[k] = this.guideFrom[k] + (this.guideTo[k] - this.guideFrom[k]) * w;
    }
    if (sim.res > 2) {
      // a snap is in progress: the cog waits while the chain finds its new seat
      sim.relax(7);
    } else if (speed > 0 && dt > 0) {
      const d = speed * dt * sim.tau;
      const steps = Math.min(8, Math.ceil(d / (sim.tau / 32)));
      for (let i = 0; i < steps; i++) sim.advance(d / steps, 24);
      if (this.show.forces) for (let i = 0; i < steps; i++) ref.advance(d / steps, 24);
    } else if (sim.res > 0.05) sim.relax(24);
    while (sim.slip() - this.slipRef > 0.7 * P) {
      this.skips++;
      this.slipRef += P;
    }
    sim.readout();
    if (this.show.forces) ref.readout();
    this.place();
    if (this.from && this.morph < 1) {
      for (let i = 0; i < this.pos.length; i++) this.pos[i] = this.from[i] + (this.pos[i] - this.from[i]) * w;
    }
    this.cassette.rotation.z = -sim.psi;
    this.drawChain();
    this.drawMachine();
    this.drawOverlay();
  }

  drawChain() {
    const { pos, im, near } = this;
    let a = 0;
    let b = 0;
    const zo = 2.74;
    const zi = 1.69;
    const apart = (1 - near) * 9; // removed plates move towards the viewer
    for (let i = 0; i < LINKS; i++) {
      const j = (i + 1) % LINKS;
      const x0 = pos[3 * i];
      const y0 = pos[3 * i + 1];
      const z0 = pos[3 * i + 2];
      const x1 = pos[3 * j];
      const y1 = pos[3 * j + 1];
      const z1 = pos[3 * j + 2];
      const dx = x0 - x1;
      const dy = y0 - y1;
      const l = Math.hypot(dx, dy) || 1;
      const ux = dx / l;
      const uy = dy / l;
      const rot = Math.atan2(dy, dx);
      const mx = (x0 + x1) / 2;
      const my = (y0 + y1) / 2;
      const mz = (z0 + z1) / 2;
      if (i % 2 === 0) {
        setInst(im.outerFar, a, mx, my, mz - zo, rot);
        setInst(im.outerNear, a, mx, my, mz + zo + apart, rot);
        // pins belong to the outer link and keep the nominal 12.7 mm
        const h = P / 2;
        setInst(im.pin, 2 * a, mx + ux * h, my + uy * h, mz, rot);
        setInst(im.pin, 2 * a + 1, mx - ux * h, my - uy * h, mz, rot + Math.PI);
        setInst(im.pinNear, 2 * a, mx + ux * h, my + uy * h, mz + apart, rot);
        setInst(im.pinNear, 2 * a + 1, mx - ux * h, my - uy * h, mz + apart, rot + Math.PI);
        a++;
      } else {
        setInst(im.innerFar, b, mx, my, mz - zi, rot);
        setInst(im.innerNear, b, mx, my, mz + zi + apart, rot);
        // bushings are collars of the inner plates
        setInst(im.collar, 2 * b, x1, y1, z1, rot);
        setInst(im.collar, 2 * b + 1, x0, y0, z0, rot + Math.PI);
        b++;
      }
      setInst(im.gap, i, x0, y0, z0 - 0.4, 0);
      setInst(im.roller, i, x0, y0, z0, rot);
      setInst(im.rollerNear, i, x0, y0, z0 + apart, rot);
    }
    for (const k in im) im[k].instanceMatrix.needsUpdate = true;
    // joints are only visible once the near plates are off
    im.collar.visible = im.gap.visible = near < 0.999;
    const vis = near > 0.01;
    for (const k of ['outerNear', 'innerNear', 'pinNear', 'rollerNear']) im[k].visible = vis;
    for (const k of ['outerNear', 'innerNear', 'pinNear', 'rollerNear']) {
      const m = this.mat[k];
      m.opacity = near;
      m.depthWrite = near > 0.98;
    }
  }

  drawMachine() {
    const g = this.guidePos;
    const o = this.others;
    this.crank.rotation.z = -this.ringAngle;
    this.cage.position.set(g.x, g.y, g.z);
    this.cage.rotation.z = this.cageAngle;
    this.guide.position.set(g.x, g.y, g.z);
    this.guide.rotation.z = -this.guideAngle;
    this.tension.rotation.z = -this.tensionAngle - this.cageAngle;
    this.pKnuckle.position.set(g.x, g.y, g.z);
    const b = this.bKnuckle.position;
    this.bars.forEach((bar, i) => {
      const x0 = b.x - 2;
      const y0 = b.y - 12;
      const z0 = b.z - 6 + i * 9;
      const x1 = g.x - 3;
      const y1 = g.y + 5;
      const z1 = g.z + 13 + i * 9;
      bar.position.set(x0, y0, z0);
      V.set(x1 - x0, y1 - y0, z1 - z0);
      const l = V.length();
      Q.setFromUnitVectors(new THREE.Vector3(1, 0, 0), V.normalize());
      bar.quaternion.copy(Q);
      bar.scale.x = l / 40;
    });
    // everything that is not in focus steps aside
    this.derailleur.visible = o > 0.5;
    this.mat.cogDim.opacity = o;
    this.mat.cogDim.depthWrite = o > 0.98;
    this.cogGroups.forEach((c, i) => {
      if (i !== this.gear) c.group.visible = o > 0.02;
      else c.group.visible = true;
    });
  }

  drawOverlay() {
    const { sim, show } = this;
    this.nominal.visible = show.circles;
    this.actual.visible = show.circles && this.eChain > 0.0004;
    this.ghost.visible = show.ghost;
    this.ghost.rotation.z = -sim.psi;
    this.dots.visible = show.dots;
    this.arrows.visible = show.forces;
    const limit = sim.rp + 5;
    let d = 0;
    let a = 0;
    for (let i = 0; i < sim.n; i++) {
      const x = sim.X[2 * i];
      const y = sim.X[2 * i + 1];
      if (Math.hypot(x, y) < limit) setInst(this.dots, d++, x, y, 0.02, 0);
      const fx = -sim.F[2 * i];
      const fy = -sim.F[2 * i + 1];
      const N = Math.hypot(fx, fy) / sim.T0;
      if (N > 0.015) {
        // the arrow ends on the tooth flank, its length is the force
        const len = N * 26;
        const ang = Math.atan2(fy, fx);
        const c = Math.cos(ang);
        const s = Math.sin(ang);
        setInst(this.arrows, a++, sim.C[2 * i] - c * len, sim.C[2 * i + 1] - s * len, 0.04, ang, len, 1.5);
      }
    }
    this.dots.count = d;
    this.arrows.count = a;
    this.dots.instanceMatrix.needsUpdate = true;
    this.arrows.instanceMatrix.needsUpdate = true;
  }
}
