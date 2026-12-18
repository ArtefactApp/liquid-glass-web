// The component gallery: every Artefact glass component, drawn by the web port.
import {
  GlassStage, h, icon, Spring, springs, MOTION_STYLES,
  GlassCircle, GlassPill, GlassChip, GlassBackButton, GlassTextAction,
  GlassCard, GlassPanel, GlassBar, BarGlyphButton, GlassRow,
  GlassToggle, GlassSlider, GlassRadio, GlassTick, GlassLoader, GlassTextField, GlassStepper, GlassProgress, GlassSearch,
  GlassTabs, GlassSegmented, GlassTabBar,
  GlassDialog, GlassSheet, GlassToast, GlassMorphMenu,
  ListCard, GlassPlayerCard, GlassPhotoNoteCard, GlassFilesCard, GlassThoughtCard, GlassVoiceCard, GlassPhotoCard, Bento, Stack,
} from '../src/index.js';

const $ = (id) => document.getElementById(id);
const params = new URLSearchParams(location.search);
const pick = (key, allowed, fallback) => (allowed.includes(params.get(key)) ? params.get(key) : fallback);

const theme = pick('theme', ['light', 'dark'], 'light');
const preset = pick('preset', ['default', 'frosted', 'crystal', 'lite'], 'crystal');
const motionName = pick('motion', Object.keys(MOTION_STYLES), matchMedia('(prefers-reduced-motion: reduce)').matches ? 'calm' : 'bouncy');
const bgName = pick('bg', ['lake', 'misurina', 'coast', 'snow', 'bigsur', 'aurora', 'wall'], 'auto');
const speed = Math.min(3, Math.max(0.25, parseFloat(params.get('speed')) || 1.3));
const NAMES = ['buttons', 'surfaces', 'controls', 'overlays', 'widgets'];
const startPane = pick('pane', NAMES, 'buttons');
document.documentElement.dataset.theme = theme;

const phone = $('phone');
const log = [];
const say = (t) => { log.push(t); window.__gallery && (window.__gallery.last = t); };

const group = () => ({ opacity: 1 });
const row = (...kids) => h('div', { class: 'row' }, ...kids);
const grp = (title, ...kids) => h('div', { class: 'group' }, h('p', { class: 'eyebrow' }, title), ...kids);

