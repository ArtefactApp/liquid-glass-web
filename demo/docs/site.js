import * as LG from '../../src/index.js';
import { registry, categories, codeFor, promptFor } from './registry.js';

const app = document.querySelector('#docs-app');
const overlayRoot = document.querySelector('#docs-overlays');
const canvas = document.querySelector('#docs-gl');
const componentEntries = registry.filter((entry) => entry.factory);
const frameworks = ['React', 'Next.js', 'HTML / JS'];
const summaries = Object.fromEntries(registry.map((entry) => [entry.id, entry.summary]));
let stage, framework = localStorage.getItem('lg-framework') || 'React', activeWall = localStorage.getItem('lg-wall') || 'aurora';
let availableWalls = [{ id: 'aurora', label: 'Aurora', src: 'assets/aurora.jpg' }];
let currentEntry = null, currentRoute = '#/', drawerOpen = false, previewObserver;
const mounted = new Map();
let navigatorTemplate = '';
const allRoutes = (entry) => entry.id === 'install' ? '#/getting-started/installation' : entry.id === 'provider' ? '#/getting-started/react-provider' : entry.id === 'theme' ? '#/getting-started/theming' : entry.id === 'speed' ? '#/getting-started/animation-speed' : entry.factory ? `#/${entry.category.toLowerCase().replaceAll(' ', '-')}/${entry.id.toLowerCase()}` : `#/${entry.id.toLowerCase()}`;
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const byId = (id) => registry.find((item) => item.id.toLowerCase() === String(id).toLowerCase());
const kindOf = (entry) => entry.factory ? 'C' : entry.id.startsWith('use') ? 'H' : ['setClip', 'ink'].includes(entry.id) ? 'F' : 'G';

