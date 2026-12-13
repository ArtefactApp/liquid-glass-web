// Text and icons, drawn into the frame.
//
// Glass can only bend what is on the canvas. Page text and SVG icons are ordinary elements that sit ABOVE the canvas, so
// a lens or a dialog over them could neither refract nor blur them, unlike the app, where they are part of the same
// layered scene. The InkManager closes that gap: it rasterises every piece of text and every icon and draws them into
// the frame at the depth of the glass that owns them (a card's text just above the card, under the chips on it). The
// page's own glyphs are then hidden (`html.ink-on`); the elements stay for clicks, focus rings and screen readers.
//
// An element is an "owner" when its component registered a layer and set `el.__inkOwner = layer`. Text and icons belong
// to the nearest owner above them; ones with none sit on the wall. An element may also set `el.__inkClip = { x, y, w, h,
// r }` (device px) to clip everything under it, as the tab bar does for its tinted copy.
import { clamp } from './theme.js';

const SKIP = 'input, textarea, script, style, [data-ink="off"], .ink-off';
// shapes that hold an icon and have a background of their own: drawn in the frame too, or they would cover the icon
const SHAPES = '.dialog-icon, .grow-blob, .tick-disc';
// Adaptive ink (ui/glass/AdaptiveInk.kt, and Apple's glass): ink in the theme's own colour turns dark over a bright
// backdrop and light over a dark one. It flips with hysteresis, so it never flickers at the threshold, and crossfades.
const DARK_INK = [23 / 255, 32 / 255, 51 / 255], LIGHT_INK = [238 / 255, 241 / 255, 1];
const relLum = (c) => { const f = (v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4); return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]); };
const L_DARK = relLum(DARK_INK), L_LIGHT = relLum(LIGHT_INK);
const HYSTERESIS = 1.15; // the other ink must give 15% more contrast before the ink flips
const SETTLE = 10;                    // 1/s: how fast the crossfade runs
const PAD = 4; // css px of room around text for what spills past its box (descenders, italics)

let colorCtx;
const colorCache = new Map();
/** Any CSS colour (rgb, hex, color-mix, ...) to straight [r, g, b, a] in 0..1, as the browser itself reads it. */
function parseCss(c) {
  let v = colorCache.get(c);
  if (v) return v;
  colorCtx ??= document.createElement('canvas').getContext('2d');
  colorCtx.fillStyle = '#000';
  colorCtx.fillStyle = c;
  const s = colorCtx.fillStyle; // '#rrggbb' or 'rgba(r, g, b, a)'
  if (s[0] === '#') {
    const n = parseInt(s.slice(1), 16);
    v = [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255, 1];
  } else {
    const m = s.match(/[\d.]+/g).map(Number);
    v = [m[0] / 255, m[1] / 255, m[2] / 255, m.length > 3 ? m[3] : 1];
  }
  colorCache.set(c, v);
  return v;
}

export class InkManager {
  constructor(stage) {
    this.stage = stage;
    this.roots = [];
    this.items = new Set();
    this.dirty = false;
    this.nextId = 1;
    this.opMemo = new Map();
    this.on = false;
    this.adaptive = true; // adaptive ink, on by default
    this.animating = false;
    this.epoch = 1; // bumped whenever the page's styles may have changed: items re-read theirs only then
    this.mo = new MutationObserver(() => { this.dirty = true; this.epoch++; stage.wake(); });
    this.removeStageListener = stage.on(() => { this.epoch++; }); // layout, theme, preset
    // a web font that arrives after a piece of text was drawn: draw it again in the real font
    this.onFontLoadingDone = () => { this.epoch++; for (const i of this.items) i.key = ''; stage.wake(); };
    document.fonts?.addEventListener?.('loadingdone', this.onFontLoadingDone);
    this.t0 = 0;
    this.removeTicker = stage.addTicker(() => {
      this.opMemo.clear();
      if (this.dirty) { this.dirty = false; this.scan(); }
      const fading = this.animating; // an adaptive crossfade still running keeps frames coming
      this.animating = false;
      if (this.on || !this.items.size) return fading;
      this.t0 ||= performance.now();
      // hide the page's own glyphs once everything that is on screen has been drawn in the frame (an item that is
      // hidden, in another pane, is no reason to wait); never wait longer than a moment
      if ([...this.items].every((i) => i.ready || i.hidden === true) || performance.now() - this.t0 > 1500) {
        this.on = true;
        document.documentElement.classList.add('ink-on');
        return false;
      }
      return true; // keep frames coming until then
    });
  }

