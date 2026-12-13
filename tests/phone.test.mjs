// The gallery on a 390 px phone with real touch input.
//   node tests/phone.test.mjs <outDir> [chromium|webkit]
import { chromium, webkit } from 'playwright';
import { mkdirSync, existsSync } from 'node:fs';

const [out = 'shots-gphone', browserName = 'chromium'] = process.argv.slice(2);
mkdirSync(out, { recursive: true });
const base = process.env.URL ?? 'http://127.0.0.1:5173/demo/index.html';
const engine = { chromium, webkit }[browserName];
const args = browserName === 'chromium' ? ['--use-angle=swiftshader', '--use-gl=angle', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] : [];
const chrome = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const browser = await engine.launch({ ...(browserName === 'chromium' && existsSync(chrome) ? { executablePath: chrome } : {}), args });
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
await ctx.addInitScript(() => { window.__toastMs = 120000; });
const page = await ctx.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });

const results = [];
const check = (name, ok, extra = '') => { results.push(ok); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${extra ? '  ' + extra : ''}`); };
const last = () => page.evaluate(() => window.__gallery.last);
const settle = async (timeout = 20000) => {
  const t0 = Date.now();
  await page.waitForTimeout(80);
  while (Date.now() - t0 < timeout) {
    if (await page.evaluate(() => window.__gallery.stage.idle)) return true;
    await page.waitForTimeout(50);
  }
  return false;
};
const tapEl = async (loc) => { const b = await loc.boundingBox(); await page.touchscreen.tap(b.x + b.width / 2, b.y + b.height / 2); };
const gone = async (sel, timeout = 10000) => { try { await page.waitForSelector(sel, { state: 'detached', timeout }); return true; } catch { return false; } };
const open = async (pane) => { await page.goto(`${base}?pane=${pane}`); await page.waitForSelector('html[data-ready]'); await settle(); };

await open('buttons');
const fit = await page.evaluate(() => {
  const r = document.getElementById('phone').getBoundingClientRect();
  return { left: r.left, right: r.right, vw: innerWidth, scrollW: document.documentElement.scrollWidth };
});
check('the layout fits a 390 px phone with no sideways scroll', fit.left >= -1 && fit.right <= fit.vw + 1 && fit.scrollW <= fit.vw, `(phone ${fit.left.toFixed(0)}..${fit.right.toFixed(0)} of ${fit.vw})`);
await page.screenshot({ path: `${out}/buttons.png` });

await tapEl(page.getByRole('button', { name: 'Save', exact: true })); await settle();
check('a tap fires a pill', (await last()) === 'save', `(last "${await last()}")`);

await tapEl(page.locator('#dock .tabbar-row:not(.tabbar-sel) .tabbar-cell').nth(1)); await settle();
check('a tap on a tab switches the pane', (await page.evaluate(() => window.__gallery.active)) === 'surfaces');
await page.screenshot({ path: `${out}/surfaces.png` });

await open('controls');
await tapEl(page.locator('[aria-label="Sync notes"]')); await settle();
check('a tap flips a toggle', (await page.locator('[aria-label="Sync notes"]').getAttribute('aria-checked')) === 'true');
await page.screenshot({ path: `${out}/controls.png` });

await open('overlays');
await tapEl(page.getByRole('button', { name: 'Dialog', exact: true })); await page.waitForSelector('.dialog'); await settle();
await page.screenshot({ path: `${out}/dialog.png` });
const db = await page.locator('.dialog').boundingBox();
check('the dialog fits inside the screen', db.x >= 0 && db.x + db.width <= 390, `(${db.x.toFixed(0)}..${(db.x + db.width).toFixed(0)})`);
await tapEl(page.getByRole('button', { name: 'Cancel', exact: true }));
check('a tap on Cancel closes it', await gone('.dialog'));

await tapEl(page.getByRole('button', { name: 'Sheet', exact: true })); await page.waitForSelector('.sheet'); await settle();
await page.screenshot({ path: `${out}/sheet.png` });
const sb = await page.locator('.sheet').boundingBox();
check('the sheet fits inside the screen', sb.x >= 0 && sb.x + sb.width <= 390, `(${sb.x.toFixed(0)}..${(sb.x + sb.width).toFixed(0)})`);
await page.touchscreen.tap(195, 120);
check('a tap on the scrim closes the sheet', await gone('.sheet'));

// the drip morph: the synthetic click after touchend must not choose the first row
const more = page.getByRole('button', { name: 'More', exact: true });
await tapEl(more);
await page.waitForFunction(() => window.__gallery.api.morph.isOpen && window.__gallery.api.morph.p > 0.99, null, { timeout: 25000 });
await page.waitForTimeout(1200);
check('a tap opens the drip menu and it stays open', await page.evaluate(() => window.__gallery.api.morph.isOpening));
await page.screenshot({ path: `${out}/morph.png` });
await tapEl(page.locator('.morph-menu').getByRole('menuitem', { name: 'Print' }));
await page.waitForFunction(() => !window.__gallery.api.morph.isOpen, null, { timeout: 25000 });
check('tapping a row chooses it', (await last()) === 'menu:print', `(last "${await last()}")`);
await settle();
await tapEl(more);
await page.waitForFunction(() => window.__gallery.api.morph.isOpen && window.__gallery.api.morph.p > 0.99, null, { timeout: 25000 });
await page.touchscreen.tap(40, 700);
await page.waitForFunction(() => !window.__gallery.api.morph.isOpen, null, { timeout: 25000 });
check('tapping outside dismisses it', true);

check('no page errors', errors.length === 0, errors.length ? JSON.stringify(errors.slice(0, 3)) : '');
await browser.close();
const failed = results.filter((r) => !r).length;
console.log(`\n${results.length - failed}/${results.length} passed`);
process.exit(failed ? 1 : 0);
