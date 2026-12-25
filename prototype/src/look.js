// The look: polished metal in a dark workshop, a hologram when it comes apart.
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';

const lin = (hex) => new THREE.Color(hex);

// --- finishes: [colour, metalness, roughness, clearcoat] ---------------------------------------
export const FINISH = {
  red: { name: 'Red and gold', swatch: ['#a30d16', '#e2a94c'], body: [0xa50c16, 0.6, 0.3, 1], accent: [0xe3a545, 1, 0.23, 0], dark: [0x4a525c, 0.95, 0.27, 0.3] },
  titanium: { name: 'Titanium', swatch: ['#2a3038', '#b9c3cd'], body: [0x3a434d, 0.88, 0.33, 0.7], accent: [0xaab4be, 1, 0.24, 0], dark: [0x39414b, 0.95, 0.27, 0.3] },
};
const INNER = {
  rubber: [0x1a1d21, 0.1, 0.5, 0], plastic: [0xcfc3a2, 0, 0.5, 0], board: [0x0a6b2c, 0.1, 0.45, 0.6], switch: [0x1c5fd6, 0.3, 0.35, 0.4], stem: [0x9fb4cc, 0.9, 0.3, 0],
  chip: [0x101317, 0.2, 0.4, 0], encoder: [0x7a2ee0, 0.3, 0.35, 0.4], silicone: [0xd01f2a, 0, 0.42, 0.2], battery: [0x5560c8, 0.75, 0.36, 0], sensor: [0x5560c8, 0.3, 0.35, 0],
  metal: [0xc3cad1, 1, 0.25, 0], foam: [0x2a2f36, 0, 0.95, 0], clear: [0xffe0a0, 0, 0.2, 0.5],
};
// hologram colours keep the colour code of the sketch
export const NEON = {
  shell: 0x3cc8ff, control: 0xffae3d, rubber: 0x8fb6c8, plastic: 0xffe3a6, board: 0x28f070, switch: 0x3a86ff, stem: 0x9cc8ff, chip: 0x86a8b8,
  encoder: 0xb05cff, silicone: 0xff4452, battery: 0x8c98ff, sensor: 0x8c98ff, metal: 0xa8c6d6, foam: 0x55707e, clear: 0xffd070,
};
export const neonCss = (g) => `#${NEON[g].toString(16).padStart(6, '0')}`;

/** Uniforms shared by all parts. A sweep turns metal into light along the body. */
export const U = {
  uTime: { value: 0 }, uSweep: { value: 200 }, uFrom: { value: 0 }, uTo: { value: 0 }, uBand: { value: 0 }, uReactor: { value: 1 }, uCut: { value: -1000 },
};

const GLYPH = { btn_a: 1, btn_b: 1, btn_c: 1, btn_d: 1, btn_e: 1, wheel: 2, light_pipe: 3 };

