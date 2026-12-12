// Preview: one glass button that opens a popover menu, the way Artefact's GlassCircle and
// MorphButtonSurface do (ui/glass/Buttons.kt, Press.kt, LiquidMorph.kt), drawn with WebGL.
import { GlassRenderer } from './glass.js';
import { loadSheet, paintScene, sampleLuminance } from './scene.js';
import { Spring, motion, MOTION_STYLES, springs, WOBBLE_KICK, PRESS_KICK, MIN_PRESS_MS, ROW_PRESSED_SCALE } from './spring.js';
import { ICONS } from './icons.js';

const $ = (id) => document.getElementById(id);
const params = new URLSearchParams(location.search);
const dbg = params.has('debug') ? (...a) => console.log('DBG', ...a) : () => {};
const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));
const lerp = (a, b, t) => a + (b - a) * t;
const ease = (x) => { const c = clamp(x, 0, 1); return c * c * (3 - 2 * c); };
const signedLum = (l) => { const x = l * 2 - 1; return Math.sign(x) * x * x; };

// GlassStyle presets (ui/glass/Style.kt)
const STYLES = {
  default: { blur: 1, refH: 1, refA: 1, depth: 0, chroma: 0, sat: 1.5, bright: 0, tint: 1, highlight: 1 },
  frosted: { blur: 2.4, refH: 1, refA: 0.7, depth: 0, chroma: 0, sat: 1.3, bright: 0, tint: 1.8, highlight: 1 },
  crystal: { blur: 0.3, refH: 1.5, refA: 1.6, depth: 1, chroma: 1, sat: 1.7, bright: 0, tint: 0.6, highlight: 1 },
  lite: { blur: 0, refH: 0, refA: 0, depth: 0, chroma: 0, sat: 1.5, bright: 0, tint: 1.4, highlight: 1 },
};
// LiquidMorph.kt constants
const JELLY_STRETCH = 0.24;
const JELLY_SQUEEZE = 0.1;
const JELLY_MAX = 0.4;
// dp the layout is drawn in (a phone's width), the button, and the menu (MorphButton.kt)
const STAGE_W = 360;
const BTN = { l: 304, t: 28, size: 40 }; // HeaderButtonSize
const MENU_W = 236;
const MENU_R = 24;
const PEEK_DP = 113.4; // 1.8 cm at the app's 160 dp per inch

const ITEMS = [
  { id: 'search', icon: 'search', label: 'Search in document' },
  { id: 'share', icon: 'share-2', label: 'Share' },
  { id: 'print', icon: 'printer', label: 'Print' },
  { id: 'rotate', icon: 'rotate-cw', label: 'Rotate pages' },
  { id: 'delete', icon: 'trash-2', label: 'Delete page', destructive: true },
];

const st = {
  preset: STYLES[params.get('preset')] ? params.get('preset') : 'crystal',
  theme: params.get('theme') === 'dark' ? 'dark' : 'light',
  motion: MOTION_STYLES[params.get('motion')] ? params.get('motion') : (matchMedia('(prefers-reduced-motion: reduce)').matches ? 'calm' : 'bouncy'),
};
motion.style = MOTION_STYLES[st.motion];

// ---- state --------------------------------------------------------------------------------------
const p = new Spring(0, 0.0005); // the morph: 0 button, 1 menu, past 1 the jelly
const press = new Spring(0, 0.001);
const glow = new Spring(0, 0.001);
const wobble = new Spring(0, 0.001);
const posX = new Spring(0, 0.01);
const posY = new Spring(0, 0.01);
const all = [p, press, glow, wobble, posX, posY];
let morph = false; // the glass overlay is up (the real button steps aside)
let opening = false;
let arrived = false;
let chosen = null;
let lum = 0.86;
let start = { x: 0, y: 0 };
let downAt = 0;
let pointerId = null;
let slopped = false;

// ---- DOM ----------------------------------------------------------------------------------------
const canvas = $('gl');
const stage = $('stage');
const more = $('more');
const menuEl = $('menu');
const scrim = $('scrim');
const toast = $('toast');
const sceneCanvas = document.createElement('canvas');

