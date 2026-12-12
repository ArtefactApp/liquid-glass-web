// Overlays (ui/glass/Overlays.kt, MorphButton.kt, LiquidMorph.kt): GlassDialog, GlassSheet, GlassToast and the
// drip morph (the one popover menu: it pours out of its button).
//
// An overlay's glass can only refract the scene and what the stage has drawn under it; DOM content under a
// dialog is dimmed by the scrim but cannot be bent. That is the one place the web differs from the app.
import { h, icon } from '../core/dom.js';
import { GlassControl, GlassPill, controlSpec } from './buttons.js';
import { GlassSurface, flatPress, MenuSectionLabel } from './surfaces.js';
import { Spring, springs, motion } from '../core/spring.js';
import { sampleLuminance } from '../core/scene.js';
import { Candy, rgba, clamp, mix, ease, signedLum, DP } from '../core/theme.js';

// LiquidMorph.kt constants
const JELLY_STRETCH = 0.24, JELLY_SQUEEZE = 0.1, JELLY_MAX = 0.4;
const PEEK_DP = 113.4; // 1.8 cm at the app's 160 dp per inch

/** An overlay's appear spring: GlassMotion.morph() in, a quick critically damped fold out (Fluid.dismiss). */
class Appear {
  /** spec: { open: [damping, stiffness], close: [damping, stiffness] } (the dialog's pop by default) */
  constructor(stage, onValue, spec = null) {
    this.stage = stage;
    this.spec = spec;
    this.s = new Spring(0, 0.001);
    this.onValue = onValue;
    this.unTick = stage.addTicker((dt) => { const m = this.s.step(dt); this.onValue?.(this.s.value); return m; });
  }
  get value() { return this.s.value; }
  open() {
    const [d, k] = this.spec?.open ?? [Math.max(motion.damping(0.58), 0.3), motion.stiffness(420)];
    this.s.animateTo(1, { damping: d, stiffness: k, threshold: 0.001 }); this.stage.wake();
  }
  close() {
    const [d, k] = this.spec?.close ?? [1, 900];
    this.s.animateTo(0, { damping: d, stiffness: k, threshold: 0.004 }); this.stage.wake();
  }
  get done() { return !this.s.running && this.s.value <= 0.003; }
}

function overlayRoot(stage) {
  if (!stage.overlayRoot) throw new Error('stage.overlayRoot is not set');
  return stage.overlayRoot;
}

/**
 * The group a surface's own glass buttons belong to: they fade with it and grow or slide with it about its centre, so
 * a closing dialog never leaves its buttons floating. appear() is the surface's { scale, alpha, ty (dp) }.
 */
function followOf(stage, surface, appear) {
  return {
    get opacity() { return clamp(appear().alpha, 0, 1); },
    xform(box) {
      const a = appear(), s = a.scale ?? 1, sb = stage.rect(surface().el);
      const dx = box.x + box.w / 2 - (sb.x + sb.w / 2), dy = box.y + box.h / 2 - (sb.y + sb.h / 2);
      return [s, s, (s - 1) * dx, (s - 1) * dy + (a.ty ?? 0) * stage.u];
    },
  };
}
/** The overlays' blur by default: the glass pop-up menu's (16 dp, at the glass profile), readable but still glass. */
export const OVERLAY_BLUR_DP = 16;

/** A click-away layer that dims what is under it. */
function makeScrim(stage, appear, onDismiss) {
  const el = h('div', { class: 'scrim', 'aria-hidden': 'true' });
  el.addEventListener('pointerdown', (e) => { e.preventDefault(); onDismiss?.(); });
  return el;
}

