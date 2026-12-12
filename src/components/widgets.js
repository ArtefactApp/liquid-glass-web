// The Artefact app's home screen widgets, one to one with the desk cards they show (ui/home/Cards.kt, widget/*.kt):
// To-Do is the desk's ListCard, Note its NoteCard, Recent and Starred its RecentCard (sky, and lavender with a star).
// As in the app, a card's paint (its tone's gradient, the soft light in one corner, the lit rim; for Recent the blush
// card behind and the fanned first pages) is one layer, and the glass on it (the list's pills, the chips) bends it.
// Sizes are the app's dp, type its ClearType styles, colours its LightTones / DarkTones. Glyphs are stand-ins.
import { h, icon } from '../core/dom.js';
import { GlassChip } from './buttons.js';
import { GlassSurface } from './surfaces.js';
import { Spring, motion } from '../core/spring.js';
import { Candy, clamp } from '../core/theme.js';
import { MATERIAL } from '../icons/material.js';

const hex = (s, a = 1) => { const n = parseInt(s.replace('#', ''), 16); return [(n >> 16) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255, a]; };
const INK_LIGHT = '#172033', INK_DARK = '#EEF1FF', INK_BLUE = '#2C6DB5';
/** CardTone(top, bottom, ink, accent): ClearTheme.kt's LightTones and DarkTones. */
export const TONES = {
  light: {
    Sage: ['#8ED0C1', '#B2DFD6', '#12302B', '#1B6E60'], Paper: [['#FFFFFF', 0.88], ['#F1F5FC', 0.82], INK_LIGHT, INK_BLUE],
    Lavender: ['#9FA5EA', '#BABDF5', '#FFFFFF', '#FFFFFF'], Butter: ['#EAE5BC', '#F4F1DA', '#3A3420', '#B0862C'],
    Orchid: ['#E9C1EC', '#D8AEE7', '#3B1E3F', '#C0258A'], Blush: ['#F5AFBF', '#F7C3CF', '#4A1824', '#D23B5F'],
    Sky: ['#A8D0F5', '#C9E3FA', '#13304F', '#1C6FD1'], Peach: ['#F8C6A3', '#FBDCC5', '#4A2512', '#D9541C'],
  },
  dark: {
    Sage: ['#22877A', '#15605A', '#EAFBF6', '#7CE3CF'], Paper: [['#CBD5FF', 0.16], ['#CBD5FF', 0.09], INK_DARK, '#9DB8FF'],
    Lavender: ['#5B4FD6', '#3F34A6', '#FFFFFF', '#D9D4FF'], Butter: ['#B38A1F', '#7C5C12', '#FFF6DA', '#FFD66B'],
    Orchid: ['#9A3FB5', '#66257F', '#FBE9FF', '#F0A6FF'], Blush: ['#C7415F', '#8F2644', '#FFE9EE', '#FF9DB5'],
    Sky: ['#2D79D6', '#1A4FA0', '#E8F3FF', '#9CCBFF'], Peach: ['#D2723B', '#9C4A22', '#FFF0E4', '#FFBE91'],
  },
};
const col = (v) => (Array.isArray(v) ? hex(v[0], v[1]) : hex(v));
/** The tone in the stage's theme: { top, bottom, ink, accent } as rgba arrays. */
export function tone(stage, name) {
  const t = TONES[stage.t.dark ? 'dark' : 'light'][name];
  return { top: col(t[0]), bottom: col(t[1]), ink: col(t[2]), accent: col(t[3]) };
}
const css = (c, a = c[3]) => `rgba(${Math.round(c[0] * 255)},${Math.round(c[1] * 255)},${Math.round(c[2] * 255)},${+a.toFixed(4)})`;
const dp = (v) => `calc(${v} * var(--dp))`;

// ---- the paint ---------------------------------------------------------------------------------------