export function material(part, cut) {
  const m = new THREE.MeshPhysicalMaterial({ side: THREE.DoubleSide, transparent: true, clippingPlanes: [cut], polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 });
  m.userData = { uTint: { value: lin(NEON[part.group]) }, uForce: { value: 0 }, uRim: { value: 0.9 }, uHot: { value: 0 }, uGlyph: { value: GLYPH[part.name] ?? 0 }, uSpill: { value: part.group === 'control' || part.group === 'shell' ? 1 : 0 } };
  m.customProgramCacheKey = () => 'part';
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, U, m.userData);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vCad; varying vec3 vWorld;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvCad = position; vWorld = (modelMatrix * vec4(position, 1.0)).xyz;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
      varying vec3 vCad; varying vec3 vWorld;
      uniform float uTime, uSweep, uFrom, uTo, uBand, uReactor, uCut, uForce, uRim, uHot, uGlyph, uSpill; uniform vec3 uTint;`)
      .replace('#include <opaque_fragment>', `
      vec3 eye = normalize(vViewPosition);
      float rim = pow(clamp(1.0 - abs(dot(normal, eye)), 0.0, 1.0), 2.1); // never a negative base: that is NaN, and bloom spreads it
      float passed = smoothstep(-3.0, 3.0, uSweep - vCad.y);
      float holo = max(mix(uFrom, uTo, passed), uForce);
      float raster = 0.88 + 0.12 * sin(vCad.y * 7.0 - uTime * 3.0);
      vec3 light = uTint * (0.03 + 0.1 * max(0.0, dot(normal, vec3(-0.35, 0.65, 0.67))) + 1.15 * rim) * raster;
      outgoingLight = mix(outgoingLight, light, holo);
      // engraved letters and the 36 ticks of the wheel glow from within
      float lit = 0.0;
      if (uGlyph > 0.5 && uGlyph < 1.5) lit = 1.0 - smoothstep(0.01, 0.05, abs(vCad.z - 11.6));
      if (uGlyph > 1.5 && uGlyph < 2.5) { float r = length(vCad.xy); lit = 1.5 * (1.0 - smoothstep(0.005, 0.03, abs(vCad.z - 9.35))) * step(12.7, r) * step(r, 15.5); }
      if (uGlyph > 2.5) lit = step(9.0, vCad.z);
      outgoingLight += (uGlyph > 2.5 ? vec3(1.0, 0.55, 0.12) : vec3(0.32, 0.82, 1.0)) * lit * uReactor * 1.25;
      outgoingLight += vec3(1.0, 0.5, 0.08) * uHot * (0.9 + 1.6 * rim);
      outgoingLight += vec3(0.35, 0.85, 1.0) * uBand * 5.0 * exp(-(vCad.y - uSweep) * (vCad.y - uSweep) / 0.64);
      // light of the ring spilling onto its neighbours, without the glare of a real lamp
      float away = abs(length(vCad.xy) - 11.6);
      outgoingLight += vec3(0.1, 0.5, 0.75) * uReactor * uSpill * (1.0 - holo) * step(8.4, vCad.z) * (0.75 * exp(-away / 0.9) + 0.10 * exp(-away / 5.0));
      // section faces: the inside of a cut solid, hatched like a drawing
      if (!gl_FrontFacing && uCut > -900.0) {
        float hatch = smoothstep(0.35, 0.5, abs(fract((vWorld.y + vWorld.z) * 0.9) - 0.5));
        outgoingLight = uTint * (0.55 + 0.6 * hatch);
      }
      outgoingLight += uTint * 1.6 * exp(-max(0.0, vWorld.x - uCut) / 0.16);
      outgoingLight = clamp(outgoingLight, 0.0, 40.0);
      if (diffuseColor.a < 0.97) diffuseColor.a = clamp(diffuseColor.a * 0.55 + rim * uRim, 0.0, 1.0);
      #include <opaque_fragment>`);
  };
  return m;
}

export function dress(p, finish) {
  const f = FINISH[finish];
  let set = INNER[p.group];
  if (p.group === 'shell') set = f.body;
  if (p.group === 'control') set = p.name === 'dpad' ? f.dark : f.accent;
  const [c, metal, rough, coat] = set;
  p.mat.color.setHex(c);
  p.mat.metalness = metal;
  p.mat.roughness = rough;
  p.mat.clearcoat = coat;
  p.mat.clearcoatRoughness = 0.06;
}

/** Dark room with a few long tubes: that is what makes metal look like metal. */
export function studio(renderer) {
  const s = new THREE.Scene();
  s.background = new THREE.Color(0.012, 0.02, 0.032);
  const tube = (w, h, x, y, z, color, power) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(power), side: THREE.DoubleSide }));
    m.position.set(x, y, z);
    m.lookAt(0, 0, 0);
    s.add(m);
  };
  tube(1.5, 13, -7, 3, 6, 0xffffff, 8);
  tube(1.0, 13, 8, 1, 4, 0xa9e6ff, 6.5);
  tube(9, 1.6, 0, 9, 3, 0xffffff, 6.5);
  tube(1.4, 13, -8, 1, -6, 0x7fdcff, 6.5);
  tube(1.2, 13, 8, 2, -7, 0xffc27a, 6);
  tube(8, 6, 1, 4, 11, 0xcfe9ff, 1.0);
  tube(8, 6, -1, 4, -11, 0xbfe2ff, 1.0);
  tube(10, 10, 0, -9, 0, 0x14506e, 1.1);
  const g = new THREE.PMREMGenerator(renderer);
  const t = g.fromScene(s, 0.012).texture;
  g.dispose();
  return t;
}