// ---- GlassDialog ------------------------------------------------------------------------------------
export function GlassDialog(stage, o) {
  const { title, content, confirm, dismiss, onConfirm, onDismiss, destructive = false, icon: iconName, accent = 'Sky', centered = false, dismissible = true, confirmEnabled = true, blurDp = OVERLAY_BLUR_DP } = o;
  const tint = destructive ? 'Tomato' : accent;
  const root = overlayRoot(stage);
  let closing = false;
  const appear = new Appear(stage, (v) => stage.setScrim(clamp(v, 0, 1)));
  const close = (cb) => {
    if (closing) return;
    closing = true;
    appear.close();
    const wait = stage.addTicker(() => {
      if (appear.done) { wait(); dispose(); cb?.(); }
      return !appear.done;
    });
  };
  const btns = [];
  const row = h('div', { class: `dialog-buttons${centered ? ' centered' : ''}` });
  const look = () => ({ scale: mix(0.9, 1, appear.value), alpha: clamp(appear.value, 0, 1), ty: 0 });
  const follow = followOf(stage, () => surf, look);
  if (dismiss) { const b = GlassPill(stage, { text: dismiss, heightDp: 46, z: 111, group: follow, label: dismiss, onClick: () => close(onDismiss) }); btns.push(b); row.append(b.el); }
  if (confirm) {
    const b = GlassPill(stage, { text: confirm, heightDp: 46, tint, z: 111, group: follow, label: confirm, onClick: () => { if (confirmEnabled) close(onConfirm); } });
    btns.push(b); row.append(b.el);
  }
  const surf = new GlassSurface(stage, {
    kind: 'frost', z: 110, className: 'dialog', role: 'dialog', overrides: { blurDp },
    appear: look,
    children: [
      iconName ? h('div', { class: 'dialog-icon', style: { '--ink-bg': Candy[tint] } }, icon(iconName, 24)) : null,
      title ? h('h2', { class: centered ? 'title centered' : 'headline' }, title) : null,
      h('div', { class: 'dialog-content body' }, ...(Array.isArray(content) ? content : [content])),
      confirm || dismiss ? row : null,
    ],
  });
  surf.el.setAttribute('aria-modal', 'true');
  if (title) surf.el.setAttribute('aria-label', title);
  const scrim = makeScrim(stage, appear, () => { if (dismissible) close(onDismiss); });
  const wrap = h('div', { class: 'dialog-wrap' }, scrim, surf.el);
  root.append(wrap);
  stage.baseEl?.setAttribute('inert', '');
  appear.open();
  surf.el.addEventListener('keydown', (e) => { if (e.key === 'Escape' && dismissible) close(onDismiss); });
  setTimeout(() => (btns[btns.length - 1]?.el ?? surf.el).focus?.({ preventScroll: true }), 30);
  function dispose() {
    surf.destroy(); btns.forEach((b) => b.destroy()); wrap.remove(); stage.setScrim(0); stage.baseEl?.removeAttribute('inert');
  }
  return { close };
}

