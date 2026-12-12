// Renders the glass preview in a real browser and saves frames, so the port can be checked by eye
// (and later compared with screenshots of the Android app). Usage:
//   node tools/shots.mjs <outDir> [browser: chromium | firefox | webkit] [name=query ...]
import { chromium, firefox, webkit } from 'playwright';
import { mkdirSync } from 'node:fs';

const [outDir = 'shots', browserName = 'chromium', ...custom] = process.argv.slice(2);
const base = process.env.URL ?? 'http://127.0.0.1:5173/demo/';
mkdirSync(outDir, { recursive: true });

const defaults = [
  ['01-idle', ''],
  ['02-pressed', 'press=1'],
  ['03-morph-0.10', 'p=0.10'],
  ['04-morph-0.22', 'p=0.22'],
  ['05-morph-0.40', 'p=0.40'],
  ['06-morph-0.60', 'p=0.60'],
  ['07-open', 'p=1'],
  ['08-jelly', 'p=1.25'],
  ['09-open-dark', 'p=1&theme=dark'],
  ['10-open-frosted', 'p=1&preset=frosted'],
  ['11-idle-default', 'preset=default'],
];
const shots = custom.length ? custom.map((c) => c.split('=').length > 1 ? [c.split('=')[0], c.slice(c.indexOf('=') + 1)] : [c, '']) : defaults;

const engine = { chromium, firefox, webkit }[browserName];
const args = browserName === 'chromium' ? ['--use-angle=swiftshader', '--use-gl=angle', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] : [];
const browser = await engine.launch({ args });
const page = await browser.newPage({ viewport: { width: 900, height: 820 }, deviceScaleFactor: 2 });
page.on('console', (m) => { if (m.type() !== 'log' || m.text().startsWith('[glass]')) console.log(`[console.${m.type()}]`, m.text()); });
page.on('pageerror', (e) => console.log('[pageerror]', e.message));

for (const [name, query] of shots) {
  await page.goto(`${base}?${query}`);
  try {
    await page.waitForSelector('html[data-ready]', { timeout: 20000 });
  } catch {
    console.log(`${name}: page never became ready`);
    await page.screenshot({ path: `${outDir}/${name}-FAILED.png` });
    continue;
  }
  await page.waitForTimeout(150);
  await page.screenshot({ path: `${outDir}/${name}.png`, clip: { x: 230, y: 0, width: 440, height: 780 } });
  console.log('saved', `${outDir}/${name}.png`);
}
await browser.close();
