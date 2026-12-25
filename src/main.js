import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { css, DEPTH_MAX, temper } from './colors.js';
import wear from './data/wear.json';
import summary from './data/summary.json';
import { COGS, cogZ, Drivetrain } from './drivetrain.js';
import { SOURCES, TEXT } from './i18n.js';
import { decodeWear, P } from './physics.js';

const $ = (id) => document.getElementById(id);
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const lerp = (a, b, t) => a + (b - a) * t;
const ease = (t) => t * t * (3 - 2 * t);
const TAU = Math.PI * 2;

// --- state ------------------------------------------------------------------------------
const state = { step: 0, lang: localStorage.getItem('lang') === 'en' ? 'en' : 'pl', playing: !calm, T0: 1000, speed: 1, plan: 'one' };
let t = TEXT[state.lang];
const num = (v, d = 2) => v.toLocaleString(state.lang === 'pl' ? 'pl-PL' : 'en-GB', { minimumFractionDigits: d, maximumFractionDigits: d });
const pct = (e, d = 2) => `${num(e * 100, d)}%`;

// --- renderer -----------------------------------------------------------------------------
const canvas = $('view');
const stage = $('stage');
let renderer;
try {
  renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
} catch (error) {
  $('loading').textContent = t.noWebgl;
  throw error;
}
renderer.toneMapping = THREE.NeutralToneMapping;
renderer.toneMappingExposure = 1.05;
renderer.autoClear = false;
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(22, 1, 5, 6000);
const lensCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 1, 400);
const controls = new OrbitControls(camera, canvas);
controls.enableDamping = true;
controls.dampingFactor = 0.12;
controls.enablePan = false;
controls.rotateSpeed = 0.7;
controls.minPolarAngle = 0.5;
controls.maxPolarAngle = 2.5;

/** Workshop light: long tubes give steel its streaks, the green walls tint it. */
function studio() {
  const s = new THREE.Scene();
  const box = (w, h, d, x, y, z, color, power) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(power) }));
    m.position.set(x, y, z);
    m.lookAt(0, 0, 0);
    s.add(m);
  };
  s.background = new THREE.Color(0x7d8874);
  box(12, 1.4, 0.1, 0, 9, 3, 0xffffff, 9);
  box(12, 1.4, 0.1, -3, 7, -7, 0xfff4e2, 6);
  box(3, 9, 0.1, -10, 2, 5, 0xffffff, 4.2);
  box(2, 9, 0.1, 10, 1, 4, 0xe8f0ff, 3.2);
  box(9, 5, 0.1, 1, 1, 13, 0xffffff, 0.9);
  box(20, 20, 0.1, 0, -10, 0, 0x3d4437, 1);
  const g = new THREE.PMREMGenerator(renderer);
  const env = g.fromScene(s, 0.035).texture;
  g.dispose();
  return env;
}
scene.environment = studio();
const key = new THREE.DirectionalLight(0xffffff, 1.5);
key.position.set(-120, 260, 300);
scene.add(key);

const cogs = decodeWear(wear);
const drive = new Drivetrain(cogs);
scene.add(drive.root);

// --- what every step shows -------------------------------------------------------------------
const rp = () => cogs[drive.gear].rp;
const zc = () => cogZ(drive.gear);
const linkMid = () => {
  // an outer link of the straight upper run, just off the cassette
  let i = drive.sim.head - 2;
  if (((i % 2) + 2) % 2) i--;
  const n = drive.pos.length / 3;
  const a = 3 * (((i % n) + n) % n);
  const b = 3 * ((((i + 1) % n) + n) % n);
  const p = drive.pos;
  return { a, b, x: (p[a] + p[b]) / 2, y: (p[a + 1] + p[b + 1]) / 2, z: (p[a + 2] + p[b + 2]) / 2 };
};

