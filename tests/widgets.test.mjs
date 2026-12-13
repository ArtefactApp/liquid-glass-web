// Every interactive part of the cards and controls, driven as a person would: ticks, chips, the files button, the
// player (play, its clock, seeking, pause, replay, the end), its gif art, the voice card (play, hold to record, play
// it back), GlassTick and GlassRadio, a dialog's buttons, the tab bar's search, and the walls.
// usage: node tests/widgets.test.mjs [chromium]   (the preview server must be running: pnpm preview)
import { chromium } from 'playwright';
import { existsSync } from 'node:fs';

const base = process.env.URL ?? 'http://127.0.0.1:5173/demo/index.html';
const chrome = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const b = await chromium.launch({ ...(existsSync(chrome) ? { executablePath: chrome } : {}), args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--autoplay-policy=no-user-gesture-required', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'] });
const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, permissions: ['microphone'] });
const p = await ctx.newPage();
const errs = []; p.on('pageerror', (e) => errs.push(String(e)));
let pass = 0, fail = 0;
const check = (ok, what, detail = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${what}${detail ? `  (${detail})` : ''}`); ok ? pass++ : fail++; };
const last = () => p.evaluate(() => window.__gallery.last);
const W = (k) => `window.__gallery.api.widgets.${k}`;
const centre = async (sel) => { await p.evaluate((s) => document.querySelector(s).scrollIntoView({ block: 'center' }), sel); await p.waitForTimeout(250); const r = await p.locator(sel).first().boundingBox(); return [r.x + r.width / 2, r.y + r.height / 2]; };
const tap = async (sel) => { const [x, y] = await centre(sel); await p.mouse.click(x, y); await p.waitForTimeout(250); };
const go = async (pane) => { await p.goto(`${base}?pane=${pane}`); await p.waitForFunction(() => document.documentElement.dataset.ready === '1', null, { timeout: 60000 }); await p.waitForTimeout(700); };

// ---- the cards ----
await go('widgets');
const planPill = '.wg-glass .wg-pill:nth-child(2)';
const before = await p.getAttribute(planPill, 'aria-checked');
await tap(planPill);
check((await p.getAttribute(planPill, 'aria-checked')) !== before && /^plan:/.test(await last()), 'a plan pill ticks');
await tap(planPill);
check((await p.getAttribute(planPill, 'aria-checked')) === before, 'and unticks');
const shopPill = '.bento .bento-stack .wg-glass .wg-pill:nth-child(3)';
await tap(shopPill);
check(/^shop:/.test(await last()) && (await p.getAttribute(shopPill, 'aria-checked')) === 'true', 'a shopping pill ticks');
await tap('.gx-files .gc');
check((await last()) === 'files', 'the files button opens');
await tap('.gx-photo .gx-chips .gc:last-child');
check((await last()) === 'photos', 'a photo chip opens');

// the player: play, its clock, seek, pause, replay, the end
const pl = (k) => p.evaluate((k) => window.__gallery.api.widgets.player[k], k);
const ppSel = '.gx-player .gx-transport .gx-glyph:nth-child(2)';
await tap(ppSel);
const t1 = await pl('position'); await p.waitForTimeout(1200); const t2 = await pl('position');
check((await pl('playing')) && t2 - t1 > 0.6, 'the player plays and its clock runs', `${t1.toFixed(2)} s -> ${t2.toFixed(2)} s`);
const audioOk = await p.evaluate(() => { const a = window.__gallery.api.widgets.player.audio; return !!a && !a.paused && a.currentTime > 0; });
check(audioOk, 'its audio is really playing');
const sc = await p.locator('.gx-scrub').boundingBox();
await p.mouse.click(sc.x + sc.width * 0.5, sc.y + sc.height / 2);
await p.waitForTimeout(250);
const half = await pl('position'), dur = await pl('duration');
check(Math.abs(half - dur / 2) < 1.2, 'the scrubber seeks', `${half.toFixed(1)} of ${dur.toFixed(1)} s`);
await p.waitForTimeout(900);
const after = await pl('position');
check(after > half + 0.3 && after < half + 2.5, 'it plays on from there (no snapping back)', `${half.toFixed(1)} s -> ${after.toFixed(1)} s`);
// a drag held in place keeps the thumb under the finger while the track plays
await p.mouse.move(sc.x + sc.width * 0.2, sc.y + sc.height / 2); await p.mouse.down();
await p.mouse.move(sc.x + sc.width * 0.75, sc.y + sc.height / 2, { steps: 6 });
await p.waitForTimeout(700);
const heldAt = await pl('position');
await p.mouse.up(); await p.waitForTimeout(700);
const released = await pl('position');
check(Math.abs(heldAt - dur * 0.75) < 0.6 && released > heldAt && released < heldAt + 2, 'dragging the thumb holds it there, then plays on', `${heldAt.toFixed(1)} s held, ${released.toFixed(1)} s after`);
await tap(ppSel);
const s1 = await pl('position'); await p.waitForTimeout(700); const s2 = await pl('position');
check(!(await pl('playing')) && Math.abs(s2 - s1) < 0.05, 'pause stops the clock');
await tap('.gx-player .gx-controls > .gx-glyph:first-child');
check((await pl('playing')) && (await pl('position')) < 1.5, 'replay starts again from the top');
await p.evaluate(() => window.__gallery.api.widgets.player.seek(window.__gallery.api.widgets.player.duration - 0.6));
await p.waitForTimeout(1500);
check(!(await pl('playing')) && (await last()) === 'player:ended', 'it stops at the end');
// the gif art moves: two shots of the squircle differ
const art = await p.locator('.gx-art').boundingBox();
const a1 = await p.screenshot({ clip: art }); await p.waitForTimeout(400); const a2 = await p.screenshot({ clip: art });
check(!a1.equals(a2), 'a gif in the art slot plays');

// the voice card: tap plays the hum, a second tap stops, hold records from the microphone, let go, tap plays it back
const vm = () => p.evaluate(() => window.__gallery.api.widgets.voice.mode);
const [vx, vy] = await centre('.gx-voice');
await p.mouse.click(vx, vy); await p.waitForTimeout(400);
const scales = () => p.evaluate(() => [...document.querySelectorAll('.gx-oval')].map((o) => o.style.transform).join());
const o1 = await scales(); await p.waitForTimeout(250); const o2 = await scales();
check((await vm()) === 'playing' && o1 !== o2, 'the voice card plays and its ovals move with the sound');
await p.mouse.click(vx, vy); await p.waitForTimeout(300);
check((await vm()) === 'idle', 'a second tap stops it');
await p.mouse.move(vx, vy); await p.mouse.down();
// the microphone may take a moment to be granted, and the fake one beeps with silences: wait for the recording, then
// watch the ovals over a second for any movement
let rec = 'idle';
for (let k = 0; k < 30 && rec !== 'recording'; k++) { await p.waitForTimeout(100); rec = await vm(); }
const seen = new Set();
for (let k = 0; k < 10; k++) { seen.add(await scales()); await p.waitForTimeout(100); }
await p.mouse.up(); await p.waitForTimeout(600);
check(rec === 'recording' && seen.size > 1, 'holding it records, the ovals following the microphone', `${seen.size} different shapes`);
check(!!(await p.evaluate(() => window.__gallery.api.widgets.voice.url)) && (await vm()) === 'idle', 'letting go keeps the recording');
await p.mouse.click(vx, vy); await p.waitForTimeout(300);
check((await vm()) === 'playing', 'and a tap plays it back');
await p.mouse.click(vx, vy);

// ---- controls ----
await go('controls');
const tick = '.tick:nth-of-type(2)';
const tb = await p.locator('.tick').nth(1).getAttribute('aria-checked');
await p.locator('.tick').nth(1).click(); await p.waitForTimeout(300);
check((await p.locator('.tick').nth(1).getAttribute('aria-checked')) !== tb, 'GlassTick toggles');
await p.locator('.radio').nth(2).click(); await p.waitForTimeout(300);
check((await p.locator('.radio').nth(2).getAttribute('aria-checked')) === 'true' && (await p.locator('.radio').nth(0).getAttribute('aria-checked')) === 'false', 'GlassRadio picks one');

// ---- a dialog's own button closes it ----
await go('overlays');
await p.evaluate(() => window.__gallery.api.open.dialog());
await p.waitForTimeout(1200);
await p.locator('.dialog .gc', { hasText: 'Cancel' }).click();
await p.waitForTimeout(1500);
check((await p.locator('.dialog').count()) === 0, "a dialog's button closes it");

// ---- the tab bar's search ----
await tap('.tabbar-search-btn'); await p.waitForTimeout(900);
await p.keyboard.type('pdf'); await p.waitForTimeout(200);
check((await p.evaluate(() => document.querySelector('.tabbar-wrap').classList.contains('searching'))) && (await last()) === 'dock-search:pdf', 'the search button opens a field that takes text');
await tap('.tabbar'); await p.waitForTimeout(900);
check(!(await p.evaluate(() => document.querySelector('.tabbar-wrap').classList.contains('searching'))), 'the folded bar closes it');

// ---- walls ----
const walls = await p.evaluate(() => [...document.getElementById('bg').options].map((o) => o.value));
const local = await p.evaluate(() => !!window.__gallery.stage.images.lake);
check(local ? walls.includes('lake') && (await p.evaluate(() => window.__gallery.stage.wallName)) === 'lake' : !walls.includes('lake'), 'walls offered are the ones present', walls.join(', '));

check(errs.length === 0, 'no page errors', errs.slice(0, 2).join(' | '));
console.log(`${pass}/${pass + fail} passed`);
await b.close();
process.exit(fail ? 1 : 0);