const svg = (name, size) => `<svg viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name]}</svg>`;
more.innerHTML = `<span class="glyph">${svg('ellipsis', 20)}</span>`;
const glyph = more.querySelector('.glyph');
menuEl.innerHTML = '<div class="gap"></div>' + ITEMS.map((i) =>
  `<button class="row${i.destructive ? ' destructive' : ''}" role="menuitem" data-id="${i.id}" tabindex="-1"><span class="ico">${svg(i.icon, 20)}</span><span class="label">${i.label}</span></button>`).join('') + '<div class="gap"></div>';
const rows = [...menuEl.querySelectorAll('.row')];
const rowPress = rows.map(() => new Spring(1, 0.0005));

// ---- layout (all in device px, window space) ----------------------------------------------------
let DPR = 1, S = 1, u = 1, W = 0, H = 0, stageDev = null, btn = null, full = 0, sheetRect = null;
let renderer = null;
let sheetImg = null;

function layout() {
  const vw = innerWidth, vh = innerHeight;
  DPR = Math.min(window.devicePixelRatio || 1, 2);
  S = clamp(vh / 780, 0.8, 1.5);
  u = S * DPR;
  const hdp = Math.min(740, Math.floor((vh - 24) / S));
  const css = { l: (vw - STAGE_W * S) / 2, t: 12, w: STAGE_W * S, h: hdp * S };
  W = Math.round(vw * DPR);
  H = Math.round(vh * DPR);
  stageDev = { l: css.l * DPR, t: css.t * DPR, w: css.w * DPR, h: css.h * DPR };
  btn = { x: stageDev.l + BTN.l * u, y: stageDev.t + BTN.t * u, w: BTN.size * u, h: BTN.size * u };
  document.documentElement.style.setProperty('--dp', S + 'px');
  Object.assign(stage.style, { left: css.l + 'px', top: css.t + 'px', width: css.w + 'px', height: css.h + 'px' });
  Object.assign(more.style, { left: BTN.l * S + 'px', top: BTN.t * S + 'px', width: BTN.size * S + 'px', height: BTN.size * S + 'px' });
  canvas.style.width = vw + 'px';
  canvas.style.height = vh + 'px';
}

function paint() {
  sheetRect = paintScene(sceneCanvas, W, H, { theme: st.theme, sheet: sheetImg, stage: stageDev, u, sheetTopDp: 52, sheetWidthDp: STAGE_W });
  renderer.resize(W, H);
  renderer.setScene(sceneCanvas);
}

function measureMenu() {
  // menu rows at their resting place; its height is what the morph pours down to
  full = menuEl.offsetHeight * DPR;
}

// the menu's place (LiquidMorph.kt): over the button, from its corner, kept inside the screen
function endRect() {
  const widthPx = MENU_W * u;
  const menuH = full > 0 ? full : btn.h * 4;
  const margin = 12 * u;
  const cx = btn.x + btn.w / 2;
  const fromRight = cx > stageDev.l + stageDev.w / 2;
  const below = btn.y + menuH < stageDev.t + stageDev.h - margin;
  const endL = clamp(fromRight ? btn.x + btn.w - widthPx : btn.x, stageDev.l + margin, Math.max(stageDev.l + stageDev.w - widthPx - margin, stageDev.l + margin));
  const endT = clamp(below ? btn.y : btn.y + btn.h - menuH, stageDev.t + margin, Math.max(stageDev.t + stageDev.h - menuH - margin, stageDev.t + margin));
  return { l: endL, t: endT, r: endL + widthPx, b: endT + menuH, w: widthPx, h: menuH, fromRight, below };
}