const VIEWS = [
  { // whole drivetrain
    near: 1, others: 1, speed: 7, gear: 3, chain: 0, cog: 0,
    frame: (w, h) => (w / h > 1.25
      ? { x: 185, y: -48, z: 0, w: 640, h: 330, dir: [-0.62, 0.2, 1] }
      : { x: 88, y: -44, z: 0, w: 262, h: 275, dir: [-2.1, 0.5, 1], fov: 40 }),
  },
  { // one joint
    near: 0, others: 0, speed: 0, gear: 2, chain: 0, cog: 0, demo: 0.01, dims: true,
    frame: () => { const m = linkMid(); return { x: m.x + (size.h < 330 ? 6 : 0), y: m.y, z: m.z, w: 33, h: 15, dir: [0, 0.1, 1], follow: true, below: size.w < size.h * 1.1 }; },
    lens: () => { const p = drive.pos; const m = linkMid(); return { x: p[m.a], y: p[m.a + 1], w: 6.6, up: 0 }; },
  },
  { // climb
    near: 0, others: 0, speed: 0.55, gear: 2, chain: 0, cog: 0, demo: 0.01, circles: true, dots: true,
    frame: () => ({ x: -rp() * 0.12, y: rp() * 0.62, z: zc(), w: Math.min(70, rp() * 2.2), h: 48, dir: [-0.05, 0.05, 1] }),
    lens: () => { const a = -1.25 * drive.sim.tau; return { x: Math.sin(a) * rp(), y: Math.cos(a) * rp(), w: 9.5, up: 0 }; },
  },
  { // load
    near: 0, others: 0, speed: 0.55, gear: 2, chain: 0.01, cog: 0, demo: 0.01, forces: true,
    frame: () => ({ x: -rp() * 0.22, y: rp() * 0.6, z: zc(), w: Math.min(68, rp() * 2.1), h: 48, dir: [-0.05, 0.05, 1] }),
  },
  { // wear
    near: 0, others: 0, speed: 0.45, gear: 0, chain: 0, cog: 0, linked: true, demo: 0.012, ghost: true,
    frame: () => ({ x: rp() * 0.2, y: rp() * 0.5, z: zc(), w: Math.min(66, rp() * 2.6), h: 44, dir: [-0.05, 0.05, 1] }),
    lens: () => {
      // rides along with a free tooth, all teeth are the same so the hand over is invisible
      const { tau, psi } = drive.sim;
      const a = Math.round((1.1 - psi) / tau) * tau + psi;
      const x = 4.1;
      const y = rp() - 0.9;
      return { x: Math.cos(a) * x + Math.sin(a) * y, y: -Math.sin(a) * x + Math.cos(a) * y, w: 4.8, up: a };
    },
  },
  { // skip
    near: 0, others: 0, speed: 1.6, gear: 1, chain: 0, cog: 0.012, dots: true,
    frame: () => ({ x: -rp() * 0.1, y: rp() * 0.42, z: zc(), w: Math.min(80, rp() * 2.7), h: 58, dir: [-0.05, 0.05, 1] }),
  },
  { // what to do
    near: 1, others: 1, speed: 1.6, gear: 1, chain: 0, cog: 0.015,
    frame: () => ({ x: 10, y: -20, z: 0, w: 175, h: 172, dir: [-0.7, 0.3, 1] }),
  },
  { // free play
    near: 0, others: 0, speed: 0.6, gear: 1, chain: 0.0075, cog: 0.0075, forces: true, ghost: true, circles: true,
    frame: () => ({ x: -rp() * 0.1, y: rp() * 0.5, z: zc(), w: Math.min(84, rp() * 2.5), h: 56, dir: [-0.05, 0.05, 1] }),
    lens: () => VIEWS[4].lens(),
  },
];
const LAST = VIEWS.length - 1;

// --- camera ------------------------------------------------------------------------------------
let size = { w: 1, h: 1 };
const BASE_FOV = 22;
let quality = 2; // highest pixel ratio, lowered when frames are late
let fly = null;
const target = new THREE.Vector3();
let lastFocus = null;

