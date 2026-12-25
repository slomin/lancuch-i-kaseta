// Screenshots of the built page in an isolated Chrome.
// node tools/shots.mjs <outdir> [steps 1,2,..] [WxH] [lang] [wait ms]
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import puppeteer from 'puppeteer-core';

const [out = '.', steps = '1,2,3,4,5,6,7,8', dim = '390x844', lang = 'pl', wait = '4200'] = process.argv.slice(2);
const [width, height] = dim.split('x').map(Number);
const browser = await puppeteer.launch({
  executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  headless: true,
  userDataDir: mkdtempSync(join(tmpdir(), 'chain-shots-')),
  args: ['--use-angle=metal', '--enable-gpu', '--allow-file-access-from-files'],
});
const url = `file://${resolve('dist/index.html')}`;
await Promise.all(steps.split(',').map(async (s) => {
  const page = await browser.newPage();
  page.on('console', (m) => ['error', 'warn'].includes(m.type()) && console.log(s, m.type(), m.text()));
  page.on('pageerror', (e) => console.log(s, 'pageerror', e.message));
  await page.setViewport({ width, height, deviceScaleFactor: 2, isMobile: width < 800, hasTouch: width < 800 });
  await page.evaluateOnNewDocument((l) => localStorage.setItem('lang', l), lang);
  await page.goto(`${url}#${s}`);
  await page.waitForFunction(() => !document.getElementById('loading'), { timeout: 20000 });
  // background tabs get no animation frames, so time is stepped by hand
  await page.evaluate((ms) => { for (let i = 0; i < ms / 25; i++) app.tick(0.025); }, +wait);
  const over = await page.evaluate(() => {
    const c = document.getElementById('copy');
    const p = document.getElementById('panel');
    return { scroll: c.scrollHeight - c.clientHeight, panel: p.offsetHeight, stage: document.getElementById('stage').offsetHeight, wide: document.documentElement.scrollWidth - innerWidth };
  });
  console.log(s, JSON.stringify(over));
  await page.bringToFront();
  await page.evaluate(() => app.tick(0.001));
  await page.screenshot({ path: join(out, `${lang}-${width}-${s}.png`) });
}));
await browser.close();
