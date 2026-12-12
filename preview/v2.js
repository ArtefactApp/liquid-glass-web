// V2: four reference designs (tt3..tt6) rebuilt as live components on the glass engine. The cards are the engine's
// glass over the photo behind them (assets/local/v2/<screen>-bg.png: the reference with its cards painted out); every
// label is live text in the matched face, every glyph an SVG, the ticks and the scrubber work. Only the pictures the
// designs show on a card (an album cover, a photo note, the highlights' photo) are pictures. One dp is one reference px.
import { GlassStage } from './lib/stage.js';
import { h, icon } from './lib/dom.js';
import { GlassSurface } from './lib/surfaces.js';
import { GlassTabs } from './lib/tabs.js';
import { GlassBackButton } from './lib/controls.js';
import { Spring } from './src/spring.js';

const $ = (id) => document.getElementById(id);
const params = new URLSearchParams(location.search);
const native = params.get('native') === '1'; // the screen at its reference size, nothing around it (for scoring)
if (native) document.documentElement.classList.add('native');
const A = 'assets/local/v2/';
const NAV_H = 92; // css px kept for the screen switcher under the screen
const SVG = 'http://www.w3.org/2000/svg';

// ---- helpers ----------------------------------------------------------------------------------------
const dp = (v) => `calc(${v} * var(--dp))`;
const place = (el, x, y, w, hgt) => {
  el.style.left = dp(x); el.style.top = dp(y);
  if (w !== undefined) el.style.width = dp(w);
  if (hgt !== undefined) el.style.height = dp(hgt);
  return el;
};
const metrics = new Map();
/** Font ascent and descent (in px at `size`), as the browser lays the font out. */
function fontBox(family, weight, size) {
  const key = `${family}|${weight}|${size}`;
  let m = metrics.get(key);
  if (!m) {
    const c = (fontBox.ctx ??= document.createElement('canvas').getContext('2d'));
    c.font = `${weight} ${size}px "${family}"`;
    const t = c.measureText('Hg');
    m = { a: t.fontBoundingBoxAscent, d: t.fontBoundingBoxDescent };
    metrics.set(key, m);
  }
  return m;
}

/**
 * A card: live glass at [x0, y0, x1, y1] (reference px) with corner radius r, in the look `look` (see LOOKS). What is
 * put on it is drawn right after its glass, so glass above it (a pill, a chip) bends it. Its helpers place things in
 * reference px.
 */
