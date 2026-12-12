// Apple's iOS 26 tab bar and segmented control, rebuilt to measurements taken from Apple's own iOS 26 press images
// (Phone and Games apps, apple.com/newsroom, June and September 2025), at 1.7463 image px per point.
//
// Tab bar (light, Phone app): a floating glass capsule 272 x 61-62 pt; items in equal cells after 14.5 pt of padding at
// each end; the selected item sits in a flat pill 1.27 cells wide, inset 4 pt, clamped inside the bar's ends, black at
// 0.11 over the glass (white at 0.10 in dark mode); icons ~21 pt centred 24.6 pt from the top, labels 10 pt centred 46 pt
// from the top; unselected ink #383838 (white in dark mode), selected ink the tint (measured rgb 2, 97, 189). Over white
// the glass reads 237: light glass darkens what it covers a little, under a bright rim and a soft shadow. Search is a
// separate 62 pt glass circle 12 pt to the right.
// When touched, the pill turns into a clear lens that swells past the bar and follows the finger; let go, it settles on
// the nearest item and turns back into the flat pill. Apple's segmented control works the same way with a white thumb.
import { h, icon } from '../core/dom.js';
import { DampedDrag } from '../core/drag.js';
import { controlSpec } from './buttons.js';
import { PressController } from '../core/press.js';
import { clamp, mix, glassTint } from '../core/theme.js';
import { motion, springs, Spring } from '../core/spring.js';

/**
 * The held lens, at the glass profile: blur, the band it bends and how far (dp), depth and prism (shares of the
 * profile's), a tint over it, its rim light and bevel. Any of these can be passed as `lens`.
 */
export const LENS = { blurDp: 1, refHDp: 10, refADp: 14, depth: 0.5, prism: 1, tint: [1, 1, 1, 0.05], rim: 1.3, bevel: 0.15 };
/** The resting pill: a grey a little darker than the glass, as Apple's (its 0.11 was measured over its frosted bar;
 * over this clear glass the same contrast takes 0.22). `pill` may be an rgba array, or { light, dark }. */
export const PILL = { light: [0, 0, 0, 0.22], dark: [1, 1, 1, 0.18] };
const pillTone = (pill) => (st, a) => { const p = Array.isArray(pill) ? pill : (st.t.dark ? pill.dark : pill.light); return [p[0], p[1], p[2], p[3] * a]; };

const SYSTEM_FONT = '-apple-system, BlinkMacSystemFont, "SF Pro Text", "Segoe UI", Inter, system-ui, sans-serif';
const TINT = { light: 'rgb(2, 97, 189)', dark: '#0A84FF' };

/**
 * The machinery both share: cells in a row, a pill or thumb that becomes a lens under the finger, a second copy of the
 * row drawn over the lens (the selected look) and the first copy left out where the lens is.
 */