// ---- panes ---------------------------------------------------------------------------------------
function buttonsPane(stage, g, api) {
  let pinned = false;
  const pin = GlassChip(stage, { text: 'Tap to pin', group: g, fill: () => pinned ? [0.06, 0.42, 0.94, 0.56] : null, onClick: () => {
    pinned = !pinned; pin.el.setAttribute('aria-pressed', String(pinned)); pin.layer.inkAdaptive = !pinned; say(pinned ? 'pin:on' : 'pin:off'); stage.ink.touch(); stage.wake();
  } });
  pin.el.setAttribute('aria-pressed', 'false');
  pin.layer.inkAdaptive = true;

  let holding = false;
  const hold = GlassChip(stage, { text: 'Hold to light', group: g, fill: () => holding ? [0.08, 0.48, 0.98, 0.62] : null, onClick: () => say('hold:light') });
  hold.el.setAttribute('aria-description', 'The blue tint appears while you hold this button.');
  const setHolding = (value) => { holding = value; hold.el.setAttribute('aria-pressed', String(value)); hold.layer.inkAdaptive = !value; stage.ink.touch(); stage.wake(); };
  hold.el.addEventListener('pointerdown', () => setHolding(true));
  hold.el.addEventListener('pointerup', () => setHolding(false));
  hold.el.addEventListener('pointercancel', () => setHolding(false));
  hold.el.addEventListener('pointerleave', () => setHolding(false));
  hold.el.addEventListener('blur', () => setHolding(false));

  let count = 3;
  const countLabel = h('span', { class: 'gc-label' }, `${count} saved`);
  const setCount = (n) => { count = Math.max(0, n); countLabel.textContent = `${count} saved`; say(`saved:${count}`); stage.ink.touch(); stage.wake(); };
  const counter = GlassPill(stage, { content: [countLabel], label: 'Add one saved item', group: g, onClick: () => setCount(count + 1) });

  const filters = ['All', 'Recent', 'Starred'].map((name, index) => GlassChip(stage, {
    text: name, group: g, fill: () => api.buttonFilter === index ? [0.07, 0.42, 0.92, 0.48] : null,
    onClick: () => { api.buttonFilter = index; filters.forEach((item, k) => { item.el.setAttribute('aria-pressed', String(k === index)); item.layer.inkAdaptive = k !== index; }); say(`filter:${name.toLowerCase()}`); stage.ink.touch(); stage.wake(); },
  }));
  filters.forEach((item, index) => { item.el.setAttribute('aria-pressed', String(index === 0)); item.layer.inkAdaptive = index !== 0; });
  api.buttonFilter = 0;

  return [
    h('h1', { class: 'headline' }, 'Buttons'),
    grp('GlassCircle', row(
      GlassBackButton(stage, { group: g, onClick: () => say('back') }).el,
      GlassCircle(stage, { icon: 'ellipsis', label: 'More', group: g, onClick: () => say('more') }).el,
      GlassCircle(stage, { icon: 'search', label: 'Search', group: g, onClick: () => say('search') }).el,
      GlassCircle(stage, { icon: 'plus', label: 'Add', tint: 'Sky', group: g, onClick: () => say('add') }).el,
      GlassCircle(stage, { icon: 'trash-2', label: 'Delete', tint: 'Tomato', group: g, onClick: () => say('delete') }).el)),
    grp('GlassPill', row(
      GlassPill(stage, { text: 'Cancel', group: g, onClick: () => say('cancel') }).el,
      GlassPill(stage, { text: 'Save', tint: 'Sky', group: g, onClick: () => say('save') }).el,
      GlassPill(stage, { text: 'Delete', tint: 'Tomato', group: g, onClick: () => say('delete') }).el)),
    grp('GlassChip', row(
      GlassChip(stage, { text: 'All', group: g, fill: () => [1, 0.76, 0.1, 0.55], onClick: () => say('all') }).el,
      GlassChip(stage, { text: 'Notes', group: g, onClick: () => say('notes') }).el,
      GlassChip(stage, { text: 'To-Do', group: g, onClick: () => say('todo') }).el,
      GlassChip(stage, { text: 'PDFs', group: g, onClick: () => say('pdfs') }).el)),
    grp('GlassSearch', row((api.search = GlassSearch(stage, { group: g, widthDp: 300, placeholder: 'Search your files', onOpen: () => say('search:open'), onInput: (v) => v && say('search:' + v) })).el)),
    grp('GlassTextAction', row(
      GlassTextAction(stage, { text: 'Skip', group: g, onClick: () => say('skip') }).el,
      GlassTextAction(stage, { text: 'Continue', primary: true, group: g, onClick: () => say('continue') }).el,
      GlassTextAction(stage, { text: 'Disabled', enabled: false, group: g }).el)),
    grp('Tap to toggle · hold to light', row(pin.el, hold.el)),
    grp('Counter button', row(
      GlassCircle(stage, { icon: 'minus', label: 'Remove saved item', group: g, onClick: () => setCount(count - 1) }).el,
      counter.el,
      GlassCircle(stage, { icon: 'plus', label: 'Add saved item', group: g, onClick: () => setCount(count + 1) }).el)),
    grp('Selectable filters', row(...filters.map((item) => item.el))),
  ];
}

