import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { LineMaterial } from 'three/addons/lines/LineMaterial.js';
import { LineSegments2 } from 'three/addons/lines/LineSegments2.js';
import { LineSegmentsGeometry } from 'three/addons/lines/LineSegmentsGeometry.js';
import model from './model.json';
import binUrl from './model.bin?inline';
import boxes from './sketch/boxes.json';
import frontImg from './sketch/front.png?inline';
import sideImg from './sketch/side.png?inline';
import backImg from './sketch/back.png?inline';
import { backdrop, dial, dress, FINISH, material, NEON, neonCss, post, projector, reactorRing, studio, U } from './look.js';
import { COMPARE, GROUPS, SOURCES, STATUS } from './parts.js';

const $ = (id) => document.getElementById(id);
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const ease = (t) => t * t * (3 - 2 * t);
const lerp = (a, b, t) => a + (b - a) * t;
const RAD = Math.PI / 180;
const TAU = Math.PI * 2;

// --- renderer ---------------------------------------------------------------------------
const canvas = $('view');
const stage = $('stage');
const renderer = new THREE.WebGLRenderer({ canvas, powerPreference: 'high-performance' });
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.22;
renderer.localClippingEnabled = true;
const scene = new THREE.Scene();
scene.background = backdrop();
scene.environment = studio(renderer);
const camera = new THREE.PerspectiveCamera(20, 1, 20, 8000);
const controls = new OrbitControls(camera, canvas);
controls.enableDamping = true;
controls.dampingFactor = 0.14;
controls.enablePan = false;
controls.rotateSpeed = 0.8;
const sun = new THREE.DirectionalLight(0xffffff, 1.1);
camera.add(sun, sun.target);
sun.position.set(-0.8, 1.2, 0.5);
sun.target.position.set(0, 0, -1);
scene.add(camera);

const { composer, bloom } = post(renderer, scene, camera);
const cut = new THREE.Plane(new THREE.Vector3(1, 0, 0), 1000);
const floor = projector();
scene.add(floor);
const halo = dial();
const ring = reactorRing();

// --- model ---------------------------------------------------------------------------------------
const parts = {};
const root = new THREE.Group();
scene.add(root);

async function load() {
  const buf = await (await fetch(binUrl)).arrayBuffer();
  const k = 1 / model.scale;
  for (const p of model.parts) {
    const q = new Int16Array(buf, p.pos, p.n * 3);
    const pos = Float32Array.from(q, (v) => v * k);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(new Int8Array(buf, p.nor, p.n * 4), 4, true));
    g.setIndex(new THREE.BufferAttribute(p.n < 65536 ? new Uint16Array(buf, p.idx, p.tri * 3) : new Uint32Array(buf, p.idx, p.tri * 3), 1));
    // the 4th byte is padding
    const nn = new Float32Array(p.n * 3);
    for (let i = 0; i < p.n; i++) for (let j = 0; j < 3; j++) nn[3 * i + j] = g.attributes.normal.getComponent(i, j);
    g.setAttribute('normal', new THREE.BufferAttribute(nn, 3));
    const node = new THREE.Group();
    const mover = new THREE.Group();
    mover.matrixAutoUpdate = false;
    const mat = material(p, cut);
    const mesh = new THREE.Mesh(g, mat);
    mesh.userData.part = p.name;
    const lm = new LineMaterial({ color: new THREE.Color(NEON[p.group]).multiplyScalar(1.25), linewidth: 1.1, clippingPlanes: [cut], transparent: true });
    const lg = new LineSegmentsGeometry().setPositions(Float32Array.from(new Int16Array(buf, p.edge, p.seg * 3), (v) => v * k));
    const lines = new LineSegments2(lg, lm);
    lines.raycast = () => {};
    mover.add(mesh, lines);
    node.add(mover);
    root.add(node);
    parts[p.name] = { ...p, node, mover, mesh, lines, mat, offset: new THREE.Vector3(), from: 0, to: 1, ghost: 0 };
  }
  for (const g of GROUPS) {
    g.names = [...(g.parts ?? []), ...(g.match ? Object.keys(parts).filter((n) => g.match.test(n)) : [])];
    g.names.forEach((n) => (parts[n].bom = g));
    g.color = neonCss(parts[g.names[0]].group);
  }
  Object.values(parts).forEach((p) => dress(p, state.finish));
  parts.wheel.node.add(halo);
  parts.dpad.node.add(ring);
  explodePlan();
}

// --- exploded view: where every part goes, and when ----------------------------------------------------
function explodePlan() {
  const set = (names, v, from, to) => {
    for (const n of names) {
      const p = parts[n];
      p.offset.set(...v);
      p.from = from;
      p.to = to;
    }
  };
  const like = (re) => Object.keys(parts).filter((n) => re.test(n));
  const [ix, iy] = model.inward; // towards the second board; outwards is the other way
  const out = (d, z = 0) => [-ix * d, -iy * d, z];
  set(['case_screws'], [0, 0, -104], 0, 0.3);
  set(['trigger'], [6, 0, -86], 0.06, 0.4);
  set(['magnet'], [6, 0, -76], 0.06, 0.4);
  set(['trigger_spring'], [-2, 0, -84], 0.06, 0.4);
  set(['pin_trigger'], [-2, 18, -84], 0.06, 0.4);
  set(['rear_shell'], [0, 0, -56], 0.1, 0.5);
  set(['foam'], [0, 0, -36], 0.2, 0.56);
  set(['battery'], [0, 0, -24], 0.24, 0.6);
  set(['stick_cap', 'dpad'], [0, 0, 104], 0.1, 0.5);
  set(['wheel'], [0, 0, 84], 0.16, 0.56);
  set(['front_shell'], [0, 0, 60], 0.24, 0.66);
  set(like(/^btn_[a-e]$/), [0, 0, 42], 0.36, 0.74);
  set(['btn_home', 'light_pipe'], [0, -8, 42], 0.36, 0.74);
  set(['btn_f'], [20, 0, 6], 0.36, 0.7);
  set(['stick_module'], [0, 6, 34], 0.44, 0.8);
  set(['stick_screws'], [0, 6, 22], 0.44, 0.8);
  set(['carrier'], [0, 0, 42], 0.42, 0.8);
  set(['dpad_hub'], [0, 0, 30], 0.5, 0.86);
  set(['liner'], [0, 0, 22], 0.56, 0.9);
  set(['pivot_post'], [0, 0, 13], 0.62, 0.94);
  set(['pinion'], [-9, 6, 22], 0.6, 0.94);
  set(['encoder'], [-9, 6, 11], 0.64, 0.96);
  set(like(/^sw_(?!t\d)/), [0, 0, 5], 0.7, 1);
  set(like(/^stem_(?!t\d)/), [0, 0, 7.5], 0.7, 1);
  set(['sw_f', 'stem_f'], [6, 0, 5], 0.7, 1);
  set(['main_board'], [0, 0, 0], 0, 1);
  set(['mcu', 'hall'], [0, 0, -7], 0.7, 1);
  set(['lower_board', 'led', 'sw_home', 'stem_home'], [0, -16, 0], 0.5, 0.9);
  parts.sw_home.offset.z = 5;
  parts.stem_home.offset.z = 7.5;
  parts.led.offset.z = 5;
  set(['usb_c'], [0, -24, 5], 0.56, 0.96);
  set(['accelerometer'], [0, -16, -8], 0.6, 1);
  set(['second_board'], out(20, -4), 0.4, 0.8);
  set(like(/^sw_t\d/), out(25, -4), 0.5, 0.9);
  set(like(/^stem_t\d/), out(28, -4), 0.5, 0.9);
  set(['t1'], out(50, 16), 0.14, 0.6);
  set(['t2'], out(50, 16), 0.14, 0.6);
  parts.t1.offset.add(new THREE.Vector3(9, 5, 0));
  parts.t2.offset.add(new THREE.Vector3(-3, -7, 0));
  set(['t3'], out(52, -26), 0.08, 0.56);
  set(['t4'], out(52, -26), 0.08, 0.56);
  parts.t3.offset.add(new THREE.Vector3(9, 5, 0));
  parts.t4.offset.add(new THREE.Vector3(-3, -7, 0));
  set(['pin_t13'], [12, 26, 14], 0.1, 0.5);
  set(['pin_t24'], [-26, -4, 14], 0.1, 0.5);
}