function highlight(source) {
  const token = /(\/\/[^\n]*|#[^\n]*|\b(?:import|from|const|let|var|new|await|return|export|default|function|async|true|false|null)\b|'[^'\n]*'|"[^"\n]*"|\b\d+(?:\.\d+)?\b|<\/?[A-Za-z][\w.]*(?=\s|\/?>)|\b(?:Glass\w+|React)\b|\b[a-z_$][\w$]*(?=\s*\()|\b[a-zA-Z_$][\w$]*(?=\s*=))/g;
  let out = '', last = 0, match;
  while ((match = token.exec(source))) {
    out += esc(source.slice(last, match.index));
    const value = match[0];
    const cls = value.startsWith('//') || value.startsWith('#') ? 'tok-comment' : /^['"]/.test(value) ? 'tok-str' : /^<\/?/.test(value) ? 'tok-tag' : /^\d/.test(value) ? 'tok-num' : /^(Glass|React)/.test(value) ? 'tok-type' : /^(import|from|const|let|var|new|await|return|export|default|function|async|true|false|null)$/.test(value) ? 'tok-key' : /=$/.test(value) ? 'tok-attr' : 'tok-fn';
    out += `<span class="${cls}">${esc(value)}</span>`; last = token.lastIndex;
  }
  return out + esc(source.slice(last));
}

function cleanMount(root) {
  const record = mounted.get(root);
  if (!record) return;
  try { record.instance?.destroy?.(); } catch { /* the layer snapshots below still guarantee release */ }
  try { record.instance?.close?.(); } catch { /* overlay factories may close asynchronously */ }
  record.instance?.el?.remove?.();
  for (const layer of [...stage.layers]) if (!record.layers.has(layer)) stage.layers.splice(stage.layers.indexOf(layer), 1);
  for (const ticker of [...stage.tickers]) if (!record.tickers.has(ticker)) stage.tickers.delete(ticker);
  for (const listener of [...stage.listeners]) if (!record.listeners.has(listener)) stage.listeners.delete(listener);
  if (record.box) stage.ink.unwatch(record.box);
  mounted.delete(root);
  stage.wake();
}

function makeFactoryProps(entry, values = {}) {
  const props = { ...entry.defaults, ...values };
  for (const key of ['src', 'art']) if (typeof props[key] === 'string' && props[key].startsWith('../demo/')) props[key] = props[key].replace('../demo/', '');
  if (entry.id === 'GlassCard' || entry.id === 'GlassPanel' || entry.id === 'GlassBar') props.children = [LG.h('p', {}, 'A glass surface')];
  if (entry.id === 'Bento' || entry.id === 'Stack') {
    const card = LG.GlassCard(stage, { children: [LG.h('p', {}, entry.id === 'Bento' ? 'Bento layout' : 'Stack layout')], radiusDp: 24 });
    const el = LG[entry.id](card);
    return { instance: { el, destroy() { card.destroy?.(); el.remove(); } } };
  }
  if (entry.id === 'GlassMorphMenu') {
    const button = LG.GlassCircle(stage, { icon: 'ellipsis', label: 'More' });
    const menu = LG.GlassMorphMenu(stage, { button, items: [{ label: 'Share', icon: 'share-2' }], screenEl: document.querySelector('.preview-canvas') });
    return { instance: { el: button.el, destroy() { menu.close?.(); button.destroy?.(); button.el.remove(); } } };
  }
  if (['GlassDialog', 'GlassSheet', 'GlassToast'].includes(entry.id)) {
    let overlay;
    const trigger = LG.GlassPill(stage, { text: entry.id === 'GlassDialog' ? 'Open dialog' : entry.id === 'GlassSheet' ? 'Open sheet' : 'Show toast', onClick: () => { overlay = LG[entry.factory](stage, props); } });
    return { instance: { el: trigger.el, destroy() { overlay?.close?.(); trigger.destroy?.(); trigger.el.remove(); } } };
  }
  return { instance: LG[entry.factory](stage, props) };
}

function mountPreview(root) {
  if (!root || mounted.has(root)) return;
  const entry = byId(root.dataset.entry);
  if (!entry?.factory) return;
  const box = root.closest('.preview-canvas');
  const record = { layers: new Set(stage.layers), tickers: new Set(stage.tickers), listeners: new Set(stage.listeners), box, instance: null };
  try {
    const made = makeFactoryProps(entry, JSON.parse(root.dataset.values || '{}'));
    record.instance = made.instance;
    const el = made.instance?.el ?? made.instance;
    if (el?.nodeType) root.append(el);
    mounted.set(root, record);
    stage.ink.watch(box);
    root.dataset.mounted = '1';
    stage.ink.touch(); stage.wake();
  } catch (error) { console.error(`Preview ${entry.name}:`, error); cleanMount(root); }
}

function observePreviews() {
  previewObserver?.disconnect();
  for (const [root] of mounted) cleanMount(root);
  previewObserver = new IntersectionObserver((items) => {
    for (const item of items) {
      const root = item.target.querySelector('.preview-mount');
      if (!root) continue;
      if (item.isIntersecting) mountPreview(root);
      else cleanMount(root);
    }
  }, { rootMargin: '260px 0px' });
  document.querySelectorAll('.preview-canvas').forEach((box) => previewObserver.observe(box));
}

function wallMarkup() {
  return `<div class="wall-switch" aria-label="Preview backdrop">${availableWalls.map((wall) => `<button class="wall-option" data-wall="${wall.id}" aria-label="${wall.label} wall" title="${wall.label}" style="background-image:url('${wall.src}')"></button>`).join('')}</div>`;
}

function previewMarkup(entry, { hero = false, studio = false, values = {} } = {}) {
  const cls = `preview-canvas${hero ? ' hero-preview' : ''}${studio ? ' studio-preview' : ''}`;
  const id = entry?.id || 'GlassTabBar';
  return `<div class="${cls}" data-preview="${esc(id)}"><img class="preview-wall ink-pic" alt="" src="${esc(activeWall === 'aurora' ? 'assets/aurora.jpg' : `assets/local/walls/${activeWall}.jpg`)}">${wallMarkup()}<div class="preview-mount" data-entry="${esc(id)}" data-values="${esc(JSON.stringify(values))}"></div></div>`;
}

function codeBlock(entry, { tuned = {}, changed = false, id = 'page' } = {}) {
  const code = codeFor(entry, framework, tuned, changed);
  return `<div class="code-shell" data-code-for="${esc(entry.id)}"><div class="code-head">${frameworks.map((f) => `<button class="code-tab${f === framework ? ' active' : ''}" data-framework="${esc(f)}">${esc(f)}</button>`).join('')}<button class="copy-code" data-copy-code="${esc(entry.id)}">Copy</button></div><pre class="code-text" data-code="${esc(id)}"><code>${highlight(code)}</code></pre></div>`;
}

function renderChrome() {
  app.innerHTML = `<header class="globalbar"><a class="brand" href="#/">Liquid glass</a><nav class="global-links"><a href="#/getting-started/installation">Get started</a><a href="#/buttons/glasscircle">Components</a><a href="#/studio/GlassCircle">Studio</a><a href="index.html">Gallery</a><a href="https://github.com/ArtefactApp/liquid-glass-web" target="_blank" rel="noreferrer">GitHub</a></nav><button class="search-open" aria-label="Search entries">⌕</button></header><header class="docsbar"><div class="docsbar-left"><button class="nav-toggle" aria-label="Toggle navigator">☰</button><span class="docsbar-title">▣ &nbsp;Documentation</span></div><div class="docsbar-right"><label>Framework: <select class="framework-select" aria-label="Framework"><option>React</option><option>Next.js</option><option>HTML / JS</option></select></label><button class="copy-menu" data-copy-page>Copy prompt &nbsp;⌄</button></div></header><div class="search-pop" role="dialog" aria-label="Search"><div class="search-box"><input type="search" placeholder="Search documentation" aria-label="Search documentation"><div class="search-results"></div></div></div><div class="drawer-scrim"></div><div class="site-layout"><aside class="navigator"><a class="nav-all" href="#/">‹ All components</a><a class="nav-root" href="#/">Liquid glass</a>${categories.map((category) => `<div class="nav-group"><div class="nav-group-title">${esc(category)}</div>${registry.filter((e) => e.category === category).map((e) => `<a class="nav-entry" data-entry-link="${esc(e.id)}" href="${allRoutes(e)}"><span class="kind">${kindOf(e)}</span><span>${esc(e.name)}</span></a>`).join('')}</div>`).join('')}<div class="nav-filter"><input type="search" placeholder="Filter" aria-label="Filter documentation"><button class="slash-key" aria-label="Focus filter">/</button></div></aside><main class="main" id="main-content"></main></div>`;
  app.querySelector('.framework-select').value = framework;
  navigatorTemplate = app.querySelector('.navigator').outerHTML;
  const copyMenu = document.createElement('div');
  copyMenu.className = 'copy-dropdown-menu';
  copyMenu.innerHTML = '<button data-copy-current-prompt>Copy prompt for this page</button><button data-copy-markdown>Copy page as Markdown</button>';
  app.querySelector('.copy-menu').after(copyMenu);
}

function heroBlock() {
  const hero = registry.find((e) => e.id === 'GlassTabBar');
  return `<section class="hero-band"><p class="eyebrow">Framework</p><h1 class="page-title landing-title">Liquid glass</h1><p class="abstract">Liquid glass for the web, in React, Next.js and plain JavaScript.</p><div class="availability"><span>React 18+</span><span>Next.js 13+</span><span>Chrome</span><span>Safari</span><span>Firefox</span><span>Edge</span></div></section><section class="section"><h2>Overview</h2><p class="shortline">One WebGL2 stage draws every glass layer, with DOM text and controls kept accessible.</p>${previewMarkup(hero, { hero: true })}<p class="shortline">Compose glass surfaces, controls and navigation over any wall, then tune the optics in Studio.</p></section><section class="section"><h2>Topics</h2>${categories.map((category) => `<div class="topic-group"><h2>${esc(category)}</h2>${registry.filter((e) => e.category === category).map((e) => `<a class="topic-link" href="${allRoutes(e)}"><span class="topic-icon">${e.factory ? '◈' : '▤'}</span><span><span class="topic-name">${esc(e.name)}</span><span class="topic-desc">${esc(summaries[e.id] || `${e.name} for liquid glass interfaces.`)}</span></span></a>`).join('')}</div>`).join('')}</section>`;
}

function declaration(entry) {
  const signature = entry.factory ? `const component = ${entry.factory}(stage, ${JSON.stringify(entry.defaults, null, 2)});` : codeFor(entry, 'HTML / JS');
  return `<section class="section"><h2>Declaration</h2><pre class="declaration"><code>${highlight(entry.import)}\n\n${highlight(signature)}</code></pre></section>`;
}

function entryPage(entry) {
  const kind = entry.factory ? 'Component' : kindOf(entry) === 'H' ? 'Hook' : kindOf(entry) === 'F' ? 'Function' : 'Guide';
  const related = registry.filter((item) => item.category === entry.category && item.id !== entry.id).slice(0, 6);
  currentEntry = entry;
  return `<div class="breadcrumb"><a href="#/">Liquid glass</a> / <a href="#/${entry.category.toLowerCase().replaceAll(' ', '-')}">${esc(entry.category)}</a> / ${esc(entry.name)}</div><section class="page-head"><p class="eyebrow">${kind}</p><h1 class="page-title">${esc(entry.name)}</h1><p class="abstract">${esc(summaries[entry.id] || `${entry.name} for expressive web interfaces.`)}</p><div class="availability"><span>React 18+</span><span>Next.js 13+</span><span>Vanilla JS</span></div></section>${declaration(entry)}<section class="section"><h2>Overview</h2>${entry.factory ? previewMarkup(entry) : codeBlock(entry)}${entry.factory ? codeBlock(entry) : ''}<div class="actions"><button class="action-btn" data-copy-prompt="${esc(entry.id)}">Copy prompt</button><a class="action-btn primary" href="#/studio/${esc(entry.id)}">Open in Studio</a></div></section>${entry.options?.length ? `<section class="section"><h2>Topics</h2><details class="props"><summary>Options</summary>${entry.options.map((o) => `<div class="prop-row"><span class="prop-name">${esc(o.name)}</span><span>${esc(o.type)}</span><span class="prop-muted">${esc(JSON.stringify(o.default))}</span><span class="prop-muted">${esc(o.range || '—')}</span></div>`).join('')}</details></section>` : ''}<section class="section"><h2>See also</h2><div class="see-also">${related.map((item) => `<a class="action-btn" href="${allRoutes(item)}">${esc(item.name)}</a>`).join('')}</div></section>`;
}

function readStudioState() {
  try { const raw = new URLSearchParams(location.hash.split('?')[1] || '').get('state'); return raw ? JSON.parse(decodeURIComponent(raw)) : {}; } catch { return {}; }
}
function studioPage(entry) {
  currentEntry = entry;
  const state = readStudioState();
  const values = state.values || {};
  const global = { preset: 'crystal', theme: 'dark', motion: 'calm', speed: 1.3, wall: activeWall, ...(state.global || {}) };
  activeWall = global.wall;
  const options = entry.options.filter((o) => !['function','object','node','node[]'].includes(o.type));
  return `<div class="studio-layout"><section class="studio-work">${previewMarkup(entry, { studio: true, values })}<section class="section"><h2>Generated code</h2>${codeBlock(entry, { tuned: values, changed: true, id: 'studio-code' })}<div class="actions"><button class="action-btn" data-copy-code="${esc(entry.id)}">Copy code</button><button class="action-btn" data-copy-prompt="${esc(entry.id)}">Copy prompt</button></div></section></section><aside class="inspector"><label>Component<input class="picker-search" type="search" placeholder="Find a component" aria-label="Search components"><select class="picker" aria-label="Component picker">${categories.map((category) => `<optgroup label="${esc(category)}">${componentEntries.filter((e) => e.category === category).map((e) => `<option value="${esc(e.id)}" ${e.id === entry.id ? 'selected' : ''}>${esc(e.name)}</option>`).join('')}</optgroup>`).join('')}</select></label><h2>Component</h2><div class="component-controls">${options.map((option) => controlMarkup(option, values[option.name] ?? option.default)).join('') || '<p class="prop-muted">No scalar options.</p>'}</div><h2>Presets</h2><div class="preset-row"><button class="preset-btn" data-preset="default" aria-pressed="${global.preset === 'default'}">Default</button><button class="preset-btn" data-preset="crystal" aria-pressed="${global.preset === 'crystal'}">Crystal</button><button class="preset-btn" data-preset="frosted" aria-pressed="${global.preset === 'frosted'}">Frosted</button></div><h2>Glass</h2>${globalControl('preset', 'Profile', global.preset, ['default','frosted','crystal','lite'])}${globalControl('theme', 'Theme', global.theme, ['light','dark'])}${globalControl('motion', 'Motion', global.motion, ['calm','normal','bouncy','jelly'])}${globalControl('speed', 'Speed', global.speed, null)}${globalControl('wall', 'Backdrop', global.wall, availableWalls.map((wall) => wall.id))}<div class="actions"><button class="action-btn" data-reset>Reset</button></div></aside></div>`;
}

function controlMarkup(option, value) {
  const name = esc(option.name), type = option.type;
  if (type === 'number') {
    let [min, max] = String(option.range || '').match(/-?\d+(?:\.\d+)?/g)?.map(Number) || [];
    if (min === undefined || max === undefined || max <= min) { min = Number(option.default) > 0 ? 0 : -10; max = Number(option.default) > 0 ? Math.max(Number(option.default) * 2, 1) : 10; }
    return `<label class="control-row"><span>${name}</span><output>${esc(value)} (${min}–${max})</output><input data-option="${name}" data-kind="${esc(type)}" type="range" min="${min}" max="${max}" step="${(max-min)>10?1:0.01}" value="${Number(value) || 0}"></label>`;
  }
  if (type === 'boolean') return `<label class="control-row"><span>${name}</span><input data-option="${name}" data-kind="${esc(type)}" type="checkbox" ${value ? 'checked' : ''}></label>`;
  if (type === 'enum' && Array.isArray(option.range)) return `<label class="control-row"><span>${name}</span><select data-option="${name}" data-kind="${esc(type)}">${option.range.map((v) => `<option ${v === value ? 'selected' : ''}>${esc(v)}</option>`).join('')}</select></label>`;
  if (type === 'string' && (option.name.toLowerCase().includes('color') || option.name === 'disc' || option.name === 'check') && /^#[0-9a-f]{6}$/i.test(value || '')) return `<label class="control-row"><span>${name}</span><input data-option="${name}" data-kind="${esc(type)}" type="color" value="${esc(value)}"></label>`;
  return `<label class="control-row"><span>${name}</span><input data-option="${name}" data-kind="${esc(type)}" type="text" value="${esc(typeof value === 'string' ? value : JSON.stringify(value ?? ''))}"></label>`;
}
function globalControl(key, label, value, items) {
  if (key === 'speed') return `<label class="control-row"><span>${label}</span><output>${Number(value).toFixed(2)}× (0.1–4)</output><input data-global="${key}" type="range" min="0.1" max="4" step="0.1" value="${value}"></label>`;
  return `<label class="control-row"><span>${label}</span><select data-global="${key}">${items.map((v) => `<option ${v === value ? 'selected' : ''}>${v}</option>`).join('')}</select></label>`;
}

function route() {
  const hash = location.hash || '#/'; currentRoute = hash;
  if (hash.startsWith('#/studio/')) {
    const id = hash.slice(9).split('?')[0];
    const entry = byId(id);
    app.querySelector('.site-layout').classList.add('studio-route');
    app.querySelector('.site-layout').innerHTML = entry?.factory ? `<main class="main" style="max-width:none;padding:0"><div id="route-content">${studioPage(entry)}</div></main>` : '<main class="main"><p>Choose a component for Studio.</p></main>';
  } else {
  const layout = app.querySelector('.site-layout');
    layout.classList.remove('studio-route');
    if (layout.children.length !== 2 || !layout.querySelector('.navigator')) layout.innerHTML = `${navigatorTemplate}<main class="main" id="main-content"></main>`;
    const main = app.querySelector('#main-content');
    if (hash === '#/' || hash === '#') { currentEntry = null; main.innerHTML = heroBlock(); }
    else if (/^#\/(buttons|surfaces|controls|navigation|overlays|cards|layout|advanced|get-started|getting-started)$/i.test(hash)) {
      const category = hash.split('/')[1].replaceAll('-', ' '); main.innerHTML = `<p class="eyebrow">Topics</p><h1 class="page-title">${esc(category)}</h1><div>${registry.filter((e) => e.category.toLowerCase() === category.toLowerCase()).map((e) => `<a class="topic-link" href="${allRoutes(e)}"><span class="topic-name">${esc(e.name)}</span></a>`).join('')}</div>`;
    } else {
      const last = decodeURIComponent(hash.split('?')[0].split('/').pop());
      const aliases = { installation:'install', 'react-provider':'provider', theming:'theme', 'animation-speed':'speed' };
      const entry = byId(aliases[last] || last) || byId(last.replaceAll('-', ' '));
      main.innerHTML = entry ? entryPage(entry) : heroBlock();
    }
  }
  app.querySelectorAll('.nav-entry').forEach((link) => link.classList.toggle('active', link.dataset.entryLink === currentEntry?.id));
  if (currentEntry && !currentEntry.factory) app.querySelector('.main .action-btn.primary')?.remove();
  app.querySelector('.nav-root')?.classList.toggle('active', !currentEntry);
  app.querySelector('.navigator.open')?.classList.remove('open');
  app.querySelector('.drawer-scrim.open')?.classList.remove('open');
  drawerOpen = false;
  observePreviews();
  if (hash.startsWith('#/studio/')) setupStudio();
  if (hash !== '#/' && currentEntry) app.querySelector(`.nav-entry[data-entry-link="${CSS.escape(currentEntry.id)}"]`)?.scrollIntoView({ block: 'nearest' });
  window.scrollTo(0, 0);
}

function updateCodeBlock(entry, tuned = {}, changed = false) {
  const code = codeFor(entry, framework, tuned, changed);
  const codeEl = app.querySelector('[data-code="studio-code"] code');
  if (codeEl) codeEl.innerHTML = highlight(code);
}
function refreshCodeBlocks() {
  const tuned = readStudioState().values || {};
  app.querySelectorAll('.code-shell').forEach((shell) => {
    const entry = byId(shell.dataset.codeFor);
    if (!entry) return;
    const isStudio = Boolean(shell.closest('.studio-work'));
    shell.querySelectorAll('[data-framework]').forEach((button) => button.classList.toggle('active', button.dataset.framework === framework));
    const code = shell.querySelector('.code-text code');
    if (code) code.innerHTML = highlight(codeFor(entry, framework, isStudio ? tuned : {}, isStudio));
  });
  app.querySelectorAll('.framework-select').forEach((select) => { select.value = framework; });
}
function setupStudio() {
  const entry = currentEntry; if (!entry) return;
  const state = readStudioState(); let values = { ...(state.values || {}) }, globals = { preset: 'crystal', theme: 'dark', motion: 'calm', speed: 1.3, wall: activeWall, ...(state.global || {}) };
  const preview = app.querySelector('.studio-preview');
  const root = preview?.querySelector('.preview-mount');
  stage.setPreset(globals.preset); stage.setTheme(globals.theme); stage.setMotion(globals.motion); stage.setSpeed(Number(globals.speed));
  setWalls();
  let timer;
  const save = () => {
    const encoded = encodeURIComponent(JSON.stringify({ values, global: globals }));
    history.replaceState(null, '', `#/studio/${entry.id}?state=${encoded}`);
    updateCodeBlock(entry, values, true);
    clearTimeout(timer); timer = setTimeout(() => {
      cleanMount(root); root.dataset.values = JSON.stringify(values); mountPreview(root);
      stage.setPreset(globals.preset); stage.setTheme(globals.theme); stage.setMotion(globals.motion); stage.setSpeed(Number(globals.speed)); activeWall = globals.wall; setWalls();
    }, 100);
  };
  if (entry.presets?.length) {
    const section = document.createElement('section');
    section.className = 'component-presets';
    section.innerHTML = `<h2>Component presets</h2><div class="preset-row">${entry.presets.map((preset, index) => `<button class="preset-btn" type="button" data-preset-index="${index}" aria-pressed="false">${esc(preset.name)}</button>`).join('')}</div><p class="preset-status" aria-live="polite"></p>`;
    app.querySelector('.preset-row').before(section);
    const presetKeys = [...new Set(entry.presets.flatMap((preset) => Object.keys(preset.values)))];
    const currentValue = (name) => Object.hasOwn(values, name) ? values[name] : entry.defaults[name];
    const activePreset = () => entry.presets.findIndex((preset) => presetKeys.every((name) => {
      const expected = Object.hasOwn(preset.values, name) ? preset.values[name] : entry.defaults[name];
      return JSON.stringify(currentValue(name)) === JSON.stringify(expected);
    }));
    const syncPresetState = () => {
      const active = activePreset();
      section.querySelectorAll('[data-preset-index]').forEach((button, index) => button.setAttribute('aria-pressed', String(index === active)));
      section.querySelector('.preset-status').textContent = active < 0 ? 'Custom settings' : `Using ${entry.presets[active].name}`;
    };
    syncPresetState();
    section.querySelectorAll('[data-preset-index]').forEach((button) => button.addEventListener('click', () => {
      const active = activePreset();
      const selected = Number(button.dataset.presetIndex);
      const nextValues = { ...values };
      for (const name of presetKeys) delete nextValues[name];
      if (active !== selected) Object.assign(nextValues, entry.presets[selected].values);
      values = nextValues;
      for (const name of presetKeys) {
        const value = currentValue(name);
        const input = app.querySelector(`[data-option="${CSS.escape(name)}"]`);
        if (input) {
          if (input.type === 'checkbox') input.checked = Boolean(value);
          else input.value = value == null ? '' : String(value);
        }
        const output = input?.closest('.control-row')?.querySelector('output');
        if (output) output.value = input.type === 'range' ? `${value} (${input.min}–${input.max})` : String(value ?? '');
      }
      syncPresetState();
      save();
    }));
    section.syncPresetState = syncPresetState;
  }
  app.querySelector('.picker')?.addEventListener('change', (event) => { location.hash = `#/studio/${event.target.value}`; });
  app.querySelector('.picker-search')?.addEventListener('input', (event) => { const query = event.target.value.toLowerCase(); app.querySelectorAll('.picker option').forEach((option) => { option.hidden = Boolean(query) && !option.textContent.toLowerCase().includes(query); }); });
  app.querySelectorAll('[data-option]').forEach((input) => input.addEventListener('input', () => {
    let value = input.type === 'range' ? Number(input.value) : input.type === 'checkbox' ? input.checked : input.value;
    if (input.dataset.kind === 'array') { try { value = JSON.parse(input.value); } catch { return; } }
    values[input.dataset.option] = value;
    app.querySelector('.component-presets')?.syncPresetState?.();
    const output = input.closest('.control-row')?.querySelector('output'); if (output) output.value = input.type === 'range' ? `${value} (${input.min}–${input.max})` : String(value);
    save();
  }));
  app.querySelectorAll('[data-global]').forEach((input) => input.addEventListener('input', () => {
    const key = input.dataset.global;
    globals[key] = input.type === 'range' ? Number(input.value) : input.value;
    if (key === 'preset') {
      stage.setPreset(globals.preset);
      app.querySelectorAll('[data-preset]').forEach((button) => button.setAttribute('aria-pressed', String(button.dataset.preset === globals.preset)));
    }
    if (key === 'theme') stage.setTheme(globals.theme);
    if (key === 'motion') stage.setMotion(globals.motion);
    if (key === 'speed') stage.setSpeed(globals.speed);
    if (key === 'wall') { activeWall = globals.wall; setWalls(); }
    const output = input.closest('.control-row')?.querySelector('output'); if (output) output.value = `${Number(input.value).toFixed(2)}× (${input.min}–${input.max})`;
    save();
  }));
  app.querySelector('[data-reset]')?.addEventListener('click', () => { values = {}; globals = { preset:'crystal',theme:'dark',motion:'calm',speed:1.3,wall:'aurora' }; location.hash = `#/studio/${entry.id}`; route(); });
  app.querySelectorAll('[data-preset]').forEach((button) => button.addEventListener('click', () => {
    globals.preset = button.dataset.preset;
    const select = app.querySelector('[data-global="preset"]'); if (select) select.value = globals.preset;
    app.querySelectorAll('[data-preset]').forEach((item) => item.setAttribute('aria-pressed', String(item === button)));
    stage.setPreset(globals.preset);
    save();
  }));
}

function setWalls() {
  document.querySelectorAll('.preview-canvas').forEach((box) => {
    const img = box.querySelector('.preview-wall'); if (!img) return;
    const wall = availableWalls.find((item) => item.id === activeWall) || availableWalls[0];
    activeWall = wall.id;
    img.onerror = () => { img.src = 'assets/aurora.jpg'; };
    img.src = wall.src;
    stage.ink.touch();
  });
  document.querySelectorAll('.wall-option').forEach((button) => button.setAttribute('aria-pressed', String(button.dataset.wall === activeWall)));
  localStorage.setItem('lg-wall', activeWall);
}

async function copyText(text, button) {
  await navigator.clipboard.writeText(text);
  if (button) { const old = button.textContent; button.textContent = 'Copied'; setTimeout(() => { button.textContent = old; }, 1500); }
}
function search(query) {
  const q = query.trim().toLowerCase();
  app.querySelectorAll('.nav-entry').forEach((link) => { const entry = byId(link.dataset.entryLink); link.hidden = Boolean(q) && !`${entry.name} ${entry.category} ${entry.summary}`.toLowerCase().includes(q); });
  const results = app.querySelector('.search-results');
  if (results) results.innerHTML = registry.filter((entry) => !q || `${entry.name} ${entry.category}`.toLowerCase().includes(q)).slice(0, 14).map((entry) => `<a href="${allRoutes(entry)}">${esc(entry.name)} <span class="prop-muted">${esc(entry.category)}</span></a>`).join('');
}

app.addEventListener('click', async (event) => {
  const frameworkButton = event.target.closest('[data-framework]');
  if (frameworkButton) { framework = frameworkButton.dataset.framework; localStorage.setItem('lg-framework', framework); refreshCodeBlocks(); return; }
  const wall = event.target.closest('[data-wall]'); if (wall) { activeWall = wall.dataset.wall; setWalls(); return; }
  const copy = event.target.closest('[data-copy-code]'); if (copy) { const entry = byId(copy.dataset.copyCode); const tuned = readStudioState().values || {}; await copyText(codeFor(entry, framework, tuned, currentRoute.startsWith('#/studio/')), copy); return; }
  const prompt = event.target.closest('[data-copy-prompt]'); if (prompt) { await copyText(promptFor(byId(prompt.dataset.copyPrompt), readStudioState().values || {}), prompt); return; }
  if (event.target.closest('[data-copy-page]')) { app.querySelector('.copy-dropdown-menu').classList.toggle('open'); return; }
  if (event.target.closest('[data-copy-current-prompt]')) { const item = currentEntry; await copyText(item ? promptFor(item, readStudioState().values || {}) : 'Implement with liquid-glass-web. Install: npm install github:ArtefactApp/liquid-glass-web. Wrap the app in GlassProvider and include src/styles/glass.css.', event.target.closest('[data-copy-current-prompt]')); app.querySelector('.copy-dropdown-menu').classList.remove('open'); return; }
  if (event.target.closest('[data-copy-markdown]')) { const item = currentEntry; const text = item ? `# ${item.name}\n\n${summaries[item.id] || ''}\n\n## Declaration\n\n\`\`\`js\n${item.import}\n\`\`\`\n\n## Example\n\n\`\`\`${framework === 'HTML / JS' ? 'js' : 'jsx'}\n${codeFor(item, framework)}\n\`\`\`` : '# Liquid glass\n\nLiquid glass for the web, in React, Next.js and plain JavaScript.'; await copyText(text, event.target.closest('[data-copy-markdown]')); app.querySelector('.copy-dropdown-menu').classList.remove('open'); return; }
  if (event.target.closest('.search-open')) { app.querySelector('.search-pop').classList.add('open'); app.querySelector('.search-pop input').focus(); return; }
  if (event.target.closest('.nav-toggle')) { drawerOpen = !drawerOpen; app.querySelector('.navigator').classList.toggle('open', drawerOpen); app.querySelector('.drawer-scrim').classList.toggle('open', drawerOpen); return; }
  if (event.target.closest('.drawer-scrim')) { app.querySelector('.navigator').classList.remove('open'); app.querySelector('.drawer-scrim').classList.remove('open'); drawerOpen = false; }
});

app.addEventListener('change', (event) => { if (event.target.matches('.framework-select')) { framework = event.target.value; localStorage.setItem('lg-framework', framework); refreshCodeBlocks(); } });
app.addEventListener('input', (event) => { if (event.target.matches('.nav-filter input')) { search(event.target.value); } if (event.target.matches('.search-box input')) search(event.target.value); });
document.addEventListener('keydown', (event) => {
  if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k' || event.key === '/') { event.preventDefault(); app.querySelector('.search-pop').classList.add('open'); app.querySelector('.search-box input').focus(); }
  if (event.key === 'Escape') { app.querySelector('.search-pop')?.classList.remove('open'); app.querySelector('.navigator')?.classList.remove('open'); app.querySelector('.drawer-scrim')?.classList.remove('open'); drawerOpen = false; }
});
app.querySelector('.search-pop')?.addEventListener('click', (event) => { if (event.target.classList.contains('search-pop')) event.currentTarget.classList.remove('open'); });
app.addEventListener('click', (event) => { if (event.target.closest('.slash-key')) { app.querySelector('.nav-filter input').focus(); } });
renderChrome();
stage = new LG.GlassStage(canvas, { theme:'dark', preset:'crystal', motion:'calm', speed:1.3, bg:'wall', localWalls:false, paint(target, width, height) { target.width = width; target.height = height; const ctx = target.getContext('2d'); ctx.fillStyle = '#000'; ctx.fillRect(0,0,width,height); } });
await stage.init();
stage.baseEl = app;
window.addEventListener('scroll', () => {
  // Preview glass follows DOM geometry. Scrolling invalidates cached viewport pixels even when the component itself is idle.
  stage.forceFull = true;
  stage.wake();
}, { capture: true, passive: true });
stage.overlayRoot = overlayRoot;
for (const wall of [
  { id:'lake', label:'Lake', src:'assets/local/walls/lake.jpg' },
  { id:'misurina', label:'Misurina', src:'assets/local/walls/misurina.jpg' },
  { id:'coast', label:'Coast', src:'assets/local/walls/coast.jpg' },
  { id:'snow', label:'Snow', src:'assets/local/walls/snow.jpg' },
]) {
  const probe = new Image();
  const loaded = await new Promise((resolve) => { probe.onload = () => resolve(true); probe.onerror = () => resolve(false); probe.src = wall.src; });
  if (loaded) availableWalls.push(wall);
}
if (!availableWalls.some((wall) => wall.id === activeWall)) activeWall = 'aurora';
window.__docs = { stage, registry, get route() { return currentRoute; }, get entry() { return currentEntry; }, mountPreview, cleanMount, get mountedCount() { return mounted.size; } };
// only now: a hash change while the stage was still starting called route() with no stage (route() below reads the
// current hash anyway, so a change made during start-up is not lost)
window.addEventListener('hashchange', route);
route();
