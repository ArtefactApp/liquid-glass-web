// Glass buttons: GlassCircle, GlassPill, GlassChip, GlassBackButton (ui/glass/Buttons.kt).
// Each is a real <button>; the glass is drawn beneath it on the stage canvas as one layer, with the press
// physics of Press.kt. The DOM holds the hit target, focus ring, label and glyph.
import { h, icon } from '../core/dom.js';
import { PressController } from '../core/press.js';
import { Candy, rgba, glassTint, DP } from '../core/theme.js';

/** The effect stack every glass control uses (glassEffects in Style.kt) as a renderer spec. */
export function controlSpec(stage, o) {
  const s = stage.style;
  const u = stage.u;
  return {
    box: o.box,
    radius: o.radius,
    xform: o.xform ?? [1, 1, 0, 0],
    blur: (o.blurDp ?? 2) * u * s.blur,
    refH: (o.refHDp ?? 12) * u * s.refH,
    refA: (o.refADp ?? 24) * u * s.refA,
    depth: s.depth,
    disp: s.chroma,
    ctl: [s.bright + (o.bright ?? 0), 1, s.sat],
    tint: o.tint ?? null,
    candyBase: o.candyBase ?? true,
    wash: o.wash ? glassTint(o.wash, s) : null,
    dim: o.dim ?? null,
    fill: o.fill ?? null,
    edge: o.edge ?? null,
    edgeW: Math.max(1, u),
    rim: s.highlight,
    rimW: Math.max(1, Math.ceil(0.5 * u)),
    rimMode: o.rimMode ?? 0,
    glow: o.glow ?? 0,
    glowPos: o.glowPos ?? [0, 0],
    alpha: o.alpha ?? 1,
  };
}

export class GlassControl {
  /**
   * o: { shape: 'circle'|'capsule', sizeDp?, heightDp?, tint?: key of Candy | '#hex', surface?, fill?: () => rgba,
   *      blurDp?, candyBase?, label, onClick, z?, group?, className?, content: Node[] }
   */
  constructor(stage, o) {
    this.stage = stage;
    this.o = o;
    this.group = o.group ?? null;
    this.tintRgba = o.tint ? rgba(Candy[o.tint] ?? o.tint) : null;
    this.el = h('button', { class: `gc gc-${o.shape} ${o.tint ? 'candy' : ''} ${o.className ?? ''}`, type: 'button', 'aria-label': o.label });
    this.inner = h('span', { class: 'gc-in' }, ...(o.content ?? []));
    this.el.append(this.inner);
    if (o.shape === 'circle') {
      const sz = o.sizeDp ?? DP.headerButton;
      this.el.style.width = `calc(${sz} * var(--dp))`;
      this.el.style.height = `calc(${sz} * var(--dp))`;
    } else {
      this.el.style.height = `calc(${o.heightDp ?? DP.pillHeight} * var(--dp))`;
      this.el.style.paddingInline = `calc(${o.paddingDp ?? 16} * var(--dp))`;
    }
    this.press = new PressController(stage, this.el, {
      getSizeDp: () => [this.el.offsetWidth / stage.S, this.el.offsetHeight / stage.S],
      onClick: (e) => o.onClick?.(e, this),
    });
    // a candy or filled button sets its own ink (white on candy, dark on a filled chip): only clear glass adapts
    this.layer = { z: o.z ?? 10, visible: () => this.visible(), draw: (r) => this.draw(r), inkAdaptive: !o.tint && !o.fill, inkAlpha: () => this.alpha() };
    this.removeLayer = stage.addLayer(this.layer);
    this.el.__inkOwner = this.layer; // its label and glyph are drawn right after its glass
    this.removeTicker = stage.addTicker(() => { this.syncDom(); return false; });
  }

  alpha() { return this.group ? this.group.opacity : 1; }
  visible() { return this.el.isConnected && this.el.getClientRects().length > 0 && this.alpha() > 0.002; }
  set enabled(v) { this.press.enabled = v; this.el.disabled = !v; }

  /** The glyph and label follow the glass's press transform, as they are part of the same layer. */
  syncDom() {
    const [sx, sy, tx, ty] = this.press.transform();
    const d = this.stage.dpr;
    const t = `translate(${tx / d}px, ${ty / d}px) scale(${sx}, ${sy})`;
    if (t !== this._t) { this._t = t; this.inner.style.transform = t; }
  }

  draw(r) {
    if (this.hideGlass) return; // a morph menu is wearing this button's glass while it is open
    const st = this.stage;
    const box = st.rect(this.el);
    if (box.w < 2 || box.h < 2) return;
    // a group may carry a transform (a dialog's grow and fade): the button moves with what it sits on
    let xform = this.press.transform();
    if (this.group?.xform) { const g = this.group.xform(box); xform = [xform[0] * g[0], xform[1] * g[1], xform[2] + g[2], xform[3] + g[3]]; }
    r.glass(controlSpec(st, {
      box,
      radius: Math.min(box.w, box.h) / 2,
      xform,
      blurDp: this.o.blurDp ?? 2,
      tint: this.tintRgba,
      candyBase: this.o.candyBase ?? this.o.shape !== 'circle',
      wash: this.o.surface ?? null,
      fill: this.o.fill ? this.o.fill() : null,
      glow: this.press.glowValue,
      glowPos: this.press.glowPos,
      alpha: this.alpha(),
    }));
  }

  destroy() { this.removeLayer(); this.removeTicker(); this.el.remove(); }
}

/** A round glass button, usually an icon: 40 dp by default (HeaderButtonSize). */
export function GlassCircle(stage, { icon: name, sizeDp, ...o }) {
  return new GlassControl(stage, { shape: 'circle', sizeDp, content: name ? [icon(name, 20)] : o.content, ...o });
}

/** A glass capsule with words. With tint it is the vivid candy button (white ink). 48 dp tall by default. */
export function GlassPill(stage, { text, ...o }) {
  return new GlassControl(stage, { shape: 'capsule', heightDp: o.heightDp ?? DP.pillHeight, content: text ? [h('span', { class: 'gc-label' }, text)] : o.content, ...o });
}

/** A small glass capsule that holds anything: 40 dp, natural glass. fill() is a colour painted over it (a chosen chip). */
export function GlassChip(stage, { text, ...o }) {
  return new GlassControl(stage, { shape: 'capsule', heightDp: o.heightDp ?? DP.chipHeight, className: 'chip ' + (o.className ?? ''), content: text ? [h('span', { class: 'gc-label' }, text)] : o.content, candyBase: false, ...o });
}

/** Back: exactly a GlassCircle (same size, glass, press and ink), with a chevron. */
export function GlassBackButton(stage, o = {}) {
  return GlassCircle(stage, { icon: 'chevron-left', label: o.label ?? 'Back', ...o });
}

/** GlassTextAction (Pages.kt): a 42 dp pill of text, vivid when primary. */
export function GlassTextAction(stage, { text, primary = false, accent = 'Sky', enabled = true, ...o }) {
  const c = new GlassControl(stage, {
    shape: 'capsule', heightDp: 42, tint: primary && enabled ? accent : null, label: text,
    content: [h('span', { class: `gc-label${enabled ? '' : ' faint'}` }, text)], ...o,
    onClick: (e, self) => { if (enabled) o.onClick?.(e, self); },
  });
  return c;
}