// --- mechanism ---------------------------------------------------------------------------------------------
const TRAVEL = 0.285; // 0.05 mm free play, then the switch closes
const io = { stick: [0, 0], wheel: 0, trigger: 0, keys: {} }; // what the user asks for
const now = { stick: [0, 0], wheel: 0, trigger: 0, keys: {} }; // where the parts are, follows with a short lag
const KEYS = ['btn_a', 'btn_b', 'btn_c', 'btn_d', 'btn_e', 'btn_f', 'btn_home', 't1', 't2', 't3', 't4', 'l3', 'dpad_n', 'dpad_s', 'dpad_w', 'dpad_e', 'wheel_n', 'wheel_s', 'wheel_w', 'wheel_e'];
const LABEL = { btn_home: 'Home', l3: 'Stick', dpad_n: 'Pad ↑', dpad_s: 'Pad ↓', dpad_w: 'Pad ←', dpad_e: 'Pad →', wheel_n: 'Wheel ↑', wheel_s: 'Wheel ↓', wheel_w: 'Wheel ←', wheel_e: 'Wheel →' };
const keyLabel = (k) => LABEL[k] ?? k.replace('btn_', '').toUpperCase();
KEYS.forEach((k) => { io.keys[k] = 0; now.keys[k] = 0; });
const STEP = 10 * RAD; // one encoder detent: 12 per encoder turn, 3 encoder turns per wheel turn

const T = new THREE.Matrix4();
const R = new THREE.Matrix4();
const vA = new THREE.Vector3();
const about = (out, p, axis, ang) => {
  R.makeRotationAxis(vA.set(...axis).normalize(), ang);
  out.makeTranslation(...p).multiply(R);
  return out.multiply(R.makeTranslation(-p[0], -p[1], -p[2]));
};
const AX = { n: [-1, 0, 0], s: [1, 0, 0], e: [0, 1, 0], w: [0, -1, 0] };

function pose() {
  const m = (n) => parts[n].mover.matrix;
  const K = now.keys;
  for (const n of Object.keys(parts)) m(n).identity();
  // wheel and D-pad: tilt towards the pressed side
  for (const [who, list, h, r] of [['wheel', ['wheel', 'carrier'], 1.5, model.wheelSwitch], ['dpad', ['dpad', 'dpad_hub'], 3, model.dpadSwitch]]) {
    const M = new THREE.Matrix4();
    let drop = 0;
    for (const d of 'nsew') {
      const a = K[`${who}_${d}`];
      if (!a) continue;
      drop = Math.max(drop, a);
      M.premultiply(about(new THREE.Matrix4(), [0, 0, h], AX[d], (TRAVEL / 2 / r) * a));
      m(`stem_${who}_${d}`).makeTranslation(0, 0, -0.25 * a);
      if (who === 'wheel') for (const o of 'ns'.includes(d) ? 'ew' : 'ns') if (!K[`wheel_${o}`]) m(`stem_wheel_${o}`).makeTranslation(0, 0, -0.1 * a);
    }
    M.premultiply(T.makeTranslation(0, 0, (-TRAVEL / 2) * drop));
    list.forEach((n) => m(n).copy(M));
  }
  m('wheel').multiply(R.makeRotationZ(now.wheel));
  about(m('pinion'), [...model.pin, 0], [0, 0, 1], -3 * now.wheel);
  for (const b of ['btn_a', 'btn_b', 'btn_c', 'btn_d', 'btn_e', 'btn_home']) {
    m(b).makeTranslation(0, 0, -TRAVEL * K[b]);
    m(b.replace('btn_home', 'stem_home').replace(/^btn/, 'stem_btn')).makeTranslation(0, 0, -0.25 * K[b]);
  }
  about(m('btn_f'), parts.btn_f.pivot, [0, 0, 1], (0.2 / 15.1) * K.btn_f);
  m('stem_f').makeTranslation(-0.2 * K.btn_f, 0, 0);
  const [ix, iy] = model.inward;
  for (const [n, s, lever] of [['t1', 1, 0.87 * 18.2], ['t3', 1, 0.87 * 18.2], ['t2', -1, 0.92 * 8.6], ['t4', -1, 0.92 * 8.6]]) {
    about(m(n), parts[n].pivot, [0, 0, 1], (s * TRAVEL * K[n]) / lever);
    m(`stem_${n}`).makeTranslation(ix * 0.25 * K[n], iy * 0.25 * K[n], 0);
  }
  for (const n of ['trigger', 'magnet']) about(m(n), parts.trigger.pivot, [0, 1, 0], -16 * RAD * now.trigger);
  const [sx, sy] = now.stick;
  const tilt = Math.hypot(sx, sy);
  if (tilt > 1e-4) about(m('stick_cap'), parts.stick_cap.pivot, [-sy, sx, 0], tilt * 20 * RAD);
  if (K.l3) m('stick_cap').premultiply(T.makeTranslation(0, 0, -0.25 * K.l3));
  for (const p of Object.values(parts)) p.mover.matrixWorldNeedsUpdate = true;
}

