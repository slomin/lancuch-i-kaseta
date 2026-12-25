// Bakes load peaks and skip results for all cogs into src/data/summary.json.
// Run after sim/export.py:  node tools/summary.mjs
import { readFileSync, writeFileSync } from 'node:fs';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { ChainSim, decodeWear, depthAt, outline, P } from '../src/physics.js';

const cogs = decodeWear(JSON.parse(readFileSync(new URL('../src/data/wear.json', import.meta.url))));
const SLACK = (-15 * Math.PI) / 180;
const r3 = (v) => Math.round(v * 1000) / 1000;

function make(cog, e, depth, T0 = 500) {
  const s = new ChainSim();
  s.T0 = T0;
  s.setDirections(0, SLACK);
  s.setCog(cog);
  s.setOutline(outline(cog, depth));
  s.setElongation(e);
  s.reset();
  return s;
}

function loads(cog, e, depth) {
  const s = make(cog, e, depth);
  let peak = 0;
  let two = 0;
  let k = 0;
  for (let i = 0; i < 160; i++) {
    s.advance(s.tau / 40, 200);
    if (i < 80) continue;
    s.readout();
    peak = Math.max(peak, s.peak);
    const f = [];
    for (let j = 0; j < s.n; j++) f.push(Math.hypot(s.F[2 * j], s.F[2 * j + 1]));
    const all = f.reduce((a, b) => a + b);
    two += f.sort((a, b) => b - a).slice(0, 2).reduce((a, b) => a + b) / all;
    k++;
  }
  return [r3(peak), r3(two / k)];
}

// 0 = seats, 1 = climbs more than half way to the tooth tip, 2 = really jumps over teeth
function verdict(cog, depth, T0) {
  const s = make(cog, 0, depth, T0);
  let ref = s.slip();
  let climb = 0;
  let jumps = 0;
  for (let i = 0; i < 40 * (cog.z + 6); i++) {
    s.advance(s.tau / 40, 400);
    climb = Math.max(climb, s.readout().climb);
    if (s.slip() - ref > 0.7 * P) {
      jumps++;
      ref += P;
    }
  }
  return [jumps ? 2 : climb > (cog.tip - cog.rp) / 2 ? 1 : 0, r3(climb)];
}

const zero = (c) => new Float64Array(c.n);
function row(c) {
  const e = Array.from({ length: c.levels }, (_, i) => i * c.step);
  const onNew = e.map((v) => loads(c, v, zero(c)));
  // once a cog makes a new chain skip, more wear does not repair it
  const skip = (T0) => {
    let worst = 0;
    return e.map((v) => (worst = Math.max(worst, verdict(c, depthAt(c, v), T0)[0])));
  };
  return {
    z: c.z,
    peak: onNew.map((v) => v[0]),
    two: onNew.map((v) => v[1]),
    depth: e.map((v) => r3(Math.max(...depthAt(c, v)))),
    skip: { 500: skip(500), 1000: skip(1000) },
    three: {
      depth: r3(Math.max(...c.three)),
      skip: { 500: verdict(c, c.three, 500)[0], 1000: verdict(c, c.three, 1000)[0] },
    },
  };
}

if (isMainThread) {
  const rows = await Promise.all(
    cogs.map((_, i) => new Promise((ok, no) => {
      new Worker(new URL(import.meta.url), { workerData: i }).on('message', ok).on('error', no);
    })),
  );
  for (const r of rows) {
    console.log(r.z, 'peak', r.peak[0], r.peak[10], 'two', r.two[0], r.two[10], '500 N', r.skip[500].join(''),
      '1000 N', r.skip[1000].join(''), 'three', JSON.stringify(r.three));
  }
  writeFileSync(new URL('../src/data/summary.json', import.meta.url), `${JSON.stringify(rows)}\n`);
} else parentPort.postMessage(row(cogs[workerData]));
