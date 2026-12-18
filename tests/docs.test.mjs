import { chromium } from 'playwright';
import { mkdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { registry, codeFor, promptFor } from '../demo/docs/registry.js';

const base = process.env.URL ?? 'http://127.0.0.1:5173/demo/index.html';
const docsUrl = base.replace(/(?:index)?\.html(?:\?.*)?$/, 'docs.html');
const chrome = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const browser = await chromium.launch({ ...(existsSync(chrome) ? { executablePath: chrome } : {}), args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, permissions: ['clipboard-read','clipboard-write'] });
const page = await context.newPage();
const errors = [];
page.on('pageerror', (error) => errors.push(error.message));
let pass = 0, fail = 0;
const check = (condition, label, extra = '') => { console.log(`${condition ? 'PASS' : 'FAIL'}  ${label}${extra ? `  (${extra})` : ''}`); condition ? pass++ : fail++; };
const routeFor = (entry) => entry.id === 'install' ? '#/getting-started/installation' : entry.id === 'provider' ? '#/getting-started/react-provider' : entry.id === 'theme' ? '#/getting-started/theming' : entry.id === 'speed' ? '#/getting-started/animation-speed' : entry.factory ? `#/${entry.category.toLowerCase().replaceAll(' ', '-')}/${entry.id.toLowerCase()}` : `#/${entry.id.toLowerCase()}`;

await page.goto(base);
await page.waitForFunction(() => window.__gallery?.ready);
const dev = page.getByRole('button', { name: 'Open Docs' });
const bounds = await dev.boundingBox();
check(Boolean(bounds && bounds.x + bounds.width <= 1440 && bounds.y <= 24 && 1440 - bounds.x - bounds.width <= 24), 'Gallery dev button sits in the window corner', JSON.stringify(bounds));
await dev.click();
await page.waitForURL('**/docs.html');
check(new URL(page.url()).pathname.endsWith('/docs.html'), 'Gallery dev button opens the separate docs page');

await page.setViewportSize({ width: 1440, height: 900 });
await page.goto(`${docsUrl}#/`);
await page.waitForFunction(() => window.__docs?.stage?.renderer);
check(await page.locator('body').evaluate((el) => getComputedStyle(el).backgroundColor === 'rgb(0, 0, 0)'), 'Docs background is black');
check(await page.locator('.navigator').isVisible(), 'Navigator is visible at desktop width');
check(await page.locator('.page-title').first().innerText().then((s) => s === 'Liquid glass'), 'Landing page renders its framework title');
await mkdir('test-out/docs', { recursive: true });
await page.locator('.hero-preview').scrollIntoViewIfNeeded();
await page.waitForFunction(() => document.querySelector('.hero-preview .preview-mount')?.dataset.mounted === '1');
await page.waitForTimeout(250);
await page.evaluate(() => window.scrollTo(0, 0));
await page.screenshot({ path: 'test-out/docs/landing-1440.png', fullPage: false });
for (const width of [1280, 1920]) {
  await page.setViewportSize({ width, height: 900 });
  await page.screenshot({ path: `test-out/docs/landing-${width}.png`, fullPage: false });
}
await page.setViewportSize({ width: 1440, height: 900 });

const search = page.getByRole('searchbox', { name: 'Filter documentation' });
await search.fill('GlassCircle');
check(await page.locator('.nav-entry:visible').count() === 1, 'Navigator filter narrows matching entries');
await search.fill('');
await page.getByRole('button', { name: 'Search entries' }).click();
await page.getByRole('searchbox', { name: 'Search documentation' }).fill('GlassPill');
check(await page.locator('.search-results a').count() === 1, 'Global search filters and offers matching entries');
await page.getByRole('searchbox', { name: 'Search documentation' }).fill('');
await page.keyboard.press('Escape');
await page.locator('.nav-entry[data-entry-link="GlassCircle"]').click();
await page.waitForFunction(() => location.hash.toLowerCase().includes('glasscircle'));
await page.waitForFunction(() => document.querySelector('h1.page-title')?.textContent === 'GlassCircle');
check(await page.locator('h1.page-title').innerText() === 'GlassCircle', 'Entry navigation follows the URL hash', await page.evaluate(() => location.hash));
check(await page.locator('.nav-entry.active').getAttribute('data-entry-link') === 'GlassCircle', 'Navigator selection follows the current entry');
await page.locator('.preview-canvas').scrollIntoViewIfNeeded();
await page.waitForFunction(() => document.querySelector('.preview-mount')?.dataset.mounted === '1');
await page.waitForTimeout(250); await page.evaluate(() => window.scrollTo(0, 0));
await page.screenshot({ path: 'test-out/docs/entry-1440.png', fullPage: false });
const codeStyles = await page.locator('.code-text').first().evaluate((el) => ({ color: getComputedStyle(el).color, fill: getComputedStyle(el).webkitTextFillColor, bg: getComputedStyle(el.closest('.code-shell')).backgroundColor }));
const luminance = (rgb) => { const values = rgb.match(/[\d.]+/g).slice(0,3).map(Number).map((v) => { v /= 255; return v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; }); return .2126*values[0]+.7152*values[1]+.0722*values[2]; };
const ratio = (a,b) => { const [hi,lo] = [luminance(a),luminance(b)].sort((x,y)=>y-x); return (hi+.05)/(lo+.05); };
check(codeStyles.fill !== 'transparent' && ratio(codeStyles.color, codeStyles.bg) >= 7, 'Code is DOM text with at least 7:1 contrast', `${codeStyles.fill}, ${ratio(codeStyles.color,codeStyles.bg).toFixed(1)}:1`);
check(await page.locator('.page-title').first().evaluate((el) => getComputedStyle(el).webkitTextFillColor !== 'transparent'), 'Documentation title remains ordinary DOM text');

// Each public route resolves to its registry title. Component preview roots are lazy mounted near the viewport.
for (const entry of registry) {
  await page.evaluate((hash) => { location.hash = hash; }, routeFor(entry));
  await page.waitForFunction((name) => document.querySelector('h1.page-title')?.textContent === name, entry.name);
  const isSelected = await page.locator('.nav-entry.active').getAttribute('data-entry-link');
  check(await page.locator('h1.page-title').innerText() === entry.name, `Entry route renders ${entry.name}`);
  if (entry.factory) {
    const preview = page.locator('.preview-canvas');
    await preview.scrollIntoViewIfNeeded();
    await page.waitForFunction(() => document.querySelector('.preview-mount')?.dataset.mounted === '1');
    check(await page.locator('.preview-mount').locator('>*').count() > 0, `${entry.name} live preview mounts`);
    check(isSelected === entry.id, `${entry.name} is selected in the navigator`);
  }
}
check(errors.length === 0, 'All entry routes load without page errors', errors.slice(0, 3).join('; '));

await page.goto(`${docsUrl}#/glassbutton/glasscircle`);
await page.waitForSelector('.code-text');
await page.locator('[data-framework="HTML / JS"]').first().click();
check(await page.locator('.framework-select').inputValue() === 'HTML / JS', 'Framework tabs select the HTML / JS sample');
const snippet = codeFor(registry.find((e) => e.id === 'GlassCircle'), 'HTML / JS');
await page.locator('[data-copy-code="GlassCircle"]').first().click();
check((await page.evaluate(() => navigator.clipboard.readText())).includes('GlassCircle'), 'Copy code places the selected snippet on the clipboard');
await page.locator('[data-copy-prompt="GlassCircle"]').click();
await page.waitForFunction(() => document.querySelector('[data-copy-prompt="GlassCircle"]')?.textContent === 'Copied');
const promptCopied = await page.evaluate(() => navigator.clipboard.readText());
check(promptCopied.includes('Implement GlassCircle') && promptCopied.includes('npm install github:ArtefactApp/liquid-glass-web') && promptCopied.includes('GlassProvider') && promptCopied.includes('src/styles/glass.css'), 'Copy prompt places the registry prompt on the clipboard', promptCopied.slice(0, 80));

const wallButtons = page.locator('.wall-option');
if (await wallButtons.count() > 1) {
  const image = page.locator('.preview-wall'); const before = await image.getAttribute('src');
  await wallButtons.nth(1).click();
  check((await image.getAttribute('src')) !== before, 'Wall switcher changes the preview photograph');
} else check(await wallButtons.count() === 1, 'Aurora is the fallback when private wall images are absent');

// Execute every HTML / JS registry snippet with the real library stage and factory imports.
for (const entry of registry) {
  const html = codeFor(entry, 'HTML / JS');
  const result = await page.evaluate(async ({ source }) => {
    const stage = window.__docs.stage;
    const host = document.createElement('div'); host.id = 'preview'; document.body.append(host);
    const before = new Set(stage.layers), tickers = new Set(stage.tickers), listeners = new Set(stage.listeners);
    try { const AsyncFunction = Object.getPrototypeOf(async function(){}).constructor; await new AsyncFunction('stage', 'document', source)(stage, document); return ''; }
    catch (error) { return error.stack || String(error); }
    finally {
      for (const layer of [...stage.layers]) if (!before.has(layer)) stage.layers.splice(stage.layers.indexOf(layer),1);
      for (const ticker of [...stage.tickers]) if (!tickers.has(ticker)) stage.tickers.delete(ticker);
      for (const listener of [...stage.listeners]) if (!listeners.has(listener)) stage.listeners.delete(listener);
      stage.overlayRoot.replaceChildren(); stage.baseEl.removeAttribute('inert'); stage.setScrim(0);
      host.remove(); stage.ink.scan(); stage.wake();
    }
  }, { source: html });
  check(!result, `HTML / JS snippet runs: ${entry.name}`, result ? result.split('\n')[0] : '');
}

// Studio state, component switching, preview/code updates, reload persistence, and layer cleanup.
await page.evaluate(() => { location.hash = '#/studio/GlassCircle'; });
await page.waitForSelector('.inspector');
await page.locator('[data-option="sizeDp"]').evaluate((input) => { input.value = '58'; input.dispatchEvent(new Event('input', { bubbles: true })); });
await page.waitForTimeout(220);
check((await page.locator('[data-code="studio-code"]').innerText()).includes('58'), 'Studio slider updates generated code');
const tunedUrl = page.url();
await page.reload(); await page.waitForSelector('.inspector'); await page.waitForTimeout(180);
check(await page.locator('[data-option="sizeDp"]').inputValue() === '58', 'Reload restores tuned options from the URL');
await page.evaluate(() => { location.hash = '#/'; });
await page.waitForFunction(() => document.querySelector('.preview-mount')?.dataset.mounted === '1');
const initialLayers = await page.evaluate(() => window.__docs.stage.layers.length);
await page.evaluate(() => { location.hash = '#/studio/GlassCircle'; });
await page.waitForSelector('.inspector');
await page.locator('.picker').selectOption('GlassPill');
await page.waitForFunction(() => document.querySelector('.picker')?.value === 'GlassPill');
check(await page.locator('[data-option="text"]').count() === 1 && await page.locator('[data-option="sizeDp"]').count() === 0, 'Component picker rebuilds the inspector for real components');
await page.locator('.picker').selectOption('GlassCircle');
await page.waitForFunction(() => document.querySelector('.picker')?.value === 'GlassCircle');
await page.locator('.picker').selectOption('GlassPill');
await page.waitForFunction(() => document.querySelector('.picker')?.value === 'GlassPill');
await page.locator('[data-reset]').click();
await page.waitForFunction(() => location.hash === '#/studio/GlassPill');
check(await page.locator('[data-option="text"]').inputValue() === 'Continue', 'Reset restores component defaults');
await page.waitForFunction(() => document.querySelector('.studio-preview .preview-mount')?.dataset.mounted === '1');
await page.waitForTimeout(250);
await page.screenshot({ path: 'test-out/docs/studio-1440.png', fullPage: false });
await page.evaluate(() => { location.hash = '#/'; });
await page.waitForFunction(() => document.querySelector('.preview-mount')?.dataset.mounted === '1');
const afterStudio = await page.evaluate(() => window.__docs.stage.layers.length);
console.log(`Returned landing layer count: ${afterStudio}; mounted previews: ${await page.evaluate(() => window.__docs.mountedCount)}`);
check(afterStudio === initialLayers, 'Leaving Studio releases its component layers', `${initialLayers} -> ${afterStudio}`);

// The navigator becomes an Esc-dismissible drawer on phone widths.
await page.setViewportSize({ width: 390, height: 844 });
await page.goto(`${docsUrl}#/glassbutton/glasscircle`);
await page.waitForSelector('h1.page-title');
check(await page.locator('.navigator').evaluate((el) => getComputedStyle(el).transform !== 'none'), 'Navigator is a drawer at phone width');
await page.getByRole('button', { name: 'Toggle navigator' }).click();
check(await page.locator('.navigator').evaluate((el) => el.classList.contains('open')), 'Phone navigator drawer opens from the bar');
await page.keyboard.press('Escape');
check(!(await page.locator('.navigator').evaluate((el) => el.classList.contains('open'))), 'Escape closes the navigator drawer');
await page.locator('.preview-canvas').scrollIntoViewIfNeeded();
await page.waitForFunction(() => document.querySelector('.preview-mount')?.dataset.mounted === '1');
await page.waitForTimeout(200); await page.evaluate(() => window.scrollTo(0, 0));
await page.screenshot({ path: 'test-out/docs/entry-390.png', fullPage: false });
await page.goto(`${docsUrl}#/`);
await page.screenshot({ path: 'test-out/docs/landing-390.png', fullPage: false });
await page.goto(`${docsUrl}#/studio/GlassCircle`);
await page.waitForSelector('.inspector');
await page.waitForFunction(() => document.querySelector('.studio-preview .preview-mount')?.dataset.mounted === '1');
await page.waitForTimeout(200);
await page.screenshot({ path: 'test-out/docs/studio-390.png', fullPage: false });
// The tab bar's search icon is drawn inside an ink clip kept in viewport pixels: it must follow the button when the page
// scrolls, or the icon is clipped away (it vanished on the live docs once the preview had been scrolled).
await page.goto(`${docsUrl}#/navigation/glasstabbar`);
await page.waitForFunction(() => document.querySelector('.preview-mount')?.dataset.mounted === '1');
const clipFollows = () => page.evaluate(() => {
  const el = document.querySelector('.preview-mount .tabbar-search'), k = el?.__inkClip, b = el?.getBoundingClientRect(), d = devicePixelRatio;
  return Boolean(k && b && Math.abs(k.x - b.left * d) < 1.5 && Math.abs(k.y - b.top * d) < 1.5);
});
await page.evaluate(() => document.querySelector('.preview-mount').scrollIntoView({ block: 'center' }));
await page.waitForTimeout(700);
check(await clipFollows(), 'Tab bar search icon clip is in place once the preview is scrolled into view');
await page.evaluate(() => window.scrollBy(0, 140));
await page.waitForTimeout(700);
check(await clipFollows(), 'Tab bar search icon clip follows the button when the page scrolls again');

check(errors.length === 0, 'No page errors during docs and Studio interactions', errors.slice(0, 4).join('; '));

await browser.close();
console.log(`\n${pass} passed, ${fail} failed`);
if (fail) process.exitCode = 1;