function card(stage, parent, [x0, y0, x1, y1], r, look, { z = 5, at = [0, 0] } = {}) {
  const L = tune(look);
  const surf = new GlassSurface(stage, {
    kind: 'card', z,
    overrides: {
      radiusDp: r, blurDp: L.blur, refHDp: L.refH, refADp: L.refA, wash: null,
      spec: (st, s) => {
        const u = st.u, w = typeof L.wash === 'function' ? L.wash() : L.wash;
        return {
          wash: w ?? null, ctl: [L.bright ?? 0, L.contrast ?? 1, L.sat ?? 1], depth: L.depth ?? 0, disp: L.disp ?? 0,
          rim: L.rim ?? 0, rimW: Math.max(1, (L.rimW ?? 1) * u), rimMode: L.rimMode ?? 0,
          edge: L.edge ?? null, edgeW: Math.max(1, (L.edgeW ?? 1) * u), bevel: L.bevel ?? 0,
        };
      },
    },
  });
  place(surf.el, x0 - at[0], y0 - at[1], x1 - x0, y1 - y0);
  surf.el.style.position = 'absolute';
  surf.body.style.position = 'absolute'; surf.body.style.inset = '0';
  parent.append(surf.el);
  const B = surf.body, ox = x0, oy = y0;
  return {
    surf, el: surf.el, body: B,
    /** a line of text by its left edge and baseline */
    text(str, { x, base, family, weight = 400, size, color = '#fff', ls = 0, blur = 0 }) {
      const m = fontBox(family, weight, size);
      const el = h('p', { class: 't' }, str);
      Object.assign(el.style, {
        fontFamily: `"${family}"`, fontWeight: String(weight), fontSize: dp(size), color,
        lineHeight: dp(m.a + m.d), letterSpacing: ls ? dp(ls) : 'normal',
      });
      if (blur) el.style.setProperty('--ink-blur', String(blur));
      place(el, x - ox, base - m.a - oy);
      B.append(el);
      return el;
    },
    /** a picture (drawn in the scene, its corners rounded) */
    pic(src, x, y, w, hgt, radius = 0, alt = '') {
      const el = h('img', { class: 'v2-img ink-pic', src, alt, draggable: 'false' });
      place(el, x - ox, y - oy, w, hgt);
      if (radius) el.style.borderRadius = dp(radius);
      if (!alt) el.setAttribute('aria-hidden', 'true');
      B.append(el);
      return el;
    },
    /** a single-colour SVG glyph in a w x h box (its own viewBox is the box, in reference px) */
    glyph(inner, x, y, w, hgt, color = '#fff') {
      const el = h('span', { class: 'ico v2-ico', 'aria-hidden': 'true' });
      el.innerHTML = `<svg viewBox="0 0 ${w} ${hgt}" width="100%" height="100%" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round">${inner}</svg>`;
      el.style.color = color;
      place(el, x - ox, y - oy, w, hgt);
      B.append(el);
      return el;
    },
    /** a filled rounded shape (a disc, a track) */
    shape(x, y, w, hgt, color, radius = Math.min(w, hgt) / 2) {
      const el = h('span', { class: 'tick-disc v2-shape', 'aria-hidden': 'true' });
      place(el, x - ox, y - oy, w, hgt);
      el.style.borderRadius = dp(radius);
      el.style.setProperty('--ink-bg', color); // its page copy goes transparent once the scene draws it
      B.append(el);
      return el;
    },
    /** an invisible button over a region, pressing it springs `target` (or the region's own glyphs) */
    button(x, y, w, hgt, label, onClick, { radius = 0, role, checked } = {}) {
      const b = h('button', { class: 'v2-btn', type: 'button', 'aria-label': label });
      if (role) b.setAttribute('role', role);
      if (checked !== undefined) b.setAttribute('aria-checked', String(checked));
      place(b, x - ox, y - oy, w, hgt);
      if (radius) b.style.borderRadius = dp(radius);
      b.addEventListener('click', () => onClick?.(b));
      B.append(b);
      return b;
    },
    /** a glass pill on this card (a list row, a chip): its own glass, so it bends the card under it */
    pill(box, radius, look) { return card(stage, B, box, radius, look, { z: z + 1, at: [ox, oy] }); },
  };
}

/** Springs an element down a touch while pressed (the designs' flat buttons). */
function pressy(stage, btn, ...els) {
  const s = new Spring(1, 0.0005);
  stage.addTicker((dt) => {
    const m = s.step(dt);
    const t = s.value === 1 ? '' : `scale(${s.value})`;
    for (const e of els) { e.style.transform = t; e.style.transformOrigin = 'center'; }
    return m;
  });
  btn.addEventListener('pointerdown', () => { s.animateTo(0.86, { damping: 1, stiffness: 1800, threshold: 0.0005 }); stage.wake(); });
  const up = () => { s.animateTo(1, { damping: 0.55, stiffness: 520, threshold: 0.0005 }); stage.wake(); };
  btn.addEventListener('pointerup', up); btn.addEventListener('pointerleave', up); btn.addEventListener('pointercancel', up);
}

/** ?p=refH:30,refA:40,rim:0.8 adjusts every card's look on the screen, for tuning it against its reference. */
function tune(o) {
  const q = params.get('p');
  if (!q || o.fixed) return o;
  const out = { ...o };
  for (const kv of q.split(',')) {
    const [k, v] = kv.split(':'); const x = parseFloat(v);
    out[k] = k === 'wash' ? (x < 0 ? [0, 0, 0, -x] : [1, 1, 1, x]) : x; // wash: white at +a, black at -a
  }
  return out;
}