const roundRect = (x, l, t, w, hh, r) => { x.beginPath(); x.roundRect(l, t, w, hh, r); };
/** cardPaint (Cards.kt): the tone's vertical gradient, a white light at `glow` (0.32, 0.10 dark) reaching 0.75 of the larger side, a 1 dp rim from white 0.6 (0.18 dark) to 0.05. */
function cardPaint(x, l, t, w, hh, u, tn, glow, dark) {
  const r = 30 * u;
  x.save();
  roundRect(x, l, t, w, hh, r); x.clip();
  const g = x.createLinearGradient(0, t, 0, t + hh);
  g.addColorStop(0, css(tn.top)); g.addColorStop(1, css(tn.bottom));
  x.fillStyle = g; x.fillRect(l, t, w, hh);
  const cx = l + glow[0] * w, cy = t + glow[1] * hh, reach = Math.max(w, hh) * 0.75;
  const rg = x.createRadialGradient(cx, cy, 0, cx, cy, reach);
  rg.addColorStop(0, `rgba(255,255,255,${dark ? 0.1 : 0.32})`); rg.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = rg; x.fillRect(l, t, w, hh);
  x.restore();
  const b = x.createLinearGradient(0, t, 0, t + hh);
  b.addColorStop(0, `rgba(255,255,255,${dark ? 0.18 : 0.6})`); b.addColorStop(1, 'rgba(255,255,255,0.05)');
  x.strokeStyle = b; x.lineWidth = u;
  roundRect(x, l + u / 2, t + u / 2, w - u, hh - u, r - u / 2); x.stroke();
}

/** PaperThumb's blank page (Common.kt): white, a title line and four grey lines, the PDF badge in the corner. */
function paper(x, w, hh, u, dark) {
  const r = 7 * u;
  roundRect(x, -w / 2, -hh / 2, w, hh, r);
  x.fillStyle = '#fff'; x.fill();
  x.save(); x.clip();
  const ink = 'rgba(23,20,31,';
  const padX = w * 0.16, inner = w - 2 * padX, gap = hh * 0.06;
  const lines = [[0.62, 0.05, 0.2], [1, 0.03, 0.09], [1, 0.03, 0.09], [1, 0.03, 0.09], [0.5, 0.03, 0.09]];
  const total = lines.reduce((s, [, k]) => s + k * hh, 0) + gap * (lines.length - 1);
  let y = -total / 2;
  for (const [fw, k, a] of lines) {
    const lh = k * hh;
    roundRect(x, -w / 2 + padX, y, inner * fw, lh, lh / 2); x.fillStyle = ink + a + ')'; x.fill();
    y += lh + gap;
  }
  // the badge: PDF on tomato, Eyebrow type at 0.11 of the page's width (7..13 sp), 4 x 1 dp padding, 4 dp corners
  const fs = clamp((w / u) * 0.11, 7, 13) * u;
  x.font = `600 ${fs}px Outfit`;
  const tw = x.measureText('PDF').width + 0.4 * u * 3;
  const bw = tw + 8 * u, bh = fs * 1.25 + 2 * u, m = w * 0.08;
  roundRect(x, w / 2 - m - bw, hh / 2 - m - bh, bw, bh, 4 * u); x.fillStyle = Candy.Tomato; x.fill();
  x.fillStyle = '#fff'; x.textBaseline = 'middle'; x.letterSpacing = `${0.4 * u}px`;
  x.fillText('PDF', w / 2 - m - bw + 4 * u, hh / 2 - m - bh / 2 + 0.5 * u);
  x.letterSpacing = '0px';
  x.restore();
  roundRect(x, -w / 2 + u / 2, -hh / 2 + u / 2, w - u, hh - u, r - u / 2);
  x.strokeStyle = dark ? 'rgba(255,255,255,0.10)' : 'rgba(23,32,51,0.10)'; x.lineWidth = u; x.stroke();
}

/**
 * A card's paint as a picture drawn in the scene (so glass above it bends it): painter(x, w, h, u, bleed) draws into
 * a canvas the card's size plus `bleedDp` on every side; it is painted again on a theme change or a new size.
 */