function follow(dt) {
  const k = 1 - Math.exp(-dt * 38);
  let moving = false;
  const go = (a, b, set) => {
    if (a === b) return;
    let v = lerp(a, b, k);
    if (Math.abs(v - b) < 0.002) v = b;
    set(v);
    moving = true;
  };
  for (const key of KEYS) go(now.keys[key], io.keys[key], (v) => (now.keys[key] = v));
  go(now.wheel, io.wheel, (v) => (now.wheel = v));
  go(now.trigger, io.trigger, (v) => (now.trigger = v));
  go(now.stick[0], io.stick[0], (v) => (now.stick[0] = v));
  go(now.stick[1], io.stick[1], (v) => (now.stick[1] = v));
  if (moving) pose();
  return moving;
}

// --- modes ------------------------------------------------------------------------------------------------------
const MODES = ['Try it', 'Explode', 'Cut', 'Sketch'];
const state = { mode: 0, explode: 0, explodeTo: 0, xray: false, cutX: 0, sketchView: 'front', sketchMix: 0.75, pick: null, finish: localStorage.getItem('finish') in FINISH ? localStorage.getItem('finish') : 'red', holo: 1 };
let dirty = true;
const touch = () => { dirty = true; };

const DIRS = {
  Front: { dir: [0.001, 0, 1], up: [0, 1, 0] },
  Back: { dir: [0.001, 0, -1], up: [0, 1, 0] },
  Side: { dir: [-1, 0, 0.001], up: [0, 1, 0] },
  Left: { dir: [-1, 0, 0.001], up: [0, 1, 0] },
  Right: { dir: [1, 0, 0.001], up: [0, 1, 0] },
  hero: { dir: [-0.66, 0.3, 1], up: [0, 1, 0] },
  heroBack: { dir: [0.75, 0.35, -1], up: [0, 1, 0] },
  stack: { dir: [0.3, 0.5, 1], up: [0, 1, 0] },
  boom: { dir: [-1.25, 0.42, 0.95], up: [0, 1, 0] },
};
const LAID = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(new THREE.Vector3(0, 0, -1), new THREE.Vector3(-1, 0, 0), new THREE.Vector3(0, 1, 0)));
const UPRIGHT = new THREE.Quaternion();
const laid = () => state.mode === 1 && size.w / size.h < 1.3;
/** A line of light runs along the body and turns metal into a hologram, or back. */
let sweep = null;
function setHolo(to, ms = 1100) {
  if (state.holo === to && !sweep) return;
  U.uFrom.value = state.holo;
  U.uTo.value = to;
  state.holo = to;
  sweep = { t: 0, ms: calm ? 1 : ms };
}
function sweeping(dt) {
  if (!sweep) return false;
  sweep.t = Math.min(1, sweep.t + (dt * 1000) / sweep.ms);
  U.uSweep.value = lerp(-78, 66, sweep.t);
  U.uBand.value = Math.sin(Math.PI * Math.min(1, sweep.t * 1.02)) ** 0.5 || 0;
  if (sweep.t >= 1) {
    U.uFrom.value = U.uTo.value;
    U.uBand.value = 0;
    sweep = null;
  }
  return true;
}
const holoNow = () => (sweep ? lerp(U.uFrom.value, U.uTo.value, sweep.t) : state.holo);

let fly = null;
const corner = new THREE.Vector3();
/** Distance and centre that fit all visible parts into the free area for a view direction. */
function fit(dir, fov, amount, turn) {
  const d = new THREE.Vector3(...dir).normalize();
  const right = new THREE.Vector3().crossVectors(new THREE.Vector3(0, 1, 0), d).normalize();
  const up = new THREE.Vector3().crossVectors(d, right);
  let x0 = 1e9; let x1 = -1e9; let y0 = 1e9; let y1 = -1e9; let z1 = -1e9; let z0 = 1e9;
  for (const p of Object.values(parts)) {
    const w = ease(clamp((amount - p.from) / (p.to - p.from)));
    for (let i = 0; i < 8; i++) {
      corner.set(p.center[0] + ((i & 1) - 0.5) * p.size[0], p.center[1] + (((i >> 1) & 1) - 0.5) * p.size[1], p.center[2] + ((i >> 2) - 0.5) * p.size[2]).addScaledVector(p.offset, w).applyQuaternion(turn);
      const x = corner.dot(right); const y = corner.dot(up); const z = corner.dot(d);
      x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); z0 = Math.min(z0, z); z1 = Math.max(z1, z);
    }
  }
  if (state.mode < 2) y0 -= state.mode ? 12 : 26;
  const tan = Math.tan((fov * RAD) / 2);
  const freeH = (size.h - 116) / size.h;
  const freeW = (size.w - 28) / size.w;
  const zc = (z0 + z1) / 2;
  const dist = Math.max((y1 - y0) / (2 * tan * freeH), (x1 - x0) / (2 * tan * camera.aspect * freeW)) + (z1 - zc) * (amount > 0.05 ? 0.55 : 1);
  const target = right.multiplyScalar((x0 + x1) / 2).addScaledVector(up, (y0 + y1) / 2 + (20 / size.h) * 2 * dist * tan).addScaledVector(d, zc);
  return { target, dist, dir: d };
}
let lastView = 'hero';
function look(name, ms = 900) {
  lastView = name;
  const fov = state.mode === 3 ? 3 : 20;
  const turn = laid() ? LAID : UPRIGHT;
  const g = fit(DIRS[name === 'boom' && laid() ? 'stack' : name].dir, fov, state.explodeTo, turn);
  if (state.mode === 3) sketchFrame(g, fov);
  fly = { t: 0, ms: calm ? 1 : ms, d0: camera.position.clone().sub(controls.target), t0: controls.target.clone(), f0: camera.fov, g, fov, q0: root.quaternion.clone(), q1: turn };
  controls.minDistance = 0;
  controls.maxDistance = Infinity;
  touch();
}
function flying(dt) {
  if (!fly) return false;
  fly.t = Math.min(1, fly.t + (dt * 1000) / fly.ms);
  const k = ease(fly.t);
  const { g } = fly;
  root.quaternion.slerpQuaternions(fly.q0, fly.q1, k);
  // turn on a sphere, keep the size on screen steady while the lens changes
  const a = new THREE.Spherical().setFromVector3(fly.d0);
  const b = new THREE.Spherical().setFromVector3(g.dir.clone().multiplyScalar(g.dist));
  let dt2 = b.theta - a.theta;
  if (dt2 > Math.PI) dt2 -= TAU;
  if (dt2 < -Math.PI) dt2 += TAU;
  const s0 = a.radius * Math.tan((fly.f0 * RAD) / 2);
  const s1 = b.radius * Math.tan((fly.fov * RAD) / 2);
  camera.fov = lerp(fly.f0, fly.fov, k);
  const rad = lerp(s0, s1, k) / Math.tan((camera.fov * RAD) / 2);
  const s = new THREE.Spherical(rad, lerp(a.phi, b.phi, k), a.theta + dt2 * k);
  controls.target.lerpVectors(fly.t0, g.target, k);
  camera.position.setFromSpherical(s).add(controls.target);
  camera.near = Math.max(5, rad - 400);
  camera.far = rad + 500;
  camera.updateProjectionMatrix();
  camera.lookAt(controls.target);
  if (fly.t >= 1) {
    controls.minDistance = g.dist * 0.25;
    controls.maxDistance = g.dist * 2.2;
    fly = null;
    controls.update();
  }
  return true;
}