  /** Starts drawing the text and icons under `root`. */
  watch(root) {
    this.roots.push(root);
    root.classList.add('ink-root'); // once ink is on, its page copies of words go invisible (glass.css)
    this.mo.observe(root, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ['class', 'hidden'] });
    this.dirty = true;
    this.stage.wake();
  }

  unwatch(root) {
    this.roots = this.roots.filter((item) => item !== root);
    this.mo.disconnect();
    for (const item of this.roots) this.mo.observe(item, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ['class', 'hidden'] });
    root?.classList.remove('ink-root');
    this.scan();
  }

  destroy() {
    this.mo.disconnect();
    this.removeStageListener?.();
    this.removeTicker?.();
    document.fonts?.removeEventListener?.('loadingdone', this.onFontLoadingDone);
    for (const item of this.items) item.destroy();
    this.items.clear(); this.roots.length = 0;
  }

  get count() { return this.items.size; }

  /** Tells the ink that styles it cannot see changing (an inline custom property) have changed. */
  touch() { this.epoch++; this.stage.wake(); }

  setAdaptive(v) { this.adaptive = v; this.epoch++; this.stage.wake(); }

  /** The product of CSS opacity from the element up to the page (a pane fading, a menu appearing). */
  opacity(el) {
    let o = 1;
    for (let n = el; n && n.nodeType === 1; n = n.parentElement) {
      let v = this.opMemo.get(n);
      if (v === undefined) { v = parseFloat(getComputedStyle(n).opacity); if (Number.isNaN(v)) v = 1; this.opMemo.set(n, v); }
      o *= v;
      if (o < 0.003) return 0;
    }
    return o;
  }

  scan() {
    const seen = new Set();
    let idx = 0;
    const add = (kind, el) => {
      el.__ink ??= {};
      let item = el.__ink[kind];
      if (!item) { item = new Item(this, el, kind); el.__ink[kind] = item; this.items.add(item); item.attach(); }
      item.sub = (idx++) * 1e-4;
      item.findOwner();
      seen.add(item);
    };
    const visit = (el) => {
      if (el.matches(SKIP)) return;
      if (el.matches(SHAPES)) add('shape', el);
      if (el.classList.contains('ink-pic')) { add('image', el); return; } // a picture, drawn in the scene so glass over it bends it
      if (el.classList.contains('ico')) { add('icon', el); return; }
      for (const c of el.childNodes) if (c.nodeType === 3 && c.nodeValue.trim()) { add('text', el); break; }
      for (const c of el.children) visit(c);
    };
    for (const root of this.roots) visit(root);
    for (const item of [...this.items]) if (!seen.has(item) || !item.el.isConnected) { item.destroy(); this.items.delete(item); }
  }
}

class Item {
  constructor(mgr, el, kind) {
    this.mgr = mgr;
    this.el = el;
    this.kind = kind;
    this.id = mgr.nextId++;
    this.owner = null;
    this.clipEl = null;
    this.sub = 0;
    this.key = '';
    this.ver = 0;
    this.ready = false;
    this.alpha = 0;
    this.canvas = document.createElement('canvas');
    this.layout = null;
    // the layer the stage sorts and draws: right after its owner's glass, in document order
    const self = this;
    this.layer = {
      z: -1, order: 0,
      // an owner may hand its ink to another layer for a while (a button whose glass a menu is wearing)
      get owner() { return self.owner?.inkRedirect?.() ?? self.owner; }, get sub() { return self.sub; },
      visible: () => self.visible(),
      draw: (r) => self.draw(r),
    };
  }

  attach() { this.remove = this.mgr.stage.addLayer(this.layer); }

  destroy() {
    this.remove?.();
    this.mgr.stage.renderer?.inkFree(this.id);
    delete this.el.__ink?.[this.kind];
  }

  findOwner() {
    this.owner = null; this.clipEl = null; this.live = false;
    // controls side by side (a row, a bar, a stepper) choose their adaptive ink together, from the whole row's backdrop
    this.groupEl = this.el.closest('.row, .tabs, .gs-bar, .stepper, .tabbar, .segctl');
    for (let n = this.el; n; n = n.parentElement) {
      if (n.__inkLive) this.live = true; // its colour animates: read it every frame
      if (!this.clipEl && '__inkClip' in n) this.clipEl = n;
      if (n.__inkOwner) { this.owner = n.__inkOwner; break; }
    }
  }