// ---- the glyphs (stand-ins drawn to the designs' boxes and weights, not their exact symbols) --------------
const G = {
  replay: (w, hh) => `<path d="M${w * 0.5} ${hh * 0.24} A${w * 0.41} ${w * 0.41} 0 1 1 ${w * 0.1} ${hh * 0.46}" stroke-width="7"/><path d="M${w * 0.62} ${hh * 0.08} L${w * 0.48} ${hh * 0.24} L${w * 0.62} ${hh * 0.4}" stroke-width="7"/>`,
  prev: (w, hh) => `<rect x="2" y="2" width="12" height="${hh - 4}" rx="4" fill="currentColor" stroke="none"/><path d="M${w - 4} 6 V${hh - 6} L20 ${hh / 2} Z" fill="currentColor" stroke-width="7"/>`,
  next: (w, hh) => `<rect x="${w - 14}" y="2" width="12" height="${hh - 4}" rx="4" fill="currentColor" stroke="none"/><path d="M4 6 V${hh - 6} L${w - 20} ${hh / 2} Z" fill="currentColor" stroke-width="7"/>`,
  pause: (w, hh) => `<rect x="1" y="1" width="${w * 0.36}" height="${hh - 2}" rx="5" fill="currentColor" stroke="none"/><rect x="${w * 0.64 - 1}" y="1" width="${w * 0.36}" height="${hh - 2}" rx="5" fill="currentColor" stroke="none"/>`,
  play: (w, hh) => `<path d="M${w * 0.14} ${hh * 0.08} V${hh * 0.92} L${w * 0.92} ${hh / 2} Z" fill="currentColor" stroke-width="${Math.max(3, w * 0.12)}"/>`,
  share: (w, hh) => `<path d="M${w * 0.3} ${hh * 0.4} H${w * 0.17} a6 6 0 0 0 -6 6 V${hh - 7} a6 6 0 0 0 6 6 H${w * 0.83} a6 6 0 0 0 6 -6 V${hh * 0.4 + 6} a6 6 0 0 0 -6 -6 H${w * 0.7}" stroke-width="6.5"/><path d="M${w / 2} ${hh * 0.6} V4 M${w * 0.29} ${hh * 0.2} L${w / 2} 4 L${w * 0.71} ${hh * 0.2}" stroke-width="6.5"/>`,
  check: (w, hh, sw) => `<path d="M${w * 0.3} ${hh * 0.52} L${w * 0.44} ${hh * 0.66} L${w * 0.71} ${hh * 0.36}" stroke-width="${sw}"/>`,
  ring: (w, hh, sw) => `<circle cx="${w / 2}" cy="${hh / 2}" r="${Math.min(w, hh) / 2 - sw / 2}" stroke-width="${sw}"/>`,
  // a glyph is one colour: its details are cut out of it (a mask), not painted in another colour
  doc: (w, hh) => `<mask id="dm"><rect width="${w}" height="${hh}" fill="#fff"/><path d="M7 ${hh * 0.36} H${w - 7} M7 ${hh * 0.55} H${w - 7} M7 ${hh * 0.74} H${w * 0.55}" stroke="#000" stroke-width="2"/></mask><rect x="2" y="1" width="${w - 4}" height="${hh - 2}" rx="4" fill="currentColor" stroke="none" mask="url(#dm)"/>`,
  photo: (w, hh) => `<mask id="pm"><rect width="${w}" height="${hh}" fill="#fff"/><path d="M6 ${hh - 9} L${w * 0.38} ${hh * 0.5} L${w * 0.6} ${hh * 0.72} L${w * 0.75} ${hh * 0.6} L${w - 6} ${hh - 9} Z" fill="#000"/><circle cx="${w * 0.7}" cy="${hh * 0.32}" r="${w * 0.09}" fill="#000"/></mask><rect x="2" y="3" width="${w - 4}" height="${hh - 6}" rx="7" fill="currentColor" stroke="none" mask="url(#pm)"/>`,
  // the voice note's waveform: soft white capsules with a glow
  wave: (w, hh) => {
    const H = [0.4, 0.55, 0.72, 0.9, 1, 0.82, 0.64, 0.52, 0.42], bw = 17;
    const bars = H.map((k, i) => { const x = 10 + i * ((w - 20) / (H.length - 1)), bh = k * (hh - 12); return `<ellipse cx="${x}" cy="${hh / 2}" rx="${bw / 2}" ry="${bh / 2}"/>`; }).join('');
    return `<defs><filter id="wg" x="-40%" y="-20%" width="180%" height="140%"><feGaussianBlur stdDeviation="3.2" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter></defs><g fill="currentColor" stroke="none" filter="url(#wg)">${bars}</g>`;
  },
};
/** A picture made from SVG (multi-colour art: the files card's papers, its soft colour). */
const svgPic = (w, hh, inner) => 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(`<svg xmlns="${SVG}" width="${w}" height="${hh}" viewBox="0 0 ${w} ${hh}">${inner}</svg>`);
const PAPERS = (w, hh) => svgPic(w, hh, `
  <g transform="rotate(-9 ${w * 0.36} ${hh * 0.6})"><rect x="${w * 0.12}" y="${hh * 0.1}" width="${w * 0.46}" height="${hh * 0.86}" rx="5" fill="#fff" stroke="#e0362c" stroke-width="2.5"/>
  <path d="M${w * 0.24} ${hh * 0.62} C${w * 0.3} ${hh * 0.3} ${w * 0.36} ${hh * 0.28} ${w * 0.34} ${hh * 0.44} C${w * 0.3} ${hh * 0.62} ${w * 0.44} ${hh * 0.66} ${w * 0.5} ${hh * 0.6}" fill="none" stroke="#e0362c" stroke-width="2.2"/>
  <text x="${w * 0.2}" y="${hh * 0.9}" font-family="Arial" font-weight="700" font-size="${hh * 0.15}" fill="#e0362c" opacity=".55">PDF</text></g>
  <g transform="rotate(8 ${w * 0.66} ${hh * 0.5})"><path d="M${w * 0.46} ${hh * 0.04} H${w * 0.76} L${w * 0.9} ${hh * 0.2} V${hh * 0.86} H${w * 0.46} Z" fill="#8f9bc4"/>
  <path d="M${w * 0.76} ${hh * 0.04} V${hh * 0.2} H${w * 0.9}" fill="#c2cbe8"/>
  <path d="M${w * 0.54} ${hh * 0.4} H${w * 0.82} M${w * 0.54} ${hh * 0.52} H${w * 0.82} M${w * 0.54} ${hh * 0.64} H${w * 0.72}" stroke="#eef1fb" stroke-width="3" stroke-linecap="round"/></g>`);