function goal() {
  const f = VIEWS[state.step].frame(size.w, size.h);
  // keep the subject clear of the header and of the gear selector
  const top = f.below ? lensSize() + 90 : 50;
  const bottom = f.below ? 40 : 10;
  const free = Math.max(120, size.h - top - bottom);
  const fov = f.fov ?? BASE_FOV;
  const tan = Math.tan((fov * Math.PI) / 360);
  const perH = (f.h * size.h) / free;
  const dist = Math.max(perH / (2 * tan), f.w / (2 * tan * camera.aspect));
  const visible = 2 * dist * tan;
  const dir = new THREE.Vector3(...f.dir).normalize();
  const to = new THREE.Vector3(f.x, f.y - (visible * (bottom - top)) / 2 / size.h, f.z);
  return { to, pos: dir.multiplyScalar(dist).add(to), focus: new THREE.Vector3(f.x, f.y, f.z), follow: f.follow, dist, fov };
}

function flyTo(ms = 1100) {
  const g = goal();
  controls.minDistance = g.dist * 0.3;
  controls.maxDistance = g.dist * 2.2;
  fly = { t: 0, ms: calm ? 1 : ms, p0: camera.position.clone(), t0: target.clone(), v0: camera.fov };
  lastFocus = null;
}

function moveCamera(dt) {
  if (fly) {
    const g = goal();
    fly.t = Math.min(1, fly.t + (dt * 1000) / fly.ms);
    const k = ease(fly.t);
    camera.position.lerpVectors(fly.p0, g.pos, k);
    target.lerpVectors(fly.t0, g.to, k);
    camera.fov = lerp(fly.v0, g.fov, k);
    camera.updateProjectionMatrix();
    controls.target.copy(target);
    camera.lookAt(target);
    if (fly.t >= 1) {
      fly = null;
      controls.update();
      lastFocus = g.focus;
    }
    return;
  }
  const g = goal();
  if (g.follow && lastFocus) {
    const d = g.focus.clone().sub(lastFocus);
    controls.target.add(d);
    camera.position.add(d);
  }
  lastFocus = g.focus;
  controls.update();
  target.copy(controls.target);
}
controls.addEventListener('start', () => { fly = null; });

function resize() {
  const w = stage.clientWidth;
  const h = stage.clientHeight;
  if (!w || !h || (w === size.w && h === size.h)) return;
  size = { w, h };
  renderer.setPixelRatio(Math.min(devicePixelRatio, quality));
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  $('marks').setAttribute('viewBox', `0 0 ${w} ${h}`);
  if (drive.placed) flyTo(1);
}
new ResizeObserver(resize).observe(stage);

// --- lens ------------------------------------------------------------------------------------------
const lensBox = $('lens');
let lensRect = null;
const lensSize = () => Math.round(Math.max(104, Math.min(size.w * 0.42, size.h * 0.46, 280)));
function drawLens(view) {
  const on = !!view.lens && !fly;
  lensBox.hidden = !on;
  if (!on) return;
  const s = lensSize();
  const left = size.w - s - 12;
  const top = 58;
  lensBox.style.cssText = `left:${left}px;top:${top}px;width:${s}px;height:${s + 24}px`;
  const f = view.lens();
  lensRect = { left, top, s, h: s + 24, f };
  const bar = f.w > 8 ? 1 : 0.5;
  lensBox.querySelector('i').style.width = `${(bar / f.w) * s}px`;
  lensBox.querySelector('b').textContent = `${num(bar, bar < 1 ? 1 : 0)} mm`;
  lensCam.left = lensCam.bottom = -f.w / 2;
  lensCam.right = lensCam.top = f.w / 2;
  lensCam.up.set(Math.sin(f.up), Math.cos(f.up), 0);
  lensCam.position.set(f.x, f.y, zc() + 200);
  lensCam.lookAt(f.x, f.y, 0);
  lensCam.updateProjectionMatrix();
  // three.js wants the box in css pixels from the bottom left
  const y = size.h - top - s + 2;
  renderer.setScissorTest(true);
  renderer.setScissor(left + 2, y, s - 4, s - 4);
  renderer.setViewport(left + 2, y, s - 4, s - 4);
  renderer.setClearColor(0xe9ece1, 1);
  renderer.clear();
  renderer.render(scene, lensCam);
  renderer.setScissorTest(false);
  renderer.setViewport(0, 0, size.w, size.h);
}