// where the glass is this frame (LiquidMorph.kt geo())
function geo(raw) {
  const e = endRect();
  const cx = btn.x + btn.w / 2, cy = btn.y + btn.h / 2;
  const r0 = Math.min(btn.w, btn.h) / 2;
  const peek = Math.min(PEEK_DP * u, Math.max(e.h - btn.h, 0));
  const pv = opening && arrived ? 1 : Math.min(raw, 1);
  const jelly = full > 0 && (raw > 1 || (opening && arrived)) ? clamp(raw - 1, -JELLY_MAX, JELLY_MAX) : 0;
  const d = ease(pv / 0.38);
  const sp = ease((pv - 0.16) / 0.46);
  const po = full > 0 ? ease((pv - 0.36) / 0.64) : 0;
  const dropW = lerp(btn.w * 0.5, btn.w * 0.86, clamp(d, 0, 1));
  const rl = lerp(cx - dropW / 2, e.l, sp);
  const rr = lerp(cx + dropW / 2, e.r, sp);
  let top, bottom;
  if (e.below) {
    top = lerp(cy - btn.h * 0.25, e.t, sp);
    bottom = lerp(cy + btn.h * 0.25, btn.y + btn.h + peek, d) + (e.b - (btn.y + btn.h) - peek) * po;
  } else {
    bottom = lerp(cy + btn.h * 0.25, e.b, sp);
    top = lerp(cy - btn.h * 0.25, btn.y - peek, d) - (btn.y - peek - e.t) * po;
  }
  const path = { l: rl, t: Math.min(top, bottom - 1), r: rr, b: Math.max(bottom, top + 1) };
  let m = path;
  if (jelly !== 0) {
    const h = (path.b - path.t) * (1 + JELLY_STRETCH * jelly);
    const w = (path.r - path.l) * (1 - JELLY_SQUEEZE * jelly);
    const l = e.fromRight ? path.r - w : path.l;
    const t = e.below ? path.t : path.b - h;
    m = { l, t, r: l + w, b: t + h };
  }
  const radius = Math.min(Math.min(m.r - m.l, m.b - m.t) / 2, lerp(r0, MENU_R * u, clamp(po, 0, 1)));
  const apart = clamp(d / 0.35, 0, 1);
  const k = 22 * u * apart * apart * (3 - 2 * apart) * (1 - clamp(po, 0, 1));
  const circleR = r0 * Math.max(1 - clamp(po, 0, 1), 0);
  const mo = Math.sin(Math.PI * clamp((d + sp + po) / 3, 0, 1));
  return { menu: m, radius, k, circleR, motion: mo, end: e };
}

const liquidIn = () => ease(p.value / 0.12);
const washIn = () => clamp((p.value - 0.08) / 0.4, 0, 1);

// ---- press (Press.kt liquidPressTransform) -------------------------------------------------------
function pressTransform() {
  const m = motion.style;
  const sizeDp = BTN.size;
  const progress = press.value;
  const scale = lerp(1, 1 + (4 * clamp(m.press, 0, 2.5)) / sizeDp, progress);
  const offX = (posX.value - start.x) / u;
  const offY = (posY.value - start.y) / u;
  const stretch = clamp(m.stretch, 0, 2.5);
  const k = 0.05 * stretch;
  const maxOff = sizeDp;
  const tx = maxOff * Math.tanh((k * offX) / maxOff);
  const ty = maxOff * Math.tanh((k * offY) / maxOff);
  const maxDrag = (4 * stretch) / sizeDp;
  const ang = Math.atan2(offY, offX);
  const w = wobble.value;
  const wob = w * Math.min(2.5 / sizeDp, 0.045);
  const sx = scale + maxDrag * Math.abs((Math.cos(ang) * offX) / sizeDp) + wob;
  const sy = scale + maxDrag * Math.abs((Math.sin(ang) * offY) / sizeDp) - wob;
  return [sx, sy, tx * u, ty * u];
}

// ---- drawing ------------------------------------------------------------------------------------
function inkFor(l) {
  const t = ease((l - 0.35) / 0.3); // dark ink over light, white over dark (adaptiveInk)
  const a = [238, 241, 255], b = [23, 32, 51];
  return `rgb(${a.map((v, i) => Math.round(lerp(v, b[i], t))).join(',')})`;
}