const GLOW = (w, hh) => svgPic(w, hh, `<defs><filter id="f"><feGaussianBlur stdDeviation="${hh * 0.16}"/></filter></defs>
  <g filter="url(#f)"><ellipse cx="${w * 0.1}" cy="${hh * 0.95}" rx="${w * 0.34}" ry="${hh * 0.4}" fill="#5fb7b0" opacity=".5"/>
  <ellipse cx="${w * 0.92}" cy="${hh * 1.0}" rx="${w * 0.32}" ry="${hh * 0.36}" fill="#f2a0a8" opacity=".5"/></g>`);

// ---- the looks: each design's glass, in the engine's numbers ------------------------------------------
const LOOKS = {
  // tt3: a thick slab: it bends the silk behind it far in from its edge, splits it into colour at the corners
  slab: { blur: 0, refH: 160, refA: 150, depth: 1, disp: 1, wash: [0, 0, 0, 0.05], sat: 1.45, rim: 0.9, rimW: 4, bevel: 0.4 },
  // tt4 / tt6: frosted cards with a soft lit edge
  frost: { blur: 7, refH: 26, refA: 22, depth: 1, disp: 0, wash: [1, 1, 1, 0.1], rim: 0.22, rimW: 1.5, bevel: 0.12 },
  // tt5: clear glass with a crisp white edge
  clear: { blur: 4, refH: 22, refA: 16, depth: 1, disp: 0, wash: [1, 1, 1, 0.06], rim: 0.5, rimW: 1.5, edge: [1, 1, 1, 0.45], edgeW: 2, bevel: 0.1 },
  // a picture card (a photo note, the highlights): the picture covers it, the glass gives it its edge
  photo: { blur: 6, refH: 18, refA: 14, depth: 1, disp: 0, wash: [1, 1, 1, 0.08], rim: 0.3, rimW: 1.5, bevel: 0.1 },
};
/** A list row's pill: darker when ticked, lighter when not (measured against the card around it). */
const rowLook = (state, on, off) => ({ fixed: true, blur: 2, refH: 10, refA: 8, depth: 1, wash: () => (state.on ? on : off), rim: 0.16, rimW: 1, bevel: 0.08 });