function paintLayer(stage, host, painter, bleedDp = 0) {
  const img = h('img', { class: 'ink-pic wg-paint', alt: '', 'aria-hidden': 'true', draggable: 'false' });
  Object.assign(img.style, { position: 'absolute', left: dp(-bleedDp), top: dp(-bleedDp), width: `calc(100% + ${2 * bleedDp} * var(--dp))`, height: `calc(100% + ${2 * bleedDp} * var(--dp))`, pointerEvents: 'none' });
  host.prepend(img);
  const c = document.createElement('canvas');
  let key = '';
  const redo = () => {
    const W = host.offsetWidth, H = host.offsetHeight;
    if (!W || !H) return;
    const d = stage.dpr, u = stage.u, b = bleedDp * u;
    const k = `${W}x${H}|${d}|${stage.t.dark}`;
    if (k === key) return;
    key = k;
    c.width = Math.round(W * d + 2 * b); c.height = Math.round(H * d + 2 * b);
    const x = c.getContext('2d');
    x.clearRect(0, 0, c.width, c.height);
    x.save(); x.translate(b, b);
    painter(x, W * d, H * d, u, stage.t.dark);
    x.restore();
    img.src = c.toDataURL('image/png');
    stage.wake();
  };
  stage.on((k) => { if (k === 'theme' || k === 'layout') redo(); });
  new ResizeObserver(() => redo()).observe(host);
  requestAnimationFrame(redo);
  return { redo };
}

/** WordFitText: the size shrinks (to half at most) when the longest word would not fit the width. */
const measurer = document.createElement('canvas').getContext('2d');
function wordFit(el, text, family, weight, sizeDp, lineDp, roomPx, stage) {
  measurer.font = `${weight} ${sizeDp * stage.S}px ${family}`;
  const widest = Math.max(0, ...text.split(/[ \n]/).filter(Boolean).map((w) => measurer.measureText(w).width));
  const k = widest <= roomPx || !widest ? 1 : Math.max(0.5, (roomPx / widest) * 0.98);
  el.style.fontSize = dp(sizeDp * k); el.style.lineHeight = dp(lineDp * k);
}

/** A Material Rounded glyph (filled) at size dp in the current colour. */
function mat(name, sizeDp) {
  const w = h('span', { class: 'ico' });
  w.style.cssText = `display:inline-grid;place-items:center;width:${dp(sizeDp)};height:${dp(sizeDp)}`;
  w.innerHTML = `<svg viewBox="0 0 24 24" width="100%" height="100%" fill="currentColor" aria-hidden="true">${MATERIAL[name]}</svg>`;
  return w;
}

// ---- ListCard: the To-Do widget, and the glass checklists ------------------------------------------------

/** rgba array or css string to css */
const cssOf = (c) => (typeof c === 'string' ? c : css(c));

/**
 * ListCard: its title in dot type (centred, word-fit, three lines), then up to `maxItems` CheckPills, 8 dp apart, and
 * "+N more". items: [{ text, done }]; a tap on a pill ticks it (onToggle(item, i)).
 * By default it is the desk's sage card. glass: true makes it a card of liquid glass (the tab bar's, the chips') and
 * `colors` sets the title, the pills and the tick: { title, ink, doneInk, ring, disc, check, wash, doneWash }
 * (colours as css or rgba arrays; wash / doneWash are the pills' tint, untouched and ticked).
 */