// --- labels pinned to the scene ----------------------------------------------------------------------
const pv = new THREE.Vector3();
const px = (x, y, z) => {
  pv.set(x, y, z).project(camera);
  return [((pv.x + 1) / 2) * size.w, ((1 - pv.y) / 2) * size.h];
};
const INK = '#20261d';
const LEAD = '#b23212';
const BLUE = '#14407d';

function dimension(p0, p1, text, color) {
  const [x0, y0] = p0;
  const [x1, y1] = p1;
  // just below the plates, which reach 4.3 mm under the joints
  const y = Math.max(y0, y1) + (Math.hypot(x1 - x0, y1 - y0) / P) * 4.3 + 30;
  const a = 5;
  return `<g stroke="${color}" fill="none" stroke-width="1.5"><path d="M${x0} ${y0}V${y + 5}M${x1} ${y1}V${y + 5}M${x0} ${y}H${x1}"/>
    <path fill="${color}" stroke="none" d="M${x0} ${y}l${2 * a} ${-a * 0.7}v${1.4 * a}zM${x1} ${y}l${-2 * a} ${-a * 0.7}v${1.4 * a}z"/></g>
    <text x="${(x0 + x1) / 2}" y="${y - 7}" fill="${color}" text-anchor="middle">${text}</text>`;
}
const tag = ([x, y], text, color, anchor = 'start') => `<text x="${x}" y="${y}" fill="${color}" text-anchor="${anchor}">${text}</text>`;

function drawMarks(view) {
  let out = '';
  if (!fly) {
    if (view.dims) {
      const m = linkMid();
      const p = drive.pos;
      const n = p.length;
      const next = ((m.b / 3 + 1) * 3) % n;
      const at = (k) => px(p[k], p[k + 1], p[k + 2] + 0.9);
      const e = drive.eChain;
      out += dimension(at(m.b), at(m.a), `${num(P * (1 + 2 * e))} mm`, LEAD);
      out += dimension(at(next), at(m.b), `${num(P)} mm`, INK);
    }
    const z = zc() + 1;
    if (view.forces && state.step === 3) {
      // the two largest tooth forces, as a share of the tension
      const s = drive.sim;
      const list = [];
      for (let i = 0; i < s.n; i++) list.push([Math.hypot(s.F[2 * i], s.F[2 * i + 1]) / s.T0, i]);
      list.sort((a, b) => b[0] - a[0]);
      for (const [N, i] of list.slice(0, 2)) {
        if (N < 0.06) continue;
        const l = N * 26 + 2.6;
        const f = Math.hypot(s.F[2 * i], s.F[2 * i + 1]);
        const q = px(s.C[2 * i] + (s.F[2 * i] / f) * l, s.C[2 * i + 1] + (s.F[2 * i + 1] / f) * l, z);
        out += tag([Math.max(24, q[0]), q[1] + 5], `${num(N * 100, 0)}%`, BLUE, 'middle');
      }
    }
  }
  const box = view.lens && !fly && lensRect;
  if (box) {
    const { left, top, s, h, f } = box;
    out = `<clipPath id="free"><path clip-rule="evenodd" d="M0 0H${size.w}V${size.h}H0zM${left} ${top}v${h}h${s}v${-h}z"/></clipPath><g clip-path="url(#free)">${out}`;
    if (f.up === 0) {
      const z = zc() + 0.9;
      const a = px(f.x - f.w / 2, f.y + f.w / 2, z);
      const b = px(f.x + f.w / 2, f.y - f.w / 2, z);
      out += `<path d="M${a[0]} ${a[1]}H${b[0]}V${b[1]}H${a[0]}zM${b[0]} ${a[1]}L${Math.max(b[0], left)} ${Math.min(a[1], top + h)}" fill="none" stroke="${INK}" stroke-width="1.5"/>`;
    }
    out += '</g>';
  }
  $('marks').innerHTML = out;
}

