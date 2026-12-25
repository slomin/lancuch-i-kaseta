// Film strip of the skip step, to check by eye that rollers really climb and jump.
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import puppeteer from 'puppeteer-core';
const out = process.argv[2];
const browser = await puppeteer.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true, userDataDir: mkdtempSync(join(tmpdir(), 'chain-film-')), args: ['--use-angle=metal', '--enable-gpu'] });
const page = await browser.newPage();
await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 1.5, isMobile: true, hasTouch: true });
await page.goto(`file://${resolve('dist/index.html')}#6`);
await page.waitForFunction(() => !document.getElementById('loading'));
const log = await page.evaluate(() => {
  app.tickOnly = true;
  const r = [];
  const s = app.drive.sim;
  let skips = 0;
  for (let i = 0; i < 1600; i++) {
    app.tick(0.0166);
    const k = app.drive.skips;
    if (k !== skips) { r.push(`t=${(i * 0.0166).toFixed(2)}s skips=${k}`); skips = k; }
  }
  return r;
});
console.log(log.length, 'skips in 26 s:', log.slice(0, 12).join(' | '));
await page.evaluate(() => app.goTo(5));
const first = await page.evaluate(() => {
  for (let i = 0; i < 1600; i++) { app.tick(0.0166); if (app.drive.skips) return i; }
  return -1;
});
await page.evaluate((n) => { app.goTo(5); for (let i = 0; i < n - 26; i++) app.tick(0.0166); }, first);
for (let k = 0; k < 8; k++) {
  await page.evaluate(() => { for (let i = 0; i < 4; i++) app.tick(0.0166); });
  await page.screenshot({ path: join(out, `film-${k}.png`), clip: { x: 0, y: 40, width: 390, height: 320 } });
}
await browser.close();