function render() {
  const style = STYLES[st.preset];
  const dark = st.theme === 'dark';
  const g = morph ? geo(p.value) : null;
  const lq = morph ? liquidIn() : 0;
  const o = morph ? washIn() : 0;
  const l = signedLum(clamp(lum, 0, 1));

  // frost: the button's, melting into the menu's (morphEffects)
  const buttonBlur = 2 * u * style.blur;
  const menuBlur = 16 * u * style.blur * (l > 0 ? lerp(1, 1.35, l) : lerp(1, 0.75, -l));
  const sigma = lerp(buttonBlur, menuBlur, o);
  // blur only where the glass can reach: its shape, plus how far the lens pulls its samples from
  const reach = 28 * u * style.refA + 4 * u;
  let bx0 = btn.x - 8 * u, by0 = btn.y - 8 * u, bx1 = btn.x + btn.w + 8 * u, by1 = btn.y + btn.h + 8 * u;
  if (g) {
    const swell = full * JELLY_STRETCH * JELLY_MAX + 6 * u;
    bx0 = Math.min(bx0, g.end.l); by0 = Math.min(by0, g.end.t - swell);
    bx1 = Math.max(bx1, g.end.r); by1 = Math.max(by1, g.end.b + swell);
  }
  const region = { x: bx0 - reach, y: by0 - reach, w: bx1 - bx0 + 2 * reach, h: by1 - by0 + 2 * reach };
  const src = renderer.blur(sigma, region);

  renderer.begin();

  // colour: vibrancy / colorControls at the preset, brightening into the menu's
  const menuBright = l > 0 ? lerp(0.04, 0.12, l) : lerp(dark ? -0.12 : 0.04, -0.24, -l);
  const menuContrast = l > 0 ? lerp(1, 0.85, l) : 1;
  const ctl = [lerp(style.bright, menuBright, o), lerp(1, menuContrast, o), style.sat];

  // the button's own glass: the real control when idle, its end of the morph otherwise
  const xf = morph ? [1, 1, 0, 0] : pressTransform();
  const alpha = morph ? 1 - lq : 1;
  if (alpha > 0.001) {
    renderer.drawCircle(src, {
      box: btn, xform: xf, radius: btn.w / 2,
      refH: 12 * u * style.refH, refA: 24 * u * style.refA, depth: style.depth, disp: style.chroma,
      ctl: [style.bright, 1, style.sat], rim: style.highlight, rimW: Math.max(1, Math.ceil(0.5 * u)),
      glow: morph ? 0 : clamp(glow.value, 0, 1), glowPos: [start.x + (posX.value - start.x), start.y + (posY.value - start.y)],
      alpha,
    });
  }
  if (morph && lq > 0.001) {
    const q = { x: Math.min(btn.x, g.end.l) - 40 * u, y: Math.min(btn.y, g.end.t) - 40 * u - full * JELLY_STRETCH * JELLY_MAX };
    q.w = Math.max(btn.x + btn.w, g.end.r) + 40 * u - q.x;
    q.h = Math.max(btn.y + btn.h, g.end.b) + 40 * u + full * JELLY_STRETCH * JELLY_MAX - q.y;
    const base = l >= 0 ? [1, 1, 1, lerp(0.1, 0.3, l)] : [0, 0, 0, lerp(0.1, 0.34, -l)];
    const wash = [base[0], base[1], base[2], clamp(base[3] * style.tint, 0, 1) * o];
    renderer.drawLiquid(src, {
      quad: q, circle: [btn.x + btn.w / 2, btn.y + btn.h / 2, g.circleR],
      rect: [g.menu.l, g.menu.t, g.menu.r, g.menu.b], rectR: g.radius, k: g.k,
      refH: (12 + 2 * g.motion) * u * style.refH, refA: (24 + 4 * g.motion) * u * style.refA,
      depth: style.depth, disp: style.chroma, ctl, wash, rimA: (dark ? 0.32 : 0.6) * style.highlight, alpha: lq,
    });
  }
}

function syncDom() {
  const dark = st.theme === 'dark';
  const baseInk = dark ? '#EEF1FF' : '#172033';
  if (!morph) {
    const [sx, sy, tx, ty] = pressTransform();
    glyph.style.transform = `translate(${tx / DPR}px, ${ty / DPR}px) scale(${sx}, ${sy})`;
    glyph.style.opacity = 1;
    more.style.color = baseInk;
    return;
  }
  const g = geo(p.value);
  const e = g.end;
  glyph.style.transform = 'none';
  glyph.style.opacity = clamp(1 - p.value / 0.22, 0, 1);
  more.style.color = baseInk;
  menuEl.style.left = (e.l - stageDev.l) / DPR + 'px';
  menuEl.style.top = (e.t - stageDev.t) / DPR + 'px';
  const t = (g.menu.t - e.t) / DPR, b = (e.b - g.menu.b) / DPR, lf = (g.menu.l - e.l) / DPR, r = (e.r - g.menu.r) / DPR;
  menuEl.style.clipPath = `inset(${t}px ${r}px ${b}px ${lf}px round ${g.radius / DPR}px)`;
  menuEl.style.opacity = clamp((p.value - 0.55) / 0.35, 0, 1);
  menuEl.style.setProperty('--ink', inkFor(lum));
}