/** A checklist row: its pill, the tick (a disc with a check, or a ring), its label; a tap ticks it. */
function checkRow(stage, c, { label, on, box, radius, cx, cy, r, disc, check, ring, ringW, checkW, pillOn, pillOff, text, textOn, textOff }) {
  const state = { on };
  const p = c.pill(box, radius, rowLook(state, pillOn, pillOff));
  const d = p.shape(cx - r, cy - r, 2 * r, 2 * r, disc);
  const ck = p.glyph(G.check(2 * r, 2 * r, checkW), cx - r, cy - r, 2 * r, 2 * r, check);
  const rg = p.glyph(G.ring(2 * r, 2 * r, ringW), cx - r, cy - r, 2 * r, 2 * r, ring);
  const t = p.text(label, { ...text, color: on ? textOn : textOff });
  const b = c.button(box[0], box[1], box[2] - box[0], box[3] - box[1], label, () => { state.on = !state.on; show(); }, { radius, role: 'checkbox', checked: on });
  pressy(stage, b, p.el);
  const show = () => {
    d.style.display = ck.style.display = state.on ? '' : 'none';
    rg.style.display = state.on ? 'none' : '';
    t.style.color = state.on ? textOn : textOff;
    b.setAttribute('aria-checked', String(state.on));
    stage.ink?.touch?.(); stage.wake();
  };
  show();
  return state;
}

