// GlassToggle, GlassSlider (ui/glass/Controls.kt), GlassRadio, GlassTick (Pages.kt), GlassLoader (Loader.kt),
// GlassTextField (Overlays.kt).
//
// The thumb is an opaque white capsule at rest and a refracting lens while held: the lens opens with the
// press, its blur closes, and it swells 1.5x on separate X and Y springs.
import { h, icon } from '../core/dom.js';
import { DampedDrag } from '../core/drag.js';
import { GlassSurface } from './surfaces.js';
import { GlassCircle, controlSpec } from './buttons.js';
import { Spring, springs, motion } from '../core/spring.js';
import { Candy, rgba, DP, STYLES, clamp, mix } from '../core/theme.js';

const lerpC = (a, b, t) => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t), mix(a[3], b[3], t)];

/**
 * The thumb both controls share (Controls.kt thumb()): white when idle, a lens (and no fill) while held.
 * It always wears the Default glass, whatever preset the page is on.
 */
function drawThumb(r, stage, box, drag, lensHDp, lensADp, alpha) {
  const u = stage.u, s = STYLES.default;
  const p = drag.pressProgress;
  const stretch = 1 + clamp(Math.abs(drag.velS.value) / (u * 900), 0, 0.25) * 0.4; // liquidStretch: a little longer along its travel
  const xform = [drag.scaleX * stretch, drag.scaleY / Math.sqrt(stretch), 0, 0];
  if (p < 0.01) {
    r.flat({ box, radius: box.h / 2, color: [1, 1, 1, 1], alpha, xform });
    return;
  }
  r.glass({
    box, radius: box.h / 2, xform,
    blur: p > 0 ? 8 * u * (1 - p) * s.blur : 0,
    refH: lensHDp * u * p * s.refH, refA: lensADp * u * p * s.refA,
    depth: 0, disp: 1, ctl: [0, 1, 1],
    fill: [1, 1, 1, 1 - p],
    rim: p * s.highlight, rimMode: 1, rimW: Math.max(1, Math.ceil((0.5 * u) / 1.5)),
    alpha,
  });
}

export function GlassToggle(stage, { checked = false, onChange, accent = 'Mint', group = null, label = 'Switch', z = 10 }) {
  const T = DP.toggle;
  const el = h('div', { class: 'toggle', role: 'switch', tabindex: '0', 'aria-checked': String(checked), 'aria-label': label });
  let on = checked;
  let fraction = checked ? 1 : 0;
  const dragPx = () => T.drag * stage.u;
  const drag = new DampedDrag(stage, el, {
    value: fraction, range: [0, 1], pressedScale: 1.5,
    onDragStart: () => {},
    onDrag: (dx) => { fraction = clamp(fraction + dx / dragPx(), 0, 1); drag.updateValue(fraction); },
    onDragStop: (didDrag) => {
      const next = didDrag ? (drag.target >= 0.5 ? 1 : 0) : (on ? 0 : 1);
      set(next === 1, true);
    },
  });
  function set(v, fire) {
    fraction = v ? 1 : 0;
    drag.updateValue(fraction);
    if (v !== on) { on = v; el.setAttribute('aria-checked', String(on)); if (fire) onChange?.(on); }
  }
  el.addEventListener('keydown', (e) => {
    if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); drag.press(); set(!on, true); setTimeout(() => drag.release(), 140); }
  });
  const alpha = () => (group ? group.opacity : 1);
  const visible = () => el.isConnected && el.getClientRects().length > 0 && alpha() > 0.002;
  const off1 = stage.addLayer({
    z, visible,
    draw(r) {
      const b = stage.rect(el);
      const t = stage.t;
      r.flat({ box: b, radius: b.h / 2, color: lerpC(t.track, rgba(Candy[accent] ?? accent), drag.value), alpha: alpha() });
    },
  });
  const off2 = stage.addLayer({
    z: z + 1, visible,
    draw(r) {
      const b = stage.rect(el), u = stage.u;
      const tb = { x: b.x + (T.pad + drag.value * T.drag) * u, y: b.y + ((T.trackH - T.thumbH) / 2) * u, w: T.thumbW * u, h: T.thumbH * u };
      drawThumb(r, stage, tb, drag, 5, 10, alpha());
    },
  });
  return { el, set: (v) => set(v, false), get checked() { return on; }, destroy() { off1(); off2(); el.remove(); } };
}