let size = { w: 1, h: 1 };
let quality = 2;
function resize() {
  const w = stage.clientWidth;
  const h = stage.clientHeight;
  if (!w || !h || (w === size.w && h === size.h)) return;
  size = { w, h };
  const pr_ = Math.min(devicePixelRatio, quality);
  renderer.setPixelRatio(pr_);
  renderer.setSize(w, h, false);
  composer.setPixelRatio(pr_);
  composer.setSize(w, h);
  bloom.resolution.set(w, h);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  $('marks').setAttribute('viewBox', `0 0 ${w} ${h}`);
  if (parts.wheel) look(lastView, 1);
}
new ResizeObserver(resize).observe(stage);

// --- the sketch as a sheet of tracing paper in front of the model ---------------------------------------------------
const PXMM = 4.4;
const sheets = {};
function buildSheets() {
  const load = (url) => {
    const t = new THREE.TextureLoader().load(url, touch);
    t.colorSpace = THREE.NoColorSpace;
    t.minFilter = THREE.LinearFilter;
    return t;
  };
  // pixel -> mm: x0 is the pixel column of the axis, sign mirrors the back view, plane says where it stands
  const def = { front: [frontImg, 354, 1], side: [sideImg, 845, 1], back: [backImg, 1236, -1] };
  for (const [name, [url, x0, s]] of Object.entries(def)) {
    const [l, top, r, b] = boxes[name];
    const mat = new THREE.ShaderMaterial({
      uniforms: { map: { value: load(url) }, mix_: { value: 0 } }, transparent: true, depthTest: false, depthWrite: false, side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `uniform sampler2D map; uniform float mix_; varying vec2 vUv; void main() {
        vec3 c = texture2D(map, vUv).rgb; float lo = min(min(c.r, c.g), c.b); float hi = max(max(c.r, c.g), c.b);
        vec3 ink = mix(vec3(0.42, 0.88, 1.0), c * c * 1.5 + 0.04, smoothstep(0.12, 0.34, hi - lo));
        gl_FragColor = vec4(ink * smoothstep(0.03, 0.5, 1.0 - lo) * mix_ * 0.75, 1.0); }`,
    });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry((r - l) / PXMM, (b - top) / PXMM), mat);
    const u = ((l + r) / 2 - x0) / PXMM;
    const v = (588 - (top + b) / 2) / PXMM;
    if (name === 'side') {
      mesh.position.set(-40, v, u);
      mesh.rotation.y = -Math.PI / 2;
    } else {
      mesh.position.set(u * s, v, s * 40);
      if (s < 0) mesh.rotation.y = Math.PI;
    }
    mesh.renderOrder = 50;
    mesh.visible = false;
    mesh.raycast = () => {};
    scene.add(mesh);
    sheets[name] = mesh;
  }
}
/** Frame the drawn area, not only the model, so the hand stays visible. */
function sketchFrame(g, fov) {
  const m = sheets[state.sketchView];
  const { width, height } = m.geometry.parameters;
  const tan = Math.tan((fov * RAD) / 2);
  g.dist = Math.max(height / (2 * tan * ((size.h - 60) / size.h)), width / (2 * tan * camera.aspect));
  g.target.copy(m.position);
}

// --- drawing state of the parts ----------------------------------------------------------------------------------------
function paint(dt) {
  let busy = false;
  const k = 1 - Math.exp(-dt * 9);
  if (state.explode !== state.explodeTo) {
    const d = state.explodeTo - state.explode;
    state.explode = Math.abs(d) < 0.002 ? state.explodeTo : state.explode + clamp(d * (1 - Math.exp(-dt * 7)), -dt * 0.9, dt * 0.9);
    busy = true;
  }
  const mode = state.mode;
  const h = holoNow();
  for (const [n, p] of Object.entries(parts)) {
    p.node.position.copy(p.offset).multiplyScalar(ease(clamp((state.explode - p.from) / (p.to - p.from))));
    const shell = p.group === 'shell' || (['t1', 't2', 't3', 't4'].includes(n) && state.xray);
    const dimmed = mode === 1 && state.pick && p.bom !== state.pick;
    const veil = p.group === 'control' || p.group === 'plastic' || p.group === 'silicone' || n === 'stick_cap';
    const xray = mode === 0 && state.xray;
    const want = dimmed ? 0.9 : xray ? (shell ? 0.94 : veil ? 0.8 : 0) : 0;
    const force = xray && (shell || veil) ? 1 : 0;
    const u = p.mat.userData;
    for (const [get, set, to] of [[p.ghost, (v) => (p.ghost = v), want], [u.uForce.value, (v) => (u.uForce.value = v), force]]) {
      if (get === to) continue;
      set(Math.abs(get - to) < 0.01 ? to : lerp(get, to, k));
      busy = true;
    }
    const a = 1 - p.ghost;
    p.mat.opacity = a;
    u.uRim.value = dimmed ? 0.16 : 0.62;
    p.mat.depthWrite = a > 0.95;
    const glow = Math.max(h, u.uForce.value);
    // the petals of the D-pad are outlined with light even while everything is metal
    const trace = n === 'dpad' && !dimmed && !xray ? 0.5 : 0;
    p.lines.visible = Math.max(glow, trace) > 0.02;
    p.lines.material.opacity = Math.max(trace, glow) * (dimmed ? 0.13 : xray ? (shell ? 0.3 : 0.14) : 0.95);
    p.mesh.renderOrder = p.lines.renderOrder = a < 0.95 ? 10 : 0;
    // a closed switch lights up
    const sw = /^(sw|stem)_(.+)$/.exec(n);
    if (sw) u.uHot.value = (now.keys[sw[2]] ?? now.keys[`btn_${sw[2]}`] ?? 0) > 0.85 ? 1 : 0;
  }
  ring.visible = mode !== 3 && !(mode === 1 && (state.explode > 0.02 || state.pick));
  const wantCut = mode === 2 ? -state.cutX : 1000;
  if (cut.constant !== wantCut) {
    cut.constant = wantCut;
    U.uCut.value = mode === 2 ? state.cutX : -1000;
    busy = true;
  }
  for (const [n, s] of Object.entries(sheets)) {
    s.visible = mode === 3 && n === state.sketchView && !(fly && fly.t < 0.7);
    s.material.uniforms.mix_.value = state.sketchMix;
  }
  return busy;
}