// --- live chart of tooth loads -------------------------------------------------------------------------
function drawBars() {
  const c = $('bars');
  if (!c) return;
  const w = c.clientWidth;
  const h = c.clientHeight;
  const dpr = Math.min(devicePixelRatio, 3);
  if (c.width !== Math.round(w * dpr) || c.height !== Math.round(h * dpr)) {
    c.width = Math.round(w * dpr);
    c.height = Math.round(h * dpr);
  }
  const g = c.getContext('2d');
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.clearRect(0, 0, w, h);
  g.font = '500 13px Barlow, sans-serif';
  const left = 34;
  const bottom = h - 20;
  const top = 20;
  const y = (v) => bottom - (v / 0.85) * (bottom - top);
  g.fillStyle = '#545c4e';
  g.strokeStyle = '#c3cab6';
  g.lineWidth = 1;
  g.textAlign = 'right';
  for (const v of [0, 0.25, 0.5, 0.75]) {
    g.beginPath();
    g.moveTo(left, y(v) + 0.5);
    g.lineTo(w, y(v) + 0.5);
    g.stroke();
    g.fillText(num(v * 100, 0), left - 7, y(v) + 4);
  }
  g.fillText(t.bars.axis, w, h - 3);
  const count = Math.min(9, Math.ceil(cogs[drive.gear].z * 0.46));
  const step = (w - left) / (count + 0.4);
  const bars = (s, paint) => {
    for (let i = 0; i < s.n; i++) {
      const N = Math.hypot(s.F[2 * i], s.F[2 * i + 1]) / s.T0;
      if (N < 0.004) continue;
      // teeth travel to the right, towards the upper run, where they let go of the chain
      const pos = -Math.atan2(s.X[2 * i], s.X[2 * i + 1]) / s.tau;
      const x = w - (pos + 0.75) * step;
      if (x > left + 2) paint(x, N);
    }
  };
  g.save();
  g.beginPath();
  g.rect(left, 0, w - left, h);
  g.clip();
  g.fillStyle = '#c23b1a';
  bars(drive.sim, (x, N) => g.fillRect(x - step * 0.26, y(N), step * 0.52, bottom - y(N)));
  g.strokeStyle = INK;
  g.lineWidth = 2;
  bars(drive.ref, (x, N) => g.strokeRect(x - step * 0.36, y(N), step * 0.72, bottom - y(N)));
  g.restore();
  // legend
  g.textAlign = 'left';
  g.fillStyle = '#c23b1a';
  g.fillRect(left, 1, 11, 11);
  g.fillStyle = INK;
  g.fillText(t.bars.now, left + 16, 11);
  const x2 = left + 26 + g.measureText(t.bars.now).width + 12;
  g.strokeStyle = INK;
  g.lineWidth = 2;
  g.strokeRect(x2 + 1, 2, 10, 9);
  g.fillText(t.bars.ref, x2 + 17, 11);
}

// --- panel -----------------------------------------------------------------------------------------------
const MAX = 0.015;
const level = (e) => Math.round(e / wear.step);
const sum = () => summary[drive.gear];
const blend = (a, e) => {
  const f = Math.min(e / wear.step, a.length - 1);
  const i = Math.min(Math.floor(f), a.length - 2);
  return lerp(a[i], a[i + 1], f - i);
};

const slider = (id, label, value, cls = '') => `<label class="slider ${cls}"><span class="cap"><span>${label}</span><output id="${id}-out"></output></span>
  <input id="${id}" type="range" min="0" max="${MAX * 1e4}" step="1" value="${value * 1e4}" style="--v:${(value / MAX) * 100}%"></label>
  <div class="ticks" aria-hidden="true">${[0, 0.005, 0.0075, 0.01, 0.015].map((v) => `<span style="left:${(v / MAX) * 100}%">${num(v * 100, v === 0.0075 ? 2 : v ? 1 : 0)}</span>`).join('')}</div>`;