function surfacesPane(stage, g) {
  const card = GlassCard(stage, {
    group: g, className: 'sample-card',
    children: [
      h('p', { class: 'title' }, 'GlassCard'),
      h('p', { class: 'body', style: { margin: 'calc(4 * var(--dp)) 0 calc(12 * var(--dp))' } }, 'Its children refract the card, not the wall.'),
      row(
        GlassChip(stage, { text: 'Recent', group: g, onClick: () => say('recent') }).el,
        GlassChip(stage, { text: 'Starred', group: g, fill: () => [1, 0.76, 0.1, 0.55], onClick: () => say('starred') }).el,
        GlassCircle(stage, { icon: 'star', label: 'Star', sizeDp: 40, group: g, onClick: () => say('star') }).el),
    ],
  });
  let pinned = true;
  const bar = GlassBar(stage, {
    group: g, children: [
      BarGlyphButton(stage, { icon: 'type', label: 'Text', onClick: () => say('text') }),
      BarGlyphButton(stage, { icon: 'star', label: 'Highlight', active: pinned, onClick: () => say('highlight') }),
      BarGlyphButton(stage, { icon: 'search', label: 'Search', onClick: () => say('bar-search') }),
      BarGlyphButton(stage, { icon: 'share-2', label: 'Share', onClick: () => say('bar-share') }),
    ],
  });
  const panel = GlassPanel(stage, {
    group: g, children: [
      GlassRow(stage, { label: 'Appearance', icon: 'palette', accent: 'Grape', value: 'Liquid glass', onClick: () => say('appearance') }),
      GlassRow(stage, { label: 'Notifications', icon: 'bell', accent: 'Tangerine', onClick: () => say('notifications') }),
      GlassRow(stage, { label: 'Privacy', icon: 'lock', accent: 'Mint', value: 'On this phone', onClick: () => say('privacy') }),
      GlassRow(stage, { label: 'Delete everything', icon: 'trash-2', destructive: true, onClick: () => say('delete-all') }),
    ],
  });
  const feature = GlassCard(stage, { group: g, className: 'sample-card feature-surface', children: [
    h('p', { class: 'body-strong' }, 'A calmer workspace'),
    h('p', { class: 'body surface-copy' }, 'Group actions, summaries and content on one surface. The glass profile follows the controls above.'),
    row(
      GlassChip(stage, { text: 'Focus', group: g, fill: () => [0.16, 0.68, 0.58, 0.32], onClick: () => say('surface:focus') }).el,
      GlassChip(stage, { text: 'Shared', group: g, onClick: () => say('surface:shared') }).el,
    ),
  ] });
  const compactPanel = GlassPanel(stage, { group: g, children: [
    GlassRow(stage, { label: 'Quiet hours', icon: 'moon', accent: 'Grape', value: 'Until 8:00', onClick: () => say('quiet-hours') }),
    GlassRow(stage, { label: 'Cloud sync', icon: 'layers', accent: 'Sky', value: 'Up to date', onClick: () => say('cloud-sync') }),
    GlassRow(stage, { label: 'Battery saver', icon: 'sun', accent: 'Mint', value: 'Off', onClick: () => say('battery-saver') }),
  ] });
  return [h('h1', { class: 'headline' }, 'Surfaces'),
    grp('GlassCard', card.el), grp('GlassBar', h('div', { class: 'row' }, bar.el)), grp('Panel of rows', panel.el),
    grp('Feature surface', feature.el), grp('Compact settings', compactPanel.el)];
}

