// The stage: one canvas, one frame renderer, the wall, and the list of glass layers drawn each frame.
// Components register a layer (z, visible(), draw(renderer, stage)) and, if they animate, a ticker.
import { FrameRenderer } from './renderer.js';
import { paintScene, loadImages, CROP } from './scene.js';
import { THEMES, STYLES, clamp } from './theme.js';
import { motion, MOTION_STYLES } from './spring.js';
import { InkManager } from './ink.js';

// ---- partial redraw ---------------------------------------------------------------------------------
// Layers draw into a Recorder, so the stage knows what the frame is made of before any GL runs. A frame whose
// commands equal the last frame's is skipped; otherwise only the part a change can reach is redrawn.
const union = (a, b) => {
  if (!a) return b;
  const x = Math.min(a.x, b.x), y = Math.min(a.y, b.y);
  return { x, y, w: Math.max(a.x + a.w, b.x + b.w) - x, h: Math.max(a.y + a.h, b.y + b.h) - y };
};
const hits = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
const holds = (a, b) => a.x <= b.x && a.y <= b.y && a.x + a.w >= b.x + b.w && a.y + a.h >= b.y + b.h;
const clone = (v) => {
  if (v === null || typeof v !== 'object') return v;
  if (Array.isArray(v)) return v.map(clone);
  const o = {};
  for (const k in v) o[k] = clone(v[k]);
  return o;
};
const same = (a, b) => {
  if (a === b) return true;
  if (a === null || b === null || typeof a !== 'object' || typeof b !== 'object') return false;
  if (Array.isArray(a)) {
    if (!Array.isArray(b) || a.length !== b.length) return false;
    for (let i = 0; i < a.length; i++) if (!same(a[i], b[i])) return false;
    return true;
  }
  const ka = Object.keys(a);
  if (ka.length !== Object.keys(b).length) return false;
  for (const k of ka) if (!same(a[k], b[k])) return false;
  return true;
};
// Text and icons belong to a glass layer and are drawn right after it (and before whatever comes next), in document order.
const zOf = (l) => (l.owner ? l.owner.z : l.z);
/** The scrim's z: what is under it does not change while an overlay is open (the page is inert). */
const BASE_Z = 100;
/** a ∩ k, or an empty box at k's corner (drawn nowhere) */
const cut = (a, k) => {
  const x0 = Math.max(a.x, k.x), y0 = Math.max(a.y, k.y), x1 = Math.min(a.x + a.w, k.x + k.w), y1 = Math.min(a.y + a.h, k.y + k.h);
  return x1 > x0 && y1 > y0 ? { x: x0, y: y0, w: x1 - x0, h: y1 - y0 } : { x: k.x, y: k.y, w: 0, h: 0 };
};
const ordOf = (l) => (l.owner ? l.owner.order + 0.5 + l.sub : l.order);
const sameList = (a, b) => {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (a[i].kind !== b[i].kind || !same(a[i].spec, b[i].spec)) return false;
  return true;
};

/** What a layer's draw() calls are written into (a snapshot, so a later change of the same array is seen). */
class Recorder {
  constructor() { this.list = []; this.W = 0; this.H = 0; }
  glass(spec) { this.list.push({ kind: 'glass', spec: clone(spec) }); }
  flat(spec) { this.list.push({ kind: 'flat', spec: clone(spec) }); }
  shadow(spec) { this.list.push({ kind: 'shadow', spec: clone(spec) }); }
  ink(spec) { this.list.push({ kind: 'ink', spec }); } // built fresh by the caller each frame, never reused: no copy needed
  liquid(spec) { this.list.push({ kind: 'liquid', spec: clone(spec) }); }
  dim(color, alpha = 1) { this.flat({ box: { x: 0, y: 0, w: this.W, h: this.H }, radius: 0, color, alpha }); }
}