export function ListCard(stage, { title = 'Untitled list', items = [], onToggle, maxItems = 4, glass = false, radiusDp = 30, colors = null, group = null, z = 10 } = {}) {
  let el, box, surf = null;
  if (glass) {
    surf = new GlassSurface(stage, { kind: 'card', z: z - 1, group, className: 'wg wg-list wg-glass', overrides: { radiusDp } });
    el = surf.el; box = surf.body;
    el.setAttribute('role', 'group'); el.setAttribute('aria-label', title);
  } else {
    el = box = h('div', { class: 'wg wg-list', role: 'group', 'aria-label': title });
    paintLayer(stage, el, (x, w, hh, u, dark) => cardPaint(x, 0, 0, w, hh, u, tone(stage, 'Sage'), [0.15, 0], dark));
  }
  const t = h('p', { class: 'wg-dot' }, title);
  const pills = h('div', { class: 'wg-pills' });
  box.append(t, pills);
  const shown = items.filter((it) => it.text.trim()).slice(0, maxItems);
  const more = items.filter((it) => it.text.trim()).length - shown.length;
  const pal = () => {
    if (!glass) { const tn = tone(stage, 'Sage'); return { title: css(tn.ink, 0.92), soft: css(tn.ink, 0.6), ...(colors ?? {}) }; }
    return { title: 'var(--ink)', soft: 'var(--ink-soft)', ...GLASS_LIST, ...(colors ?? {}) };
  };
  const rows = shown.map((it, i) => CheckPill(stage, { item: it, toneName: 'Sage', colors: glass ? () => ({ ...GLASS_LIST, ...(colors ?? {}) }) : colors ? () => colors : null, group, z, onToggle: () => onToggle?.(it, i) }));
  pills.append(...rows.map((r) => r.el));
  if (more > 0) box.append(h('p', { class: 'wg-more' }, `+${more} more`));
  if (!shown.length) box.append(h('p', { class: 'wg-empty' }, 'Nothing on this list yet'));
  const style = () => {
    const c = pal();
    t.style.color = cssOf(c.title);
    for (const p of box.querySelectorAll('.wg-more, .wg-empty')) p.style.color = cssOf(c.soft);
    // the title: Doto at 30/32 sp, shrunk only when its longest word would not fit (12 + 2 dp in from each side)
    wordFit(t, t.textContent, '"Doto Desk"', 800, 30, 32, el.clientWidth - 28 * stage.S, stage);
  };
  style();
  requestAnimationFrame(style);
  document.fonts?.ready.then(style); // the dot face may arrive after the first fit: fit again in it
  new ResizeObserver(style).observe(el);
  stage.on((k) => { if (k === 'theme' || k === 'layout') { style(); rows.forEach((r) => r.restyle()); } });
  return { el, surface: surf, pills: rows };
}
/** A glass list's colours by default: the plan design's (white words, a lilac tick, pills darker when ticked). */
const GLASS_LIST = { title: '#fff', ink: '#fff', doneInk: '#fff', ring: '#fff', disc: '#E4C9FA', check: '#2B2233', wash: [1, 1, 1, 0.16], doneWash: [0, 0, 0, 0.19] };

/**
 * CheckPill: a GlassChip 40 dp tall (the very glass of the circles and chips) with a 24 dp round tick and the item in
 * Body at 14.5 sp; ticked, a wash of the tone's ink at 0.58 (black 0.34 dark), white ink, and the tick fills white.
 * colors() may set any of { ink, doneInk, ring, disc, check, wash, doneWash }.
 */