// ---- the screens ------------------------------------------------------------------------------------
const SCREENS = {
  // tt3.png: a music player on a slab of glass, over blue silk
  player: {
    w: 1600, h: 1200, soft: 0.6, label: 'Player',
    build(stage, art) {
      const c = card(stage, art, [275.6, 232.9, 1323, 966], 144, LOOKS.slab);
      c.pic(A + 'player-art.png', 362, 313, 239, 238, 78, 'Album cover');
      const IN = 'Inter Opsz18';
      c.text('Old Scratch Blues', { x: 660, base: 418, family: IN, weight: 500, size: 57.5 });
      c.text('Jack White', { x: 659, base: 502, family: IN, weight: 450, size: 47.25, color: 'rgba(255,255,255,0.78)' });
      const t0 = c.text('0:22', { x: 395, base: 691, family: IN, weight: 550, size: 40.5 });
      const t1 = c.text('-2:31', { x: 1129, base: 692, family: IN, weight: 550, size: 40.75 });

      // the scrubber: track 387..1235 at y 739 (16.5 tall), white fill to the thumb (r 14.5)
      const S = { x0: 387, x1: 1235, y: 739, th: 16.5, r: 14.5 };
      const total = 22 + 151;
      let pos = (665 - 387) / (1235 - 387); // where the design has the thumb
      let moved = false;
      c.shape(S.x0, S.y - S.th / 2, S.x1 - S.x0, S.th, 'rgba(255,255,255,0.3)');
      const fil = c.shape(S.x0, S.y - S.th / 2, 10, S.th, '#fff');
      const thm = c.shape(0, S.y - S.r, 2 * S.r, 2 * S.r, '#fff');
      const sl = h('div', { class: 'slider-v2', role: 'slider', tabindex: '0', 'aria-label': 'Position', 'aria-valuemin': '0', 'aria-valuemax': String(total) });
      c.body.append(place(sl, S.x0 - 275.6, S.y - 30 - 232.9, S.x1 - S.x0, 60)); // a taller hit area than the track
      const fmt = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
      const draw = () => {
        const x = (S.x1 - S.x0) * pos;
        fil.style.width = dp(Math.max(S.th, x));
        thm.style.left = dp(S.x0 + x - S.r - 275.6);
        sl.setAttribute('aria-valuenow', String(Math.round(pos * total)));
        if (moved) { t0.textContent = fmt(pos * total); t1.textContent = '-' + fmt(total - pos * total); }
        stage.ink?.touch?.(); stage.wake();
      };
      draw();
      const seek = (e) => { moved = true; const r = sl.getBoundingClientRect(); pos = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)); draw(); };
      sl.addEventListener('pointerdown', (e) => { sl.setPointerCapture(e.pointerId); seek(e); });
      sl.addEventListener('pointermove', (e) => { if (sl.hasPointerCapture(e.pointerId)) seek(e); });
      sl.addEventListener('keydown', (e) => { moved = true; if (e.key === 'ArrowRight') { pos = Math.min(1, pos + 5 / total); draw(); } if (e.key === 'ArrowLeft') { pos = Math.max(0, pos - 5 / total); draw(); } });

      const ctl = (name, x, y, w, hh, label, fn) => { const g = c.glyph(G[name](w, hh), x, y, w, hh); const b = c.button(x - 10, y - 10, w + 20, hh + 20, label, () => fn?.(g, b)); pressy(stage, b, g); return g; };
      let playing = true;
      ctl('replay', 397, 793, 69, 81, 'Replay', () => { pos = 0; draw(); });
      ctl('prev', 637, 809, 69, 63, 'Previous', () => { pos = 0; draw(); });
      ctl('pause', 785, 807, 54, 67, 'Pause', (g, b) => {
        playing = !playing;
        g.querySelector('svg').innerHTML = playing ? G.pause(54, 67) : G.play(54, 67);
        b.setAttribute('aria-label', playing ? 'Pause' : 'Play');
        stage.ink?.touch?.(); stage.wake();
      });
      ctl('next', 916, 809, 69, 63, 'Next', () => { pos = 1; draw(); });
      ctl('share', 1159, 793, 70, 86, 'Share');
    },
  },

  // tt4.png: a plan with three ticks, a photo note and files, over a blurred portrait
  plan: {
    w: 736, h: 920, label: 'Plan',
    build(stage, art) {
      const U = 'Urbanist';
      const a = card(stage, art, [178, 322, 376, 633], 32, LOOKS.frost);
      a.text('NEW', { x: 238, base: 393, family: 'Doto', weight: 800, size: 42.4, color: 'rgba(255,255,255,0.92)' });
      a.text('PLAN', { x: 225, base: 441, family: 'Doto', weight: 800, size: 42.4, color: 'rgba(255,255,255,0.92)' });
      [['Buy food', true, 481, 503, 509], ['GYM', false, 528, 550, 556], ['Invest', false, 575, 597, 603]].forEach(([label, on, y0, cy, base]) =>
        checkRow(stage, a, {
          label, on, box: [193, y0, 359, y0 + 44], radius: 22, cx: 214.5, cy, r: 14.5,
          disc: 'rgb(228,201,250)', check: '#2b2233', checkW: 2.2, ring: '#fff', ringW: 1.5,
          pillOn: [0, 0, 0, 0.19], pillOff: [1, 1, 1, 0.16],
          text: { x: 238, base, family: U, weight: 250, size: 15.7 }, textOn: '#fff', textOff: '#fff',
        }));
      const b = card(stage, art, [380, 321, 557, 511], 36, LOOKS.photo);
      b.pic(A + 'plan-photo.png', 380, 321, 177, 190, 36);
      b.text('Image Notes', { x: 403, base: 458, family: U, weight: 400, size: 20.8 });
      b.text('2h ago', { x: 406, base: 491, family: 'Space Mono', weight: 400, size: 17, color: 'rgba(255,255,255,0.85)' });
      const f = card(stage, art, [380, 515, 557, 634], 36, LOOKS.photo);
      f.pic(GLOW(177, 119), 380, 515, 177, 119, 36);
      f.pic(PAPERS(82, 64), 433, 524, 82, 64);
      f.shape(399, 581, 35, 35, 'rgba(40,60,60,0.22)');
      f.glyph(G.doc(18, 22), 407.5, 587.5, 18, 22);
      f.text('Your files', { x: 452, base: 605, family: U, weight: 300, size: 15.7 });
    },
  },

  // tt5.png: a shopping list, a thought of the day, a voice note and highlights, over a soft portrait
  shopping: {
    w: 1200, h: 1867, label: 'Shopping',
    build(stage, art) {
      const U = 'Urbanist';
      const l = card(stage, art, [135, 405, 528, 966], 48, LOOKS.clear);
      l.text('Shopping', { x: 185, base: 522, family: 'Doto', weight: 800, size: 70, color: '#000' });
      l.text('List', { x: 258, base: 590, family: 'Doto', weight: 800, size: 70, color: '#000' });
      [['Vegetables', true, 654, 735, 696.5, 709], ['Fruits', false, 751, 834, 793, 806], ['Grocery', false, 848, 931, 890, 903]].forEach(([label, on, y0, y1, cy, base]) =>
        checkRow(stage, l, {
          label, on, box: [162, y0, 500, y1], radius: (y1 - y0) / 2, cx: 204, cy, r: 27,
          disc: '#fff', check: '#000', checkW: 4, ring: '#000', ringW: 2.6,
          pillOn: [0.06, 0.04, 0.03, 0.58], pillOff: [1, 1, 1, 0.34],
          text: { x: 252, base, family: U, weight: 400, size: 33.25 }, textOn: '#fff', textOff: '#000',
        }));
      const t = card(stage, art, [652, 628, 1063, 1008], 50, LOOKS.clear);
      const blue = '#406d9a';
      t.text('Thought', { x: 690, base: 738, family: 'Outfit', weight: 500, size: 81.3, color: blue });
      t.text('of the', { x: 690, base: 825, family: 'Outfit', weight: 500, size: 81.3, color: blue, blur: 1.2 });
      t.text('day', { x: 690, base: 912, family: 'Outfit', weight: 500, size: 81.3, color: blue, blur: 2.6 });
      t.text('1 Jun 2026', { x: 928, base: 975, family: U, weight: 400, size: 22, color: '#91998f' });

      const v = card(stage, art, [135, 1081, 528, 1244], 48, LOOKS.clear);
      const play = v.glyph(G.play(37, 48), 159, 1103, 37, 48);
      const wave = v.glyph(G.wave(178, 121), 240, 1103, 178, 121);
      let playing = false, ph = 0;
      const pb = v.button(145, 1090, 70, 70, 'Play voice note', () => {
        playing = !playing;
        play.querySelector('svg').innerHTML = playing ? G.pause(37, 48) : G.play(37, 48);
        pb.setAttribute('aria-label', playing ? 'Pause voice note' : 'Play voice note');
        if (!playing) wave.style.transform = '';
        stage.ink?.touch?.(); stage.wake();
      });
      pressy(stage, pb, play);
      stage.addTicker((dt) => { if (!playing) return false; ph += dt; wave.style.transform = `scaleY(${(0.84 + 0.16 * Math.abs(Math.sin(ph * 5))).toFixed(3)})`; return true; });

      const hl = card(stage, art, [652, 1080, 1063, 1462], 48, LOOKS.photo);
      hl.pic(A + 'shopping-photo.png', 652, 1080, 411, 382, 48);
      hl.text('Highlights', { x: 689, base: 1150, family: U, weight: 600, size: 33.5 });
      hl.text('25 May 2026', { x: 689, base: 1185, family: U, weight: 600, size: 24 });
      const chip = { fixed: true, blur: 6, refH: 14, refA: 12, depth: 1, wash: [0.12, 0.1, 0.08, 0.18], rim: 0.7, rimW: 1.5, bevel: 0.15 };
      const c1 = hl.pill([725, 1362, 817, 1438], 38, chip);
      c1.text('+5', { x: 752, base: 1412, family: U, weight: 300, size: 33 });
      const c2 = hl.pill([833, 1362, 1040, 1438], 38, chip);
      c2.glyph(G.photo(43, 46), 857, 1377, 43, 46);
      c2.text('Photos', { x: 915, base: 1412, family: U, weight: 300, size: 33 });
      for (const [p, box, label] of [[c1, [725, 1362, 817, 1438], 'Five more photos'], [c2, [833, 1362, 1040, 1438], 'Photos']]) {
        const b = hl.button(box[0], box[1], box[2] - box[0], box[3] - box[1], label, null, { radius: 38 });
        pressy(stage, b, p.el);
      }
    },
  },

  // tt6.png: two phone screens, the plan on the left and the photo note and files on the right
  split: {
    w: 1200, h: 1056, label: 'Split',
    build(stage, art) {
      const U = 'Urbanist';
      const a = card(stage, art, [170, 314, 440, 742], 40, LOOKS.frost);
      a.text('NEW', { x: 253, base: 411, family: 'Doto', weight: 800, size: 47.3, color: 'rgba(255,255,255,0.92)' });
      a.text('PLAN', { x: 238, base: 477, family: 'Doto', weight: 800, size: 47.3, color: 'rgba(255,255,255,0.92)' });
      [['Buy food', true, 536, 592, 562.5, 572], ['GYM', false, 600, 655, 626.5, 636], ['Invest', false, 663, 718, 690.5, 700]].forEach(([label, on, y0, y1, cy, base]) =>
        checkRow(stage, a, {
          label, on, box: [190, y0, 418, y1], radius: 28, cx: 219.5, cy, r: 18.5,
          disc: 'rgb(228,201,249)', check: '#2b2233', checkW: 2.6, ring: '#fff', ringW: 1.8,
          pillOn: [0, 0, 0, 0.19], pillOff: [1, 1, 1, 0.12],
          text: { x: 251, base, family: U, weight: 250, size: 19.5 }, textOn: '#fff', textOff: '#fff',
        }));
      const b = card(stage, art, [767, 302, 1022, 575], 40, LOOKS.photo);
      b.pic(A + 'split-photo.png', 767, 302, 255, 273, 40);
      b.text('Image Notes', { x: 801, base: 503, family: U, weight: 400, size: 27.4 });
      b.text('2h ago', { x: 804, base: 549, family: 'Space Mono', weight: 400, size: 22.4, color: 'rgba(255,255,255,0.85)' });
      const f = card(stage, art, [767, 583, 1022, 754], 40, LOOKS.photo);
      f.pic(GLOW(255, 171), 767, 583, 255, 171, 40);
      f.pic(PAPERS(110, 86), 850, 596, 110, 86);
      f.shape(798, 680, 46, 46, 'rgba(40,60,60,0.22)');
      f.glyph(G.doc(23, 28), 809.5, 689, 23, 28);
      f.text('Your files', { x: 870, base: 710, family: U, weight: 300, size: 20.6 });
    },
  },
};

