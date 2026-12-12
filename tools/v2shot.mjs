// Renders a V2 screen at its reference size (one css px per reference px) and saves it.
//   node tools/v2shot.mjs <screen> <w> <h> <out.png> [extra query]
import { chromium } from 'playwright';
const [s, w, hgt, out, extra = ''] = process.argv.slice(2);
const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--use-gl=angle', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const p = await b.newPage({ viewport: { width: +w, height: +hgt }, deviceScaleFactor: 1 });
const errs = []; p.on('pageerror', (e) => errs.push(e.message)); p.on('response', (r) => { if (r.status() >= 400) errs.push(r.status() + ' ' + r.url().split('/').pop()); }); p.on('console', (m) => m.type() === 'error' && errs.push(m.text()));
await p.goto(`http://127.0.0.1:5173/v2.html?s=${s}&native=1${extra}`);
await p.waitForSelector('html[data-ready]', { timeout: 30000 });
await p.waitForTimeout(400);
for (let i = 0; i < 200; i++) { if (await p.evaluate(() => window.__v2?.stage.idle)) break; await p.waitForTimeout(50); }
await p.waitForTimeout(300);
await p.screenshot({ path: out });
if (errs.length) console.log('errors:', errs.slice(0, 4));
await b.close();