export function GlassSlider(stage, { value = 0, range = [0, 1], onChange, accent = 'Sky', group = null, label = 'Slider', z = 10 }) {
  const el = h('div', { class: 'slider', role: 'slider', tabindex: '0', 'aria-label': label, 'aria-valuemin': range[0], 'aria-valuemax': range[1], 'aria-valuenow': value });
  const widthPx = () => el.getBoundingClientRect().width * stage.dpr;
  const drag = new DampedDrag(stage, el, {
    value, range, pressedScale: 1.5, threshold: 0.001,
    onDragStart: (e) => {
      // a press on the track goes straight there; a press on the thumb stays put
      const r = el.getBoundingClientRect();
      const x = (e.clientX - r.left) * stage.dpr;
      const thumbCx = widthPx() * drag.progress;
      if (Math.abs(x - thumbCx) > 22 * stage.u) {
        const v = clamp(range[0] + (range[1] - range[0]) * (x / widthPx()), range[0], range[1]);
        drag.updateValue(v);
        report(v);
      }
    },
    onDrag: (dx) => {
      const next = clamp(drag.target + (range[1] - range[0]) * (dx / widthPx()), range[0], range[1]);
      drag.updateValue(next);
      report(next);
    },
    onDragStop: () => {},
  });
  function report(v) { el.setAttribute('aria-valuenow', v.toFixed(2)); onChange?.(v); }
  el.addEventListener('keydown', (e) => {
    const step = (range[1] - range[0]) / 20;
    if (e.key === 'ArrowRight' || e.key === 'ArrowUp') { e.preventDefault(); const v = clamp(drag.target + step, range[0], range[1]); drag.animateToValue(v); report(v); }
    if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') { e.preventDefault(); const v = clamp(drag.target - step, range[0], range[1]); drag.animateToValue(v); report(v); }
  });
  const alpha = () => (group ? group.opacity : 1);
  const visible = () => el.isConnected && el.getClientRects().length > 0 && alpha() > 0.002;
  const accentC = rgba(Candy[accent] ?? accent);
  const off1 = stage.addLayer({
    z, visible,
    draw(r) {
      const b = stage.rect(el), u = stage.u;
      const th = DP.sliderTrack * u;
      const track = { x: b.x, y: b.y + (b.h - th) / 2, w: b.w, h: th };
      r.flat({ box: track, radius: th / 2, color: stage.t.track, alpha: alpha() });
      const fw = Math.max(th, b.w * drag.progress);
      r.flat({ box: { ...track, w: fw }, radius: th / 2, color: accentC, alpha: alpha() });
    },
  });
  const off2 = stage.addLayer({
    z: z + 1, visible,
    draw(r) {
      const b = stage.rect(el), u = stage.u;
      const w = 40 * u, hgt = 24 * u;
      const x = clamp(-w / 2 + b.w * drag.progress, -w / 4, b.w - (w * 3) / 4);
      drawThumb(r, stage, { x: b.x + x, y: b.y + (b.h - hgt) / 2, w, h: hgt }, drag, 10, 14, alpha());
    },
  });
  return { el, set: (v) => { drag.updateValue(v); stage.wake(); }, get value() { return drag.target; }, destroy() { off1(); off2(); el.remove(); } };
}

/** A round choice: a ring that springs into a candy disc with a white dot (Pages.kt GlassRadio). */
/** The ring the radio and the tick share: 24 dp, a 1.6 dp line in the ink (it adapts), drawn in the scene. */
function tickRing() {
  const ring = h('span', { class: 'ico tick-ring' });
  ring.innerHTML = '<svg viewBox="0 0 24 24" width="100%" height="100%" fill="none" stroke="currentColor" stroke-width="1.6"><circle cx="12" cy="12" r="11.2"/></svg>';
  return ring;
}
/** A press that springs the whole control down under the finger and back. */
function springPress(stage, el) {
  const s = new Spring(1, 0.0005);
  stage.addTicker((dt) => { const m = s.step(dt); el.style.transform = s.value === 1 ? '' : `scale(${s.value.toFixed(4)})`; return m; });
  el.addEventListener('pointerdown', () => { s.animateTo(0.85, { damping: 1, stiffness: 1600, threshold: 0.0005 }); stage.wake(); });
  const up = () => { s.animateTo(1, { damping: motion.damping(0.55), stiffness: motion.stiffness(520), threshold: 0.0005 }); stage.wake(); };
  el.addEventListener('pointerup', up); el.addEventListener('pointerleave', up); el.addEventListener('pointercancel', up);
}
/** The disc's spring (Fluid.quick) driving its scale and the ring's fade. */
function discSpring(stage, on0, disc, ring) {
  const on = new Spring(on0 ? 1 : 0, 0.001);
  let last = '';
  const apply = () => {
    const v = Math.max(0, on.value).toFixed(4);
    if (v === last) return;
    last = v;
    disc.style.transform = `scale(${v})`;
    ring.style.opacity = (1 - clamp(on.value, 0, 1)).toFixed(4); // the ink layer reads opacity every frame
  };
  stage.addTicker((dt) => { const m = on.step(dt); apply(); return m; });
  apply();
  return (v) => { on.animateTo(v ? 1 : 0, { damping: motion.damping(0.8), stiffness: motion.stiffness(380), threshold: 0.001 }); stage.wake(); };
}

