import { chromium } from 'playwright';
const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--use-gl=angle', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const p = await b.newPage({ viewport: { width: 900, height: 820 }, deviceScaleFactor: 1 });
p.on('pageerror', (e) => console.log('pageerror', e.message));
await p.goto('http://127.0.0.1:5173/demo/index.html?pane=buttons&perf=1');
await p.waitForSelector('html[data-ready]'); await p.waitForTimeout(2500);
// count how often a picture is rebuilt while the navbar lens is dragged across
await p.evaluate(() => {
  const g = window.__gallery.stage;
  window.__rebuilds = 0;
  const wrap = (proto, name) => { const o = proto[name]; proto[name] = function (...a) { window.__rebuilds++; return o.apply(this, a); }; };
  const item = [...g.ink.items][0]; const P = Object.getPrototypeOf(item);
  wrap(P, 'upload');
  g.stats = { frames: 0, skipped: 0, partial: 0, full: 0, ms: 0, js: 0, area: 0, hits: 0, mismatches: 0, worst: 0 };
});
const tabs = await p.locator('#dock .tabbar').boundingBox();
await p.mouse.move(tabs.x + tabs.width * 0.12, tabs.y + tabs.height / 2); await p.mouse.down();
for (let i = 0; i <= 30; i++) { await p.mouse.move(tabs.x + tabs.width * (0.12 + 0.76 * i / 30), tabs.y + tabs.height / 2); await p.waitForTimeout(40); }
await p.mouse.up(); await p.waitForTimeout(600);
const r = await p.evaluate(() => ({ rebuilds: window.__rebuilds, ...window.__gallery.stage.stats, items: window.__gallery.stage.ink.count }));
console.log(JSON.stringify({ items: r.items, framesDrawn: r.frames, skipped: r.skipped, picturesRebuilt: r.rebuilds, rebuiltPerFrame: +(r.rebuilds / Math.max(1, r.frames)).toFixed(1), jsMsPerFrame: +(r.js / Math.max(1, r.frames + r.skipped)).toFixed(2), gpuMsPerFrame: +(r.ms / Math.max(1, r.frames)).toFixed(1) }));
await b.close();
