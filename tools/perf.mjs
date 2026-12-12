// Times the same interactions with the old redraw-everything renderer (?full=1) and the current one.
// The browser here draws with a software GL, so absolute numbers mean little: what matters is the ratio.
// Each scenario is run three times per mode and the median run is reported.
//   node tools/perf.mjs [chromium|firefox|webkit]
import { chromium, firefox, webkit } from 'playwright';

const browserName = process.argv[2] ?? 'chromium';
const base = process.env.URL ?? 'http://127.0.0.1:5173/demo/index.html';
const engine = { chromium, firefox, webkit }[browserName];
const args = browserName === 'chromium' ? ['--use-angle=swiftshader', '--use-gl=angle', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] : [];
const browser = await engine.launch({ args });

const settled = (p) => p.waitForFunction(() => window.__gallery.stage.idle, null, { timeout: 60000 });
const scenarios = [
  { name: 'loader spinning, nothing else', pane: 'controls', run: async (p) => { await p.waitForTimeout(3000); } },
  { name: 'press and drag a button', pane: 'buttons', run: async (p) => {
    const b = await p.getByRole('button', { name: 'Save', exact: true }).boundingBox();
    await p.mouse.move(b.x + b.width / 2, b.y + b.height / 2); await p.mouse.down();
    for (let i = 0; i < 24; i++) { await p.mouse.move(b.x + b.width / 2 + Math.sin(i / 3) * 90, b.y + b.height / 2 + Math.cos(i / 3) * 40); await p.waitForTimeout(60); }
    await p.mouse.up(); await settled(p);
  } },
  { name: 'drag a slider (in a card)', pane: 'controls', run: async (p) => {
    const b = await p.locator('[aria-label="Volume"]').boundingBox();
    await p.mouse.move(b.x + b.width * 0.6, b.y + b.height / 2); await p.mouse.down();
    for (let i = 0; i < 20; i++) { await p.mouse.move(b.x + b.width * (0.2 + 0.6 * Math.abs(Math.sin(i / 4))), b.y + b.height / 2); await p.waitForTimeout(60); }
    await p.mouse.up(); await p.waitForTimeout(1200); // the loader on this pane never lets the loop go idle
  } },
  { name: 'switch pane (crossfade)', pane: 'buttons', run: async (p) => {
    await p.locator('#dock .tabbar-row:not(.tabbar-sel) .tabbar-cell').nth(1).click(); await settled(p);
  } },
  { name: 'open and close a dialog', pane: 'overlays', run: async (p) => {
    await p.getByRole('button', { name: 'Dialog', exact: true }).click(); await p.waitForSelector('.dialog'); await settled(p);
    await p.getByRole('button', { name: 'Cancel', exact: true }).click(); await p.waitForSelector('.dialog', { state: 'detached' }); await settled(p);
  } },
  { name: 'drip menu open and close', pane: 'overlays', run: async (p) => {
    await p.getByRole('button', { name: 'More', exact: true }).click();
    await p.waitForFunction(() => window.__gallery.api.morph.isOpen && window.__gallery.api.morph.p > 0.99, null, { timeout: 60000 });
    await p.waitForTimeout(300);
    await p.mouse.click(8, 400); // outside the menu: the scrim closes it
    await p.waitForFunction(() => !window.__gallery.api.morph.isOpen, null, { timeout: 60000 });
    await settled(p);
  } },
];

async function once(sc, full) {
  const page = await browser.newPage({ viewport: { width: 900, height: 820 }, deviceScaleFactor: 1 });
  await page.goto(`${base}?pane=${sc.pane}&perf=1${full ? '&full=1' : ''}`);
  await page.waitForSelector('html[data-ready]');
  await page.waitForTimeout(1200);
  await page.evaluate(() => { window.__gallery.stage.stats = { frames: 0, skipped: 0, partial: 0, full: 0, ms: 0, js: 0, area: 0, hits: 0, mismatches: 0, worst: 0 }; });
  await sc.run(page);
  const st = await page.evaluate(() => ({ ...window.__gallery.stage.stats }));
  await page.close();
  return st;
}
async function median(sc, full) {
  const runs = [];
  for (let i = 0; i < 3; i++) runs.push(await once(sc, full));
  runs.sort((a, b) => a.ms - b.ms);
  return runs[1];
}

const pad = (v, n) => String(v).padEnd(n);
console.log(`${browserName}, median of 3 runs. Per scenario: frames drawn, GPU ms per frame, screen share redrawn, frames skipped, kept blurs reused\n`);
console.log(pad('', 31) + pad('before (redraw everything)', 50) + 'after');
let totalFull = 0, totalPart = 0;
for (const sc of scenarios) {
  const a = await median(sc, true), b = await median(sc, false);
  totalFull += a.ms; totalPart += b.ms;
  const f = (s) => `${String(s.frames).padStart(3)} fr ${(s.ms / Math.max(1, s.frames)).toFixed(0).padStart(4)} ms ${(100 * s.area / Math.max(1, s.frames)).toFixed(0).padStart(3)}% ${String(s.skipped).padStart(4)} skip ${String(s.hits).padStart(3)} reuse`;
  console.log(pad(sc.name, 31) + pad(f(a), 50) + f(b) + `   total ${a.ms.toFixed(0)} -> ${b.ms.toFixed(0)} ms`);
}
console.log(`\nGPU time over the six interactions: ${totalFull.toFixed(0)} ms before, ${totalPart.toFixed(0)} ms after (${(totalFull / Math.max(1, totalPart)).toFixed(1)}x less)`);
await browser.close();