/** GlassRadio: the tick's ring, filling with a disc in the accent with a white dot. onClick picks it (set() shows it). */
export function GlassRadio(stage, { selected = false, onClick, accent = 'Sky', label = 'Option' }) {
  const ring = tickRing();
  const disc = h('span', { class: 'tick-disc radio-disc' }, h('span', { class: 'tick-disc radio-dot' }));
  disc.style.setProperty('--ink-bg', Candy[accent] ?? accent);
  const el = h('button', { class: 'radio', type: 'button', role: 'radio', 'aria-checked': String(selected), 'aria-label': label }, h('span', { class: 'tick-box' }, ring, disc));
  const show = discSpring(stage, selected, disc, ring);
  springPress(stage, el);
  el.addEventListener('click', () => onClick?.());
  return { el, set(v) { el.setAttribute('aria-checked', String(v)); show(v); } };
}

/**
 * GlassTick: the shopping list's tick (CheckPill): a ring in the ink that fades as a white disc grows in with a check.
 * A tap toggles it (onChange(on)); disc and check colours can be changed.
 */
export function GlassTick(stage, { selected = false, onChange, disc: discColor = '#fff', check = '#172033', label = 'Tick' } = {}) {
  let on = selected;
  const ring = tickRing();
  const mark = icon('check', 14);
  mark.style.color = check;
  const disc = h('span', { class: 'tick-disc tick-fill' }, mark);
  disc.style.setProperty('--ink-bg', discColor);
  const el = h('button', { class: 'tick', type: 'button', role: 'checkbox', 'aria-checked': String(on), 'aria-label': label }, h('span', { class: 'tick-box' }, ring, disc));
  const show = discSpring(stage, on, disc, ring);
  springPress(stage, el);
  el.addEventListener('click', () => { on = !on; el.setAttribute('aria-checked', String(on)); show(on); onChange?.(on); });
  return { el, get on() { return on; }, set(v) { on = !!v; el.setAttribute('aria-checked', String(on)); show(on); } };
}