const facts = (rows) => `<dl class="facts">${rows.map(([k, id, c = '']) => `<div><dt>${k}</dt><dd id="${id}" class="${c}"></dd></div>`).join('')}</dl>`;
const loads = () => `<div class="choice" role="group">${[500, 1000].map((v) => `<button type="button" data-load="${v}" aria-pressed="${state.T0 === v}">${t.loads[v]}</button>`).join('')}</div>`;
const scale = () => `<div class="scale"><span>${t.depthScale}</span><span>0</span><i style="background:linear-gradient(to right,${Array.from({ length: 9 }, (_, i) => css(temper((i / 8) * DEPTH_MAX))).join(',')})"></i><span>${num(DEPTH_MAX)}</span></div>`;

function table() {
  const cell = (v) => `<td class="s${v}">${t.status[v]}</td>`;
  const rows = summary.map((r) => [r.z, r.skip[1000][15], r.three.skip[1000]]);
  const small = rows.filter((r) => r[1] || r[2]);
  const big = rows.filter((r) => !r[1] && !r[2]);
  const head = (v) => `<th><button type="button" data-plan="${v}" aria-pressed="${state.plan === v}">${t.table[v]}</button></th>`;
  return `<table><thead><tr><th>${t.table.cog}</th>${head('one')}${head('three')}</tr></thead><tbody>
    ${small.map((r) => `<tr><td>${r[0]}T</td>${cell(r[1])}${cell(r[2])}</tr>`).join('')}
    <tr><td>${big[0][0]}–${big[big.length - 1][0]}T</td>${cell(0)}${cell(0)}</tr></tbody></table>
    <p class="note">${t.advice}</p>`;
}

function renderPanel() {
  const s = t.steps[state.step];
  const c = drive.eChain;
  const k = drive.eCog;
  const body = [
    () => '',
    () => slider('chain', s.slider, c) + facts([[t.r.outer, 'f-outer', 'lead'], [t.r.inner, 'f-inner'], [t.r.play, 'f-play', 'lead']]),
    () => slider('chain', s.slider, c) + facts([[t.r.climb, 'f-climb', 'lead'], [t.r.climbNow, 'f-now']]) + `<ul class="key"><li>${t.labels.pitch}</li><li class="lead">${t.labels.actual}</li></ul><p class="note">${t.r.formula}</p>`,
    () => slider('chain', s.slider, c) + facts([[t.r.peak, 'f-peak', 'lead'], [t.r.two, 'f-two']]) + `<canvas id="bars" role="img" aria-label="${t.bars.unit}"></canvas>`,
    () => slider('chain', s.slider, c) + scale() + `<div class="row">${facts([[t.r.depth, 'f-depth']])}<ul class="key"><li>${t.labels.newOutline}</li></ul></div>`,
    () => loads() + slider('cog', s.slider, k, 'cog') + facts([[t.r.status, 'f-status'], [t.r.skips, 'f-skips', 'lead']]),
    table,
    () => slider('chain', s.chain, c) + slider('cog', s.cog, k, 'cog') + loads() + scale() + `<button type="button" class="link" data-about>${t.info}</button>`,
  ][state.step]();
  $('copy').innerHTML = `<h1>${s.h}</h1>${s.p ? `<p>${s.p}</p>` : ''}${body}`;
  $('copy').scrollTop = 0;
  $('back').textContent = t.back;
  $('back').disabled = state.step === 0;
  $('next').textContent = s.next ?? t.next;
  $('next').disabled = state.step === LAST;
  $('steps').innerHTML = VIEWS.map((_, i) => `<li><button type="button" data-step="${i}" aria-label="${i + 1}. ${t.steps[i].h}" ${i === state.step ? 'aria-current="step"' : ''}></button></li>`).join('');
  $('brand').textContent = t.title;
  $('lens-name').textContent = t.lens;
  $('lang').innerHTML = ['pl', 'en'].map((l) => `<button type="button" lang="${l}" data-lang="${l}" aria-pressed="${l === state.lang}">${l.toUpperCase()}</button>`).join('');
  document.documentElement.lang = state.lang;
  document.title = t.title;
  renderDeck();
  refresh();
}