// ---- GlassSheet -------------------------------------------------------------------------------------
export function GlassSheet(stage, { title, subtitle, content, onDismiss, maxHeightFraction = 0.86, blurDp = OVERLAY_BLUR_DP }) {
  const root = overlayRoot(stage);
  let closing = false;
  // a sheet travels its whole height: iOS's sheet curve, about half a second in with the faintest settle, a third out
  const appear = new Appear(stage, (v) => stage.setScrim(clamp(v, 0, 1)), {
    open: [Math.max(motion.damping(0.88), 0.8), motion.stiffness(160)], close: [1, 240],
  });
  const drag = new Spring(0, 0.5);
  let dragging = false, startY = 0, lastY = 0, lastT = 0, vel = 0;
  const u = () => stage.u;
  const close = () => {
    if (closing) return;
    closing = true;
    appear.close();
    const wait = stage.addTicker(() => { if (appear.done) { wait(); dispose(); onDismiss?.(); } return !appear.done; });
  };
  const surf = new GlassSurface(stage, {
    kind: 'sheet', z: 110, className: 'sheet', role: 'dialog', overrides: { blurDp },
    appear: () => {
      const hgt = surf.el.offsetHeight || 1;
      const travel = hgt + 48 * stage.S;            // css px: the sheet's height and 48 dp
      const dragCss = drag.value / stage.dpr;
      const ty = ((1 - Math.min(appear.value, 1)) * travel + dragCss) / stage.S; // appear() wants dp
      return { scale: 1, alpha: 1, ty };
    },
    children: [
      h('div', { class: 'sheet-handle' }),
      title ? h('h2', { class: 'headline sheet-title' }, title) : null,
      subtitle ? h('p', { class: 'label sheet-subtitle' }, subtitle) : null,
      h('div', { class: 'sheet-content' }, ...(Array.isArray(content) ? content : [content])),
    ],
  });
  surf.el.style.maxHeight = `${maxHeightFraction * 100}%`;
  surf.el.setAttribute('aria-modal', 'true');
  if (title) surf.el.setAttribute('aria-label', title);
  // drag down to dismiss; up rubber-bands
  const el = surf.el;
  el.addEventListener('pointerdown', (e) => {
    if (e.target.closest('button, input, a')) return;
    dragging = true; startY = lastY = e.clientY; lastT = performance.now(); vel = 0; drag.snapTo(drag.value);
    el.setPointerCapture(e.pointerId);
  });
  el.addEventListener('pointermove', (e) => {
    if (!dragging) return;
    const dy = (e.clientY - lastY) * stage.dpr;
    const now = performance.now();
    vel = (e.clientY - lastY) / Math.max(1, now - lastT) * 1000; // css px / s
    lastY = e.clientY; lastT = now;
    const next = drag.value + (drag.value + dy < 0 ? dy * 0.25 : dy);
    drag.snapTo(Math.max(next, -40 * u()));
    stage.wake();
  });
  const end = () => {
    if (!dragging) return;
    dragging = false;
    const hgt = el.offsetHeight * stage.dpr;
    if (drag.value > hgt * 0.3 || vel > 1200) close(); // it leaves from where the finger let go
    else { drag.animateTo(0, { damping: motion.damping(0.7), stiffness: motion.stiffness(500), threshold: 0.5, velocity: vel * stage.dpr }); stage.wake(); }
  };
  el.addEventListener('pointerup', end); el.addEventListener('pointercancel', end);
  el.addEventListener('keydown', (e) => { if (e.key === 'Escape') close(); });
  const stopDrag = stage.addTicker((dt) => drag.step(dt));
  const scrim = makeScrim(stage, appear, close);
  const wrap = h('div', { class: 'sheet-wrap' }, scrim, surf.el);
  root.append(wrap);
  stage.baseEl?.setAttribute('inert', '');
  appear.open();
  setTimeout(() => el.focus?.({ preventScroll: true }), 30);
  el.tabIndex = -1;
  function dispose() { stopDrag(); surf.destroy(); wrap.remove(); stage.setScrim(0); stage.baseEl?.removeAttribute('inert'); }
  return { close, surface: surf };
}

// ---- GlassToast -------------------------------------------------------------------------------------
export function GlassToast(stage, { text, action, onAction, duration = 4000, blurDp = OVERLAY_BLUR_DP }) {
  const root = overlayRoot(stage);
  const appear = new Appear(stage);
  let btn = null;
  const kids = [h('span', { class: 'toast-text label' }, text)];
  const look = () => ({ scale: 1, alpha: clamp(appear.value, 0, 1), ty: (1 - appear.value) * 24 });
  if (action) {
    btn = GlassPill(stage, { text: action, heightDp: 38, paddingDp: 14, tint: 'Sky', z: 121, group: followOf(stage, () => surf, look), label: action, onClick: () => { onAction?.(); close(); } });
    kids.push(btn.el);
  }
  const surf = new GlassSurface(stage, {
    kind: 'toast', z: 120, className: `toast${action ? ' has-action' : ''}`, role: 'status', overrides: { blurDp },
    appear: look,
    children: kids,
  });
  root.append(surf.el);
  appear.open();
  let closed = false, timer = 0;
  // the clock only runs while nobody is reading it: hover or focus on the toast holds it open
  const arm = () => { clearTimeout(timer); timer = setTimeout(() => close(), duration); };
  const hold = () => clearTimeout(timer);
  surf.el.addEventListener('pointerenter', hold); surf.el.addEventListener('pointerleave', arm);
  surf.el.addEventListener('focusin', hold); surf.el.addEventListener('focusout', arm);
  arm();
  function close() {
    if (closed) return;
    closed = true; clearTimeout(timer); appear.close();
    const wait = stage.addTicker(() => { if (appear.done) { wait(); surf.destroy(); btn?.destroy(); } return !appear.done; });
  }
  return { close };
}