// ---- loop ---------------------------------------------------------------------------------------
let raf = 0, last = 0, dirty = true;
function tick(now) {
  raf = 0;
  const dt = Math.min((now - last) / 1000, 0.25); // the springs step exactly, so a slow frame never slows the motion
  last = now;
  let moving = false;
  for (const s of all) moving = s.step(dt) || moving;
  for (const s of rowPress) moving = s.step(dt) || moving;
  rows.forEach((r, i) => { r.style.transform = `scale(${rowPress[i].value})`; });
  if (morph) {
    if (opening && p.value >= 1) arrived = true;
    if (!opening && !p.running && p.value <= 0.0005) done();
  }
  syncDom();
  render();
  dirty = false;
  if (moving || dirty) wake();
}
function wake() {
  if (!raf) { last = performance.now(); raf = requestAnimationFrame(tick); }
}

// ---- open / close -------------------------------------------------------------------------------
function settle() {
  press.animateTo(0, springs.settle());
  wobble.animateTo(0, springs.settle());
  glow.animateTo(0, springs.settle());
  posX.snapTo(start.x);
  posY.snapTo(start.y);
}

function open() {
  dbg('open() morph=', morph);
  if (morph) return;
  measureMenu();
  const e = endRect();
  lum = sampleLuminance(sceneCanvas, { x: e.l, y: e.t, w: e.w, h: e.h });
  menuEl.style.setProperty('--ink', inkFor(lum));
  morph = true;
  opening = true;
  arrived = false;
  chosen = null;
  menuEl.classList.add('open');
  scrim.classList.add('open');
  more.setAttribute('aria-expanded', 'true');
  p.snapTo(0);
  p.animateTo(1, springs.morphOpen());
  settle();
  wake();
  setTimeout(() => rows[0].focus({ preventScroll: true }), 0);
}

function close(action = null) {
  dbg('close() morph=', morph, 'opening=', opening);
  if (!morph || !opening) return;
  opening = false;
  chosen = action;
  p.animateTo(0, action ? springs.morphChosen() : springs.morphClose());
  scrim.classList.remove('open');
  wake();
}

function done() {
  dbg('done()');
  morph = false;
  opening = false;
  menuEl.classList.remove('open');
  menuEl.style.clipPath = '';
  more.setAttribute('aria-expanded', 'false');
  p.snapTo(0);
  more.focus({ preventScroll: true });
  const a = chosen;
  chosen = null;
  if (a) say(a.label);
  wake();
}

function say(text) {
  toast.textContent = text;
  toast.classList.add('show');
  clearTimeout(say.t);
  say.t = setTimeout(() => toast.classList.remove('show'), 1600);
}

// ---- input --------------------------------------------------------------------------------------
function local(e) {
  const r = more.getBoundingClientRect();
  return { x: (e.clientX - r.left) * DPR, y: (e.clientY - r.top) * DPR };
}

more.addEventListener('pointerdown', (e) => {
  if (morph) return;
  more.setPointerCapture(e.pointerId);
  pointerId = e.pointerId;
  slopped = false;
  downAt = performance.now();
  start = local(e);
  posX.snapTo(start.x);
  posY.snapTo(start.y);
  press.animateTo(1, springs.pressIn());
  glow.animateTo(1, springs.glowIn());
  wobble.animateTo(0, { ...springs.wobble(), velocity: -PRESS_KICK });
  wake();
});
more.addEventListener('pointermove', (e) => {
  if (pointerId !== e.pointerId || morph) return;
  const q = local(e);
  posX.snapTo(q.x);
  posY.snapTo(q.y);
  if (Math.hypot(q.x - start.x, q.y - start.y) > 8 * u) slopped = true;
  wake();
});
function release(e, cancelled) {
  if (pointerId !== e.pointerId) return;
  pointerId = null;
  const q = local(e);
  const r = more.getBoundingClientRect();
  const inside = e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom;
  const click = !cancelled && inside;
  if (click) open(); // the app opens on release and settles the press at once
  if (!click || !morph) {
    const held = performance.now() - downAt;
    setTimeout(() => {
      const kick = WOBBLE_KICK * clamp(motion.style.wobble, 0, 3) * clamp(press.value, 0, 1.1);
      wobble.animateTo(0, { ...springs.wobble(), velocity: kick });
      press.animateTo(0, springs.pressOut());
      glow.animateTo(0, springs.glowOut());
      posX.animateTo(start.x, springs.position());
      posY.animateTo(start.y, springs.position());
      wake();
    }, Math.max(0, MIN_PRESS_MS - held));
  }
  wake();
}
more.addEventListener('pointerup', (e) => release(e, false));
more.addEventListener('pointercancel', (e) => release(e, true));
more.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' || e.key === ' ' || e.key === 'ArrowDown') { e.preventDefault(); start = { x: btn.w / 2, y: btn.h / 2 }; open(); }
});