// --- callout: what is being used right now, and what it reports ----------------------------------------------------------------
let call = null;
const NAME = { btn_home: 'Home', btn_f: 'Side button F', l3: 'Stick pressed', dpad_n: 'D-pad up', dpad_s: 'D-pad down', dpad_w: 'D-pad left', dpad_e: 'D-pad right', wheel_n: 'Wheel, top', wheel_s: 'Wheel, bottom', wheel_w: 'Wheel, left', wheel_e: 'Wheel, right' };
function active() {
  const k = KEYS.find((q) => io.keys[q] > 0.5);
  if (k) {
    const part = k.startsWith('dpad') ? 'dpad' : k.startsWith('wheel') ? 'wheel' : k === 'l3' ? 'stick_cap' : k;
    const c = parts[part].center;
    const d = { n: [0, 1], s: [0, -1], e: [1, 0], w: [-1, 0] }[k.slice(-1)] ?? [0, 0];
    const r = part === 'dpad' ? 8 : part === 'wheel' ? 14.2 : 0;
    return { part, at: [c[0] + d[0] * r, c[1] + d[1] * r, part === 'dpad' ? 13.6 : part === 'wheel' ? 9.8 : c[2]], name: NAME[k] ?? (k[0] === 't' ? `Shoulder ${k.toUpperCase()}` : `Button ${k.slice(-1).toUpperCase()}`), value: 'Switch closed' };
  }
  if (Math.hypot(...io.stick) > 0.02) return { part: 'stick_cap', at: [0, 34.8, 17], name: 'Stick', value: `X ${io.stick[0].toFixed(2)}  Y ${io.stick[1].toFixed(2)}` };
  if (io.trigger > 0) return { part: 'trigger', at: [14, 32.9, -14], name: 'Analog trigger', value: `${Math.round(io.trigger * 100)}%, ${(io.trigger * 16).toFixed(1)}°` };
  if ([...held.values()].some((q) => q.kind === 'wheel' && q.moved)) {
    const n = -Math.round(io.wheel / STEP);
    return { part: 'wheel', at: [11.7, 11.7, 9.6], name: 'Wheel', value: `${n > 0 ? '+' : ''}${n} clicks, ${Math.round((-io.wheel / RAD))}°` };
  }
  return null;
}
function callout() {
  if (state.mode === 1 || state.mode === 3) return '';
  const a = active();
  if (a) call = { ...a, until: performance.now() + 700 };
  if (!call || (performance.now() > call.until && !a)) { call = null; return ''; }
  parts[call.part].mover.localToWorld(pr.set(...call.at)).project(camera);
  const x = ((pr.x + 1) / 2) * size.w;
  const y = ((1 - pr.y) / 2) * size.h;
  const right = x < size.w * 0.62;
  const tx = right ? size.w - 16 : 16;
  const ty = clamp(y - 46, 104, size.h - 90);
  const w = 122;
  const e = right ? tx - w : tx + w;
  const anchor = right ? 'end' : 'start';
  return `<g class="call"><circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="9"/><circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="2.4" class="dot"/><path d="M${(x + (right ? 6 : -6)).toFixed(1)} ${(y - 6).toFixed(1)}L${e} ${ty}H${tx}"/><text x="${tx}" y="${ty - 8}" text-anchor="${anchor}">${call.name}</text><text x="${tx}" y="${ty + 19}" text-anchor="${anchor}" class="v">${call.value}</text></g>`;
}

// --- numbered balloons ------------------------------------------------------------------------------------------------------
const pr = new THREE.Vector3();
function balloons() {
  const svg = $('marks');
  if (state.mode !== 1 || state.explode < 0.72 || fly) {
    const c = callout();
    if (svg.dataset.c !== c) { svg.innerHTML = c; svg.dataset.c = c; }
    return;
  }
  svg.dataset.c = 'balloons';
  const items = GROUPS.map((g, i) => {
    const p = parts[g.names[0]];
    root.localToWorld(pr.set(...(g.anchor ?? p.center)).add(p.node.position)).project(camera);
    const x = ((pr.x + 1) / 2) * size.w;
    const y = ((1 - pr.y) / 2) * size.h;
    return { g, i, x, y, bx: x, by: y };
  });
  const cx = items.reduce((s, o) => s + o.x, 0) / items.length;
  const cy = items.reduce((s, o) => s + o.y, 0) / items.length;
  for (const o of items) {
    const dx = o.x - cx;
    const dy = o.y - cy;
    const l = Math.hypot(dx, dy) || 1;
    o.bx += (dx / l) * 30;
    o.by += (dy / l) * 30;
  }
  // push them apart so that every number stays readable and tappable
  for (let it = 0; it < 60; it++) {
    for (const a of items) {
      for (const b of items) {
        if (a === b) continue;
        const dx = a.bx - b.bx || 0.1;
        const dy = a.by - b.by;
        const l = Math.hypot(dx, dy) || 0.1;
        if (l < 31) {
          a.bx += (dx / l) * (31 - l) * 0.5;
          a.by += (dy / l) * (31 - l) * 0.5;
        }
      }
      a.bx = clamp(a.bx, 16, size.w - 16);
      a.by = clamp(a.by, 58, size.h - 16);
    }
  }
  svg.innerHTML = items.map((o) => {
    const on = state.pick === o.g;
    const off = state.pick && !on;
    return `<g class="b" data-bom="${o.i}" opacity="${off ? 0.3 : 1}"><path d="M${o.x.toFixed(1)} ${o.y.toFixed(1)}L${o.bx.toFixed(1)} ${o.by.toFixed(1)}" stroke="${o.g.color}" stroke-width="1" opacity="0.7"/><circle cx="${o.x.toFixed(1)}" cy="${o.y.toFixed(1)}" r="1.8" fill="${o.g.color}"/>
      <circle cx="${o.bx.toFixed(1)}" cy="${o.by.toFixed(1)}" r="${on ? 14 : 12}" fill="${on ? o.g.color : '#07121c'}" stroke="${o.g.color}" stroke-width="1.5"/><text x="${o.bx.toFixed(1)}" y="${(o.by + 4.4).toFixed(1)}" fill="${on ? '#04080d' : '#e6f6fc'}">${o.i + 1}</text></g>`;
  }).join('');
}

// --- panel ----------------------------------------------------------------------------------------------------------------------
const range = (id, label, value, min, max, step = 1) => `<label><span class="cap"><span>${label}</span><output id="${id}-out"></output></span>
  <input type="range" id="${id}" min="${min}" max="${max}" step="${step}" value="${value}"></label>`;
const HINTS = ['Press, turn and tilt the controls. Drag beside the model to rotate it.', '', 'The controls still work while it is cut open.', ''];

