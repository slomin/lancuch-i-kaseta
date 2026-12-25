// node tools/shots.mjs <outdir> <WxH> <name=js;name=js...>   js runs after load, then time is stepped by hand
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import puppeteer from 'puppeteer-core';
const [out, dim, ...jobs] = process.argv.slice(2);
const [width, height] = dim.split('x').map(Number);
const browser = await puppeteer.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true, userDataDir: mkdtempSync(join(tmpdir(), 'proto-shots-')), args: ['--use-angle=metal', '--enable-gpu', '--allow-file-access-from-files'] });
for (const j of jobs) {
  const [name, js] = [j.slice(0, j.indexOf('=')), j.slice(j.indexOf('=') + 1)];
  const page = await browser.newPage();
  page.on('console', (m) => ['error', 'warn'].includes(m.type()) && console.log(name, m.type(), m.text().slice(0, 300)));
  page.on('pageerror', (e) => console.log(name, 'pageerror', e.message));
  await page.setViewport({ width, height, deviceScaleFactor: 2, isMobile: width < 800, hasTouch: width < 800 });
  await page.goto(`file://${resolve('dist/index.html')}`);
  await page.waitForFunction(() => !document.getElementById('loading'), { timeout: 20000 });
  await page.evaluate((c) => { new Function(c)(); for (let i = 0; i < 160; i++) app.tick(0.03); }, js);
  await new Promise((r) => setTimeout(r, 250));
  await page.evaluate(() => { app.touch(); app.tick(0.01); });
  await page.screenshot({ path: join(out, `${name}.png`) });
  const o = await page.evaluate(() => { const b = document.getElementById('body'); return { over: b.scrollHeight - b.clientHeight, wide: document.documentElement.scrollWidth - innerWidth }; });
  console.log(name, JSON.stringify(o));
  await page.close();
}
await browser.close();