export class GlassStage {
  constructor(canvas, opts = {}) {
    this.canvas = canvas;
    // focus rings only while the keyboard navigates (html.kbd): a tap leaves the button focused, and the browser would
    // draw its ring at the next key of any kind (Esc closing a sheet, say)
    if (!document.__glassKbd) {
      document.__glassKbd = true;
      const NAV = new Set(['Tab', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Home', 'End', 'PageUp', 'PageDown']);
      document.addEventListener('keydown', (e) => { if (NAV.has(e.key)) document.documentElement.classList.add('kbd'); }, true);
      document.addEventListener('pointerdown', () => document.documentElement.classList.remove('kbd'), true);
    }
    this.opts = opts; // opts.scale(vw, vh) -> css px per dp; opts.paint(canvas, W, H, stage) paints the wall
    this.themeName = opts.theme ?? 'light';
    this.presetName = opts.preset ?? 'crystal';
    this.mood = opts.mood ?? 'Desk';
    this.bg = opts.bg ?? 'auto';  // a photograph's name (see scene.js), or 'wall' (the app's painted wall); auto = the owner's first photo present, else the aurora
    this.sheetEl = null; // an element whose rect holds a page of print in the scene
    this.layers = [];
    this.tickers = new Set();
    this.order = 0;
    this.raf = 0;
    this.destroyed = false;
    this.last = 0;
    this.dpr = 1;
    this.S = 1; // css px per dp
    this.u = 1; // device px per dp
    this.listeners = new Set();
    this.speed = clamp(opts.speed ?? 1.3, 0.1, 4); // time scale: every spring and the loader run this much faster
    this.scrim = 0;        // 0..1: how far a dialog or sheet has dimmed what is under it
    this.baseEl = null;    // the page content the scrim also darkens (its DOM sits above the canvas)
    this.overlayRoot = null;
    this.sceneCanvas = document.createElement('canvas');
    this.recorder = new Recorder();
    this.prev = new Map();     // layer -> the commands it drew last frame
    this.forceFull = true;     // the next frame redraws everything (a new scene, a resize, the first frame)
    this.partial = opts.partial ?? true;  // false: always redraw everything (a baseline for timing)
    this.verify = opts.verify ?? false;   // after each partial redraw, redraw in full and compare
    this.keep = opts.keep ?? true;        // false: never keep a blurred backdrop (to tell the cache from the rest)
    this.perf = opts.perf ?? false;       // time every frame with the GPU waited on
    this.stats = { frames: 0, skipped: 0, partial: 0, full: 0, ms: 0, area: 0, hits: 0, mismatches: 0, worst: 0 };
    motion.style = MOTION_STYLES[opts.motion ?? 'bouncy'];
    this.addLayer({ z: 100, visible: () => this.scrim > 0.002, draw: (r) => r.dim([0, 0, 0, 1], this.scrim * (this.t.dark ? 0.42 : 0.22)) });
  }

  get t() { return THEMES[this.themeName]; }
  get style() { return STYLES[this.presetName]; }

  async init() {
    this.images = await loadImages('assets/', { localWalls: this.opts.localWalls !== false });
    this.renderer = new FrameRenderer(this.canvas);
    this.ink = new InkManager(this);
    await document.fonts.ready;
    this.layout();
    this.onResize = () => { clearTimeout(this.rz); this.rz = setTimeout(() => this.layout(), 100); };
    addEventListener('resize', this.onResize);
    return this;
  }

  /** The dp scale and the frame size, from the window. */
  layout() {
    const vw = innerWidth, vh = innerHeight;
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    // on a phone one dp is one css px, which is one point: Apple's and the app's sizes come out exact; a larger
    // window shows the phone a little larger, for its height
    this.S = this.opts.scale ? this.opts.scale(vw, vh) : vw <= 520 ? 1 : clamp(vh / 780, 0.8, 1.5);
    this.u = this.S * this.dpr;
    this.W = Math.round(vw * this.dpr);
    this.H = Math.round(vh * this.dpr);
    document.documentElement.style.setProperty('--dp', this.S + 'px');
    this.canvas.style.width = vw + 'px';
    this.canvas.style.height = vh + 'px';
    this.renderer.resize(this.W, this.H);
    this.recorder.W = this.W; this.recorder.H = this.H;
    this.forceFull = true;
    this.repaint();
    for (const fn of this.listeners) fn('layout');
    this.wake();
  }

  /** The wall's name once 'auto' is settled. */
  get wallName() {
    // auto: the owner's picture in the light theme, the night-sky photograph in the dark one (white ink needs a dark wall)
    if (this.bg === 'auto') {
      for (const n of ['lake', 'misurina', 'coast', 'snow', 'bigsur']) if (this.images?.[n]) return n;
      return 'aurora'; // a copy without the owner's photographs
    }
    if (this.bg === 'wall' || this.bg === 'aurora') return this.bg;
    return this.images?.[this.bg] ? this.bg : 'aurora'; // a photo that is not here: the aurora, which always is
  }

  /** The photograph to paint the wall with, or null for the painted wall. */
  photo() {
    const name = this.wallName;
    return name === 'wall' ? null : { img: this.images[name] ?? this.images.aurora, name: this.images[name] ? name : 'aurora' };
  }

  /** Redraws the wall (a theme, mood or window change). */
  repaint() {
    const sheet = null; // the page of print is its own layer (sheetLayer), so it never costs a repaint of the wall
    if (this.opts.paint) this.opts.paint(this.sceneCanvas, this.W, this.H, this);
    else paintScene(this.sceneCanvas, this.W, this.H, { theme: this.themeName, mood: this.mood, images: this.images, sheet, photo: this.photo() });
    this.renderer.setScene(this.sceneCanvas);
    this.forceFull = true;
    // how bright the wall is, cell by cell, for the adaptive ink
    const gw = 96, gh = Math.max(1, Math.round((96 * this.H) / this.W));
    const c = (this.lumCanvas ??= document.createElement('canvas'));
    c.width = gw; c.height = gh;
    const x = c.getContext('2d', { willReadFrequently: true });
    x.drawImage(this.sceneCanvas, 0, 0, gw, gh);
    const px = x.getImageData(0, 0, gw, gh).data, L = new Float32Array(gw * gh);
    const lin = (v) => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
    // relative luminance (linear light, as the WCAG contrast formula uses it)
    for (let i = 0; i < L.length; i++) L[i] = 0.2126 * lin(px[i * 4]) + 0.7152 * lin(px[i * 4 + 1]) + 0.0722 * lin(px[i * 4 + 2]);
    this.lum = { L, gw, gh };
  }

  on(fn) { this.listeners.add(fn); return () => this.listeners.delete(fn); }

  setTheme(name) {
    this.themeName = name;
    document.documentElement.dataset.theme = name;
    this.repaint();
    for (const fn of this.listeners) fn('theme');
    this.wake();
  }
  setPreset(name) { this.presetName = name; for (const fn of this.listeners) fn('preset'); this.wake(); }
  setMotion(name) { motion.style = MOTION_STYLES[name]; }
  setSpeed(v) { this.speed = clamp(v, 0.1, 4); this.wake(); }
  setBackground(bg) { this.bg = bg; this.repaint(); this.wake(); }
  setMood(mood) { this.mood = mood; this.repaint(); this.wake(); }
  setSheet(el) {
    if (el === this.sheetEl) return;
    this.sheetEl = el;
    if (el && !this.sheetLayer) {
      const c = document.createElement('canvas');
      c.width = CROP.sw; c.height = CROP.sh;
      c.getContext('2d').drawImage(this.images.sheet, CROP.sx, CROP.sy, CROP.sw, CROP.sh, 0, 0, CROP.sw, CROP.sh);
      this.renderer.inkUpload(-1, c);
      // a page from the app's PDF viewer, lying on the wall under the glass; it fades with the pane it is in
      this.sheetLayer = {
        z: -2,
        visible: () => !!this.sheetEl && this.sheetEl.isConnected && (this.sheetAlpha = this.ink ? this.ink.opacity(this.sheetEl) : 1) > 0.003,
        draw: (r) => {
          const b = this.rect(this.sheetEl), u = this.u, a = this.sheetAlpha;
          const box = { x: b.x, y: b.y, w: b.w, h: (CROP.sh / CROP.sw) * b.w };
          r.shadow({ box, radius: 0, blur: 14 * u, offset: [0, 8 * u], color: this.t.dark ? [0, 0, 0, 0.5] : [30 / 255, 40 / 255, 80 / 255, 0.28], alpha: a });
          r.flat({ box, radius: 0, color: [1, 1, 1, 1], alpha: a });
          r.ink({ tex: -1, ver: 0, box, alpha: a, image: true });
        },
      };
      this.addLayer(this.sheetLayer);
    }
    this.wake();
  }

  addLayer(layer) {
    layer.order = this.order++;
    this.layers.push(layer);
    this.wake();
    return () => { this.layers = this.layers.filter((l) => l !== layer); this.wake(); };
  }

  /** The dim behind a dialog or sheet (Overlays.kt Scrim: black at 0.22 light / 0.42 dark, times its appear). */
  setScrim(a) {
    if (a === this.scrim) return; // called every tick by an open overlay: a no-op must not re-arm the loop
    this.scrim = a;
    const k = this.t.dark ? 0.42 : 0.22;
    if (this.baseEl) this.baseEl.style.filter = a > 0.002 ? `brightness(${1 - a * k})` : '';
    this.wake();
  }
  addTicker(fn) { this.tickers.add(fn); return () => this.tickers.delete(fn); }

  /** Device-px rect of an element's layout box (CSS transforms on it are ignored on purpose: the glass applies its own). */
  rect(el) {
    const b = el.getBoundingClientRect();
    return { x: b.left * this.dpr, y: b.top * this.dpr, w: b.width * this.dpr, h: b.height * this.dpr };
  }

  wake() {
    if (this.destroyed || this.raf || !this.renderer) return;
    // Time starts now only when waking from idle. Inside a frame the clock keeps running from that frame's own
    // timestamp: restamping it here would throw away the time the render took, and every animation on a slow
    // device would run in slow motion.
    if (!this.inFrame) this.last = performance.now();
    this.raf = requestAnimationFrame(() => this.#frame());
  }

  #frame() {
    this.raf = 0;
    this.inFrame = true;
    // Elapsed time is the wall clock, not requestAnimationFrame's timestamp: that one can stand still or lag behind
    // when frames are slow, which froze every animation. Springs step exactly, so a long frame never changes the
    // motion, it only takes bigger steps (capped at a quarter second).
    const now = performance.now();
    const dt = Math.max(0, Math.min((now - this.last) / 1000, 0.25)) * this.speed;
    this.last = now;
    let moving = false;
    try {
      for (const tick of this.tickers) moving = tick(dt) || moving;
      this.render();
      if (moving) this.wake();   // still inside the frame: the clock keeps this frame's start, not the end of the render
    } finally { this.inFrame = false; }
  }

  /**
   * Keeps the layers with from <= z < to inside rect() (device px; null for no clip): a scrolling pane's content stops
   * short of the dock above it, glass and words alike, instead of sliding under it. rect().fade (px) fades them out
   * over the clip's bottom edge instead of cutting them.
   */
  setClip(from, to, rect) { this.clip = rect ? { from, to, rect } : null; this.forceFull = true; this.wake(); }

  render() {
    const r = this.renderer, st = this.stats;
    const t0 = this.perf ? performance.now() : 0;
    let clipR = null;
    if (this.clip) {
      const k = this.clip.rect();
      clipR = k ? { x: Math.max(0, Math.floor(k.x)), y: Math.max(0, Math.floor(k.y)), w: Math.ceil(k.w), h: Math.ceil(k.h), fade: Math.round(k.fade ?? 0) } : null;
      const key = clipR ? `${clipR.x},${clipR.y},${clipR.w},${clipR.h},${clipR.fade}` : '';
      if (key !== this.clipKey) { this.clipKey = key; this.forceFull = true; } // a new clip: what was drawn outside it is stale
    }
    const ls = this.layers.filter((l) => l.visible()).sort((a, b) => zOf(a) - zOf(b) || ordOf(a) - ordOf(b));

    // 1. every layer says what it wants drawn
    const rec = this.recorder, perLayer = new Map(), all = [];
    for (const l of ls) {
      const list = [];
      perLayer.set(l, list);
      rec.list = list;
      l.draw(rec, this);
      const z = zOf(l), clip = clipR && z >= this.clip.from && z < this.clip.to ? clipR : null;
      list.forEach((c, k) => {
        const b = r.boundsOf(c.kind, c.spec);
        if (clip) { c.clip = clip; b.draw = cut(b.draw, clip); }
        c.draw = b.draw; c.reach = b.reach; c.i = all.length; c.key = `${l.order}:${k}`; c.changed = false; c.cacheOk = false; c.store = false; c.z = zOf(l);
        all.push(c);
      });
    }

    // 2. what has to be redrawn. An overlay coming or going changes only its scrim and itself: if nothing under the
    // scrim changed, the frame starts from the page as it was kept under it (saveBase) and draws only what is above
    const above = all.some((c) => c.z >= BASE_Z);
    let fast = false;
    if (above && this.baseOk && this.partial && !this.forceFull) {
      fast = true;
      for (const [l, cur] of perLayer) if (zOf(l) < BASE_Z) { const old = this.prev.get(l); if (!old || !sameList(old, cur)) { fast = false; break; } }
      if (fast) for (const l of this.prev.keys()) if (zOf(l) < BASE_Z && !perLayer.has(l)) { fast = false; break; }
    }
    const plan = fast ? this.#planAbove(perLayer) : this.forceFull || !this.partial ? { full: true } : this.#plan(perLayer, all);
    this.prev = perLayer;
    this.forceFull = false;
    if (this.perf) st.js = (st.js ?? 0) + (performance.now() - t0); // the JavaScript share: recording and planning
    if (!plan) { st.skipped++; return; }

    // 3. draw it
    const D = plan.full || plan.base ? null : plan.D;
    if (plan.base) {
      r.begin(null, true);
      for (const c of all) if (c.z >= BASE_Z) r.exec(c);
    } else {
      r.begin(D);
      let saved = false;
      for (const c of all) {
        // the moment the frame passes under the scrim, keep it (where it was redrawn: the rest of the kept copy is
        // still right, since nothing under the scrim changed there)
        if (!saved && c.z >= BASE_Z) { saved = true; r.saveBase(D); }
        if (!D || hits(c.draw, D)) r.exec(c);
      }
      this.baseOk = saved && (!D || this.baseOk);
    }
    r.end();
    st.frames++; plan.base ? (st.fromBase = (st.fromBase ?? 0) + 1) : D ? st.partial++ : st.full++;
    st.area += D ? (D.w * D.h) / (r.W * r.H) : 1;
    st.hits += r.stats.hits;
    if (this.perf) { r.finish(); st.ms += performance.now() - t0; }
    this.canvas.dataset.frames = String((Number(this.canvas.dataset.frames) || 0) + 1);

    // 4. (tests) the same frame drawn in full, with no kept backdrops, must match what was just drawn in part
    if ((D || plan.base) && this.verify) {
      const a = r.readFrame();
      for (const c of all) { c.cacheOk = false; c.store = false; }
      r.begin(null);
      for (const c of all) r.exec(c);
      r.end();
      const b = r.readFrame();
      let worst = 0, bad = 0, at = -1;
      for (let i = 0; i < a.length; i++) { const d = Math.abs(a[i] - b[i]); if (d > 0) { bad++; if (d > worst) { worst = d; at = i; } } }
      if (bad) { st.mismatches++; st.worst = Math.max(st.worst, worst); st.lastBad = { px: bad, worst, x: (at >> 2) % r.W, y: Math.floor((at >> 2) / r.W), D }; }
    }
  }

  /** Under the scrim nothing changed: null if nothing above it did either, else a frame drawn from the kept page. */
  #planAbove(perLayer) {
    let changed = false;
    for (const [l, cur] of perLayer) if (zOf(l) >= BASE_Z) { const old = this.prev.get(l); if (!old || !sameList(old, cur)) { changed = true; break; } }
    if (!changed) for (const l of this.prev.keys()) if (zOf(l) >= BASE_Z && !perLayer.has(l)) { changed = true; break; }
    this.prev = perLayer;
    return changed ? { base: true } : null;
  }

  /**
   * The region to redraw, or null if nothing changed. One sweep from the bottom layer up:
   *  - `run` is everything that has changed below the command being looked at;
   *  - a glass whose backdrop touches `run` will change too, so its own box joins `run`;
   *  - a glass whose backdrop does not touch `run` may reuse the blurred backdrop it kept (`cacheOk`).
   * Then D, the part to redraw: the changes, plus the whole backdrop of every glass redrawn in it (it must read only
   * what is below it, so everything under that backdrop is redrawn too), plus whatever overlaps, in order.
   */
  #plan(perLayer, all) {
    const after = new Map();   // command index -> old pixels that are gone once that layer's first command is passed
    let run = null, structural = false;
    for (const [l, cur] of perLayer) {
      const old = this.prev.get(l);
      if (!old) { if (cur.length) structural = true; for (const c of cur) c.changed = true; continue; }
      if (sameList(old, cur)) continue;
      if (!cur.length || !old.length) structural = true;
      for (const c of cur) c.changed = true;
      for (const c of old) {
        if (cur.length) { const k = cur[0].i; after.set(k, union(after.get(k) ?? null, c.draw)); } else run = union(run, c.draw);
      }
    }
    for (const [l, old] of this.prev) if (!perLayer.has(l)) { structural = true; for (const c of old) run = union(run, c.draw); }
    if (structural) this.renderer.clearCache();   // a layer came or went: kept backdrops are not worth the risk

    for (const c of all) {
      const dep = c.reach && run && hits(c.reach, run);
      c.cacheOk = !structural && !!c.reach && !dep;
      c.store = this.keep && !structural && !c.changed && !!c.reach;   // unchanged, just redrawn: worth keeping its blur
      const gone = after.get(c.i);
      if (c.changed || dep) run = union(run, c.draw);
      if (gone) run = union(run, gone);
    }
    if (!run) return null;

    let D = run, grew = true;
    for (let pass = 0; grew && pass < 12; pass++) {
      grew = false;
      for (const c of all) if (c.reach && hits(c.draw, D) && !holds(D, c.reach)) { D = union(D, c.reach); grew = true; }
    }
    const W = this.renderer.W, H = this.renderer.H;
    const x0 = Math.max(0, Math.floor(D.x) - 1), y0 = Math.max(0, Math.floor(D.y) - 1);
    const x1 = Math.min(W, Math.ceil(D.x + D.w) + 1), y1 = Math.min(H, Math.ceil(D.y + D.h) + 1);
    if (x1 <= x0 || y1 <= y0) return null;
    if ((x1 - x0) * (y1 - y0) > 0.7 * W * H) return { full: true };
    return { D: { x: x0, y: y0, w: x1 - x0, h: y1 - y0 } };
  }

