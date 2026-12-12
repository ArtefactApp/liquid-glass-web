// GlassTabs (ui/glass/Tabs.kt): a glass capsule of choices with a jelly blob over the chosen one.
// Drag the blob or tap a choice; the blob swells under the finger and the chosen label is drawn in the
// chosen tab's candy on a near-white pill. The dock and the segmented controls are both this.
//
// lens: 'glass' (default) makes the chosen tab a clear, refracting lens, as Apple's tab bar does: nothing is painted in
// it. 'color' keeps the app's near-white pill washed with the tab's candy.
// tint: a CSS colour (default Sky blue) is the one colour of the label and icon under the lens; false keeps the ordinary
// ink; true tints each tab in its own accent (it changes colour as the lens slides).
import { h, icon } from '../core/dom.js';
import { DampedDrag } from '../core/drag.js';
import { controlSpec } from './buttons.js';
import { Candy, rgba, glassDim, clamp, mix } from '../core/theme.js';
import { motion } from '../core/spring.js';

const SELECTED_PILL = [1, 1, 1, 0.92];

/** white at 0.92, then the tab's candy at 0.10 (dark) or 0.24 (light) over it, as one straight-alpha colour */
function pillColor(accent, dark) {
  const a2 = dark ? 0.1 : 0.24, a1 = SELECTED_PILL[3];
  const a = a2 + a1 * (1 - a2);
  const c = [0, 1, 2].map((i) => (accent[i] * a2 + 1 * a1 * (1 - a2)) / a);
  return [c[0], c[1], c[2], a];
}