  visible() {
    const el = this.el;
    this.hidden = true;
    if (!el.isConnected) return false;
    const bb = this.bb = el.getBoundingClientRect();
    if (bb.width === 0 && bb.height === 0) return false; // display: none
    if (getComputedStyle(el).visibility === 'hidden') return false;
    let a = this.mgr.opacity(el);
    if (this.owner?.inkAlpha) a *= this.owner.inkAlpha();
    this.alpha = a;
    this.hidden = !(a > 0.003);
    return !this.hidden;
  }

  draw(r) {
    const mgr = this.mgr, st = mgr.stage, d = st.dpr;
    const bb = this.bb;
    if (bb.width < 0.01 || bb.height < 0.01) return;
    const el = this.el;
    // its styles are read again only when the page's may have changed, its size has, or its colour animates
    const stale = this.epoch !== mgr.epoch || el.offsetWidth !== this.lw || el.offsetHeight !== this.lh;
    const cs = stale || this.live ? getComputedStyle(el) : null;
    if (stale) { this.epoch = mgr.epoch; this.lw = el.offsetWidth; this.lh = el.offsetHeight; }
    if (this.kind === 'shape') { this.drawShape(r, bb, cs, d, stale || this.live); return; }
    if (this.kind === 'image') { this.drawImage(r, bb, cs, d, stale); return; }
    if (stale) this.sync(cs, d);
    if (cs) {
      this.base = parseCss(cs.color);
      if (stale) {
        const ink = parseCss(getComputedStyle(document.documentElement).getPropertyValue('--ink').trim());
        const own = this.owner?.inkAdaptive;
        // only ink in the theme's own colour adapts; candy white, accents and the like are chosen on purpose
        this.adapts = own !== false && Math.abs(this.base[0] - ink[0]) + Math.abs(this.base[1] - ink[1]) + Math.abs(this.base[2] - ink[2]) < 0.04;
      }
    }
    this.color = mgr.adaptive && this.adapts ? this.adapt(bb, d) : this.base;
    if (!this.ready) return;
    const sx = this.el.offsetWidth ? bb.width / this.el.offsetWidth : 1, sy = this.el.offsetHeight ? bb.height / this.el.offsetHeight : 1;
    const pad = this.kind === 'text' ? PAD : 0;
    const k = this.clipEl?.__inkClip;
    r.ink({
      tex: this.id, ver: this.ver, alpha: this.alpha, color: this.color,
      box: { x: (bb.left - pad * sx) * d, y: (bb.top - pad * sy) * d, w: this.cssW * sx * d, h: this.cssH * sy * d },
      clip: k ? { x: k.x, y: k.y, w: k.w, h: k.h, r: k.r, invert: !!k.invert } : null,
    });
  }

  adapt(bb, d) {
    const st = this.mgr.stage;
    const g = this.owner && this.groupEl ? this.groupEl.getBoundingClientRect() : bb;
    let l = st.lumAt({ x: g.left * d, y: g.top * d, w: g.width * d, h: g.height * d });
    if (this.owner) { // on glass: its wash lies between the wall and the ink
      const w = st.t.glass, a = Math.min(1, w[3] * st.style.tint);
      l = l * (1 - a) + relLum(w) * a;
    }
    // WCAG contrast of each ink against what is behind; 0 = dark ink, 1 = light ink
    const cDark = (l + 0.05) / (L_DARK + 0.05), cLight = (L_LIGHT + 0.05) / (l + 0.05);
    if (this.goal === undefined) this.goal = cLight > cDark ? 1 : 0;
    else if (this.goal === 0 && cLight > cDark * HYSTERESIS) this.goal = 1;
    else if (this.goal === 1 && cDark > cLight * HYSTERESIS) this.goal = 0;
    if (this.k === undefined) this.k = this.goal;
    const now = performance.now(), dt = Math.min(0.1, (now - (this.t ?? now)) / 1000);
    this.t = now;
    this.k += (this.goal - this.k) * (1 - Math.exp(-SETTLE * dt));
    if (Math.abs(this.goal - this.k) > 0.002) this.mgr.animating = true; else this.k = this.goal;
    const k = this.k, b = this.base;
    return [DARK_INK[0] + (LIGHT_INK[0] - DARK_INK[0]) * k, DARK_INK[1] + (LIGHT_INK[1] - DARK_INK[1]) * k, DARK_INK[2] + (LIGHT_INK[2] - DARK_INK[2]) * k, b[3]];
  }