function renderPanel() {
  $('tabs').innerHTML = MODES.map((m, i) => `<button type="button" role="tab" data-mode="${i}" aria-selected="${i === state.mode}">${m}</button>`).join('');
  $('views').innerHTML = state.mode === 3 || state.mode === 1 ? '' : ['Front', 'Left', 'Right', 'Back'].map((v) => `<button type="button" data-view="${v}">${v}</button>`).join('');
  $('finish').innerHTML = state.mode === 1 ? '' : Object.entries(FINISH).map(([k, f]) => `<button type="button" data-finish="${k}" aria-label="${f.name}" aria-pressed="${state.finish === k}"><i style="background:linear-gradient(135deg,${f.swatch[0]} 50%,${f.swatch[1]} 50%)"></i></button>`).join('');
  $('hint').textContent = HINTS[state.mode];
  $('body').innerHTML = [
    () => `<div id="io"><canvas id="pad" width="152" height="152" role="img" aria-label="Stick position"></canvas><div id="keys">${KEYS.map((k) => `<span data-k="${k}">${keyLabel(k)}</span>`).join('')}</div>
      <dl><div><dt>Wheel</dt><dd id="o-wheel"></dd></div><div><dt>Analog trigger</dt><dd id="o-trig"></dd></div><div><button type="button" class="btn" id="xray" aria-pressed="${state.xray}">X-ray</button></div></dl></div>`,
    () => `${range('explode', 'Assembled to exploded', Math.round(state.explodeTo * 100), 0, 100)}<div id="list">${GROUPS.map((g, i) => `<button type="button" data-bom="${i}" aria-pressed="${state.pick === g}"><i style="background:${g.color}">${i + 1}</i>${g.name}</button>`).join('')}</div><div id="card"></div>`,
    () => `${range('cut', 'Where to cut', state.cutX, -17, 17, 0.1)}<p>At 0 you see the wheel section from your sketch: board, switches, silicone liner, then the wheel and D-pad.</p>`,
    () => `<div class="seg">${['front', 'side', 'back'].map((v) => `<button type="button" class="btn" data-sheet="${v}" aria-pressed="${state.sketchView === v}">${v[0].toUpperCase()}${v.slice(1)}</button>`).join('')}</div>${range('mix', 'Your sketch on top', Math.round(state.sketchMix * 100), 0, 100)}<p>Same scale, 4.4 pixels per millimetre. Nothing is stretched to fit.</p>`,
  ][state.mode]();
  if (state.mode === 1) renderCard();
  refresh();
}

function renderCard() {
  const g = state.pick;
  $('card').innerHTML = g
    ? `<h2>${g.name} ${g.jp ? `<span class="jp" lang="ja">${g.jp}</span>` : ''}</h2><p><span class="status ${g.status}">${STATUS[g.status]}.</span> ${g.text}</p>`
    : '<p>Tap a number or a part to see what it is.</p>';
  document.querySelectorAll('#list button').forEach((b) => b.setAttribute('aria-pressed', GROUPS[+b.dataset.bom] === g));
}

function pick(i, scroll = true) {
  const g = GROUPS[i];
  state.pick = state.pick === g ? null : g;
  if (state.pick && state.explodeTo < 0.75) setExplode(1);
  renderCard();
  if (scroll && state.pick) document.querySelector(`#list [data-bom="${i}"]`)?.scrollIntoView({ block: 'nearest', inline: 'center', behavior: calm ? 'auto' : 'smooth' });
  touch();
}

function refresh() {
  document.querySelectorAll('input[type=range]').forEach((n) => n.style.setProperty('--v', `${((n.value - n.min) / (n.max - n.min)) * 100}%`));
  const set = (id, t) => { const n = $(id); if (n && n.textContent !== t) n.textContent = t; };
  set('explode-out', `${Math.round(state.explodeTo * 100)}%`);
  set('cut-out', `${state.cutX > 0 ? '+' : ''}${state.cutX.toFixed(1)} mm`);
  set('mix-out', `${Math.round(state.sketchMix * 100)}%`);
  if (state.mode !== 0) return;
  document.querySelectorAll('#keys span').forEach((n) => n.classList.toggle('on', io.keys[n.dataset.k] > 0.5));
  const clicks = -Math.round(io.wheel / STEP);
  set('o-wheel', `${clicks > 0 ? '+' : ''}${clicks} clicks`);
  set('o-trig', `${Math.round(io.trigger * 100)}%`);
  const c = $('pad')?.getContext('2d');
  if (!c) return;
  c.clearRect(0, 0, 152, 152);
  c.lineWidth = 3;
  c.strokeStyle = '#1f4256';
  c.beginPath(); c.arc(76, 76, 70, 0, TAU); c.moveTo(6, 76); c.lineTo(146, 76); c.moveTo(76, 6); c.lineTo(76, 146); c.stroke();
  c.fillStyle = io.keys.l3 > 0.5 ? '#ffb648' : '#7fe3ff';
  c.beginPath(); c.arc(76 + io.stick[0] * 58, 76 - io.stick[1] * 58, 13, 0, TAU); c.fill();
}

function setExplode(v) {
  state.explodeTo = v;
  const n = $('explode');
  if (n) n.value = Math.round(v * 100);
  refresh();
  touch();
}

function setMode(i) {
  state.mode = i;
  state.pick = null;
  if (i !== 1) state.explodeTo = 0;
  renderPanel();
  setHolo(i === 1 || i === 2 ? 1 : 0);
  if (i === 0) look('hero');
  if (i === 1) {
    state.explodeTo = 1;
    renderPanel();
    look('boom', 1600);
  }
  if (i === 2) look('Side');
  if (i === 3) look({ front: 'Front', side: 'Side', back: 'Back' }[state.sketchView]);
  history.replaceState(null, '', `#${MODES[i].toLowerCase().replace(' ', '-')}`);
}

// --- hands on the controls ----------------------------------------------------------------------------------------------------------
const ray = new THREE.Raycaster();
const ndc = new THREE.Vector2();
const held = new Map();
const buzz = (ms) => { try { navigator.vibrate?.(ms); } catch { /* not allowed, fine */ } };

