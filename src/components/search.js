// GlassSearch: a glass circle with a magnifier that expands, on the same springs as the drip menu, into a search
// capsule with a field and a close button, and folds back into the circle.
import { h, icon } from '../core/dom.js';
import { PressController } from '../core/press.js';
import { controlSpec } from './buttons.js';
import { Spring, springs } from '../core/spring.js';
import { clamp, mix } from '../core/theme.js';

export function GlassSearch(stage, { placeholder = 'Search', widthDp = 260, heightDp = 44, onInput, onSubmit, onOpen, onClose, group = null, z = 10, label = 'Search' } = {}) {
  const input = h('input', { class: 'gsearch-input body', type: 'search', placeholder, 'aria-label': label, tabindex: '-1', enterkeyhint: 'search' });
  const btn = h('button', { class: 'gsearch-btn', type: 'button', 'aria-label': label, 'aria-expanded': 'false' }, icon('search', 20));
  const close = h('button', { class: 'gsearch-close', type: 'button', 'aria-label': 'Close search', tabindex: '-1' }, icon('x', 18));
  const el = h('div', { class: 'gsearch', role: 'search', style: { width: `calc(${widthDp} * var(--dp))`, height: `calc(${heightDp} * var(--dp))` } }, btn, input, close);
  const e = new Spring(0, 0.001);
  let opened = false;

  const press = new PressController(stage, btn, {
    getSizeDp: () => [heightDp, heightDp],
    onClick: () => (opened ? input.focus() : open()),
  });

  const alpha = () => (group ? group.opacity : 1);
  const width = () => { const b = stage.rect(el); return mix(b.h, b.w, clamp(e.value, 0, 1.2)); };
  const layer = {
    z,
    visible: () => el.isConnected && el.getClientRects().length > 0 && alpha() > 0.002,
    draw(r) {
      const b = stage.rect(el);
      const w = mix(b.h, b.w, Math.max(0, e.value)); // past 1 the capsule overshoots a little, like the menu
      const xf = opened || e.value > 0.02 ? [1, 1, 0, 0] : press.transform();
      r.glass(controlSpec(stage, { box: { x: b.x, y: b.y, w, h: b.h }, radius: b.h / 2, xform: xf, blurDp: 2, candyBase: false, glow: press.glowValue, glowPos: press.glowPos, alpha: alpha() }));
    },
  };
  const off = stage.addLayer(layer);
  el.__inkOwner = layer;
  el.__inkClip = null;

  const last = {};
  const sync = () => {
    const d = stage.dpr, b = stage.rect(el), w = width();
    const ev = clamp(e.value, 0, 1).toFixed(3), clip = `inset(0 ${Math.max(0, (b.w - w) / d).toFixed(1)}px 0 0 round ${(b.h / d / 2).toFixed(1)}px)`;
    if (ev !== last.e) { last.e = ev; el.style.setProperty('--e', ev); }
    if (clip !== last.clip) { last.clip = clip; el.style.clipPath = clip; }
    el.__inkClip = { x: b.x, y: b.y, w, h: b.h, r: b.h / 2 };
    const [sx, sy, tx, ty] = opened || e.value > 0.02 ? [1, 1, 0, 0] : press.transform();
    const tf = `translate(${(tx / d).toFixed(2)}px, ${(ty / d).toFixed(2)}px) scale(${sx.toFixed(4)}, ${sy.toFixed(4)})`;
    if (tf !== last.tf) { last.tf = tf; btn.firstChild.style.transform = tf; }
  };
  const unTick = stage.addTicker((dt) => { const m = e.step(dt); sync(); return m; });

  function open() {
    if (opened) return;
    opened = true;
    el.classList.add('open');
    btn.setAttribute('aria-expanded', 'true');
    input.tabIndex = 0; close.tabIndex = 0;
    e.animateTo(1, springs.morphOpen());
    stage.wake();
    setTimeout(() => input.focus({ preventScroll: true }), 60);
    onOpen?.();
  }
  function fold() {
    if (!opened) return;
    opened = false;
    el.classList.remove('open');
    btn.setAttribute('aria-expanded', 'false');
    input.tabIndex = -1; close.tabIndex = -1;
    input.value = '';
    onInput?.('');
    e.animateTo(0, springs.morphClose());
    stage.wake();
    btn.focus({ preventScroll: true });
    onClose?.();
  }
  close.addEventListener('click', fold);
  input.addEventListener('input', () => onInput?.(input.value));
  input.addEventListener('keydown', (ev) => {
    if (ev.key === 'Escape') { ev.preventDefault(); fold(); }
    if (ev.key === 'Enter') onSubmit?.(input.value);
  });
  sync();
  return { el, open, close: fold, get isOpen() { return opened; }, get value() { return input.value; }, destroy() { off(); unTick(); el.remove(); } };
}