export function GlassTabs(stage, { tabs, selected = 0, onSelect, heightDp = 64, group = null, z = 10, label = 'Tabs', lens = 'glass', tint = '#0A84FF', pressedScale = 78 / 56, slide = { damping: 0.8, stiffness: 260 } }) {
  // slide: the spring the lens travels on when a tab is chosen (the app's is stiffer, 1000: this one glides)
  const count = tabs.length;
  // a second, clipped copy of the labels is only needed where the first is covered by the pill (color) or recoloured (tint)
  const cells = (tinted) => tabs.map((t, i) => h('div', { class: 'tab-cell', ...(tinted ? {} : { role: 'tab', 'aria-selected': String(i === selected), 'aria-label': t.label || t.icon, tabindex: i === selected ? '0' : '-1' }) },
    t.icon ? icon(t.icon, t.label ? 22 : 24) : null, t.label ? h('span', { class: 'tab-label' }, t.label) : null));
  const baseRow = h('div', { class: 'tabs-row' }, ...cells(false));
  const tintRow = h('div', { class: 'tabs-row tint', 'aria-hidden': 'true' }, ...cells(true));
  const el = h('div', { class: `tabs tabs-${lens}`, role: 'tablist', 'aria-label': label, style: { height: `calc(${heightDp} * var(--dp))` } }, baseRow, tintRow);
  const baseCells = [...baseRow.children];
  let current = selected;

  const geom = () => {
    const b = stage.rect(el), u = stage.u;
    const pad = 4 * u;
    const tabW = (b.w - 2 * pad) / count;
    return { b, u, pad, tabW, innerH: b.h - 2 * pad };
  };

  const drag = new DampedDrag(stage, el, {
    value: selected, range: [0, count - 1], pressedScale,
    onDrag: (dx) => { const g = geom(); drag.updateValue(clamp(drag.target + dx / g.tabW, 0, count - 1)); },
    onDragStop: (didDrag, e) => {
      let i;
      if (didDrag) i = clamp(Math.round(drag.target), 0, count - 1);
      else {
        const g = geom();
        const x = (e.clientX * stage.dpr) - g.b.x - g.pad;
        i = clamp(Math.floor(x / g.tabW), 0, count - 1);
      }
      choose(i, true);
    },
  });

  function choose(i, fire) {
    drag.animateToValue(i, { damping: motion.damping(slide.damping), stiffness: motion.stiffness(slide.stiffness), threshold: 0.001 });
    if (i !== current) {
      current = i;
      baseCells.forEach((c, k) => { c.setAttribute('aria-selected', String(k === i)); c.tabIndex = k === i ? 0 : -1; });
      if (fire) onSelect?.(i);
    }
  }
  el.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowRight') { e.preventDefault(); choose(clamp(current + 1, 0, count - 1), true); }
    if (e.key === 'ArrowLeft') { e.preventDefault(); choose(clamp(current - 1, 0, count - 1), true); }
  });

  const alpha = () => (group ? group.opacity : 1);
  const visible = () => el.isConnected && el.getClientRects().length > 0 && alpha() > 0.002;
  const accentAt = (v) => {
    const i = clamp(Math.floor(v), 0, count - 1), j = clamp(i + 1, 0, count - 1), f = v - i;
    const ac = (t) => Candy[t.accent ?? 'Sky'] ?? t.accent; // a tab without an accent takes Sky
    const a = rgba(ac(tabs[i])), b = rgba(ac(tabs[j]));
    return [mix(a[0], b[0], f), mix(a[1], b[1], f), mix(a[2], b[2], f), 1];
  };

  const layer1 = {
    z, visible,
    draw(r) {
      const { b, u } = geom();
      const p = drag.pressProgress;
      const s = 1 + (16 * u * p) / b.w;
      r.glass(controlSpec(stage, {
        box: b, radius: b.h / 2, xform: [s, s, 0, 0], blurDp: 4, refHDp: 24, refADp: 24,
        wash: stage.t.glass, dim: glassDim(stage.t, stage.style, false), alpha: alpha(),
      }));
    },
  };
  const off1 = stage.addLayer(layer1);
  baseRow.__inkOwner = layer1;
  baseRow.__inkClip = null; // glass lens: the labels under it are left out, the tinted copy shows there instead
  const layer2 = {
    z: z + 1, visible,
    draw(r) {
      const { b, u, pad, tabW, innerH } = geom();
      const s = stage.style, p = drag.pressProgress;
      const accent = accentAt(drag.value);
      const box = { x: b.x + pad + drag.value * tabW, y: b.y + pad, w: tabW, h: innerH };
      if (lens === 'color') {
        r.glass({
          box, radius: innerH / 2, xform: [drag.scaleX, drag.scaleY, 0, 0],
          blur: 0, refH: 24 * u * p * s.refH, refA: 24 * u * p * s.refA, depth: 0, disp: 0, ctl: [0, 1, 1.5],
          fill: pillColor(accent, stage.t.dark),
          rim: p * s.highlight, rimMode: 0, rimW: Math.max(1, Math.ceil(0.5 * u)),
          alpha: alpha(),
        });
      } else {
        // a clear lens in the bar's own glass: at rest it only lifts and bends a little, held it swells and bends fully
        const k = mix(0.45, 1, p);
        const spec = controlSpec(stage, {
          box, radius: innerH / 2, xform: [drag.scaleX, drag.scaleY, 0, 0],
          blurDp: 0, refHDp: 14 * k, refADp: 24 * k, candyBase: false,
          wash: [1, 1, 1, stage.t.dark ? 0.1 : 0.24],
          alpha: alpha(),
        });
        spec.ctl = [stage.t.dark ? 0.02 : 0.05, 1, 1]; // a lens lifts and bends what is under it, it does not saturate it
        r.glass(spec);
      }
    },
  };
  const off2 = stage.addLayer(layer2);
  tintRow.__inkOwner = layer2;
  if (tint === true) tintRow.__inkLive = true; // its accent changes every frame while the lens slides
  // fixed colours are set once and never touched again; the label above a clear lens is the page's ink, above the pill dark ink
  if (tint !== true) tintRow.style.setProperty('--accent', typeof tint === 'string' ? tint : lens === 'glass' ? 'var(--ink)' : '#172033');
  tintRow.__inkClip = null;
  // the tinted labels live under the blob: clip them to it each frame
  const last = {};
  const off3 = stage.addTicker(() => {
    const { b, u, pad, tabW, innerH } = geom();
    const d = stage.dpr;
    const sx = drag.scaleX, sy = drag.scaleY;
    const w = tabW * sx, hh = innerH * sy;
    const cx = b.x + pad + drag.value * tabW + tabW / 2, cy = b.y + pad + innerH / 2;
    const l = (cx - w / 2 - b.x) / d, t = (cy - hh / 2 - b.y) / d;
    const rgt = (b.x + b.w - (cx + w / 2)) / d, bot = (b.y + b.h - (cy + hh / 2)) / d;
    const lensRect = { x: cx - w / 2, y: cy - hh / 2, w, h: hh, r: hh / 2 };
    tintRow.__inkClip = lensRect;
    baseRow.__inkClip = lens === 'glass' ? { ...lensRect, invert: true } : null; // under the lens only the copy above it shows
    // every write below makes the browser restyle (and the clip repaint) this part of the page: only when it changed
    const clip = `inset(${t.toFixed(1)}px ${rgt.toFixed(1)}px ${bot.toFixed(1)}px ${l.toFixed(1)}px round ${(hh / d / 2).toFixed(1)}px)`;
    if (clip !== last.clip) { last.clip = clip; tintRow.style.clipPath = clip; }
    if (tint === true) {
      const a = accentAt(drag.value);
      const ac = `rgb(${Math.round(a[0] * 255)},${Math.round(a[1] * 255)},${Math.round(a[2] * 255)})`;
      if (ac !== last.ac) { last.ac = ac; tintRow.style.setProperty('--accent', ac); }
    }
    const cs = mix(1, 1.18, drag.pressProgress).toFixed(3);
    if (cs !== last.cs) { last.cs = cs; el.style.setProperty('--cs', cs); }
    return false;
  });
  return { el, select: (i) => choose(i, false), get selected() { return current; }, destroy() { off1(); off2(); off3(); el.remove(); } };
}

/** GlassSegmented: Apple's iOS 26 segmented control (components/tabbar.js). */
export { GlassSegmentedControl as GlassSegmented } from './tabbar.js';