// ---- menu rows --------------------------------------------------------------------------------------
/** items: [{ label, icon?, destructive?, section?, trail?: 'chevron' | { switch: bool }, onClick }] */
function menuRows(stage, items, onChoose) {
  const rows = [];
  const frag = [h('div', { class: 'gap' })];
  let section = null;
  items.forEach((it, i) => {
    if (it.section && it.section !== section) { section = it.section; frag.push(MenuSectionLabel(it.section)); }
    const trail = it.trail === 'chevron' ? h('span', { class: 'row-chev' }, icon('chevron-right', 16))
      : it.trail && typeof it.trail === 'object' ? h('span', { class: `mini-switch${it.trail.switch ? ' on' : ''}` }, h('span', { class: 'mini-thumb' })) : null;
    const row = h('button', { class: `mrow${it.destructive ? ' destructive' : ''}`, role: 'menuitem', type: 'button', tabindex: '-1', 'data-i': i },
      it.icon ? h('span', { class: 'ico85' }, icon(it.icon, 20)) : null, h('span', { class: 'row-label body' }, it.label), trail);
    let pressed = -1;
    flatPress(stage, row, 0.97);
    row.addEventListener('pointerdown', () => { pressed = i; });
    row.addEventListener('click', (e) => { if (e.detail !== 0 && pressed !== i) return; pressed = -1; onChoose(it, i); });
    rows.push(row); frag.push(row);
  });
  frag.push(h('div', { class: 'gap' }));
  return { nodes: frag, rows };
}

function rowNav(rows, e) {
  const i = rows.indexOf(document.activeElement);
  if (e.key === 'ArrowDown') { e.preventDefault(); rows[(i + 1) % rows.length].focus(); }
  if (e.key === 'ArrowUp') { e.preventDefault(); rows[(i - 1 + rows.length) % rows.length].focus(); }
}

// ---- the drip morph ---------------------------------------------------------------------------------
/**
 * The menu pours out of its round button (LiquidMorph.kt): it drips, spreads, pours, and past rest it jellies.
 * button: the GlassControl (a 40 dp circle) that opens it. items: [{ label, icon?, destructive?, section?, trail?, onClick }]. screenEl: the "screen" the menu
 * stays inside (the phone).
 */