export function CheckPill(stage, { item, toneName = 'Sage', colors = null, onToggle, group = null, z = 10 }) {
  const t = new Spring(item.done ? 1 : 0, 0.002);
  const ring = h('span', { class: 'ico wg-ring' });
  ring.innerHTML = '<svg viewBox="0 0 24 24" width="100%" height="100%" fill="none" stroke="currentColor" stroke-width="1.6"><circle cx="12" cy="12" r="11.2"/></svg>';
  const check = icon('check', 14);
  const disc = h('span', { class: 'tick-disc wg-disc' }, check);
  const tick = h('span', { class: 'wg-tick' }, ring, disc);
  const label = h('span', { class: 'wg-pill-text' }, item.text);
  const pal = () => {
    const tn = tone(stage, toneName), dark = stage.t.dark;
    return {
      ink: tn.ink, doneInk: [1, 1, 1, 1], disc: '#fff', check: dark ? tn.bottom : tn.ink,
      wash: [0, 0, 0, 0], doneWash: dark ? [0, 0, 0, 0.34] : [...tn.ink.slice(0, 3), 0.58], ...(colors ? colors() : {}),
    };
  };
  const rgbaOf = (c) => (Array.isArray(c) ? c : [0, 0, 0, 0]);
  const chip = GlassChip(stage, {
    content: [tick, label], heightDp: 40, group, z, label: item.text,
    // the pill's tint goes from the untouched one to the ticked one with the tick
    fill: () => { const c = pal(), a = rgbaOf(c.wash), b = rgbaOf(c.doneWash), k = clamp(t.value, 0, 1); return a.map((v, i) => v + (b[i] - v) * k); },
    onClick: () => {
      item.done = !item.done;
      t.animateTo(item.done ? 1 : 0, { damping: motion.damping(0.8), stiffness: motion.stiffness(380), threshold: 0.002 }); // Fluid.quick
      restyle(); stage.wake();
      onToggle?.(item);
    },
  });
  chip.el.classList.add('wg-pill');
  chip.el.style.paddingLeft = dp(8); chip.el.style.paddingRight = dp(12); // contentPadding(start = 8, end = 12)
  chip.el.setAttribute('role', 'checkbox');
  function restyle() {
    const c = pal(), ink = item.done ? c.doneInk : c.ink;
    label.style.color = cssOf(ink);
    ring.style.color = c.ring ? cssOf(c.ring) : (Array.isArray(ink) ? css(ink, 0.75) : ink);
    disc.style.setProperty('--ink-bg', cssOf(c.disc));
    chip.el.setAttribute('aria-checked', String(item.done));
    check.style.color = cssOf(c.check);
    stage.ink?.touch?.();
  }
  restyle();
  // the tick grows in, the ring fades out (Fluid.quick), the wash follows the same value
  let last = '';
  stage.addTicker((dt) => {
    const m = t.step(dt), v = clamp(t.value, 0, 1.2);
    const k = v.toFixed(3);
    if (k !== last) {
      last = k;
      disc.style.transform = `scale(${v.toFixed(4)})`;
      ring.style.opacity = (1 - clamp(v, 0, 1)).toFixed(4); // opacity: the ink layer reads it every frame, no restyle
    }
    return m;
  });
  return { el: chip.el, chip, restyle, get done() { return item.done; } };
}

// ---- NoteCard: the Note widget -------------------------------------------------------------------------

/** NoteCard: frosted white paper, the title big and bold in the note's blue (word-fit, 4 lines), the body, the date. */
export function NoteCard(stage, { title, body = '', date = '' } = {}) {
  const el = h('div', { class: 'wg wg-note', role: 'group', 'aria-label': title });
  paintLayer(stage, el, (x, w, hh, u, dark) => cardPaint(x, 0, 0, w, hh, u, tone(stage, 'Paper'), [0.1, 0], dark));
  const t = h('p', { class: 'wg-card-title' }, title);
  const b = body && title.length < 40 ? h('p', { class: 'wg-body' }, body) : null;
  const d = h('p', { class: 'wg-date' }, date);
  el.append(t, ...(b ? [b] : []), d);
  const style = () => {
    const tn = tone(stage, 'Paper');
    t.style.color = css(tn.accent);
    if (b) b.style.color = css(tn.ink, 0.62);
    d.style.color = css(tn.ink, 0.55);
    wordFit(t, title, 'Outfit', 800, 27, 29, el.clientWidth - 36 * stage.S, stage);
    t.style.letterSpacing = dp(-0.6);
  };
  style();
  requestAnimationFrame(style);
  stage.on((k) => { if (k === 'theme' || k === 'layout') style(); });
  return { el };
}

// ---- RecentCard: the Recent and Starred widgets ---------------------------------------------------------

/**
 * RecentCard: 226 dp tall; a blush card peeking out behind (turned 5 degrees, 8 dp right, 8 dp shorter at each end),
 * the card in its tone (sky; lavender for Starred) with its title and when, up to three first pages fanned (84 x 110,
 * turned -4 / 7 / -12, offset 0 / 26 / -22 dp, the newest in front), and the +N and kind chips (PhotoChip: 34 dp).
 * docs: how many documents; kind: the newest's kind ('PDFs'); starred: the star on the corner (the Starred widget).
 */