function lensRow(stage, o) {
  const { items, selected = 0, onSelect, heightDp, z = 10, group = null, label, kind, pressedScale, padDp, insetDp, pillScale } = o;
  const n = items.length;
  const cell = (it, sel) => h('div', { class: `${kind}-cell`, ...(sel ? {} : { role: 'tab', 'aria-selected': 'false', 'aria-label': it.label || it.icon, tabindex: '-1' }) },
    it.icon ? icon(it.icon, o.iconDp ?? 24) : null, it.label && o.labels !== false ? h('span', { class: `${kind}-label` }, it.label) : null);
  const base = h('div', { class: `${kind}-row` }, ...items.map((it) => cell(it, false)));
  const top = h('div', { class: `${kind}-row ${kind}-sel`, 'aria-hidden': 'true' }, ...items.map((it) => cell(it, true)));
  const el = h('div', { class: `${kind}${o.labels === false ? ' no-labels' : ''}`, role: 'tablist', 'aria-label': label, style: { height: `calc(${heightDp} * var(--dp))` } }, base, top);
  const cells = [...base.children];
  let current = -1;

  const geom = () => {
    const b = stage.rect(el), u = stage.u;
    const pad = padDp * u, inset = insetDp * u;
    const cw = (b.w - 2 * pad) / n;
    const pw = Math.min(cw * pillScale, b.w - 2 * inset), ph = b.h - 2 * inset;
    return { b, u, pad, inset, cw, pw, ph };
  };
  // the pill's centre for a (fractional) item index, kept inside the bar's ends
  const pillX = (g, v) => clamp(g.b.x + g.pad + (v + 0.5) * g.cw, g.b.x + g.inset + g.pw / 2, g.b.x + g.b.w - g.inset - g.pw / 2);

  const drag = new DampedDrag(stage, el, {
    value: selected, range: [0, n - 1], pressedScale, smooth: o.smooth !== false,
    onDrag: (dx) => { const g = geom(); drag.updateValue(clamp(drag.target + dx / g.cw, 0, n - 1)); },
    onDragStop: (moved, e) => {
      const g = geom();
      const i = moved ? clamp(Math.round(drag.target), 0, n - 1) : clamp(Math.floor((e.clientX * stage.dpr - g.b.x - g.pad) / g.cw), 0, n - 1);
      choose(i, true);
    },
  });
  function choose(i, fire) {
    // the slide: smooth by default (critically damped, no bounce); smooth: false brings back the jelly
    drag.animateToValue(i, { damping: o.smooth === false ? motion.damping(0.82) : 1, stiffness: motion.stiffness(240), threshold: 0.001 });
    if (i === current) return;
    current = i;
    cells.forEach((c, k) => { c.setAttribute('aria-selected', String(k === i)); c.tabIndex = k === i ? 0 : -1; });
    if (fire) onSelect?.(i);
  }
  choose(selected, false);
  el.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowRight') { e.preventDefault(); choose(clamp(current + 1, 0, n - 1), true); }
    if (e.key === 'ArrowLeft') { e.preventDefault(); choose(clamp(current - 1, 0, n - 1), true); }
  });

  const alpha = () => (group ? group.opacity : 1);
  const visible = () => el.isConnected && el.getClientRects().length > 0 && alpha() > 0.002;
  const lensBox = (g) => ({ x: pillX(g, drag.value) - g.pw / 2, y: g.b.y + g.inset, w: g.pw, h: g.ph });

  const back = { z, visible, draw: (r) => { const g = geom(); g.p = drag.pressProgress; o.drawBack(r, g, alpha()); } };
  const front = {
    z: z + 1, visible,
    draw(r) {
      const g = geom(), p = drag.pressProgress, box = lensBox(g), xf = [drag.scaleX, drag.scaleY, 0, 0];
      const a = alpha() * (o.pillAlpha ? o.pillAlpha() : 1);
      if (a < 0.002) return;
      if (p < 0.01) { o.drawRest(r, box, g, a); return; }
      // held: a lens of the chosen glass profile (Settings ▸ Liquid glass): Crystal's depth and prism, Frosted's blur,
      // Lite's flat pane, each growing in with the press; the resting fill fades out of it
      const s = stage.style, L = { ...LENS, ...(o.lens ?? {}) };
      const spec = controlSpec(stage, { box, radius: box.h / 2, xform: xf, blurDp: L.blurDp * p, refHDp: L.refHDp * p, refADp: L.refADp * p, candyBase: false, alpha: a });
      spec.depth = L.depth * s.depth * p;
      spec.disp = L.prism * s.chroma * p;
      spec.ctl = [s.bright + 0.04 * p, 1, mix(1, s.sat * (1.2 / 1.5), p)];
      spec.wash = glassTint([...L.tint.slice(0, 3), L.tint[3] * p], s);
      spec.fill = o.restFill(stage, 1 - p);
      spec.rim = p * L.rim * s.highlight;
      spec.rimW = Math.max(1, 0.75 * g.u);
      spec.bevel = L.bevel * p;
      r.glass(spec);
    },
  };
  const offB = stage.addLayer(back), offF = stage.addLayer(front);
  base.__inkOwner = back; base.__inkClip = null;
  top.__inkOwner = front; top.__inkClip = null;
  const last = {};
  const offT = stage.addTicker(() => {
    const g = geom(), box = lensBox(g), d = stage.dpr;
    const sx = drag.scaleX, sy = drag.scaleY;
    const w = box.w * sx, hh = box.h * sy, cx = box.x + box.w / 2, cy = box.y + box.h / 2;
    const lens = { x: cx - w / 2, y: cy - hh / 2, w, h: hh, r: hh / 2 };
    // at rest the chosen item is drawn in the tint inside the pill and the others around it; held, the lens bends the
    // icons and labels under it with everything else, so the row is drawn whole beneath it and the tinted copy fades
    const p = drag.pressProgress;
    top.__inkClip = lens;
    base.__inkClip = p > 0.02 ? null : { ...lens, invert: true };
    const op = ((1 - clamp(p * 1.6, 0, 1)) * (o.pillAlpha ? o.pillAlpha() : 1)).toFixed(3);
    if (op !== last.op) { last.op = op; top.style.opacity = op; } // the ink layer reads opacity every frame
    const clip = `inset(${((lens.y - g.b.y) / d).toFixed(1)}px ${((g.b.x + g.b.w - lens.x - w) / d).toFixed(1)}px ${((g.b.y + g.b.h - lens.y - hh) / d).toFixed(1)}px ${((lens.x - g.b.x) / d).toFixed(1)}px round ${(hh / d / 2).toFixed(1)}px)`;
    if (clip !== last.clip) { last.clip = clip; top.style.clipPath = clip; }
    return false;
  });
  return { el, base, top, back, front, drag, select: (i) => choose(i, false), get selected() { return current; }, destroy() { offB(); offF(); offT(); el.remove(); } };
}