function controlsPane(stage, g, api) {
  const wifi = GlassToggle(stage, { checked: true, accent: 'Mint', group: g, label: 'Wi-Fi', onChange: (v) => say('wifi:' + v) });
  const sync = GlassToggle(stage, { checked: false, accent: 'Sky', group: g, label: 'Sync notes', onChange: (v) => say('sync:' + v) });
  const vol = GlassSlider(stage, { value: 0.6, accent: 'Sky', group: g, label: 'Volume', onChange: (v) => say('volume:' + v.toFixed(2)) });
  const bri = GlassSlider(stage, { value: 0.3, accent: 'Tangerine', group: g, label: 'Brightness', onChange: (v) => say('brightness:' + v.toFixed(2)) });
  const radios = ['One', 'Two', 'Three'].map((n, i) => GlassRadio(stage, { selected: i === 0, label: n, onClick: () => { radios.forEach((r, k) => r.set(k === i)); say('radio:' + n); } }));
  const ticks = [true, false, true].map((on, i) => GlassTick(stage, { selected: on, label: 'Item ' + (i + 1), onChange: (v) => say('tick:' + i + ':' + v) }));
  const field = GlassTextField(stage, { placeholder: 'Name this note', label: 'Note name' });
  const bad = GlassTextField(stage, { placeholder: 'Password is required', password: true, error: true, label: 'Password' });
  const loader = GlassLoader(stage, { group: g });
  const seg = GlassSegmented(stage, { options: ['Day', 'Week', 'Month'], selected: 1, group: g, label: 'Range', onSelect: (i) => say('range:' + ['day', 'week', 'month'][i]) });
  const prog = GlassProgress(stage, { value: 0.4, group: g, label: 'Copies printed' });
  const stepper = GlassStepper(stage, { value: 4, min: 0, max: 10, group: g, label: 'Copies', onChange: (v) => { prog.set(v / 10); say('copies:' + v); } });
  api.controls = { wifi, sync, vol, bri, radios, ticks, field, bad, loader, seg, stepper, prog };
  const card = GlassCard(stage, { group: g, children: [
    h('div', { class: 'stack' },
      h('div', { class: 'lbl-row' }, h('span', { class: 'body-strong' }, 'Wi-Fi'), wifi.el),
      h('div', { class: 'lbl-row' }, h('span', { class: 'body-strong' }, 'Sync notes'), sync.el),
      h('div', { class: 'sliderrow' }, h('span', { class: 'label' }, 'Volume'), vol.el),
      h('div', { class: 'sliderrow' }, h('span', { class: 'label' }, 'Light'), bri.el)),
  ] });
  const inCard = (...kids) => GlassCard(stage, { group: g, children: kids }).el;
  const choice = (ctl, text) => h('div', { class: 'choice' }, ctl.el, h('span', { class: 'label' }, text));
  const titled = (title, ...kids) => inCard(h('p', { class: 'card-title' }, title), ...kids);
  // fewer, clearer cards: pairs side by side share a height (Bento), so nothing ends ragged
  return [h('h1', { class: 'headline' }, 'Controls'),
    grp('GlassToggle and GlassSlider', card.el),
    grp('GlassSegmented', seg.el),
    grp('GlassRadio and GlassTick', Bento(
      titled('Pick one', h('div', { class: 'choices' }, ...radios.map((r, i) => choice(r, ['One', 'Two', 'Three'][i])))),
      titled('Pick many', h('div', { class: 'choices' }, ...ticks.map((t, i) => choice(t, ['Milk', 'Bread', 'Eggs'][i])))))),
    grp('GlassStepper, GlassProgress and GlassLoader', Bento(
      titled('Copies', h('div', { class: 'stepper-box' }, stepper.el), prog.el),
      titled('Loading', h('div', { class: 'loader-box' }, loader.el)))),
    grp('GlassTextField', inCard(h('div', { class: 'stack' }, field.el, bad.el)))];
}