// ---- the loader --------------------------------------------------------------------------------------
// Loader.kt draws Material 3 Expressive's LoadingIndicator (IndeterminateIndicatorPolygons) inside a frosted glass
// circle that grows in. The indicator morphs through seven shapes, one every 650 ms on a spring (damping 0.6,
// stiffness 200), turning a further quarter with each morph, over a slow constant spin (a turn every 4.666 s).
// Here each shape is a radius per angle, so a morph is a blend of two outlines.
const SHAPE_N = 160;
const polar = (f) => { const r = new Float32Array(SHAPE_N); for (let i = 0; i < SHAPE_N; i++) r[i] = f((i / SHAPE_N) * Math.PI * 2); return normalise(r); };
// rounds corners: a circular moving average of the radius
function soften(r, k) { const n = r.length, o = new Float32Array(n); for (let i = 0; i < n; i++) { let t = 0; for (let j = -k; j <= k; j++) t += r[(i + j + n) % n]; o[i] = t / (2 * k + 1); } return normalise(o); }
function normalise(r) { let m = 0; for (const v of r) m = Math.max(m, v); for (let i = 0; i < r.length; i++) r[i] /= m; return r; }
// a rounded star or cookie: n lobes; `inner` how deep the dips are; `p` < 1 fattens the lobes, > 1 sharpens them
const lobes = (n, inner, p, turn = 0) => polar((a) => inner + (1 - inner) * Math.pow(0.5 + 0.5 * Math.cos(n * (a + turn)), p));
// a rounded regular polygon
const polygon = (n, round, turn = -Math.PI / 2) => polar((a) => {
  const seg = (2 * Math.PI) / n, x = ((((a - turn) % seg) + seg) % seg) - seg / 2;
  return (1 - round) * (Math.cos(Math.PI / n) / Math.cos(x)) + round * Math.cos(Math.PI / n);
});
// an outline from its distance function, rotated: found along each ray by bisection
const fromSdf = (sdf, turn) => polar((a) => {
  const c = Math.cos(a - turn), s = Math.sin(a - turn);
  let lo = 0, hi = 2;
  for (let k = 0; k < 24; k++) { const m = (lo + hi) / 2; if (sdf(c * m, s * m) < 0) lo = m; else hi = m; }
  return lo;
});
const pill = fromSdf((x, y) => { const L = 0.42, R = 0.55; const qx = Math.max(Math.abs(x) - L, 0); return Math.hypot(qx, y) - R; }, -Math.PI / 4);
const oval = fromSdf((x, y) => Math.hypot(x / 1, y / 0.64) - 1, -Math.PI / 4);
const LOADER_SHAPES = [
  soften(lobes(10, 0.72, 1.6), 2), // SoftBurst
  lobes(9, 0.86, 0.75),            // Cookie9Sided
  soften(polygon(5, 0.1), 9),      // Pentagon
  pill,                            // Pill
  soften(lobes(8, 0.84, 1.1), 1),  // Sunny
  lobes(4, 0.74, 0.6, Math.PI / 4), // Cookie4Sided
  oval,                            // Oval
];

/**
 * GlassLoader: Material 3 Expressive's loading indicator (seven shapes morphing, 650 ms a step, a turn every 4.666 s),
 * the shape itself made of glass: it bends what is behind it, tinted by `color`, with the glass's rim.
 */
export function GlassLoader(stage, { sizeDp = 64, color = 'Sky', group = null, z = 10, label = 'Loading', tint = 0.1 } = {}) {
  const el = h('div', { class: 'loader', role: 'progressbar', 'aria-label': label });
  el.style.width = el.style.height = `calc(${sizeDp} * var(--dp))`;
  const hue = rgba(Candy[color] ?? color);
  const enter = new Spring(0, 0.001);
  enter.animateTo(1, { damping: motion.damping(0.8), stiffness: motion.stiffness(380), threshold: 0.001 }); // Fluid.quick
  const morph = new Spring(0, 0.0005);
  let idx = 0, since = 0, turns = 0, spin = 0;
  const radii = new Array(SHAPE_N).fill(0);
  const SCALE = 0.62; // the shapes' unit radius, as a share of the half size (they swell to about 1.25)
  let rot = 0;
  const alpha = () => (group ? group.opacity : 1) * clamp(enter.value, 0, 1);
  const layer = {
    z,
    visible: () => el.isConnected && el.getClientRects().length > 0 && alpha() > 0.002,
    draw(r) {
      const box = stage.rect(el);
      if (box.w < 2) return;
      const k = 0.8 + 0.2 * enter.value, R = Math.min(box.w, box.h) / 2, u = stage.u;
      const spec = controlSpec(stage, { box, radius: R, xform: [k, k, 0, 0], blurDp: 0.5, refHDp: 0.3 * R / u, refADp: 0.16 * R / u,
        tint: [hue[0], hue[1], hue[2], tint], candyBase: false, alpha: alpha() });
      // clear glass: what is behind shows through, bent at the edge; the colour is only a whisper, the shape is in the light
      spec.bevel = 0.4;
      spec.ctl = [stage.style.bright, 1, stage.style.sat];
      spec.shape = radii.map((v) => +(v * SCALE).toFixed(4));
      spec.shapeRot = +rot.toFixed(4);
      spec.rim = 1.8 * stage.style.highlight;
      spec.rimW = Math.max(1.5, 0.9 * u);
      r.glass(spec);
    },
  };
  stage.addLayer(layer);
  stage.addTicker((dt) => {
    const entering = enter.step(dt);   // the fade-in must run even while the loader is still invisible
    if (!el.isConnected || (group && group.opacity <= 0.002)) return entering;
    since += dt; spin = (spin + (dt / 4.666) * 360) % 360;
    if (since >= 0.65) {                 // the next shape
      since -= 0.65; idx = (idx + 1) % LOADER_SHAPES.length; turns = (turns + 1) % 4;
      morph.snapTo(0); morph.animateTo(1, { damping: 0.6, stiffness: 200, threshold: 0.0005 });
    }
    morph.step(dt);
    const from = LOADER_SHAPES[idx], to = LOADER_SHAPES[(idx + 1) % LOADER_SHAPES.length], f = morph.value;
    rot = ((spin + 90 * (turns + f)) * Math.PI) / 180;
    for (let i = 0; i < SHAPE_N; i++) radii[i] = from[i] + (to[i] - from[i]) * f;
    return true;
  });
  // it starts already morphing toward the second shape
  morph.animateTo(1, { damping: 0.6, stiffness: 200, threshold: 0.0005 });
  return { el, layer };
}