/**
 * The bar's glass, and the search button's, and the segmented control's track: exactly the library's glass circles and
 * chips (GlassControl): the same recipe, at the chosen glass profile, with the same press light and adaptive ink.
 */
function barGlass(stage, r, box, alpha, xform, glow = 0, glowPos = [0, 0]) {
  if (box.w < 2 || box.h < 2) return; // not laid out yet
  r.glass(controlSpec(stage, { box, radius: Math.min(box.w, box.h) / 2, xform, blurDp: 2, candyBase: false, glow, glowPos, alpha }));
}

/**
 * GlassTabBar: iOS 26's floating tab bar. tabs: [{ label, icon }]; tint: the selected item's colour (default Apple's
 * measured blue); labels: true shows each tab's name under its icon (by default icons only, the name kept for screen
 * readers); pill: the resting pill's colour (PILL); lens: the held lens's glass (LENS); smooth: false for a bouncy
 * lens; search: { label, placeholder, onOpen, onClose, onInput, onSubmit } adds the round search button to
 * its right, which opens iOS 26's search: the bar folds into a circle holding the chosen tab's icon and the button
 * stretches into a field across the room it leaves. A tap on that circle, Esc, or clear on an empty field folds back.
 */
export function GlassTabBar(stage, { tabs, selected = 0, onSelect, tint, search = null, labels = false, pill = PILL, lens = null, smooth = true, heightDp = 62, z = 10, group = null, label = 'Tabs' }) {
  const tone = pillTone(pill);
  // 0: tabs, 1: searching. The bar folds on a smooth spring (it never stalls at the circle), the field opens on the
  // drip menu's bouncy one: it always fills the room the bar leaves and stretches past it by its bounce
  const e = new Spring(0, 0.001), f = new Spring(0, 0.001);
  const shown = () => clamp(1 - e.value * 1.6, 0, 1); // the tabs fade out early as the bar folds
  const row = lensRow(stage, {
    items: tabs, selected, onSelect, heightDp, z, group, label, kind: 'tabbar', labels, lens, smooth, // icons only unless labels: true
    pressedScale: 1.3, padDp: 14.5, insetDp: 4, pillScale: 1.27, iconDp: 24,
    // held, the whole bar swells a touch (8 pt across) under the lens
    drawBack: (r, g, alpha) => { const s = 1 + (8 * g.u * g.p) / g.b.w; barGlass(stage, r, g.b, alpha, [s, s, 0, 0]); },
    drawRest: (r, box, g, alpha) => r.flat({ box, radius: box.h / 2, color: tone(stage, 1), alpha }),
    restFill: tone,
    pillAlpha: shown,
  });
  const ink = () => (stage.t.dark ? TINT.dark : TINT.light);
  const setTint = () => { row.top.style.setProperty('--tint', tint ?? ink()); row.el.style.setProperty('--tint', tint ?? ink()); };
  setTint();
  stage.on((k) => { if (k === 'theme') { setTint(); stage.ink?.touch(); } });
  if (!search) return row;

  // ---- search ----
  const so = search === true ? {} : search;
  const wrap = h('div', { class: 'tabbar-wrap' }, row.el);
  // the folded bar shows the chosen tab's icon, in the tint
  const mini = h('div', { class: 'tabbar-mini', 'aria-hidden': 'true' });
  const setMini = () => { mini.replaceChildren(icon(tabs[row.selected]?.icon ?? 'search', 24)); stage.ink?.touch?.(); };
  setMini();
  mini.__inkOwner = row.back; mini.__inkClip = null;
  row.el.append(mini);
  const input = h('input', { class: 'tabbar-search-input', type: 'search', placeholder: so.placeholder ?? 'Search', 'aria-label': so.label ?? 'Search', tabindex: '-1', enterkeyhint: 'search' });
  const btn = h('button', { class: 'tabbar-search-btn', type: 'button', 'aria-label': so.label ?? 'Search', 'aria-expanded': 'false' }, icon(so.icon ?? 'search', 24));
  const clear = h('button', { class: 'tabbar-search-clear', type: 'button', 'aria-label': 'Clear search', tabindex: '-1' }, icon('x', 18));
  const sEl = h('div', { class: 'tabbar-search', role: 'search' }, btn, input, clear);
  wrap.append(sEl);
  let opened = false;
  const press = new PressController(stage, btn, { getSizeDp: () => [heightDp, heightDp], onClick: () => (opened ? input.focus() : open()) });
  const alpha = () => (group ? group.opacity : 1);
  const sLayer = {
    z,
    visible: () => sEl.isConnected && sEl.getClientRects().length > 0 && alpha() > 0.002,
    draw(r) {
      const b = stage.rect(sEl);
      if (b.w > 2) barGlass(stage, r, b, alpha(), opened || e.value > 0.02 ? [1, 1, 0, 0] : press.transform(), press.glowValue, press.glowPos);
    },
  };
  const offS = stage.addLayer(sLayer);
  sEl.__inkOwner = sLayer;
  sEl.__inkClip = null;

  // both widths follow one spring: the bar from its full width to a circle, the button from a circle to the rest
  const last = {};
  let M = null; // the dock's width, the bar's height and the gap: measured when the layout changes, not every frame
  const measure = () => { M = { W: wrap.clientWidth, H: row.el.offsetHeight, gap: parseFloat(getComputedStyle(wrap).columnGap) || 0 }; last.key = ''; };
  new ResizeObserver(() => { measure(); layout(); }).observe(wrap);
  const layout = () => {
    if (!M || !M.W || !M.H) measure();
    const { W, H, gap } = M;
    if (!W || !H) return;
    const k = clamp(e.value, 0, 1);
    const barW = mix(W - H - gap, H, k);
    const stretch = clamp(f.value - e.value, -0.25, 0.5) * H * 0.6; // the bounce: ahead of the bar, or lagging it
    const fieldW = Math.max(H, W - gap - barW + stretch);
    const key = `${barW.toFixed(1)}|${fieldW.toFixed(1)}|${shown().toFixed(3)}`;
    if (key === last.key) return;
    last.key = key;
    row.el.style.width = `${barW}px`;
    sEl.style.width = `${fieldW}px`;
    sEl.style.height = `${H}px`; // a circle: as tall as the bar, as wide as tall
    const sh = shown().toFixed(3), ex = clamp(e.value * 1.4 - 0.4, 0, 1).toFixed(3);
    row.base.style.opacity = sh; // the tinted copy's opacity is the row's (it multiplies this in)
    mini.style.opacity = clamp(e.value * 1.6 - 0.6, 0, 1).toFixed(3);
    sEl.style.setProperty('--e', ex);
    const d = stage.dpr, b = stage.rect(sEl);
    sEl.__inkClip = { x: b.x, y: b.y, w: b.w, h: b.h, r: b.h / 2 };
    // the glyph follows the button's press while it is a circle
    const [sx, sy, tx, ty] = opened || e.value > 0.02 ? [1, 1, 0, 0] : press.transform();
    btn.firstChild.style.transform = `translate(${(tx / d).toFixed(2)}px, ${(ty / d).toFixed(2)}px) scale(${sx.toFixed(4)}, ${sy.toFixed(4)})`;
    stage.wake();
  };
  const offT = stage.addTicker((dt) => { const m = e.step(dt) | f.step(dt); layout(); return !!m; });
  stage.on((k) => { if (k === 'layout') { measure(); layout(); } });

  function open() {
    if (opened) return;
    opened = true;
    wrap.classList.add('searching');
    btn.setAttribute('aria-expanded', 'true');
    input.tabIndex = 0; clear.tabIndex = 0;
    setMini();
    e.animateTo(1, { damping: 1, stiffness: motion.stiffness(260), threshold: 0.001 });
    f.animateTo(1, springs.morphOpen());
    stage.wake();
    setTimeout(() => input.focus({ preventScroll: true }), 60);
    so.onOpen?.();
  }
  function fold() {
    if (!opened) return;
    opened = false;
    wrap.classList.remove('searching');
    btn.setAttribute('aria-expanded', 'false');
    input.tabIndex = -1; clear.tabIndex = -1;
    input.value = '';
    so.onInput?.('');
    input.blur();
    e.animateTo(0, { damping: 1, stiffness: motion.stiffness(260), threshold: 0.001 });
    f.animateTo(0, springs.morphClose());
    stage.wake();
    so.onClose?.();
  }
  // while searching, the folded bar is a button back to the tabs (it takes the press before the tabs' drag does)
  wrap.addEventListener('pointerdown', (ev) => { if (opened && row.el.contains(ev.target)) { ev.stopPropagation(); ev.preventDefault(); fold(); } }, true);
  clear.addEventListener('click', () => { if (input.value) { input.value = ''; so.onInput?.(''); input.focus(); } else fold(); });
  input.addEventListener('input', () => so.onInput?.(input.value));
  input.addEventListener('keydown', (ev) => {
    if (ev.key === 'Escape') { ev.preventDefault(); fold(); }
    if (ev.key === 'Enter') so.onSubmit?.(input.value);
  });
  requestAnimationFrame(() => { last.key = ''; layout(); });
  return {
    ...row, el: wrap, bar: row.el, search: { el: sEl, open, close: fold, get isOpen() { return opened; }, get value() { return input.value; } },
    select: (i) => { row.select(i); setMini(); },
    destroy() { row.destroy(); offS(); offT(); wrap.remove(); },
  };
}