export function backdrop() {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 256;
  const g = c.getContext('2d');
  const f = g.createLinearGradient(0, 0, 0, 256);
  f.addColorStop(0, '#03060a');
  f.addColorStop(0.55, '#07121c');
  f.addColorStop(1, '#04090f');
  g.fillStyle = f;
  g.fillRect(0, 0, 64, 256);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

const polar = (frag, uniforms, size) => new THREE.Mesh(new THREE.PlaneGeometry(size, size), new THREE.ShaderMaterial({
  uniforms: { uTime: U.uTime, ...uniforms }, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
  vertexShader: 'varying vec2 p; void main() { p = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: `varying vec2 p; uniform float uTime;
    float band(float r, float a, float w) { float f = fwidth(r); return smoothstep(w + f, w, abs(r - a)); }
    ${frag}`,
}));

/** Projector on the floor under the device. */
export function projector() {
  const m = polar(`uniform float uPower;
    void main() {
      float r = length(p); float a = atan(p.y, p.x);
      float g = band(r, 30.0, 0.35) + 0.55 * band(r, 33.5, 0.12) + 0.5 * band(r, 62.0, 0.14);
      float t = fract((a + uTime * 0.12) / 6.28318 * 3.0);
      g += band(r, 45.0, 0.9) * step(t, 0.42) * 0.9;
      float u = fract((a - uTime * 0.07) / 6.28318 * 72.0);
      g += band(r, 54.0, 1.8) * step(u, 0.16) * 0.55;
      g += band(r, 70.0, 0.5) * step(fract((a + uTime * 0.05) / 6.28318 * 4.0), 0.12) * 0.8;
      float pool = exp(-r * r / 900.0) * 0.24;
      gl_FragColor = vec4(vec3(0.22, 0.72, 1.0) * (g * 0.85 + pool) * uPower, 1.0);
    }`, { uPower: { value: 0.85 } }, 160);
  m.scale.setScalar(0.8);
  m.rotation.x = -Math.PI / 2;
  m.renderOrder = -1;
  return m;
}

/** 36 segments that float around the wheel while it turns: one for every click. */
export function dial() {
  const m = polar(`uniform float uShow; uniform float uClicks; uniform float uAngle;
    void main() {
      float r = length(p); float a = mod(1.570796 - atan(p.y, p.x), 6.283185);
      float seg = floor(a / 6.283185 * 36.0); float f = fract(a / 6.283185 * 36.0);
      float n = mod(abs(uClicks), 36.0); if (abs(uClicks) > 0.5 && n < 0.5) n = 36.0;
      float k = uClicks < 0.0 ? 35.0 - seg : seg;
      float on = step(k + 0.5, n);
      float bar = band(r, 19.4, 0.75) * step(0.12, f) * step(f, 0.88);
      float g = bar * mix(0.16, 1.7, on) + band(r, 21.4, 0.09) * 0.6;
      float d = abs(mod(a - uAngle + 3.14159265, 6.283185) - 3.14159265);
      vec3 c = mix(vec3(0.25, 0.75, 1.0), vec3(1.0, 0.62, 0.18), on * step(18.0, r) * step(r, 20.6));
      g += band(r, 22.4, 0.7) * step(d, 0.05) * 1.6;
      gl_FragColor = vec4(c * g * uShow, 1.0);
    }`, { uShow: { value: 0 }, uClicks: { value: 0 }, uAngle: { value: 0 } }, 48);
  m.position.z = 13.9;
  m.renderOrder = 20;
  return m;
}

/** Thin ring of light between wheel and D-pad. */
export function reactorRing() {
  const m = polar(`uniform float uReactor;
    void main() { float r = length(p); gl_FragColor = vec4(vec3(0.3, 0.8, 1.0) * smoothstep(0.42, 0.0, abs(r - 11.6)) * 2.4 * uReactor, 1.0); }`, { uReactor: U.uReactor }, 26);
  m.position.z = 9.05;
  return m;
}

export function post(renderer, scene, camera) {
  const target = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4 });
  const c = new EffectComposer(renderer, target);
  c.addPass(new RenderPass(scene, camera));
  const bloom = new UnrealBloomPass(new THREE.Vector2(4, 4), 0.34, 0.5, 1.35);
  c.addPass(bloom);
  c.addPass(new OutputPass());
  return { composer: c, bloom };
}