  drawShape(r, bb, cs, d, reread) {
    if (reread) {
      this.bg = parseCss(cs.getPropertyValue('--ink-bg').trim() || cs.backgroundColor);
      this.radCss = cs.borderTopLeftRadius;
    }
    const col = this.bg;
    if (!col || col[3] < 0.004) return;
    const sx = this.el.offsetWidth ? bb.width / this.el.offsetWidth : 1;
    const rad = this.radCss.endsWith('%') ? (parseFloat(this.radCss) / 100) * Math.min(bb.width, bb.height) : parseFloat(this.radCss) * sx;
    const w = bb.width * d, h = bb.height * d;
    r.flat({ box: { x: bb.left * d, y: bb.top * d, w, h }, radius: Math.min(rad * d, Math.min(w, h) / 2), color: col, alpha: this.alpha });
  }

  /** A picture (img.ink-pic): object-fit cover, its corners rounded, faded (--ink-fade: from to, as fractions of its height) and blurred (--ink-blur, css px). */
  drawImage(r, bb, cs, d, stale) {
    const el = this.el;
    if (stale) {
      this.radCss = cs.borderTopLeftRadius;
      const key = `${el.currentSrc || el.src}|${el.offsetWidth}x${el.offsetHeight}|${d}|${cs.getPropertyValue('--ink-fade').trim()}|${cs.getPropertyValue('--ink-blur').trim()}|${cs.objectPosition}`;
      if (key !== this.key) {
        this.key = key;
        const go = () => { if (this.key === key) { this.buildImage(cs, d); this.mgr.stage.wake(); } };
        if (el.complete && el.naturalWidth) go(); else el.addEventListener('load', go, { once: true });
      }
    }
    if (!this.ready) return;
    const sx = el.offsetWidth ? bb.width / el.offsetWidth : 1;
    const rad = (this.radCss.endsWith('%') ? (parseFloat(this.radCss) / 100) * Math.min(el.offsetWidth, el.offsetHeight) : parseFloat(this.radCss) || 0) * sx * d;
    const box = { x: bb.left * d, y: bb.top * d, w: bb.width * d, h: bb.height * d };
    const k = this.clipEl?.__inkClip;
    r.ink({
      tex: this.id, ver: this.ver, alpha: this.alpha, image: true, box,
      clip: rad > 0 ? { ...box, r: Math.min(rad, Math.min(box.w, box.h) / 2) } : k ? { x: k.x, y: k.y, w: k.w, h: k.h, r: k.r, invert: !!k.invert } : null,
    });
  }

  buildImage(cs, d) {
    const el = this.el, w = el.offsetWidth, h = el.offsetHeight;
    if (w < 1 || h < 1) return;
    const c = this.canvas;
    c.width = Math.max(1, Math.round(w * d)); c.height = Math.max(1, Math.round(h * d));
    const x = c.getContext('2d');
    x.clearRect(0, 0, c.width, c.height);
    const iw = el.naturalWidth, ih = el.naturalHeight, fit = cs.objectFit;
    const s = fit === 'contain' ? Math.min(c.width / iw, c.height / ih) : Math.max(c.width / iw, c.height / ih);
    const [px, py] = (cs.objectPosition || '50% 50%').split(' ').map((v) => (v.endsWith('%') ? parseFloat(v) / 100 : 0.5));
    const blur = parseFloat(cs.getPropertyValue('--ink-blur')) || 0;
    x.filter = blur > 0 ? `blur(${blur * d}px)` : 'none';
    x.imageSmoothingQuality = 'high';
    if (fit === 'fill') x.drawImage(el, 0, 0, c.width, c.height);
    else x.drawImage(el, (c.width - iw * s) * px, (c.height - ih * s) * py, iw * s, ih * s);
    x.filter = 'none';
    const fade = cs.getPropertyValue('--ink-fade').trim().split(/\s+/).map(parseFloat);
    if (fade.length === 2 && fade.every((v) => !Number.isNaN(v))) {
      const g = x.createLinearGradient(0, fade[0] * c.height, 0, fade[1] * c.height);
      g.addColorStop(0, 'rgba(0,0,0,1)'); g.addColorStop(1, 'rgba(0,0,0,0)');
      x.globalCompositeOperation = 'destination-in'; x.fillStyle = g; x.fillRect(0, 0, c.width, c.height);
      x.globalCompositeOperation = 'source-over';
    }
    this.cssW = w; this.cssH = h;
    this.upload();
  }