  /** Mean relative luminance (0..1, linear) of what lies under a device-px rect: the wall, and the page of print where it covers it. */
  lumAt(r) {
    const m = this.lum;
    if (!m) return 0.5;
    const x0 = Math.max(0, Math.floor((r.x / this.W) * m.gw)), x1 = Math.min(m.gw - 1, Math.floor(((r.x + r.w) / this.W) * m.gw));
    const y0 = Math.max(0, Math.floor((r.y / this.H) * m.gh)), y1 = Math.min(m.gh - 1, Math.floor(((r.y + r.h) / this.H) * m.gh));
    let sum = 0, n = 0;
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) { sum += m.L[y * m.gw + x]; n++; }
    let l = n ? sum / n : 0.5;
    const sh = this.sheetEl && this.sheetAlpha > 0.003 ? this.rect(this.sheetEl) : null;
    if (sh) {
      sh.h = (CROP.sh / CROP.sw) * sh.w;
      const ox = Math.max(0, Math.min(r.x + r.w, sh.x + sh.w) - Math.max(r.x, sh.x)), oy = Math.max(0, Math.min(r.y + r.h, sh.y + sh.h) - Math.max(r.y, sh.y));
      const f = ((ox * oy) / Math.max(1, r.w * r.h)) * this.sheetAlpha;
      l = l * (1 - f) + 0.93 * f; // white paper
    }
    return l;
  }

  /** True when no frame is pending: every animation has settled (tests wait on this). */
  get idle() { return this.raf === 0; }

  /** Renders now, outside the loop (tests, frozen frames). */
  renderNow() { this.forceFull = true; this.render(); }

  /** Stop the canvas loop and global resize handler when a provider releases its stage. */
  destroy() {
    this.destroyed = true;
    cancelAnimationFrame(this.raf);
    clearTimeout(this.rz);
    if (this.onResize) removeEventListener('resize', this.onResize);
    this.raf = 0;
    this.ink?.destroy?.();
    this.tickers.clear();
    this.listeners.clear();
    this.layers.length = 0;
    this.prev.clear();
  }
}
