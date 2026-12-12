// Drives the preview like a user: press, release, watch the springs, close it, choose a row.
// Waits for each animation to finish (polling the page's own state) instead of guessing times, so it
// is valid on a slow software renderer too.
//   node tools/interact.mjs <outDir> [browser: chromium | firefox | webkit]
import { chromium, firefox, webkit } from 'playwright';
import { mkdirSync } from 'node:fs';

const [outDir = 'shots-live', browserName = 'chromium'] = process.argv.slice(2);
const base = process.env.URL ?? 'http://127.0.0.1:5173/';
mkdirSync(outDir, { recursive: true });
const engine = { chromium, firefox, webkit }[browserName];
const args = browserName === 'chromium' ? ['--use-angle=swiftshader', '--use-gl=angle', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] : [];
const browser = await engine.launch({ args });
const page = await browser.newPage({ viewport: { width: 900, height: 820 }, deviceScaleFactor: 1 });
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });

await page.goto(base);
await page.waitForSelector('html[data-ready]');
const box = await page.locator('#more').boundingBox();
const cx = box.x + box.width / 2, cy = box.y + box.height / 2;
const clip = { x: 230, y: 0, width: 440, height: 780 };
const state = () => page.evaluate(() => window.__glass.state());

/** Polls the page's state until test(state) is true. Returns the state, or null on timeout. */
async function until(test, timeout = 20000) {
  const t0 = Date.now();
  for (;;) {
    const s = await state();
    if (test(s)) return { s, ms: Date.now() - t0 };
    if (Date.now() - t0 > timeout) return { s: null, ms: timeout };
    await page.waitForTimeout(30);
  }
}

const results = [];
const check = (name, ok, extra = '') => { results.push(ok); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${extra ? '  ' + extra : ''}`); };

// 1. press and hold: swells and glows
await page.mouse.move(cx, cy);
await page.mouse.down();
const held = await until((s) => s.press > 0.95 && s.glow > 0.95, 8000);
check('holding the button swells it and lights the glow', held.s !== null, held.s ? `(press ${held.s.press.toFixed(2)}, glow ${held.s.glow.toFixed(2)})` : '(never reached)');
await page.screenshot({ path: `${outDir}/a-held.png`, clip });

// 2. release opens it, with the jelly overshoot of the Bouncy setting
await page.mouse.up();
let peak = 0;
const watch = setInterval(async () => { try { const s = await state(); if (s.p > peak) peak = s.p; } catch {} }, 20);
const opened = await until((s) => s.morph && !s.running && s.p === 1, 25000);
clearInterval(watch);
const peakNow = Math.max(peak, opened.s?.p ?? 0);
check('release opens the menu and the spring comes to rest at 1', opened.s !== null, opened.s ? `(took ${opened.ms} ms of real time)` : '');
check('the Bouncy morph overshoots past 1 and swings back (jelly)', peak > 1.05, `(peak p = ${peak.toFixed(3)}; the spring maths predicts about 1.234)`);
await page.screenshot({ path: `${outDir}/b-open.png`, clip });

// 3. Escape folds it back into the button and returns focus
await page.keyboard.press('Escape');
const closed = await until((s) => !s.morph, 25000);
const focus = await page.evaluate(() => document.activeElement?.id);
check('Escape folds the menu back into the button', closed.s !== null && closed.s.p === 0, closed.s ? `(took ${closed.ms} ms)` : '');
check('focus returns to the button', focus === 'more', `(focused: "${focus}")`);

// 4. choose a row: the menu folds first, then the action runs
await page.mouse.click(cx, cy);
await until((s) => s.morph && !s.running && s.p === 1, 25000);
await page.locator('.row[data-id="print"]').click();
const chosen = await until((s) => !s.morph, 25000);
const toast = await page.locator('#toast').textContent();
check('choosing a row folds the menu away, then runs it', chosen.s !== null && toast === 'Print', `(toast "${toast}")`);

// 5. press, drag off the button, release elsewhere: no tap
await page.waitForTimeout(300);
await page.mouse.move(cx, cy);
await page.mouse.down();
await page.mouse.move(cx - 160, cy + 140, { steps: 4 });
await page.mouse.up();
await page.waitForTimeout(400);
const cancelled = await state();
check('dragging off the button and letting go does not open it', cancelled.morph === false);

check('no page errors', errors.length === 0, errors.length ? JSON.stringify(errors.slice(0, 3)) : '');
await browser.close();
const failed = results.filter((r) => !r).length;
console.log(`\n${results.length - failed}/${results.length} passed`);
process.exit(failed ? 1 : 0);