export function RecentCard(stage, { title = 'Recent', when = 'Today', toneName = 'Sky', docs = 3, kind = 'PDFs', kindIcon = 'description', starred = false, group = null, z = 10, onAll } = {}) {
  const el = h('div', { class: 'wg wg-recent', role: 'group', 'aria-label': title });
  const BLEED = 16;
  paintLayer(stage, el, (x, w, hh, u, dark) => {
    // the blush card behind, turned 5 degrees about its centre and moved 8 dp right
    const bl = tone(stage, 'Blush');
    x.save();
    x.translate(w / 2 + 8 * u, hh / 2); x.rotate((5 * Math.PI) / 180);
    roundRect(x, -w / 2, -hh / 2 + 8 * u, w, hh - 16 * u, 30 * u); x.clip();
    const g = x.createLinearGradient(0, -hh / 2 + 8 * u, 0, hh / 2 - 8 * u);
    g.addColorStop(0, css(bl.top)); g.addColorStop(1, css(bl.bottom));
    x.fillStyle = g; x.fillRect(-w, -hh, 2 * w, 2 * hh);
    x.restore();
    cardPaint(x, 0, 0, w, hh, u, tone(stage, toneName), [0.9, 0], dark);
    // the pages: a 140 x 132 dp box centred below 18 dp of padding, newest in front
    const cx = w / 2, cy = 18 * u + (hh - 18 * u) / 2;
    const n = Math.min(3, docs);
    for (let i = n - 1; i >= 0; i--) {
      x.save();
      x.translate(cx + [0, 26, -22][i] * u, cy + i * 4 * u); x.rotate(([-4, 7, -12][i] * Math.PI) / 180);
      paper(x, 84 * u, 110 * u, u, dark);
      x.restore();
    }
  }, BLEED);
  const head = h('div', { class: 'wg-recent-head' }, h('p', { class: 'wg-recent-title' }, title), h('p', { class: 'wg-recent-when' }, when));
  el.append(head);
  if (starred) {
    const star = mat('star', 17);
    star.style.color = Candy.Lemon;
    el.append(h('span', { class: 'tick-disc wg-star' }, star));
  }
  const chip = (text, glyph, label) => {
    const c = GlassChip(stage, {
      content: [...(glyph ? [mat(glyph, 15)] : []), h('span', { class: 'wg-chip-text' }, text)], heightDp: 34, group, z, label, paddingDp: 12, onClick: () => onAll?.(),
    });
    c.el.classList.add('wg-chip');
    c.layer.inkAdaptive = false; // white over the photo-like card, as rememberGlassInk(White) without Adaptive luminance
    return c;
  };
  const chips = h('div', { class: 'wg-chips' }, ...(docs > 1 ? [chip(`+${docs - 1}`, null, `${docs - 1} more`).el] : []), chip(kind, kindIcon, kind).el);
  el.append(chips);
  const style = () => {
    const tn = tone(stage, toneName);
    head.firstChild.style.color = css(tn.ink);
    head.lastChild.style.color = css(tn.ink, 0.6);
  };
  style();
  stage.on((k) => { if (k === 'theme') style(); });
  return { el };
}

/** The Starred widget: a RecentCard in lavender, titled Starred, with the star on its corner. */
export const StarredCard = (stage, o = {}) => RecentCard(stage, { title: 'Starred', toneName: 'Lavender', starred: true, ...o });

// ---- ThoughtCard, VoiceCard, CollectionCard: the rest of the desk --------------------------------------------