function renderDeck() {
  $('play').innerHTML = state.playing ? '<svg viewBox="0 0 20 20"><path d="M4 3h4v14H4zM12 3h4v14h-4z"/></svg>' : '<svg viewBox="0 0 20 20"><path d="M5 2.5v15l12-7.5z"/></svg>';
  $('play').setAttribute('aria-label', state.playing ? t.pause : t.play);
  $('play').hidden = VIEWS[state.step].speed === 0;
  $('cogs').hidden = state.step === 1;
  $('cogs').setAttribute('aria-label', t.gearHint);
  $('cogs').innerHTML = COGS.map((z, i) => `<button type="button" role="radio" data-cog="${i}" aria-checked="${i === drive.gear}" aria-label="${t.gear(COGS.length - i, z)}"><span class="bar" style="height:${8 + z * 0.8}px"></span><span class="n">${z}</span></button>`).reverse().join('');
}

/** Everything in the panel that depends on the sliders. */
function refresh() {
  const e = drive.eChain;
  const set = (id, html) => { const n = $(id); if (n) n.innerHTML = html; };
  for (const [id, v] of [['chain', e], ['cog', drive.eCog]]) {
    const n = $(id);
    if (!n) continue;
    n.value = v * 1e4;
    n.style.setProperty('--v', `${(v / MAX) * 100}%`);
    n.setAttribute('aria-valuetext', pct(v));
    set(`${id}-out`, pct(v));
  }
  const mm = (v, d) => `${num(v, d)} mm`;
  set('f-outer', mm(P * (1 + 2 * e)));
  set('f-inner', mm(P));
  set('f-play', mm(P * e));
  set('f-climb', mm(e * rp()));
  const share = (a) => `${num(a[0] * 100, 0)}% → ${num(blend(a, e) * 100, 0)}% <small>${t.r.ofT}</small>`;
  set('f-peak', share(sum().peak));
  set('f-two', share(sum().two));
  set('f-depth', `${mm(blend(sum().depth, drive.eCog))} <small>${COGS[drive.gear]}T</small>`);
  const v = sum().skip[state.T0][level(drive.eCog)];
  set('f-status', `<span class="s${v}">${t.status[v]}</span> <small>${COGS[drive.gear]}T</small>`);
  document.querySelectorAll('#cogs .bar').forEach((b) => {
    const i = +b.parentNode.dataset.cog;
    const d = drive.threeChains ? summary[i].three.depth : blend(summary[i].depth, drive.eCog);
    b.style.background = d > 0.004 ? css(temper(d)) : '';
  });
}

// --- moving between steps ------------------------------------------------------------------------------------
let demo = null;
function goTo(step, first) {
  state.step = Math.max(0, Math.min(LAST, step));
  const v = VIEWS[state.step];
  history.replaceState(null, '', `#${state.step + 1}`);
  state.T0 = 1000;
  state.plan = 'one';
  drive.T0 = state.step >= 5 ? 1000 : 500;
  Object.assign(drive.show, { circles: !!v.circles, ghost: !!v.ghost, forces: !!v.forces, dots: !!v.dots });
  drive.setGear(v.gear);
  const start = v.demo && !calm ? 0 : v.demo ?? v.chain;
  drive.setWear({ eChain: start, eCog: v.linked ? start : v.cog, three: false }, true);
  demo = v.demo && !calm ? { t: -1.2, to: v.demo, linked: v.linked } : null;
  renderPanel();
  resize();
  flyTo(first ? 1 : 1100);
}

function applySlider(id, e) {
  demo = null;
  const v = VIEWS[state.step];
  if (id === 'chain') drive.setWear({ eChain: e, eCog: v.linked ? e : drive.eCog });
  else drive.setWear({ eCog: e });
  refresh();
}