scrim.addEventListener('pointerdown', () => close());
addEventListener('keydown', (e) => {
  if (e.key === 'Escape') close();
  if (!morph || !opening) return;
  const i = rows.indexOf(document.activeElement);
  if (e.key === 'ArrowDown') { e.preventDefault(); rows[(i + 1) % rows.length].focus(); }
  if (e.key === 'ArrowUp') { e.preventDefault(); rows[(i - 1 + rows.length) % rows.length].focus(); }
});
// A row counts as chosen only if the press began on it. On a touch screen the browser sends a synthetic
// click to whatever is under the finger once it lifts, and by then the menu has just opened over the
// button, so that click would choose the first row at once. Keyboard clicks (detail 0) are always real.
let pressedRow = -1;
rows.forEach((row, i) => {
  const item = ITEMS[i];
  row.addEventListener('pointerdown', () => { pressedRow = i; rowPress[i].animateTo(ROW_PRESSED_SCALE, springs.rowIn()); wake(); });
  const up = () => { rowPress[i].animateTo(1, springs.rowOut()); wake(); };
  row.addEventListener('pointerup', up);
  row.addEventListener('pointerleave', up);
  row.addEventListener('click', (e) => {
    if (!opening) return;
    if (e.detail !== 0 && pressedRow !== i) return;
    pressedRow = -1;
    close(item);
  });
});

// ---- controls, resize, boot ---------------------------------------------------------------------
function applyTheme() {
  document.documentElement.dataset.theme = st.theme;
  more.style.color = st.theme === 'dark' ? '#EEF1FF' : '#172033';
}
function setPreset(v) { st.preset = v; wake(); }
function setTheme(v) { st.theme = v; applyTheme(); if (renderer) { paint(); } wake(); }
function setMotion(v) { st.motion = v; motion.style = MOTION_STYLES[v]; }
function wireControls() {
  for (const [id, set, val] of [['preset', setPreset, st.preset], ['theme', setTheme, st.theme], ['motion', setMotion, st.motion]]) {
    const el = $(id);
    el.value = val;
    el.addEventListener('change', () => set(el.value));
  }
}

let resizeT = 0;
addEventListener('resize', () => {
  clearTimeout(resizeT);
  resizeT = setTimeout(() => {
    if (morph) { p.snapTo(0); done(); }
    layout();
    paint();
    measureMenu();
    wake();
  }, 120);
});

async function boot() {
  applyTheme();
  wireControls();
  try {
    renderer = new GlassRenderer(canvas);
  } catch (err) {
    document.body.insertAdjacentHTML('beforeend', `<p class="fail">This preview needs WebGL2.<br><small>${err.message.split('\n')[0]}</small></p>`);
    return;
  }
  sheetImg = await loadSheet();
  await document.fonts.ready;
  layout();
  paint();
  measureMenu();

  // hooks for screenshots and tests
  window.__glass = {
    ready: true,
    setPreset, setTheme, setMotion,
    freeze(value) { // hold the morph at one point of its path
      measureMenu();
      const e = endRect();
      lum = sampleLuminance(sceneCanvas, { x: e.l, y: e.t, w: e.w, h: e.h });
      menuEl.classList.add('open');
      morph = true; opening = true; arrived = value >= 1; p.snapTo(value);
      syncDom(); render(); document.documentElement.dataset.frozen = '1';
    },
    freezePress(v) { start = { x: btn.w * 0.5, y: btn.h * 0.5 }; posX.snapTo(start.x); posY.snapTo(start.y); press.snapTo(v); glow.snapTo(v); syncDom(); render(); document.documentElement.dataset.frozen = '1'; },
    open, close,
    state: () => ({ p: p.value, v: p.velocity, running: p.running, morph, opening, press: press.value, glow: glow.value, wobble: wobble.value }),
  };

  const fp = params.get('p');
  const pp = params.get('press');
  if (fp !== null) window.__glass.freeze(parseFloat(fp));
  else if (pp !== null) window.__glass.freezePress(parseFloat(pp));
  else { syncDom(); render(); }
  document.documentElement.dataset.ready = '1';
}
boot();