function overlaysPane(stage, g, api) {
  const slot = h('div', { class: 'sheet-slot' });
  api.sheetSlot = slot;
  const more = GlassCircle(stage, { icon: 'ellipsis', label: 'More', group: g });
  const menuItems = [
    { label: 'Search in document', icon: 'search', onClick: () => say('menu:search') },
    { label: 'Share', icon: 'share-2', onClick: () => say('menu:share') },
    { label: 'Print', icon: 'printer', onClick: () => say('menu:print') },
    { label: 'Rotate pages', icon: 'rotate-cw', onClick: () => say('menu:rotate') },
    { label: 'Delete page', icon: 'trash-2', destructive: true, onClick: () => say('menu:delete') },
  ];
  const morph = GlassMorphMenu(stage, { button: more, items: menuItems, screenEl: phone, onChoose: (it) => say('morph:' + it.label) });
  more.press.o.onClick = () => { morph.open(); };
  api.morph = morph;

  const openDialog = () => GlassDialog(stage, { title: 'Delete this page?', content: h('p', { style: { margin: 0 } }, "It will be removed from the document. This can't be undone."),
    confirm: 'Delete', dismiss: 'Cancel', destructive: true, icon: 'trash-2', onConfirm: () => say('dialog:confirm'), onDismiss: () => say('dialog:dismiss') });
  const openAlert = () => GlassDialog(stage, { title: 'Saved', content: h('p', { style: { margin: 0, textAlign: 'center' } }, 'Your changes are on this phone only.'), confirm: 'OK', centered: true, accent: 'Mint', icon: 'check', onConfirm: () => say('alert:ok') });
  const openSheet = () => GlassSheet(stage, { title: 'Share', subtitle: 'Choose where to send it', onDismiss: () => say('sheet:closed'),
    content: [
      GlassRow(stage, { label: 'Copy link', icon: 'search', accent: 'Sky', onClick: () => say('sheet:copy') }),
      GlassRow(stage, { label: 'Print', icon: 'printer', accent: 'Grape', onClick: () => say('sheet:print') }),
      GlassRow(stage, { label: 'Send a copy', icon: 'share-2', accent: 'Mint', onClick: () => say('sheet:send') }),
    ] });
  const openToast = () => GlassToast(stage, { text: 'Saved to Files', action: 'Undo', duration: window.__toastMs ?? 4000, onAction: () => say('toast:undo') });
  api.open = { dialog: openDialog, alert: openAlert, sheet: openSheet, toast: openToast };
  return [
    h('div', { class: 'lbl-row overlay-heading' }, GlassBackButton(stage, { group: g }).el, h('h1', { class: 'title' }, 'Overlays'), more.el),
    row(GlassPill(stage, { text: 'Dialog', group: g, onClick: openDialog }).el,
      GlassPill(stage, { text: 'Alert', group: g, onClick: openAlert }).el,
      GlassPill(stage, { text: 'Sheet', group: g, onClick: openSheet }).el,
      GlassPill(stage, { text: 'Toast', group: g, onClick: openToast }).el),
    slot,
  ];
}

/** A card gallery laid out as the designs compose them, then the app's own desk cards in pairs that share a height. */
function widgetsPane(stage, g, api) {
  const PHOTO = 'assets/aurora.jpg';
  const plan = ListCard(stage, {
    glass: true, title: 'NEW PLAN', group: g, maxItems: 3, onToggle: (it) => say('plan:' + it.text + ':' + it.done),
    items: [{ text: 'Buy food', done: true }, { text: 'Gym', done: false }, { text: 'Invest', done: false }],
  });
  const note = GlassPhotoNoteCard(stage, { src: PHOTO, title: 'Image Notes', caption: '2h ago', group: g, heightDp: 150 });
  const files = GlassFilesCard(stage, { group: g, heightDp: 112, onOpen: () => say('files') });
  const shop = ListCard(stage, {
    glass: true, title: 'Shopping List', group: g, maxItems: 3, onToggle: (it) => say('shop:' + it.text + ':' + it.done),
    // untouched, its pills are the plan's (clear glass, white ring and words); ticked, a dark pill with a white disc
    colors: { title: '#000', disc: '#fff', check: '#000', doneWash: [0.06, 0.04, 0.03, 0.58] },
    items: [{ text: 'Vegetables', done: true }, { text: 'Fruits', done: false }, { text: 'Grocery', done: false }],
  });
  const thought = GlassThoughtCard(stage, { date: '1 Jun 2026', group: g });
  const voice = GlassVoiceCard(stage, { group: g, onPlay: (v) => say('voice:' + v) });
  const highlights = GlassPhotoCard(stage, {
    src: PHOTO, position: '70% 40%', title: 'Highlights', subtitle: '25 May 2026', group: g, heightDp: 150,
    chips: [{ text: '+5', label: 'Five more photos', onClick: () => say('photos:more') }, { text: 'Photos', icon: 'photo-library', onClick: () => say('photos') }],
  });
  // the player: a gif for its art (it plays), and a real track (both made for this demo)
  const player = GlassPlayerCard(stage, { art: 'assets/art-loop.gif', src: 'assets/demo-tune.wav', title: 'Glass Morning', artist: 'Artefact', total: 24, group: g, onPlay: (v) => say('player:' + v), onEnded: () => say('player:ended') });
  api.widgets = { plan, note, files, shop, thought, voice, highlights, player };
  plan.el.classList.add('span2');
  return [
    h('h1', { class: 'title' }, 'Widgets'),
    grp('Cards of liquid glass',
      Bento(plan, note, files),
      Bento(Stack(shop, voice), Stack(thought, highlights)), // each column's last card fills it: both end level
      player.el),
  ];
}