/** GlassSegmentedControl: iOS 26's segmented control: a capsule track, a white thumb that turns into a lens when held. */
export function GlassSegmentedControl(stage, { options, selected = 0, onSelect, tint, pill = PILL, lens = null, smooth = true, heightDp = 38, z = 10, group = null, label = 'Choose' }) {
  const items = options.map((t) => (typeof t === 'string' ? { label: t } : t));
  const tone = pillTone(pill); // the tab bar's pill
  // the tab bar's own glass and grey pill, so the two read as one family
  const row = lensRow(stage, {
    items, selected, onSelect, heightDp, z, group, label, kind: 'segctl', lens, smooth,
    pressedScale: 1.32, padDp: 3, insetDp: 3, pillScale: 1, iconDp: 18,
    drawBack: (r, g, alpha) => { const s = 1 + (6 * g.u * g.p) / g.b.w; barGlass(stage, r, g.b, alpha, [s, s, 0, 0]); },
    drawRest: (r, box, g, alpha) => r.flat({ box, radius: box.h / 2, color: tone(stage, 1), alpha }),
    restFill: tone,
  });
  const setTint = () => row.top.style.setProperty('--tint', tint ?? (stage.t.dark ? TINT.dark : TINT.light));
  setTint();
  stage.on((k) => { if (k === 'theme') { setTint(); stage.ink?.touch(); } });
  row.el.style.fontFamily = SYSTEM_FONT;
  return row;
}

export { SYSTEM_FONT };