const FACES = ['500 57px "Inter Opsz18"', '450 47px "Inter Opsz18"', '550 40px "Inter Opsz18"', '800 40px Doto', '500 80px Outfit',
  '250 30px Urbanist', '300 30px Urbanist', '400 30px Urbanist', '600 30px Urbanist', '400 30px "Space Mono"'];

// ---- boot -------------------------------------------------------------------------------------------
const key = SCREENS[params.get('s')] ? params.get('s') : 'player';
const scr = SCREENS[key];
const art = $('art');
let plate = null;
const rectOf = (stage) => {
  // the screen's place in the window, in device px (whole pixels, so the photo is drawn 1:1 when native)
  const W = Math.round(scr.w * stage.S * stage.dpr), H = Math.round(scr.h * stage.S * stage.dpr);
  const x = native ? 0 : Math.round((stage.W - W) / 2), y = native ? 0 : Math.max(0, Math.round((stage.H - NAV_H * stage.dpr - H) / 2));
  return { x, y, w: W, h: H };
};

async function boot() {
  plate = new Image();
  plate.src = A + `${key}-bg.png`; // the photo with the cards painted out: the cards are live glass over it
  await plate.decode();
  const stage = new GlassStage($('gl'), {
    theme: 'dark', preset: 'default', motion: 'bouncy', speed: 1.3, // dark: the page around the designs is dark
    scale: (vw, vh) => (native ? 1 : Math.min(vw / scr.w, (vh - NAV_H) / scr.h)),
    paint: (c, W, H, st) => {
      c.width = W; c.height = H;
      const x = c.getContext('2d');
      x.fillStyle = '#0b0b10'; x.fillRect(0, 0, W, H);
      const r = rectOf(st);
      x.imageSmoothingEnabled = true; x.imageSmoothingQuality = 'high';
      x.drawImage(plate, r.x, r.y, r.w, r.h);
    },
  });
  await stage.init();
  stage.baseEl = art;
  stage.overlayRoot = $('overlay-root');
  const fit = () => {
    const r = rectOf(stage), d = stage.dpr;
    Object.assign(art.style, { left: r.x / d + 'px', top: r.y / d + 'px', width: r.w / d + 'px', height: r.h / d + 'px' });
  };
  fit();
  stage.on((k) => { if (k === 'layout') fit(); });
  // load every face the screens use before laying anything out (a font that arrives late would shift the text)
  await Promise.all(FACES.map((f) => document.fonts.load(f)));
  // the reference is slightly soft (resampled: its edges fit a Gaussian of sigma 0.6 px), so its ink is too
  const soften = () => { if (scr.soft) art.style.setProperty('--ink-blur', String(scr.soft * stage.S)); };
  soften();
  stage.on((k) => { if (k === 'layout') soften(); });
  scr.build(stage, art);
  stage.ink.setAdaptive(false); // these designs set their own ink
  stage.ink.watch(art);
  if (!native) {
    const keys = Object.keys(SCREENS);
    const nav = GlassTabs(stage, {
      tabs: keys.map((k) => ({ label: SCREENS[k].label })), selected: keys.indexOf(key), heightDp: 56 / stage.S, label: 'V2 screens',
      onSelect: (i) => { location.search = `?s=${keys[i]}`; },
    });
    $('nav').append(nav.el);
    const back = GlassBackButton(stage, { sizeDp: 44 / stage.S, content: [icon('chevron-left', 22 / stage.S)], label: 'Back to the gallery', onClick: () => { location.href = 'gallery.html'; } });
    $('back').append(back.el);
    stage.ink.watch($('back'));
    stage.ink.watch($('nav'));
  }
  window.__v2 = { stage, key };
  stage.renderNow();
  stage.wake();
  document.documentElement.dataset.ready = '1';
}
boot();
