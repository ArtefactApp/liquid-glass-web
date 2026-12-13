// Drives every component of the gallery with real input and checks what happens.
//   node tests/gallery.test.mjs <outDir> [browser: chromium | firefox | webkit]
import { chromium, firefox, webkit } from 'playwright';
import { mkdirSync, existsSync } from 'node:fs';

const [outDir = 'shots-gallery', browserName = 'chromium'] = process.argv.slice(2);
const base = process.env.URL ?? 'http://127.0.0.1:5173/demo/index.html';
mkdirSync(outDir, { recursive: true });
const engine = { chromium, firefox, webkit }[browserName];
const args = browserName === 'chromium' ? ['--use-angle=swiftshader', '--use-gl=angle', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] : [];
const chrome = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const browser = await engine.launch({ ...(browserName === 'chromium' && existsSync(chrome) ? { executablePath: chrome } : {}), args });
const page = await browser.newPage({ viewport: { width: 900, height: 820 }, deviceScaleFactor: 1 });
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
const clip = { x: 230, y: 0, width: 440, height: 800 };
// software GL is slow, so a toast's 4 s would pass before the test could look at it
await page.addInitScript(() => { window.__toastMs = 120000; });

const results = [];
const check = (name, ok, extra = '') => { results.push(ok); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${extra ? '  ' + extra : ''}`); };
const last = () => page.evaluate(() => window.__gallery.last);
const settle = async (timeout = 15000) => {
  const t0 = Date.now();
  await page.waitForTimeout(60);
  while (Date.now() - t0 < timeout) {
    if (await page.evaluate(() => window.__gallery.stage.idle)) return true;
    await page.waitForTimeout(40);
  }
  return false;
};
const shot = async (name) => { await settle(); await page.screenshot({ path: `${outDir}/${name}.png`, clip }); };
// VERIFY=1: every partial redraw is compared with a full redraw of the same frame, pixel for pixel
const verify = process.env.VERIFY === '1' || process.argv.includes('--verify');
const tally = { frames: 0, partial: 0, skipped: 0, hits: 0, mismatches: 0, worst: 0, bad: [] };
const collect = async () => {
  if (!verify) return;
  const s = await page.evaluate(() => (window.__gallery ? { ...window.__gallery.stage.stats, D: window.__gallery.stage.stats.lastBad } : null)).catch(() => null);
  if (!s) return;
  tally.frames += s.frames; tally.partial += s.partial; tally.skipped += s.skipped; tally.hits += s.hits; tally.mismatches += s.mismatches; tally.worst = Math.max(tally.worst, s.worst);
  if (s.mismatches) tally.bad.push(s.D);
};
const open = async (pane) => {
  await collect();
  await page.goto(`${base}?pane=${pane}${verify ? '&verify=1' : ''}${process.env.QS ?? ''}`);
  await page.waitForSelector('html[data-ready]');
  await settle();
};
const gone = async (sel, timeout = 8000) => { try { await page.waitForSelector(sel, { state: 'detached', timeout }); return true; } catch { return false; } };
const btn = (name) => page.getByRole('button', { name, exact: true }).first();

// ---- buttons ------------------------------------------------------------------------------------
await open('buttons');
// text and icons are drawn in the glass frame, and the page's own copies are invisible (but still there for clicks)
await page.waitForSelector('html.ink-on', { timeout: 10000 }).catch(() => {});
const inkInfo = await page.evaluate(() => ({
  on: document.documentElement.classList.contains('ink-on'), items: window.__gallery.stage.ink.count,
  fill: getComputedStyle(document.querySelector('.headline')).webkitTextFillColor,
  hit: document.querySelector('.gc-label')?.getBoundingClientRect().width > 0,
}));
check('text and icons are drawn into the glass frame, the page copies are hidden', inkInfo.on && inkInfo.items > 30 && /0, 0, 0, 0|transparent/.test(inkInfo.fill) && inkInfo.hit, `(${inkInfo.items} items, fill ${inkInfo.fill})`);
await btn('Save').click(); await settle();
check('a pill click fires its action', (await last()) === 'save', `(last "${await last()}")`);
await page.getByRole('button', { name: 'Notes', exact: true }).click(); await settle();
check('a chip click fires its action', (await last()) === 'notes');
await btn('Disabled').click({ force: true }).catch(() => {}); await settle();
check('a disabled text action does nothing', (await last()) !== 'disabled');

// ---- a chip pressed and dragged inside a card: no assertion of its own, it drives the card's kept blur so the
//      redraw verification below covers that path (it fails if the pixels ever differ from a full redraw)
await open('surfaces');
const starred = page.getByRole('button', { name: 'Starred', exact: true });
const sb0 = await starred.boundingBox();
await page.mouse.move(sb0.x + sb0.width / 2, sb0.y + sb0.height / 2); await page.mouse.down();
for (let i = 0; i < 14; i++) { await page.mouse.move(sb0.x + sb0.width / 2 + Math.sin(i / 2) * 50, sb0.y + sb0.height / 2 + Math.cos(i / 2) * 18); await page.waitForTimeout(40); }
await page.mouse.up(); await settle();
await open('buttons');

// ---- tabs (the dock) ----------------------------------------------------------------------------
const cells = page.locator('#dock .tabbar-row:not(.tabbar-sel) .tabbar-cell');
await cells.nth(2).click(); await settle();
const act = await page.evaluate(() => window.__gallery.active);
check('tapping a tab switches the pane', act === 'controls', `(active "${act}")`);
check('the chosen tab is marked selected', (await cells.nth(2).getAttribute('aria-selected')) === 'true');
await page.keyboard.press('Tab').catch(() => {});

// ---- controls -----------------------------------------------------------------------------------
await open('controls');
const sync = page.locator('[aria-label="Sync notes"]');
await sync.click(); await settle();
check('a toggle flips on click', (await sync.getAttribute('aria-checked')) === 'true' && (await last()) === 'sync:true');
await shot('toggle-on');
await sync.focus(); await page.keyboard.press('Space'); await settle();
check('and back with the keyboard', (await sync.getAttribute('aria-checked')) === 'false', `(last "${await last()}")`);

const vol = page.locator('[aria-label="Volume"]');
const v0 = parseFloat(await vol.getAttribute('aria-valuenow'));
await vol.focus(); await page.keyboard.press('ArrowRight'); await page.keyboard.press('ArrowRight'); await settle();
const v1 = parseFloat(await vol.getAttribute('aria-valuenow'));
check('a slider moves with the arrow keys', v1 > v0, `(${v0.toFixed(2)} to ${v1.toFixed(2)})`);
const vb = await vol.boundingBox();
const thumbX = vb.x + vb.width * v1;
await page.mouse.move(thumbX, vb.y + vb.height / 2);
await page.mouse.down();
await page.mouse.move(thumbX + vb.width * 0.25, vb.y + vb.height / 2, { steps: 6 });
await shot('slider-dragging');
await page.mouse.up(); await settle();
const v2 = parseFloat(await vol.getAttribute('aria-valuenow'));
check('dragging a slider thumb changes its value', v2 > v1 + 0.1, `(${v1.toFixed(2)} to ${v2.toFixed(2)})`);

await page.getByRole('radio', { name: 'Two' }).click(); await settle();
check('a radio chooses and the others clear', (await page.getByRole('radio', { name: 'Two' }).getAttribute('aria-checked')) === 'true' && (await page.getByRole('radio', { name: 'One' }).getAttribute('aria-checked')) === 'false');
await page.getByLabel('Note name').fill('Trip plan');
check('the text field takes text', (await page.getByLabel('Note name').inputValue()) === 'Trip plan');
check('the error field is marked invalid', (await page.getByLabel('Password').getAttribute('aria-invalid')) === 'true');
await shot('controls-after');

// ---- overlays -----------------------------------------------------------------------------------
await open('overlays');
await btn('Dialog').click(); await page.waitForSelector('.dialog'); await shot('dialog-open');
const scrim = await page.evaluate(() => window.__gallery.stage.scrim);
check('a dialog opens and dims what is under it', scrim > 0.95, `(scrim ${scrim.toFixed(2)})`);
check('the page behind it is inert', await page.evaluate(() => document.getElementById('phone').hasAttribute('inert')));
await btn('Cancel').click();
check('Cancel closes the dialog and clears the dim', (await gone('.dialog')) && (await page.evaluate(() => window.__gallery.stage.scrim)) === 0 && (await last()) === 'dialog:dismiss');
await btn('Dialog').click(); await page.waitForSelector('.dialog'); await settle();
await page.keyboard.press('Escape');
check('Escape closes a dialog', await gone('.dialog'));
await btn('Dialog').click(); await page.waitForSelector('.dialog'); await settle();
await page.locator('.dialog').getByRole('button', { name: 'Delete', exact: true }).click();
check('the confirm button confirms', (await gone('.dialog')) && (await last()) === 'dialog:confirm');
await btn('Alert').click(); await page.waitForSelector('.dialog'); await shot('alert-open');
await btn('OK').click(); check('a centred alert closes on OK', (await gone('.dialog')) && (await last()) === 'alert:ok');

await btn('Sheet').click(); await page.waitForSelector('.sheet'); await shot('sheet-open');
check('a sheet opens', (await page.locator('.sheet').count()) === 1);
await page.mouse.click(60, 120); // the scrim
check('tapping outside closes the sheet', await gone('.sheet'));
await btn('Sheet').click(); await page.waitForSelector('.sheet'); await settle();
const sb = await page.locator('.sheet').boundingBox();
await page.mouse.move(sb.x + sb.width / 2, sb.y + 20);
await page.mouse.down(); await page.mouse.move(sb.x + sb.width / 2, sb.y + 20 + sb.height * 0.5, { steps: 8 }); await page.mouse.up();
check('dragging the sheet down dismisses it', await gone('.sheet'));

await btn('Toast').click(); await page.waitForSelector('.toast'); await shot('toast-open');
await page.locator('.toast').getByRole('button', { name: 'Undo' }).click();
check('a toast action runs and the toast leaves', (await last()) === 'toast:undo' && (await gone('.toast')));

const more = page.getByRole('button', { name: 'More', exact: true });
await more.click();
await page.waitForFunction(() => window.__gallery.api.morph.isOpen && window.__gallery.api.morph.p > 0.99, null, { timeout: 15000 });
await shot('morph-open');
check('the drip morph opens from its button', await page.evaluate(() => window.__gallery.api.morph.isOpen));
await page.locator('.morph-menu').getByRole('menuitem', { name: 'Print' }).click();
await page.waitForFunction(() => !window.__gallery.api.morph.isOpen, null, { timeout: 15000 });
check('choosing a row folds it back, then runs it', (await last()) === 'morph:Print' || (await last()) === 'menu:print', `(last "${await last()}")`);
check('and focus returns to the button', (await page.evaluate(() => document.activeElement?.getAttribute('aria-label'))) === 'More');

check('no page errors', errors.length === 0, errors.length ? JSON.stringify(errors.slice(0, 3)) : '');
await collect();
if (verify) {
  check('every partial redraw matches a full redraw, kept blurs included', tally.mismatches === 0 && tally.partial > 0 && tally.hits > 0,
    `(${tally.partial} partial of ${tally.frames} drawn, ${tally.skipped} skipped, ${tally.hits} kept blurs reused, ${tally.mismatches} mismatched, worst ${tally.worst}${tally.bad.length ? ' ' + JSON.stringify(tally.bad[0]) : ''})`);
}
await browser.close();
const failed = results.filter((r) => !r).length;
console.log(`\n${results.length - failed}/${results.length} passed`);
process.exit(failed ? 1 : 0);
