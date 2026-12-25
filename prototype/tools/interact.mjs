// Real taps and drags: every control has to answer where the part is on screen.
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import puppeteer from 'puppeteer-core';
const browser = await puppeteer.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true, userDataDir: mkdtempSync(join(tmpdir(), 'proto-touch-')), args: ['--use-angle=metal', '--enable-gpu', '--allow-file-access-from-files'] });
const page = await browser.newPage();
const bad = [];
page.on('console', (m) => ['error', 'warn'].includes(m.type()) && bad.push(m.text()));
page.on('pageerror', (e) => bad.push(e.message));
await page.setViewport({ width: 390, height: 760, deviceScaleFactor: 3, isMobile: true, hasTouch: true });
await page.goto(`file://${resolve('dist/index.html')}`);
await page.waitForFunction(() => !document.getElementById('loading'));
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let fails = 0;
const ok = (n, v, extra = '') => { if (!v) fails++; console.log(v ? 'ok  ' : 'FAIL', n, extra); };
const at = (part, dx = 0, dy = 0, dz = 0) => page.evaluate((p, d) => {
  const { parts, camera } = app; const q = parts[p];
  const v = q.node.position.clone().set(q.center[0] + d[0], q.center[1] + d[1], q.center[2] + q.size[2] / 2 * d[2]);
  q.mover.localToWorld(v); v.project(camera);
  const r = document.getElementById('view').getBoundingClientRect();
  return [r.left + ((v.x + 1) / 2) * r.width, r.top + ((1 - v.y) / 2) * r.height];
}, part, [dx, dy, dz]);
const T = page.touchscreen;
const io = (f) => page.evaluate(f);
const hold = async (xy, f) => { await T.touchStart(...xy); await wait(340); const v = await io(f); await T.touchEnd(); await wait(220); return v; };
await wait(400);
await wait(2200); // the opening scan
await page.tap('[data-view=Front]'); await wait(1500);
for (const b of ['a', 'b', 'c', 'd', 'e', 'home']) {
  const v = await hold(await at(`btn_${b}`, 0, 0, 1), `[app.io.keys.btn_${b}, app.now.keys.btn_${b}, app.camera.position.toArray().map(Math.round).join()]`);
  const after = await io(`app.io.keys.btn_${b}`);
  ok(`button ${b} closes its switch`, v[0] === 1 && v[1] > 0.95 && after === 0, `${v[0]} ${v[1].toFixed(2)} then ${after}, camera ${v[2]}`);
}
for (const [d, x, y] of [['n', 0, 7], ['s', 0, -7], ['w', -7, 0], ['e', 7, 0]]) ok(`D-pad ${d}`, await hold(await at('dpad', x, y, 1), `app.io.keys.dpad_${d} === 1`));
for (const [d, x, y] of [['n', 0, 14.2], ['s', 0, -14.2], ['w', -14.2, 0], ['e', 14.2, 0]]) ok(`wheel pressed ${d}`, await hold(await at('wheel', x, y, 1), `app.io.keys.wheel_${d} === 1`));
const ring = async (deg) => at('wheel', 14.2 * Math.cos(deg * Math.PI / 180), 14.2 * Math.sin(deg * Math.PI / 180), 1);
await T.touchStart(...await page.evaluate(() => 0) || await ring(90));
for (let a = 80; a >= -10; a -= 10) { const c = await at('stem_dpad_n', 0, -7, 0); const p = await page.evaluate((deg) => { const w = app.parts.wheel; const v = w.node.position.clone().set(14.2 * Math.cos(deg * Math.PI / 180), 14.2 * Math.sin(deg * Math.PI / 180), 9.6); w.node.localToWorld(v); v.project(app.camera); const r = document.getElementById('view').getBoundingClientRect(); return [r.left + (v.x + 1) / 2 * r.width, r.top + (1 - v.y) / 2 * r.height]; }, a); await T.touchMove(...p); }
await T.touchEnd(); await wait(300);
const turn = await io('({w: app.now.wheel * 180 / Math.PI, text: document.getElementById("o-wheel").textContent, e: app.parts.pinion.mover.matrix.elements.slice(0, 2)})');
const pinDeg = Math.atan2(turn.e[1], turn.e[0]) * 180 / Math.PI;
ok('dragging a quarter turn or more moves the wheel in whole clicks', Math.abs(turn.w % 10) < 0.01 || Math.abs(Math.abs(turn.w % 10) - 10) < 0.01, `${turn.w.toFixed(1)} deg, ${turn.text}`);
ok('pinion turns three times as far, the other way', Math.abs(((pinDeg + 3 * turn.w) % 360 + 540) % 360 - 180) < 0.5, `${pinDeg.toFixed(1)} deg`);
const s = await at('stick_cap', 0, 0, 1);
await T.touchStart(...s); await T.touchMove(s[0] + 20, s[1] - 10); await T.touchMove(s[0] + 60, s[1] - 60); await wait(200);
const st = await io('({s: app.now.stick, len: Math.hypot(...app.now.stick)})');
await T.touchEnd(); await wait(300);
ok('stick follows the finger, limited to full tilt', st.s[0] > 0.5 && st.s[1] > 0.5 && st.len <= 1.01, st.s.map((v) => v.toFixed(2)).join(' '));
ok('stick springs back', await io('Math.hypot(...app.now.stick) === 0'));
await page.tap('[data-view=Back]'); await wait(1200);
for (const [k, x, y] of [['t3', -2, 2], ['t4', -1, -4]]) ok(`${k.toUpperCase()} from the back`, await hold(await at(k, x, y, -0.6), `app.io.keys.${k} === 1`));
const tr = await at('trigger', 0, 0, -1);
await T.touchStart(...tr); await wait(700); const full = await io('app.now.trigger'); await T.touchEnd(); await wait(300);
ok('trigger pulls to 100% and returns', full > 0.99 && await io('app.now.trigger === 0'));
await page.tap('[data-view=Left]'); await wait(1200);
ok('T2 from the side', await hold(await at('t2', -4, -4, 0), 'app.io.keys.t2 === 1'));
const spot = (v) => page.evaluate((v) => { const q = app.camera.position.clone().set(...v).project(app.camera); const r = document.getElementById('view').getBoundingClientRect(); return [r.left + (q.x + 1) / 2 * r.width, r.top + (1 - q.y) / 2 * r.height]; }, v);
for (const [view, k, v] of [['Front', 't1', [3, 57, 4.4]], ['Front', 'btn_f', [16.6, -42, 7.5]], ['Right', 'btn_f', [18, -42, 2]], ['Back', 'btn_f', [16.8, -42, -4.5]]]) {
  await page.tap(`[data-view=${view}]`); await wait(1200);
  ok(`${k} from ${view}`, await hold(await spot(v), `app.io.keys.${k} === 1 && app.now.keys.${k} > .95`));
}
await page.tap('[data-mode="1"]'); await wait(2600);
ok('explodes fully', await io('app.state.explode === 1'));
await page.touchscreen.tap(...await at('battery', -12.5, 0, 0.2)); await wait(300);
ok('tapping a part opens its card', (await page.$eval('#card', (n) => n.textContent)).includes('800 mAh'), await page.$eval('#card', (n) => n.textContent.slice(0, 30)));
const e = await (await page.$('#explode')).boundingBox();
await T.touchStart(e.x + e.width - 14, e.y + 20); for (let i = 1; i <= 10; i++) await T.touchMove(e.x + e.width - 14 - i * e.width / 10, e.y + 20); await T.touchEnd(); await wait(2200);
ok('slider puts it back together', await io('app.state.explode === 0'));
await page.tap('[data-mode="2"]'); await wait(1200);
ok('cut view clips', await io('app.renderer.localClippingEnabled && app.state.mode === 2'));
await page.tap('[data-mode="3"]'); await wait(1200);
await page.tap('[data-notes]'); ok('notes open', await io('document.getElementById("notes").open')); await page.tap('[data-close]');
const cdp = await page.createCDPSession(); await cdp.send('Emulation.setCPUThrottlingRate', { rate: 6 });
await page.tap('[data-mode="1"]');
const f = await page.evaluate(() => new Promise((d) => { const t = []; let l = performance.now(); const g = (n) => { t.push(n - l); l = n; t.length < 110 ? requestAnimationFrame(g) : d(t.slice(3).sort((a, b) => a - b)); }; requestAnimationFrame(g); }));
console.log(`exploding with the CPU slowed 6x: median ${f[53].toFixed(1)} ms, 95th percentile ${f[101].toFixed(1)} ms`);
console.log('console problems:', bad.length ? bad : 'none', '| failed checks:', fails);
await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
await page.tap('[data-mode="0"]'); await wait(1500); await page.tap('[data-finish=titanium]');
console.log(await io('localStorage.getItem("finish") === "titanium"') ? 'ok   finish is remembered' : 'FAIL finish');
await Promise.race([browser.close(), wait(3000)]);
process.exit(fails ? 1 : 0);