// ---- boot ----------------------------------------------------------------------------------------
async function boot() {
  const stage = new GlassStage($('gl'), {
    theme, preset, motion: motionName, speed, bg: bgName,
    partial: params.get('full') !== '1',   // ?full=1: redraw everything every frame (a baseline)
    keep: params.get('nocache') !== '1',   // ?nocache=1: do not keep blurred backdrops
    verify: params.get('verify') === '1',  // ?verify=1: check every partial redraw against a full one
    perf: params.get('perf') === '1',      // ?perf=1: time frames, waiting for the GPU
  });
  try {
    await stage.init();
  } catch (e) {
    document.body.insertAdjacentHTML('beforeend', `<p class="fail">This needs WebGL2.<br><small>${String(e.message).split('\n')[0]}</small></p>`);
    return;
  }
  stage.baseEl = phone;
  stage.overlayRoot = $('overlay-root');
  if (params.get('ink') !== 'off') { stage.ink.watch(phone); stage.ink.watch(stage.overlayRoot); } // ?ink=off: leave the page's own text and icons
  // the overlays live on the phone's screen, exactly as the app's dialogs and sheets live on the activity
  const syncOverlay = () => {
    const r = phone.getBoundingClientRect();
    Object.assign(stage.overlayRoot.style, { inset: 'auto', left: r.left + 'px', top: r.top + 'px', width: r.width + 'px', height: r.height + 'px' });
  };
  const place = () => {
    // on a narrow window the settings strip sits under the screen, never over its dock
    const reserve = innerWidth < 960 ? $('hud').offsetHeight + 20 : 0;
    phone.style.height = Math.min(740, Math.floor((innerHeight - 24 - reserve) / stage.S)) * stage.S + 'px';
    syncOverlay();
  };
  place();
  stage.on((k) => { if (k === 'layout') place(); });
  new ResizeObserver(syncOverlay).observe(phone);
  phone.addEventListener('scroll', () => stage.wake(), { capture: true, passive: true }); // a pane scrolled: redraw its glass
  addEventListener('resize', syncOverlay);

  const api = {};
  const builders = { buttons: buttonsPane, surfaces: surfacesPane, controls: controlsPane, overlays: overlaysPane, widgets: widgetsPane };
  const panes = {};
  for (const name of NAMES) {
    const g = group();
    g.opacity = name === startPane ? 1 : 0;
    const el = h('section', { class: 'pane', 'data-pane': name, 'aria-label': name }, ...builders[name](stage, g, api));
    const s = new Spring(g.opacity, 0.002);
    const apply = () => {
      g.opacity = Math.min(1, Math.max(0, s.value));
      const o = String(g.opacity), live = g.opacity > 0.002, inert = !(s.target === 1);
      if (o !== el._o) { el._o = o; el.style.opacity = o; }
      if (live !== el._live) { el._live = live; el.style.visibility = live ? 'visible' : 'hidden'; }
      if (inert !== el._inert) { el._inert = inert; el.toggleAttribute('inert', inert); }
    };
    stage.addTicker((dt) => { const m = s.step(dt); apply(); return m; });
    apply();
    panes[name] = { el, g, s, apply };
    phone.append(el);
  }
  let active = startPane;
  const show = (name) => {
    active = name;
    for (const [n, p] of Object.entries(panes)) p.s.animateTo(n === name ? 1 : 0, springs.glowOut());
    stage.setSheet(name === 'overlays' ? api.sheetSlot : null);
    stage.wake();
  };
  if (startPane === 'overlays') stage.setSheet(api.sheetSlot);

  // the dock: Apple's iOS 26 tab bar, with its separate search button (?tab=app for the app's own GlassTabs)
  const dockTabs = [{ label: 'Buttons', icon: 'plus', accent: 'Sky' }, { label: 'Surfaces', icon: 'layers', accent: 'Grape' },
    { label: 'Controls', icon: 'palette', accent: 'Mint' }, { label: 'Overlays', icon: 'image', accent: 'Tangerine' }, { label: 'Widgets', icon: 'layout-grid', accent: 'Lemon' }];
  const onDock = (i) => show(NAMES[i]);
  const dock = params.get('tab') === 'app'
    ? GlassTabs(stage, { selected: NAMES.indexOf(startPane), label: 'Components', z: 20, tabs: dockTabs, onSelect: onDock })
    : GlassTabBar(stage, {
      tabs: dockTabs, selected: NAMES.indexOf(startPane), label: 'Components', z: 20, onSelect: onDock,
      ...(params.get('tint') ? { tint: params.get('tint') } : {}),
      labels: params.get('labels') === '1', // ?labels=1 shows the names under the icons
      search: { label: 'Search', placeholder: 'Search', onOpen: () => say('dock-search:open'), onInput: (v) => v && say('dock-search:' + v) },
    });
  phone.append(h('div', { id: 'dock' }, dock.el));
  // a pane's content (its glass and words, z -1 up to the dock's 20) stops short of the dock: it scrolls out of sight
  // above it, where the page's own text fades out (gallery.css), instead of under it
  stage.setClip(-1, 20, () => {
    const r = stage.rect(phone), dockTop = stage.rect($('dock')).y;
    // it fades out over 36 dp, ending 6 dp above the dock, as the page's own text does (.pane's mask in gallery.css)
    return { x: r.x, y: r.y, w: r.w, h: Math.max(0, dockTop - 6 * stage.u - r.y), fade: 36 * stage.u };
  });

  const devButton = GlassCircle(stage, { icon: 'code', label: 'Open Docs', sizeDp: 42, z: 30, onClick: () => { location.href = 'docs.html'; } });
  devButton.el.classList.add('dev-button');
  phone.append(devButton.el);

  // a wall whose photograph is not here (they are the owner's, kept out of the repository) is not offered; the painted
  // wall is drawn, not loaded, and the aurora is public domain, so every copy of the page can choose between those two
  for (const o of [...$('bg').options]) if (o.value !== 'wall' && !stage.images[o.value]) o.remove();
  for (const [id, set, val] of [['preset', (v) => stage.setPreset(v), preset], ['bg', (v) => stage.setBackground(v), stage.wallName], ['theme', (v) => { stage.setTheme(v); if (stage.bg === 'auto') $('bg').value = stage.wallName; }, theme], ['motion', (v) => stage.setMotion(v), motionName]]) {
    const el = $(id);
    el.value = val;
    el.addEventListener('change', () => set(el.value));
  }
  $('ink').value = params.get('adaptive') === 'off' ? 'theme' : 'adaptive';
  stage.ink.setAdaptive($('ink').value === 'adaptive');
  $('ink').addEventListener('change', () => stage.ink.setAdaptive($('ink').value === 'adaptive'));
  const sp = $('speed'), spv = $('speedv');
  sp.value = String(speed);
  const showSpeed = () => { spv.textContent = Number(sp.value).toFixed(2) + '×'; };
  showSpeed();
  sp.addEventListener('input', () => { stage.setSpeed(Number(sp.value)); showSpeed(); });

  window.__gallery = { stage, panes, api, dock, show, log, last: null, ready: true, get active() { return active; } };
  stage.renderNow();
  stage.wake();
  document.documentElement.dataset.ready = '1';
}
boot();
