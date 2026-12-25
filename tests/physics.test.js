import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { ChainSim, decodeWear, depthAt, outline, pitchRadius } from '../src/physics.js';

const read = (p) => JSON.parse(readFileSync(new URL(p, import.meta.url)));
const cogs = decodeWear(read('../src/data/wear.json'));
const SLACK = (-15 * Math.PI) / 180;

function make(z, e, wear, T0 = 500) {
  const cog = cogs.find((c) => c.z === z);
  const s = new ChainSim();
  s.T0 = T0;
  s.setDirections(0, SLACK);
  s.setCog(cog);
  s.setOutline(outline(cog, typeof wear === 'number' ? depthAt(cog, wear) : wear(cog)));
  s.setElongation(e);
  s.reset();
  return s;
}

test('JavaScript solver reproduces the Python model', () => {
  for (const r of read('./reference.json')) {
    const s = make(r.z, r.e, r.level / 1000);
    const peak = [];
    const climb = [];
    for (let i = 0; i < 160; i++) {
      s.advance(s.tau / 40, 200);
      if (i >= 80) {
        s.readout();
        peak.push(s.peak);
        climb.push(s.climb);
      }
    }
    const mean = peak.reduce((a, b) => a + b) / peak.length;
    const msg = `z=${r.z} e=${r.e} wear=${r.level}`;
    assert.ok(Math.abs(mean - r.mean) < 0.01, `${msg} mean ${mean} vs ${r.mean}`);
    assert.ok(Math.abs(Math.max(...peak) - r.peak) < 0.01, `${msg} peak ${Math.max(...peak)} vs ${r.peak}`);
    assert.ok(Math.abs(Math.max(...climb) - r.climb) < 0.03, `${msg} climb ${Math.max(...climb)} vs ${r.climb}`);
  }
});

test('tooth forces balance both chain strands', () => {
  const s = make(15, 0.01, 0.01).readout();
  let fx = s.T0 * s.tight[0] + s.Ts * s.slack[0];
  let fy = s.T0 * s.tight[1] + s.Ts * s.slack[1];
  for (let i = 0; i < s.n; i++) {
    fx += s.F[2 * i];
    fy += s.F[2 * i + 1];
  }
  assert.ok(Math.hypot(fx, fy) < 0.5, `${fx} ${fy}`);
});

test('mean climb follows dR = e p / (2 sin(pi/z))', () => {
  for (const z of [11, 15, 32]) {
    const s = make(z, 0.01, 0);
    const v = [];
    for (let i = 0; i < 160; i++) {
      s.advance(s.tau / 40, 200);
      if (i < 80) continue;
      s.readout();
      const on = [];
      for (let k = 0; k < s.n && on.length < 2; k++) {
        const d = Math.hypot(s.X[2 * k], s.X[2 * k + 1]) - s.rp;
        if (Math.hypot(s.F[2 * k], s.F[2 * k + 1]) > 15 && d < 2) on.push(d);
      }
      v.push((on[0] + on[1]) / 2);
    }
    const mean = v.reduce((a, b) => a + b) / v.length;
    const theory = 0.01 * pitchRadius(z);
    assert.ok(Math.abs(mean / theory - 1) < 0.12, `z=${z}: ${mean} vs ${theory}`);
  }
});

test('a new chain skips on a badly worn small cog and not on a big one', () => {
  const skips = (z, wear, T0) => {
    const s = make(z, 0, wear, T0);
    const a = s.slip();
    for (let i = 0; i < 40 * z; i++) s.advance(s.tau / 40, 300);
    return Math.max(0, Math.round((s.slip() - a) / 12.7));
  };
  for (const T0 of [500, 1000]) {
    assert.equal(skips(11, 0, T0), 0);
    assert.equal(skips(11, 0.005, T0), 0);
    assert.ok(skips(11, 0.011, T0) >= 1);
    assert.equal(skips(32, 0.015, T0), 0);
  }
  // skipping starts earlier when the rider pushes harder
  assert.equal(skips(13, 0.01, 500), 0);
  assert.ok(skips(13, 0.01, 1000) >= 1);
});

test('one frame of simulation is cheap', () => {
  const s = make(15, 0.01, 0.01);
  const t = performance.now();
  for (let i = 0; i < 400; i++) s.advance(s.tau / 60, 40);
  const ms = (performance.now() - t) / 400;
  console.log(`  ${ms.toFixed(2)} ms per step, last ${s.iterations} iterations`);
  assert.ok(ms < 4);
});