function hitAt(ev) {
  const r = canvas.getBoundingClientRect();
  ndc.set(((ev.clientX - r.left) / r.width) * 2 - 1, 1 - ((ev.clientY - r.top) / r.height) * 2);
  ray.setFromCamera(ndc, camera);
  const list = ray.intersectObjects(Object.values(parts).filter((p) => p.node.visible && !(state.xray && state.mode === 0 && p.group === 'shell')).map((p) => p.mesh), false);
  return list.find((h) => cut.distanceToPoint(h.point) >= -1e-3);
}
const toPart = (hit, p) => p.node.worldToLocal(hit.point.clone());
const side4 = (x, y) => (Math.abs(x) > Math.abs(y) ? (x > 0 ? 'e' : 'w') : y > 0 ? 'n' : 's');
/** Pointer position on the wheel plane, as an angle. */
function wheelAngle(ev) {
  const r = canvas.getBoundingClientRect();
  ndc.set(((ev.clientX - r.left) / r.width) * 2 - 1, 1 - ((ev.clientY - r.top) / r.height) * 2);
  ray.setFromCamera(ndc, camera);
  const z = parts.wheel.node.position.z + 9.5;
  const o = ray.ray.origin;
  const d = ray.ray.direction;
  const t = (z - o.z) / d.z;
  return Math.atan2(o.y + d.y * t, o.x + d.x * t);
}
const press = (k, v = 1) => {
  if (io.keys[k] === v) return;
  io.keys[k] = v;
  if (v) buzz(8);
  refresh();
  touch();
};

canvas.addEventListener('pointerdown', (ev) => {
  if (state.mode === 3 || (state.mode === 1 && state.explode > 0.05)) {
    held.set(ev.pointerId, { kind: 'pick', x: ev.clientX, y: ev.clientY });
    return;
  }
  const hit = hitAt(ev);
  if (!hit) return;
  const name = hit.object.userData.part;
  const p = parts[name];
  const q = toPart(hit, p);
  let h = null;
  if (/^btn_|^t[1-4]$/.test(name)) h = { kind: 'key', key: name };
  else if (name === 'dpad' || name === 'dpad_hub') h = { kind: 'key', key: `dpad_${side4(q.x, q.y)}` };
  else if (name === 'stick_cap') h = { kind: 'stick' };
  else if (name === 'trigger' || name === 'magnet') h = { kind: 'trigger' };
  else if (name === 'wheel' || name === 'pinion') h = { kind: 'wheel', a: wheelAngle(ev), start: io.wheel, turned: 0, side: side4(q.x, q.y) };
  if (!h) return;
  Object.assign(h, { x: ev.clientX, y: ev.clientY, t: performance.now(), moved: false });
  held.set(ev.pointerId, h);
  controls.enabled = false;
  canvas.setPointerCapture(ev.pointerId);
  if (h.kind === 'key') press(h.key);
  if (h.kind === 'wheel') h.timer = setTimeout(() => { if (!h.moved) { h.pressed = true; press(`wheel_${h.side}`); } }, 170);
  if (h.kind === 'trigger') h.ramp = true;
  $('hint').textContent = '';
  touch();
}, { capture: true });

canvas.addEventListener('pointermove', (ev) => {
  const h = held.get(ev.pointerId);
  if (!h || h.kind === 'pick') return;
  const dx = ev.clientX - h.x;
  const dy = ev.clientY - h.y;
  if (Math.hypot(dx, dy) > 5) h.moved = true;
  if (h.kind === 'stick' && h.moved) {
    // pointer movement in the plane of the front face, whatever the view
    const right = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 0);
    const up = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 1);
    const v = right.multiplyScalar(dx).addScaledVector(up, -dy);
    const s = Math.max(1, Math.hypot(v.x, v.y) / 46);
    io.stick = [v.x / 46 / s, v.y / 46 / s];
  }
  if (h.kind === 'trigger') {
    if (h.moved) {
      h.ramp = false;
      io.trigger = clamp(Math.hypot(dx, dy) / 80);
    }
  }
  if (h.kind === 'wheel' && !h.pressed) {
    const a = wheelAngle(ev);
    let d = a - h.a;
    if (d > Math.PI) d -= TAU;
    if (d < -Math.PI) d += TAU;
    h.a = a;
    h.turned += d;
    if (h.moved || Math.abs(h.turned) > 0.05) {
      h.moved = true;
      const before = Math.round(io.wheel / STEP);
      io.wheel = h.start + h.turned;
      if (Math.round(io.wheel / STEP) !== before) buzz(6);
    }
  }
  refresh();
  touch();
}, { capture: true });

function release(ev) {
  const h = held.get(ev.pointerId);
  if (!h) return;
  held.delete(ev.pointerId);
  if (h.kind === 'pick') {
    if (state.mode === 1 && Math.hypot(ev.clientX - h.x, ev.clientY - h.y) < 6) {
      const hit = hitAt(ev);
      if (hit) pick(GROUPS.indexOf(parts[hit.object.userData.part].bom));
      else if (state.pick) pick(GROUPS.indexOf(state.pick));
    }
    return;
  }
  controls.enabled = true;
  if (h.kind === 'key') setTimeout(() => press(h.key, 0), Math.max(0, 130 - (performance.now() - h.t)));
  if (h.kind === 'stick') {
    io.stick = [0, 0];
    if (!h.moved) { press('l3'); setTimeout(() => press('l3', 0), 140); }
  }
  if (h.kind === 'trigger') { h.ramp = false; io.trigger = 0; }
  if (h.kind === 'wheel') {
    clearTimeout(h.timer);
    if (h.pressed) press(`wheel_${h.side}`, 0);
    else if (h.moved) io.wheel = Math.round(io.wheel / STEP) * STEP; // settles in the detent
    else { press(`wheel_${h.side}`); setTimeout(() => press(`wheel_${h.side}`, 0), 140); }
  }
  refresh();
  touch();
}
canvas.addEventListener('pointerup', release);
canvas.addEventListener('pointercancel', release);

// keyboard: arrows D-pad, WASD stick, Q and E turn the wheel, letters and digits press buttons
const KB = { ArrowUp: 'dpad_n', ArrowDown: 'dpad_s', ArrowLeft: 'dpad_w', ArrowRight: 'dpad_e', KeyZ: 'btn_a', KeyX: 'btn_b', KeyC: 'btn_c', KeyV: 'btn_d', KeyB: 'btn_e', KeyF: 'btn_f', KeyH: 'btn_home', Digit1: 't1', Digit2: 't2', Digit3: 't3', Digit4: 't4' };
const wasd = {};
addEventListener('keydown', (ev) => {
  if (ev.target.matches('input') || $('notes').open || ev.metaKey || ev.ctrlKey || state.mode === 1 || state.mode === 3) return;
  if (KB[ev.code]) press(KB[ev.code]);
  else if (ev.code === 'KeyQ') io.wheel += STEP;
  else if (ev.code === 'KeyE') io.wheel -= STEP;
  else if (ev.code === 'Space') io.trigger = 1;
  else if (/^Key[WASD]$/.test(ev.code)) wasd[ev.code] = 1;
  else return;
  ev.preventDefault();
  keyStick();
});
addEventListener('keyup', (ev) => {
  if (KB[ev.code]) press(KB[ev.code], 0);
  if (ev.code === 'Space') io.trigger = 0;
  if (wasd[ev.code]) { wasd[ev.code] = 0; keyStick(); }
  touch();
});
function keyStick() {
  const x = (wasd.KeyD ?? 0) - (wasd.KeyA ?? 0);
  const y = (wasd.KeyW ?? 0) - (wasd.KeyS ?? 0);
  const l = Math.hypot(x, y) || 1;
  if (!held.size) io.stick = [x / l, y / l];
  refresh();
  touch();
}