/** ThoughtCard: paper, "Thought of the day" big in the note's blue, the day's quote in italics, the date. */
export function ThoughtCard(stage, { title = 'Thought of the day', quote = 'Curiosity is a kind of courage.', date = '' } = {}) {
  const el = h('div', { class: 'wg wg-note wg-thought', role: 'group', 'aria-label': title });
  paintLayer(stage, el, (x, w, hh, u, dark) => cardPaint(x, 0, 0, w, hh, u, tone(stage, 'Paper'), [0.1, 0], dark));
  const t = h('p', { class: 'wg-card-title' }, title);
  const q = h('p', { class: 'wg-quote' }, `“${quote}”`);
  const d = h('p', { class: 'wg-date' }, date);
  el.append(t, q, d);
  const style = () => {
    const tn = tone(stage, 'Paper');
    t.style.color = css(tn.accent); q.style.color = css(tn.ink, 0.8); d.style.color = css(tn.ink, 0.55);
    wordFit(t, title, 'Outfit', 800, 27, 29, el.clientWidth - 36 * stage.S, stage);
    t.style.letterSpacing = dp(-0.6);
  };
  style();
  requestAnimationFrame(style);
  stage.on((k) => { if (k === 'theme' || k === 'layout') style(); });
  return { el };
}

/** voiceBars (Cards.kt): fifteen bars in a bell, with a voice's little unevenness. */
export const voiceBars = (count = 15) => {
  const texture = [0.94, 1, 0.9, 1, 0.96, 1, 0.92];
  return Array.from({ length: count }, (_, i) => (0.26 + 0.74 * Math.sqrt(Math.sin(Math.PI * ((i + 0.5) / count)))) * texture[i % texture.length]);
};
/** Mirrored rounded bars (Waveform), gaps a quarter of a bar, as an SVG in a w x h box; `glow` adds the blurred copy. */
export function waveSvg(bars, w, hh, glow = 0) {
  const gap = (w / bars.length) * 0.26, bw = Math.max(1.5, (w - gap * (bars.length - 1)) / bars.length);
  const rects = bars.map((v, i) => { const bh = Math.max(bw, hh * v); return `<rect x="${(i * (bw + gap)).toFixed(2)}" y="${((hh - bh) / 2).toFixed(2)}" width="${bw.toFixed(2)}" height="${bh.toFixed(2)}" rx="${(bw / 2).toFixed(2)}"/>`; }).join('');
  const f = glow ? `<defs><filter id="g" x="-30%" y="-40%" width="160%" height="180%"><feGaussianBlur stdDeviation="${glow}" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter></defs>` : '';
  return `<svg viewBox="0 0 ${w} ${hh}" width="100%" height="100%" overflow="visible" aria-hidden="true">${f}<g fill="currentColor"${glow ? ' filter="url(#g)"' : ''}>${rects}</g></svg>`;
}
/** The play mark: a rounded triangle, or two bars while playing. */
export const playSvg = (playing) => (playing
  ? '<svg viewBox="0 0 10 10" width="100%" height="100%"><rect x="1" y="0" width="3" height="10" rx="1.5" fill="currentColor"/><rect x="6" y="0" width="3" height="10" rx="1.5" fill="currentColor"/></svg>'
  : '<svg viewBox="0 0 10 10" width="100%" height="100%"><path d="M1.2 .5 L9.5 5 L1.2 9.5 Z" fill="currentColor" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/></svg>');

/**
 * VoiceCard: 92 dp of periwinkle (a vivid violet at night), the play mark, the title and duration, and fifteen bars in
 * a bell under half the card wide, with a soft glow. A tap plays (the bars breathe) and pauses.
 */