/** GlassTextField (Overlays.kt): a flat 16 dp field on a glass surface, Sky caret, a Tomato wash on error. */
export function GlassTextField(stage, { value = '', placeholder = '', password = false, error = false, onInput, label }) {
  const input = h('input', { class: 'field-input body', type: password ? 'password' : 'text', placeholder, value, 'aria-label': label ?? placeholder, 'aria-invalid': error ? 'true' : undefined });
  const el = h('div', { class: `field${error ? ' error' : ''}` }, input);
  input.addEventListener('input', () => onInput?.(input.value));
  return { el, input, setError(v) { el.classList.toggle('error', v); input.setAttribute('aria-invalid', String(v)); } };
}

/** GlassStepper: minus and plus glass circles around a value. */
export function GlassStepper(stage, { value = 1, min = 0, max = 10, step = 1, onChange, group = null, label = 'Amount', format = (v) => String(v) }) {
  let v = clamp(value, min, max);
  const out = h('span', { class: 'stepper-value title', 'aria-live': 'polite' }, format(v));
  const set = (n, fire) => {
    n = clamp(n, min, max);
    if (n === v) return;
    v = n;
    out.textContent = format(v);
    minus.enabled = v > min;
    plus.enabled = v < max;
    if (fire) onChange?.(v);
  };
  const minus = GlassCircle(stage, { icon: 'minus', label: `Fewer ${label.toLowerCase()}`, sizeDp: 36, group, onClick: () => set(v - step, true) });
  const plus = GlassCircle(stage, { icon: 'plus', label: `More ${label.toLowerCase()}`, sizeDp: 36, group, onClick: () => set(v + step, true) });
  minus.enabled = v > min;
  plus.enabled = v < max;
  const el = h('div', { class: 'stepper', role: 'group', 'aria-label': label }, minus.el, out, plus.el);
  return { el, get value() { return v; }, set: (n) => set(n, false) };
}

/** GlassProgress: a slider's track with its fill and no thumb; the fill glides to each new value. */
export function GlassProgress(stage, { value = 0, accent = 'Sky', group = null, label = 'Progress', z = 10 }) {
  const el = h('div', { class: 'progress', role: 'progressbar', 'aria-label': label, 'aria-valuemin': '0', 'aria-valuemax': '100', 'aria-valuenow': String(Math.round(value * 100)) });
  const s = new Spring(clamp(value, 0, 1), 0.0005);
  const col = rgba(Candy[accent] ?? accent);
  const alpha = () => (group ? group.opacity : 1);
  const off = stage.addLayer({
    z, visible: () => el.isConnected && el.getClientRects().length > 0 && alpha() > 0.002,
    draw(r) {
      const b = stage.rect(el);
      r.flat({ box: b, radius: b.h / 2, color: stage.t.track, alpha: alpha() });
      const w = Math.max(b.h, b.w * clamp(s.value, 0, 1));
      if (s.value > 0.001) r.flat({ box: { ...b, w }, radius: b.h / 2, color: col, alpha: alpha() });
    },
  });
  const unTick = stage.addTicker((dt) => s.step(dt));
  return {
    el,
    set(v) {
      v = clamp(v, 0, 1);
      el.setAttribute('aria-valuenow', String(Math.round(v * 100)));
      s.animateTo(v, { damping: 1, stiffness: motion.stiffness(170), threshold: 0.0005 });
      stage.wake();
    },
    destroy() { off(); unTick(); el.remove(); },
  };
}