document.addEventListener('input', (ev) => {
  const v = +ev.target.value;
  if (ev.target.id === 'explode') state.explodeTo = v / 100;
  if (ev.target.id === 'cut') state.cutX = v;
  if (ev.target.id === 'mix') state.sketchMix = v / 100;
  refresh();
  touch();
});
document.addEventListener('click', (ev) => {
  const el = ev.target.closest('button, g.b');
  if (!el) return;
  const d = el.dataset;
  if (d.mode) setMode(+d.mode);
  else if (d.view) look(d.view);
  else if (d.bom) pick(+d.bom, el.tagName !== 'BUTTON');
  else if (el.id === 'xray') { state.xray = !state.xray; el.setAttribute('aria-pressed', state.xray); }
  else if (d.sheet) { state.sketchView = d.sheet; renderPanel(); look({ front: 'Front', side: 'Side', back: 'Back' }[d.sheet]); }
  else if (d.finish) {
    state.finish = d.finish;
    localStorage.setItem('finish', d.finish);
    Object.values(parts).forEach((p) => dress(p, d.finish));
    renderPanel();
  } else if ('notes' in d) notes();
  else if ('close' in d) $('notes').close();
  touch();
});

function notes() {
  const li = (s) => GROUPS.filter((g) => g.status === s).map((g) => `<li><b>${g.name}.</b> ${g.text}</li>`).join('');
  $('notes').innerHTML = `<div class="in"><div class="top"><h2>Notes</h2><button type="button" class="btn" data-close>Close</button></div>
    <h3>How the scale was found</h3><p>At 4.4 pixels per millimetre four things in the sketch match real parts at once: the main board is 1.6 mm thick, the stick cap 15 mm wide, the battery 26 × 53 mm and the body as wide as a Joy-Con. The gears agree too. Their drawn radii add up to the distance between their centres.</p>
    <h3>What was tested</h3><p>All 80 solids were checked against each other in 33 positions: at rest, wheel turned through a tooth, wheel and D-pad pressed on every side, every button pressed, stick at 20° and trigger pulled. No two parts overlap, apart from screws in their threads and switch stems in their switches. Strength, feel, wiring and electronics are not tested.</p>
    <h3>Changed from the sketch</h3><ul>${li('moved')}</ul>
    <h3>Added, please check</h3><ul>${li('added')}</ul>
    <h3>Drawn and built, in mm</h3><table><tr><th>Dimension</th><th>Sketch</th><th>Model</th></tr>${COMPARE.map(([n, a, b]) => `<tr class="${Math.abs(a - b) > 1.2 ? 'off' : ''}"><td>${n}</td><td>${a.toFixed(1)}</td><td>${b.toFixed(1)}</td></tr>`).join('')}</table>
    <h3>Keyboard</h3><p>Arrows: D-pad. W A S D: stick. Q and E: wheel. Z X C V B: buttons A to E. F, H: side and home button. 1 to 4: shoulder buttons. Space: trigger.</p>
    <h3>Component data</h3><ul>${SOURCES.map(([n, u]) => `<li><a href="${u}" target="_blank" rel="noopener">${n}</a></li>`).join('')}</ul></div>`;
  $('notes').showModal();
}

// --- loop: draws only when something changed --------------------------------------------------------------------------------------------
let last = 0;
controls.addEventListener('change', touch);
controls.addEventListener('start', () => { fly = null; });
function tick(dt) {
  for (const h of held.values()) {
    if (h.ramp && io.trigger < 1) { io.trigger = clamp(io.trigger + dt * 2.2); refresh(); dirty = true; }
  }
  if (!calm) U.uTime.value += dt;
  const a = flying(dt);
  if (!a && controls.enabled) controls.update();
  const s = sweeping(dt);
  const b = follow(dt);
  const c = paint(dt);
  const turning = [...held.values()].some((h) => h.kind === 'wheel' && h.moved);
  const show = halo.material.uniforms.uShow;
  const to = turning && state.mode !== 1 ? 1 : 0;
  const d = show.value !== to;
  if (d) show.value = Math.abs(show.value - to) < 0.01 ? to : lerp(show.value, to, 1 - Math.exp(-dt * (to ? 14 : 3)));
  halo.visible = show.value > 0;
  halo.material.uniforms.uClicks.value = -Math.round(now.wheel / STEP);
  halo.material.uniforms.uAngle.value = (((-now.wheel) % TAU) + TAU) % TAU;
  U.uReactor.value = state.mode === 3 ? 0 : 0.92 + 0.08 * Math.sin(U.uTime.value * 2.1) + show.value * 0.5;
  bloom.strength = state.mode === 3 ? 0.08 : 0.34;
  
  if (a || s || b || c || d || dirty || held.size || call) rest = 0;
  dirty = a || s || b || c || d;
  rest += dt;
  if (rest > 25 || (calm && rest > 0.2)) return; // nobody is looking: save the battery
  placeFloor();
  composer.render();
  balloons();
}
let rest = 0;
const low = new THREE.Vector3();
/** The projector stays under the lowest part, whichever way the model lies. */
function placeFloor() {
  const lie = Math.abs(root.quaternion.x) + Math.abs(root.quaternion.y) + Math.abs(root.quaternion.z) > 0.5;
  low.copy(parts.case_screws.node.position).setComponent(2, parts.case_screws.node.position.z - 4);
  const y = lie ? Math.min(-24, low.applyQuaternion(root.quaternion).y - 8) : -80;
  floor.position.set(0, y, 0);
  floor.visible = state.mode < 2;
}
let slow = 0;
function frame(t) {
  const dt = Math.min(0.05, (t - last) / 1000 || 0);
  last = t;
  slow = Math.max(0, slow + (dt > 0.027 && rest < 20 ? 1 : -0.5));
  if (slow > 50 && quality > 1) { quality -= 0.5; slow = 0; size = { w: 0, h: 0 }; const f = fly; resize(); if (f) fly = f; }
  tick(dt);
  requestAnimationFrame(frame);
}

load().then(() => {
  buildSheets();
  pose();
  $('loading').remove();
  resize();
  setMode(Math.max(0, MODES.findIndex((m) => `#${m.toLowerCase().replace(' ', '-')}` === location.hash)));
  if (fly) fly.t = 0.999;
  if (state.mode !== 1) {
    state.holo = 1;
    U.uFrom.value = U.uTo.value = 1;
    setHolo(0, 2000);
  }
  requestAnimationFrame(frame);
});
window.app = { state, io, now, parts, model, setMode, look, tick, pick, camera, controls, renderer, touch };