export function GlassMorphMenu(stage, { button, items, screenEl, menuWidthDp = 236, z = 200, onChoose }) {
  const root = overlayRoot(stage);
  const p = new Spring(0, 0.0005);
  let morph = false, opening = false, arrived = false, chosen = null, lum = 0.86, full = 0;
  const { nodes, rows } = menuRows(stage, items, (it) => { if (opening) close(it); });
  const menuEl = h('div', { class: 'morph-menu', role: 'menu' }, ...nodes);
  menuEl.style.width = `calc(${menuWidthDp} * var(--dp))`;
  const scrim = h('div', { class: 'scrim clear' });
  scrim.addEventListener('pointerdown', () => close());
  root.append(scrim, menuEl);
  button.el.setAttribute('aria-haspopup', 'menu');
  button.el.setAttribute('aria-expanded', 'false');

  const screen = () => stage.rect(screenEl);
  const btnRect = () => stage.rect(button.el);

  function endRect() {
    const u = stage.u, S = screen(), b = btnRect();
    const widthPx = menuWidthDp * u, menuH = full > 0 ? full : b.h * 4, margin = 12 * u;
    const cx = b.x + b.w / 2;
    const fromRight = cx > S.x + S.w / 2;
    const below = b.y + menuH < S.y + S.h - margin;
    const endL = clamp(fromRight ? b.x + b.w - widthPx : b.x, S.x + margin, Math.max(S.x + S.w - widthPx - margin, S.x + margin));
    const endT = clamp(below ? b.y : b.y + b.h - menuH, S.y + margin, Math.max(S.y + S.h - menuH - margin, S.y + margin));
    return { l: endL, t: endT, r: endL + widthPx, b: endT + menuH, w: widthPx, h: menuH, fromRight, below };
  }

  function geo(raw) {
    const u = stage.u, b = btnRect(), e = endRect();
    const cx = b.x + b.w / 2, cy = b.y + b.h / 2, r0 = Math.min(b.w, b.h) / 2;
    const peek = Math.min(PEEK_DP * u, Math.max(e.h - b.h, 0));
    const pv = opening && arrived ? 1 : Math.min(raw, 1);
    const jelly = full > 0 && (raw > 1 || (opening && arrived)) ? clamp(raw - 1, -JELLY_MAX, JELLY_MAX) : 0;
    const d = ease(pv / 0.38), sp = ease((pv - 0.16) / 0.46), po = full > 0 ? ease((pv - 0.36) / 0.64) : 0;
    const dropW = mix(b.w * 0.5, b.w * 0.86, clamp(d, 0, 1));
    const rl = mix(cx - dropW / 2, e.l, sp), rr = mix(cx + dropW / 2, e.r, sp);
    let top, bottom;
    if (e.below) { top = mix(cy - b.h * 0.25, e.t, sp); bottom = mix(cy + b.h * 0.25, b.y + b.h + peek, d) + (e.b - (b.y + b.h) - peek) * po; }
    else { bottom = mix(cy + b.h * 0.25, e.b, sp); top = mix(cy - b.h * 0.25, b.y - peek, d) - (b.y - peek - e.t) * po; }
    const path = { l: rl, t: Math.min(top, bottom - 1), r: rr, b: Math.max(bottom, top + 1) };
    let m = path;
    if (jelly !== 0) {
      const hh = (path.b - path.t) * (1 + JELLY_STRETCH * jelly), ww = (path.r - path.l) * (1 - JELLY_SQUEEZE * jelly);
      const l = e.fromRight ? path.r - ww : path.l, t = e.below ? path.t : path.b - hh;
      m = { l, t, r: l + ww, b: t + hh };
    }
    const radius = Math.min(Math.min(m.r - m.l, m.b - m.t) / 2, mix(r0, DP.menuRadius * u, clamp(po, 0, 1)));
    const apart = clamp(d / 0.35, 0, 1);
    const k = 22 * u * apart * apart * (3 - 2 * apart) * (1 - clamp(po, 0, 1));
    const circleR = r0 * Math.max(1 - clamp(po, 0, 1), 0);
    const mo = Math.sin(Math.PI * clamp((d + sp + po) / 3, 0, 1));
    return { menu: m, radius, k, circleR, motion: mo, end: e, b };
  }
  const liquidIn = () => ease(p.value / 0.12);
  const washIn = () => clamp((p.value - 0.08) / 0.4, 0, 1);

  // the layer: the button's own glass at both ends, the liquid between
  const morphLayer = {
    z, visible: () => morph,
    draw(r) {
      const st = stage, u = st.u, s = st.style, t = st.t;
      const g = geo(p.value), lq = liquidIn(), o = washIn();
      const l = signedLum(clamp(lum, 0, 1));
      {
        const buttonBlur = 2 * u * s.blur;
        const menuBlur = 16 * u * s.blur * (l > 0 ? mix(1, 1.35, l) : mix(1, 0.75, -l));
        const menuBright = l > 0 ? mix(0.04, 0.12, l) : mix(t.dark ? -0.12 : 0.04, -0.24, -l);
        const menuContrast = l > 0 ? mix(1, 0.85, l) : 1;
        const base = l >= 0 ? [1, 1, 1, mix(0.1, 0.3, l)] : [0, 0, 0, mix(0.1, 0.34, -l)];
        const e = g.end, swell = full * JELLY_STRETCH * JELLY_MAX + 6 * u;
        const qx = Math.min(g.b.x, e.l) - 40 * u, qy = Math.min(g.b.y, e.t) - 40 * u - swell;
        const quad = { x: qx, y: qy, w: Math.max(g.b.x + g.b.w, e.r) + 40 * u - qx, h: Math.max(g.b.y + g.b.h, e.b) + 40 * u + swell - qy };
        r.liquid({
          quad, blur: mix(buttonBlur, menuBlur, o),
          circle: [g.b.x + g.b.w / 2, g.b.y + g.b.h / 2, g.circleR], rect: [g.menu.l, g.menu.t, g.menu.r, g.menu.b], rectR: g.radius, k: g.k,
          refH: (12 + 2 * g.motion) * u * s.refH, refA: (24 + 4 * g.motion) * u * s.refA, depth: s.depth, disp: 0, // no rainbow fringe on the melting outline
         
          ctl: [mix(s.bright, menuBright, o), mix(1, menuContrast, o), s.sat],
          wash: [base[0], base[1], base[2], clamp(base[3] * s.tint, 0, 1) * o],
          rimA: (t.dark ? 0.32 : 0.6) * s.highlight, alpha: 1,
        });
      }
    },
  };
  const off = stage.addLayer(morphLayer);
  morphLayer.inkAdaptive = false; // the menu picks its ink from what is under it when it opens
  button.layer.inkRedirect = () => (morph ? morphLayer : null); // its dots sit on the liquid, not under it
  menuEl.__inkOwner = morphLayer; // the rows' text is drawn right after the liquid glass
  menuEl.__inkClip = null;        // ... and clipped to the shape of the menu while it pours

  const unTick = stage.addTicker((dt) => {
    const moving = p.step(dt);
    if (morph) {
      if (opening && p.value >= 1) arrived = true;
      if (!opening && !p.running && p.value <= 0.0005) done();
      syncDom();
    }
    return moving;
  });

  function syncDom() {
    const g = geo(p.value), e = g.end, d = stage.dpr;
    const S = screen();
    menuEl.style.left = (e.l / d) + 'px';
    menuEl.style.top = (e.t / d) + 'px';
    menuEl.__inkClip = { x: g.menu.l, y: g.menu.t, w: g.menu.r - g.menu.l, h: g.menu.b - g.menu.t, r: g.radius };
    menuEl.style.clipPath = `inset(${(g.menu.t - e.t) / d}px ${(e.r - g.menu.r) / d}px ${(e.b - g.menu.b) / d}px ${(g.menu.l - e.l) / d}px round ${g.radius / d}px)`;
    menuEl.style.opacity = String(clamp((p.value - 0.55) / 0.35, 0, 1));
    button.inner.style.opacity = String(clamp(1 - p.value / 0.22, 0, 1));
  }

  function open() {
    if (morph) return;
    full = menuEl.offsetHeight * stage.dpr || menuEl.getBoundingClientRect().height * stage.dpr;
    const e = endRect();
    lum = sampleLuminance(stage.sceneCanvas, { x: e.l, y: e.t, w: e.w, h: e.h });
    const t = ease((lum - 0.35) / 0.3);
    const a = [238, 241, 255], b = [23, 32, 51];
    stage.ink?.touch(); // the rows' ink colour is about to change (an inline custom property)
    menuEl.style.setProperty('--ink', `rgb(${a.map((v, i) => Math.round(mix(v, b[i], t))).join(',')})`);
    morph = true; opening = true; arrived = false; chosen = null;
    button.hideGlass = true;
    menuEl.classList.add('open'); scrim.classList.add('open');
    button.el.setAttribute('aria-expanded', 'true');
    p.snapTo(0);
    p.animateTo(1, springs.morphOpen());
    button.press.settle();
    syncDom();
    stage.wake();
    setTimeout(() => rows[0]?.focus({ preventScroll: true }), 0);
  }
  function close(it = null) {
    if (!morph || !opening) return;
    opening = false; chosen = it;
    p.animateTo(0, it ? springs.morphChosen() : springs.morphClose());
    scrim.classList.remove('open');
    stage.wake();
  }
  function done() {
    morph = false; opening = false;
    button.hideGlass = false;
    button.inner.style.opacity = '';
    menuEl.classList.remove('open'); menuEl.style.clipPath = ''; menuEl.__inkClip = null;
    button.el.setAttribute('aria-expanded', 'false');
    p.snapTo(0);
    button.el.focus({ preventScroll: true });
    const it = chosen; chosen = null;
    if (it) { onChoose?.(it); it.onClick?.(); }
    stage.wake();
  }
  menuEl.addEventListener('keydown', (e) => { if (e.key === 'Escape') close(); rowNav(rows, e); });
  button.el.addEventListener('keydown', (e) => { if (e.key === 'ArrowDown') { e.preventDefault(); open(); } });
  return {
    open, close, get isOpen() { return morph; }, get isOpening() { return opening; }, get p() { return p.value; },
    freeze(v) { full = menuEl.getBoundingClientRect().height * stage.dpr; lum = 0.86; morph = true; opening = true; arrived = v >= 1; button.hideGlass = true; menuEl.classList.add('open'); p.snapTo(v); syncDom(); stage.wake(); },
    destroy() { off(); unTick(); menuEl.remove(); scrim.remove(); },
  };
}