let pending = null;
document.addEventListener('input', (ev) => {
  if (ev.target.type === 'range') pending = [ev.target.id, ev.target.value / 1e4];
});
document.addEventListener('click', (ev) => {
  const b = ev.target.closest('button');
  if (!b) return;
  const d = b.dataset;
  if (b.id === 'next') goTo(state.step + 1);
  else if (b.id === 'back') goTo(state.step - 1);
  else if (d.step) goTo(+d.step);
  else if (b.id === 'play') { state.playing = !state.playing; renderDeck(); refresh(); }
  else if (d.cog) {
    drive.setGear(+d.cog);
    renderDeck();
    refresh();
    if (state.step > 1 && state.step !== 6) flyTo(900);
  } else if (d.lang) {
    state.lang = d.lang;
    localStorage.setItem('lang', d.lang);
    t = TEXT[d.lang];
    renderPanel();
  } else if (d.load) {
    state.T0 = +d.load;
    drive.setLoad(state.T0);
    document.querySelectorAll('[data-load]').forEach((n) => n.setAttribute('aria-pressed', n === b));
    refresh();
  } else if (d.plan) {
    state.plan = d.plan;
    drive.setWear({ three: d.plan === 'three' });
    document.querySelectorAll('[data-plan]').forEach((n) => n.setAttribute('aria-pressed', n === b));
    refresh();
  } else if ('about' in d) openAbout();
  else if ('close' in d) $('about').close();
});
document.addEventListener('keydown', (ev) => {
  if (ev.target.matches('input') || $('about').open) return;
  if (ev.key === 'ArrowRight') goTo(state.step + 1);
  if (ev.key === 'ArrowLeft') goTo(state.step - 1);
  if (ev.key === ' ' && ev.target === canvas) $('play').click();
});

function openAbout() {
  $('about').innerHTML = `<div class="in"><div class="top"><h2>${t.info}</h2><button type="button" data-close>${t.close}</button></div>
    ${t.about.map(([h, p]) => `<h3>${h}</h3><p>${p}</p>`).join('')}
    <h3>${t.sources}</h3><ul>${SOURCES.map(([n, u]) => `<li><a href="${u}" target="_blank" rel="noopener">${n}</a></li>`).join('')}</ul></div>`;
  $('about').showModal();
}

// --- loop -------------------------------------------------------------------------------------------------------
let last = 0;
let late = 0;
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000 || 0);
  last = now;
  late = Math.max(0, late + (dt > 0.026 ? 1 : -0.5));
  if (late > 45 && quality > 1) {
    quality -= 0.5;
    late = 0;
    renderer.setPixelRatio(Math.min(devicePixelRatio, quality));
  }
  tick(dt);
  requestAnimationFrame(frame);
}

function tick(dt) {
  const v = VIEWS[state.step];
  if (pending) {
    applySlider(...pending);
    pending = null;
  }
  if (demo) {
    demo.t += dt / 2.4;
    if (demo.t >= 0) {
      const e = ease(Math.min(1, demo.t)) * demo.to;
      drive.setWear({ eChain: e, eCog: demo.linked ? e : drive.eCog });
      refresh();
      if (demo.t >= 1) demo = null;
    }
  }
  const k = 1 - Math.exp(-dt * 6);
  drive.near = lerp(drive.near, v.near, k);
  drive.others = lerp(drive.others, v.others, k);
  if (Math.abs(drive.near - v.near) < 0.01) drive.near = v.near;
  if (Math.abs(drive.others - v.others) < 0.01) drive.others = v.others;
  drive.update(dt, state.playing ? v.speed : 0);
  moveCamera(dt);
  renderer.setClearColor(0, 0);
  renderer.clear();
  renderer.render(scene, camera);
  drawLens(v);
  drawMarks(v);
  if (state.step === 3) drawBars();
  const jumps = $('f-skips');
  if (jumps) jumps.textContent = drive.skips;
  const now = $('f-now');
  if (now && drive.sim.climb > -1) now.textContent = `${num(Math.max(0, drive.sim.climb))} mm`;
}

drive.load().then(() => {
  $('loading').remove();
  goTo((parseInt(location.hash.slice(1), 10) || 1) - 1, true);
  requestAnimationFrame(frame);
});
window.app = { state, drive, goTo, tick, camera, controls, renderer };