  /** Rebuilds the picture when anything it depends on has changed. */
  sync(cs, d) {
    const el = this.el;
    if (this.kind === 'icon') {
      const w = el.offsetWidth, h = el.offsetHeight;
      const key = `${w}x${h}|${el.innerHTML}|${d}`; // not the colour: that is a uniform, so it can change every frame for free
      if (key === this.key) return;
      this.key = key;
      this.buildIcon(w, h, d, key);
      return;
    }
    let text = '';
    for (const c of el.childNodes) if (c.nodeType === 3) text += c.nodeValue;
    const key = `${el.offsetWidth}x${el.offsetHeight}|${text}|${cs.getPropertyValue('--ink-blur')}|${cs.fontStyle}|${cs.fontWeight}|${cs.fontSize}|${cs.fontFamily}|${cs.letterSpacing}|${cs.textTransform}|${d}`;
    if (key === this.key) return;
    this.key = key;
    this.buildText(cs, d);
  }

  buildText(cs, d) {
    const el = this.el;
    const bb = el.getBoundingClientRect();
    const sx = el.offsetWidth ? bb.width / el.offsetWidth : 1, sy = el.offsetHeight ? bb.height / el.offsetHeight : 1;
    // where each line of words sits, in the element's own (untransformed) css px
    const range = document.createRange();
    const lines = [];
    let right = el.offsetWidth;
    for (const tn of el.childNodes) {
      if (tn.nodeType !== 3) continue;
      const re = /\S+/g;
      let m, cur = null;
      while ((m = re.exec(tn.nodeValue))) {
        range.setStart(tn, m.index);
        range.setEnd(tn, m.index + m[0].length);
        const q = range.getClientRects()[0];
        if (!q) continue;
        const top = (q.top - bb.top) / sy, left = (q.left - bb.left) / sx, hgt = q.height / sy;
        if (cur && Math.abs(top - cur.top) < hgt * 0.5) cur.words.push(m[0]);
        else { cur = { words: [m[0]], left, top, hgt }; lines.push(cur); }
        right = Math.max(right, (q.right - bb.left) / sx);
      }
    }
    const cssW = Math.ceil(right + 2 * PAD), cssH = Math.ceil(el.offsetHeight + 2 * PAD);
    this.cssW = cssW; this.cssH = cssH;
    const c = this.canvas;
    c.width = Math.max(1, Math.ceil(cssW * d)); c.height = Math.max(1, Math.ceil(cssH * d));
    const ctx = c.getContext('2d');
    ctx.clearRect(0, 0, c.width, c.height);
    ctx.scale(d, d);
    ctx.font = `${cs.fontStyle} ${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
    ctx.fillStyle = '#fff'; // a mask: the colour is applied when it is drawn
    const soft = parseFloat(cs.getPropertyValue('--ink-blur')) || 0; // css px of Gaussian softness (to match a soft reference)
    if (soft) ctx.filter = `blur(${soft}px)`;
    ctx.textBaseline = 'alphabetic';
    const ls = cs.letterSpacing === 'normal' ? 0 : parseFloat(cs.letterSpacing) || 0;
    const upper = cs.textTransform === 'uppercase';
    for (const ln of lines) {
      let str = ln.words.join(' ');
      if (upper) str = str.toUpperCase();
      const asc = ctx.measureText(str).fontBoundingBoxAscent ?? ln.hgt * 0.8;
      const y = ln.top + PAD + asc, x = ln.left + PAD;
      if (!ls) ctx.fillText(str, x, y);
      else { let px = x; for (const ch of str) { ctx.fillText(ch, px, y); px += ctx.measureText(ch).width + ls; } }
    }
    this.upload();
  }

  buildIcon(w, h, d, key) {
    this.cssW = w; this.cssH = h;
    const svg = this.el.querySelector('svg');
    if (!svg || w < 1 || h < 1) return;
    let src = svg.outerHTML.replace(/currentColor/g, '#fff').replace(/width="100%"/, `width="${w * d}"`).replace(/height="100%"/, `height="${h * d}"`);
    if (!/xmlns=/.test(src)) src = src.replace('<svg ', '<svg xmlns="http://www.w3.org/2000/svg" ');
    const img = new Image();
    img.onload = () => {
      if (this.key !== key) return; // the icon changed while this one decoded
      const c = this.canvas;
      c.width = Math.max(1, Math.ceil(w * d)); c.height = Math.max(1, Math.ceil(h * d));
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      this.upload();
      this.mgr.stage.wake();
    };
    img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(src);
  }

  upload() {
    this.mgr.stage.renderer.inkUpload(this.id, this.canvas);
    this.ver++;
    this.ready = true;
  }
}

// shapes need no picture: they are ready as soon as they exist
Object.defineProperty(Item.prototype, 'ready', {
  get() { return this.kind === 'shape' ? true : this._ready; },
  set(v) { this._ready = v; },
});