export function VoiceCard(stage, { title = 'Voice note', duration = '0:12', onPlay } = {}) {
  const el = h('button', { class: 'wg wg-voice', type: 'button', 'aria-label': `Play ${title}` });
  paintLayer(stage, el, (x, w, hh, u, dark) => {
    const r = 30 * u;
    x.save(); roundRect(x, 0, 0, w, hh, r); x.clip();
    const g = x.createLinearGradient(0, 0, w, hh * 0.6);
    g.addColorStop(0, dark ? '#6258E6' : '#A3AAF0'); g.addColorStop(1, dark ? '#8B74F2' : '#C2C5F7');
    x.fillStyle = g; x.fillRect(0, 0, w, hh);
    const cx = w * 0.5, cy = hh * 0.62, reach = Math.min(w, hh) * 0.9;
    const rg = x.createRadialGradient(cx, cy, 0, cx, cy, reach);
    rg.addColorStop(0, `rgba(255,255,255,${dark ? 0.08 : 0.22})`); rg.addColorStop(1, 'rgba(255,255,255,0)');
    x.fillStyle = rg; x.fillRect(0, 0, w, hh);
    x.restore();
    const b = x.createLinearGradient(0, 0, 0, hh);
    b.addColorStop(0, `rgba(255,255,255,${dark ? 0.18 : 0.55})`); b.addColorStop(1, 'rgba(255,255,255,0.06)');
    x.strokeStyle = b; x.lineWidth = u; roundRect(x, u / 2, u / 2, w - u, hh - u, r - u / 2); x.stroke();
  });
  const mark = h('span', { class: 'ico wg-play' }); mark.innerHTML = playSvg(false);
  const head = h('span', { class: 'wg-voice-head' }, mark, h('span', { class: 'wg-voice-title' }, title), h('span', { class: 'wg-voice-time' }, duration));
  const bars = voiceBars();
  const wave = h('span', { class: 'ico wg-wave' }); wave.innerHTML = waveSvg(bars, 120, 46, 4.5);
  el.append(head, wave);
  let playing = false, ph = 0;
  el.addEventListener('click', () => {
    playing = !playing;
    mark.innerHTML = playSvg(playing);
    el.setAttribute('aria-label', `${playing ? 'Pause' : 'Play'} ${title}`);
    if (!playing) wave.style.transform = '';
    onPlay?.(playing); stage.wake();
  });
  stage.addTicker((dt) => { if (!playing) return false; ph += dt; wave.style.transform = `scaleY(${(0.86 + 0.14 * Math.abs(Math.sin(ph * 5))).toFixed(3)})`; return true; });
  return { el, get playing() { return playing; } };
}

/** Papers (Cards.kt): two 46 x 56 sheets with five grey lines, turned -10 and 7 degrees, in an 84 x 64 box. */
function papers(x, u) {
  const one = (cx, cy, rot) => {
    x.save(); x.translate(cx, cy); x.rotate((rot * Math.PI) / 180);
    const w = 46 * u, hh = 56 * u;
    x.shadowColor = 'rgba(0,0,0,0.18)'; x.shadowBlur = 6 * u; x.shadowOffsetY = 2 * u;
    roundRect(x, -w / 2, -hh / 2, w, hh, 8 * u); x.fillStyle = '#fff'; x.fill();
    x.shadowColor = 'transparent';
    for (let k = 0; k < 5; k++) { const lw = (w - 16 * u) * (k === 4 ? 0.6 : 1); roundRect(x, -w / 2 + 8 * u, -hh / 2 + 9 * u + k * 6.5 * u, lw, 2.5 * u, 1.25 * u); x.fillStyle = 'rgba(23,20,31,0.16)'; x.fill(); }
    x.restore();
  };
  one(23 * u, 32 * u, -10);
  one(61 * u, 36 * u, 7);
}

/** CollectionCard: a collection's word ("Files", "Pdf") big in DM Serif, two papers fanned in the corner. 150 dp tall. */
export function CollectionCard(stage, { word = 'Files', toneName = 'Butter', count = null, heightDp = 150, onOpen } = {}) {
  const el = h('button', { class: 'wg wg-collection', type: 'button', 'aria-label': word });
  el.style.minHeight = dp(heightDp);
  paintLayer(stage, el, (x, w, hh, u, dark) => {
    cardPaint(x, 0, 0, w, hh, u, tone(stage, toneName), [0.2, 1], dark);
    x.save(); x.translate(w - 14 * u - 84 * u, 14 * u); papers(x, u); x.restore();
  });
  const wEl = h('span', { class: 'wg-serif' }, word);
  el.append(wEl);
  if (count) el.append(h('span', { class: 'wg-count' }, String(count)));
  const style = () => { const tn = tone(stage, toneName); wEl.style.color = css(tn.accent); el.querySelector('.wg-count')?.style.setProperty('color', css(tn.ink, 0.6)); };
  style();
  stage.on((k) => { if (k === 'theme') style(); });
  el.addEventListener('click', () => onOpen?.());
  return { el };
}
