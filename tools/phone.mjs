// Phone-sized check with real touch input: the layout fits a 390 px screen, a tap opens the menu and it
// STAYS open (a synthetic click after touchend once chose the first row at once), a tap on a row chooses
// it, and a tap outside dismisses it.
//   node tools/phone.mjs <outDir>
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';

const out = process.argv[2] ?? 'shots-phone';
mkdirSync(out, { recursive: true });
const base = process.env.URL ?? 'http://127.0.0.1:5173/';
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--use-gl=angle', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true });
const page = await ctx.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });

const state = () => page.evaluate(() => window.__glass.state());
async function until(test, timeout = 25000) {
  const t0 = Date.now();
  for (;;) {
    const s = await state();
    if (test(s)) return s;
    if (Date.now() - t0 > timeout) return null;
    await page.waitForTimeout(40);
  }
}
const results = [];
const check = (name, ok, extra = '') => { results.push(ok); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${extra ? '  ' + extra : ''}`); };

await page.goto(base);
await page.waitForSelector('html[data-ready]');
const fit = await page.evaluate(() => {
  const r = document.getElementById('stage').getBoundingClientRect();
  return { left: r.left, right: r.right, vw: innerWidth, scrollW: document.documentElement.scrollWidth };
});
check('the 360 dp layout fits a 390 px phone without sideways scrolling', fit.left >= -1 && fit.right <= fit.vw + 1 && fit.scrollW <= fit.vw, `(stage ${fit.left.toFixed(0)}..${fit.right.toFixed(0)} of ${fit.vw})`);
await page.screenshot({ path: `${out}/phone-idle.png` });

const b = await page.locator('#more').boundingBox();
const cx = b.x + b.width / 2, cy = b.y + b.height / 2;
await page.touchscreen.tap(cx, cy);
const opened = await until((s) => s.morph && s.opening && !s.running && s.p === 1);
check('a tap opens the menu', opened !== null);
await page.waitForTimeout(1200); // long enough for any stray synthetic click to have closed it
const still = await state();
check('and it stays open', still.morph && still.opening, `(morph ${still.morph}, opening ${still.opening})`);
await page.screenshot({ path: `${out}/phone-open.png` });

// tap the "Print" row
const row = await page.locator('.row[data-id="print"]').boundingBox();
await page.touchscreen.tap(row.x + row.width / 2, row.y + row.height / 2);
const folded = await until((s) => !s.morph);
const toast = await page.locator('#toast').textContent();
check('tapping a row chooses it and the menu folds away', folded !== null && toast === 'Print', `(toast "${toast}")`);

// open again, tap outside
await page.waitForTimeout(300);
await page.touchscreen.tap(cx, cy);
await until((s) => s.morph && !s.running && s.p === 1);
await page.touchscreen.tap(60, 780);
const dismissed = await until((s) => !s.morph);
check('tapping outside dismisses it', dismissed !== null);

check('no page errors', errors.length === 0, errors.length ? JSON.stringify(errors.slice(0, 3)) : '');
await browser.close();
const failed = results.filter((r) => !r).length;
console.log(`\n${results.length - failed}/${results.length} passed`);
process.exit(failed ? 1 : 0);
