// The Artefact app's home screen widgets, one to one with the desk cards they show (ui/home/Cards.kt, widget/*.kt):
// To-Do is the desk's ListCard, Note its NoteCard, Recent and Starred its RecentCard (sky, and lavender with a star).
// As in the app, a card's paint (its tone's gradient, the soft light in one corner, the lit rim; for Recent the blush
// card behind and the fanned first pages) is one layer, and the glass on it (the list's pills, the chips) bends it.
// Sizes are the app's dp, type its ClearType styles, colours its LightTones / DarkTones. Glyphs are stand-ins.
import { h, icon } from './dom.js';
import { GlassChip } from './controls.js';
import { Spring, motion } from '../src/spring.js';
import { Candy, clamp } from './theme.js';
import { MATERIAL } from './material.js';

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

// ---- ListCard: the To-Do widget ------------------------------------------------------------------------

/**
 * ListCard: sage paper, its title in dot type (centred, word-fit, three lines), then up to four CheckPills, 8 dp
 * apart, and "+N more". items: [{ text, done }]; a tap on a pill ticks it (onToggle(item, i)).
 */
export function ListCard(stage, { title = 'Untitled list', items = [], onToggle, maxItems = 4, group = null, z = 10 } = {}) {
  const el = h('div', { class: 'wg wg-list', role: 'group', 'aria-label': title });
  paintLayer(stage, el, (x, w, hh, u, dark) => cardPaint(x, 0, 0, w, hh, u, tone(stage, 'Sage'), [0.15, 0], dark));
  const t = h('p', { class: 'wg-dot' }, title);
  const pills = h('div', { class: 'wg-pills' });
  el.append(t, pills);
  const shown = items.filter((it) => it.text.trim()).slice(0, maxItems);
  const more = items.filter((it) => it.text.trim()).length - shown.length;
  const rows = shown.map((it, i) => CheckPill(stage, { item: it, toneName: 'Sage', group, z, onToggle: () => onToggle?.(it, i) }));
  pills.append(...rows.map((r) => r.el));
  if (more > 0) el.append(h('p', { class: 'wg-more' }, `+${more} more`));
  if (!shown.length) el.append(h('p', { class: 'wg-empty' }, 'Nothing on this list yet'));
  const style = () => {
    const tn = tone(stage, 'Sage');
    t.style.color = css(tn.ink, 0.92);
    for (const p of el.querySelectorAll('.wg-more, .wg-empty')) p.style.color = css(tn.ink, 0.6);
    // the title: Doto at 30/32 sp, shrunk only when its longest word would not fit (12 + 2 dp in from each side)
    wordFit(t, t.textContent, '"Doto Desk"', 800, 30, 32, el.clientWidth - 28 * stage.S, stage);
  };
  style();
  requestAnimationFrame(style);
  stage.on((k) => { if (k === 'theme' || k === 'layout') { style(); rows.forEach((r) => r.restyle()); } });
  return { el, pills: rows };
}

/**
 * CheckPill: a GlassChip 40 dp tall (the very glass of the circles and chips) with a 24 dp round tick and the item in
 * Body at 14.5 sp; ticked, a wash of the tone's ink at 0.58 (black 0.34 dark), white ink, and the tick fills white.
 */
export function CheckPill(stage, { item, toneName = 'Sage', onToggle, group = null, z = 10 }) {
  const t = new Spring(item.done ? 1 : 0, 0.002);
  const ring = h('span', { class: 'ico wg-ring' });
  ring.innerHTML = '<svg viewBox="0 0 24 24" width="100%" height="100%" fill="none" stroke="currentColor" stroke-width="1.6"><circle cx="12" cy="12" r="11.2"/></svg>';
  const check = icon('check', 14);
  const disc = h('span', { class: 'tick-disc wg-disc' }, check);
  const tick = h('span', { class: 'wg-tick' }, ring, disc);
  const label = h('span', { class: 'wg-pill-text' }, item.text);
  const wash = () => (stage.t.dark ? [0, 0, 0, 0.34] : [...tone(stage, toneName).ink.slice(0, 3), 0.58]);
  const chip = GlassChip(stage, {
    content: [tick, label], heightDp: 40, group, z, label: item.text,
    fill: () => { const w = wash(); return [w[0], w[1], w[2], w[3] * clamp(t.value, 0, 1)]; },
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
    const tn = tone(stage, toneName), ink = item.done ? [1, 1, 1, 1] : tn.ink;
    label.style.color = css(ink);
    ring.style.color = css(ink, 0.75);
    chip.el.setAttribute('aria-checked', String(item.done));
    check.style.color = css(stage.t.dark ? tn.bottom : tn.ink);
    stage.ink?.touch?.();
  }
  restyle();
  // the tick grows in, the ring fades out (Fluid.quick), the wash follows the same value
  let last = '';
  stage.addTicker((dt) => {
    const m = t.step(dt), v = clamp(t.value, 0, 1.2), tn = tone(stage, toneName), ink = item.done ? [1, 1, 1, 1] : tn.ink;
    const k = `${v.toFixed(3)}|${item.done}|${stage.t.dark}`;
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
