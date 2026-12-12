// Glass surfaces: GlassCard, panels (wash), GlassBar and the frosted cards (dialog, sheet, toast),
// plus the flat pressables that sit on them (rows, bar glyph buttons).  ui/glass/Surfaces.kt, Buttons.kt, Overlays.kt.
//
// A surface is a <div> in the layout and one glass layer on the stage. Its children refract IT, not the wall,
// because the stage draws layers back to front and every glass element grabs what is already drawn.
import { h, icon } from '../core/dom.js';
import { PressController } from '../core/press.js';
import { controlSpec } from './buttons.js';
import { Spring, springs, motion } from '../core/spring.js';
import { glassDim, rgba, Candy, css } from '../core/theme.js';

/** The recipes. radius in dp; wash picks a theme colour; blur / lens in dp (glass() defaults: 8, 16, 24). */
// Every surface wears one glass: the tab bar's, which is the circles' and chips' (controlSpec's own numbers at the
// chosen glass profile: 2 dp of blur, a 12 dp lens band bending 24 dp, no veil). Only the corner differs. Words on them
// are legible from what is behind (the scrim under an overlay, adaptive ink), never from a fixed frost.
const GLASS = { blurDp: 2, refHDp: 12, refADp: 24, wash: null };
const KINDS = {
  card: { radiusDp: 28, ...GLASS },
  panel: { radiusDp: 28, ...GLASS }, // the container of rows: the very same glass as a card
  frost: { radiusDp: 34, ...GLASS }, // a dialog
  sheet: { radiusDp: 32, ...GLASS },
  toast: { radiusDp: 999, ...GLASS },
  bar: { radiusDp: 999, ...GLASS, press: true },
};

export class GlassSurface {
  /**
   * o: { kind, children, className, z, group, radiusDp?, appear?: () => { scale, alpha, ty } , tag }
   */
  constructor(stage, o) {
    this.stage = stage;
    this.o = o;
    this.k = { ...KINDS[o.kind ?? 'card'], ...(o.overrides ?? {}) };
    this.group = o.group ?? null;
    this.body = h('div', { class: 'gs-body' }, ...(o.children ?? []));
    this.el = h(o.tag ?? 'div', { class: `gs gs-${o.kind ?? 'card'} ${o.className ?? ''}` }, this.body);
    if (o.role) this.el.setAttribute('role', o.role);
    if (this.k.press) {
      this.press = new PressController(stage, this.el, { getSizeDp: () => [this.el.offsetWidth / stage.S, this.el.offsetHeight / stage.S] });
      this.press.o.onClick = undefined;
    }
    this.layer = { z: o.z ?? 5, visible: () => this.visible(), draw: (r) => this.draw(r), inkAlpha: () => (o.appear ? o.appear().alpha : 1),
      // clear glass everywhere, so the words on every surface pick their ink from what is behind, like the chips'
      inkAdaptive: true };
    this.removeLayer = stage.addLayer(this.layer);
    this.el.__inkOwner = this.layer; // the text and icons inside are drawn right after its glass
    this.removeTicker = stage.addTicker(() => { this.syncDom(); return false; });
  }

  alpha() { return (this.group ? this.group.opacity : 1) * (this.o.appear ? this.o.appear().alpha : 1); }
  visible() { return this.el.isConnected && this.el.getClientRects().length > 0 && this.alpha() > 0.002; }

  xform() {
    const a = this.o.appear?.();
    const u = this.stage.u;
    let x = this.press ? this.press.transform() : [1, 1, 0, 0];
    if (a) x = [x[0] * a.scale, x[1] * a.scale, x[2], x[3] + (a.ty ?? 0) * u];
    return x;
  }

  syncDom() {
    const [sx, sy, tx, ty] = this.xform();
    const d = this.stage.dpr;
    const t = `translate(${tx / d}px, ${ty / d}px) scale(${sx}, ${sy})`;
    if (t !== this._t) { this._t = t; this.body.style.transform = t; }
  }

  draw(r) {
    const st = this.stage, u = st.u, t = st.t, s = st.style, k = this.k;
    const box = st.rect(this.el);
    if (box.w < 2 || box.h < 2) return;
    const radius = Math.min((this.o.radiusDp ?? k.radiusDp) * u, Math.min(box.w, box.h) / 2);
    const xf = this.xform();
    const alpha = this.alpha();
    const spec = controlSpec(st, {
      box, radius, xform: xf, blurDp: k.blurDp, refHDp: k.refHDp, refADp: k.refADp,
      wash: k.wash ? k.wash(t) : null,
      dim: k.dim ? glassDim(t, s, k.dim === 'heavy') : null,
      glow: this.press ? this.press.glowValue : 0,
      glowPos: this.press ? this.press.glowPos : [0, 0],
      alpha,
    });
    if (k.spec) Object.assign(spec, typeof k.spec === 'function' ? k.spec(st, spec) : k.spec); // a recipe may set any of the glass's own numbers
    r.glass(spec);
  }

  destroy() { this.removeLayer(); this.removeTicker(); this.el.remove(); }
}

export const GlassCard = (stage, o) => new GlassSurface(stage, { kind: 'card', ...o });
export const GlassPanel = (stage, o) => new GlassSurface(stage, { kind: 'panel', ...o });
export const GlassBar = (stage, o) => new GlassSurface(stage, { kind: 'bar', ...o });

/** A flat press (Surfaces.kt pressable): sinks under the finger and comes back softly, never past rest. */
export function flatPress(stage, el, pressedScale = 0.97, onClick) {
  const sp = new Spring(1, 0.0005);
  let id = null;
  const un = stage.addTicker((dt) => {
    const moving = sp.step(dt);
    el.style.transform = sp.value === 1 ? '' : `scale(${sp.value})`;
    return moving;
  });
  el.addEventListener('pointerdown', (e) => { if (e.button > 0) return; id = e.pointerId; sp.animateTo(pressedScale, springs.rowIn()); stage.wake(); });
  const up = () => { id = null; sp.animateTo(1, springs.rowOut()); stage.wake(); };
  el.addEventListener('pointerup', up);
  el.addEventListener('pointerleave', up);
  el.addEventListener('pointercancel', up);
  if (onClick) el.addEventListener('click', onClick);
  return () => un();
}

/** BarGlyphButton: an icon inside a bar, no glass of its own, a soft press (0.88). */
export function BarGlyphButton(stage, { icon: name, label, onClick, active = false }) {
  const el = h('button', { class: 'bar-glyph', type: 'button', 'aria-label': label, 'aria-pressed': active ? 'true' : undefined }, icon(name, 20));
  flatPress(stage, el, 0.88, onClick);
  return el;
}

/** GlassRow (Overlays.kt): a flat row of a panel, with an optional candy icon blob, a value and a trailing control. */
export function GlassRow(stage, { label, icon: name, accent = 'Sky', value, destructive = false, trailing, onClick }) {
  const blob = destructive ? Candy.Tomato : (Candy[accent] ?? accent);
  const el = h('button', { class: `grow${destructive ? ' destructive' : ''}`, type: 'button' },
    name ? h('span', { class: 'grow-blob', style: { '--blob': blob } }, icon(name, 19)) : null,
    h('span', { class: 'grow-label body-strong' }, label),
    value ? h('span', { class: 'grow-value label' }, value) : null,
    trailing ?? null);
  flatPress(stage, el, 0.97, onClick);
  return el;
}

/** MenuSectionLabel: the small heading that starts a menu's section. */
export const MenuSectionLabel = (text) => h('div', { class: 'menu-section eyebrow' }, text);
