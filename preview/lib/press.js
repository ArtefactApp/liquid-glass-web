// The glass press (ui/glass/Press.kt InteractiveHighlight + liquidPressTransform): a swell under the
// finger, a lean toward a dragging finger, a one-swing jiggle on release, a light that follows the touch.
// One PressController per control; it owns the springs and reports the transform the glass draws with.
import { Spring, motion, springs, WOBBLE_KICK, PRESS_KICK, MIN_PRESS_MS } from '../src/spring.js';
import { clamp, mix } from './theme.js';

// Apple's glass swells a few percent under a dragging finger and never balloons: past a short drag the stretch
// stops growing. tanh is linear for small drags, so a light drag feels exactly as before.
const MAX_DRAG_STRETCH = 0.08;
const softCap = (v) => MAX_DRAG_STRETCH * Math.tanh(v / MAX_DRAG_STRETCH);
// and it leans toward the finger by at most this fraction of its smaller side
const MAX_LEAN = 0.3;

export class PressController {
  /**
   * @param stage the GlassStage
   * @param el the element that takes the pointer
   * @param o { getSizeDp: () => [w, h], onClick, onLongClick? }
   */
  constructor(stage, el, o) {
    this.stage = stage;
    this.el = el;
    this.o = o;
    this.press = new Spring(0, 0.001);
    this.glow = new Spring(0, 0.001);
    this.wobble = new Spring(0, 0.001);
    this.px = new Spring(0, 0.01);
    this.py = new Spring(0, 0.01);
    this.all = [this.press, this.glow, this.wobble, this.px, this.py];
    this.start = { x: 0, y: 0 };
    this.downAt = 0;
    this.pointerId = null;
    this.slopped = false;
    this.enabled = true;
    this.unTick = stage.addTicker((dt) => this.tick(dt));
    el.addEventListener('pointerdown', (e) => this.#down(e));
    el.addEventListener('pointermove', (e) => this.#move(e));
    el.addEventListener('pointerup', (e) => this.#up(e, false));
    el.addEventListener('pointercancel', (e) => this.#up(e, true));
    el.addEventListener('keydown', (e) => {
      if (!this.enabled) return;
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); this.tap(); }
    });
    el.style.touchAction = 'none';
  }

  tick(dt) {
    let moving = false;
    for (const s of this.all) moving = s.step(dt) || moving;
    return moving;
  }

  local(e) {
    const r = this.el.getBoundingClientRect();
    const d = this.stage.dpr;
    return { x: (e.clientX - r.left) * d, y: (e.clientY - r.top) * d };
  }

  #down(e) {
    if (!this.enabled || this.pointerId !== null) return;
    this.el.setPointerCapture(e.pointerId);
    this.pointerId = e.pointerId;
    this.slopped = false;
    this.downAt = performance.now();
    this.start = this.local(e);
    this.px.snapTo(this.start.x);
    this.py.snapTo(this.start.y);
    this.press.animateTo(1, springs.pressIn());
    this.glow.animateTo(1, springs.glowIn());
    this.wobble.animateTo(0, { ...springs.wobble(), velocity: -PRESS_KICK });
    this.stage.wake();
    this.o.onDown?.(e);
  }

  #move(e) {
    if (this.pointerId !== e.pointerId) return;
    const q = this.local(e);
    this.px.snapTo(q.x);
    this.py.snapTo(q.y);
    if (Math.hypot(q.x - this.start.x, q.y - this.start.y) > 8 * this.stage.u) this.slopped = true;
    this.stage.wake();
    this.o.onMove?.(e, q);
  }

  #up(e, cancelled) {
    if (this.pointerId !== e.pointerId) return;
    this.pointerId = null;
    const r = this.el.getBoundingClientRect();
    const inside = e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom;
    const click = !cancelled && inside;
    this.o.onUp?.(e, click);
    if (click) this.o.onClick?.(e);
    this.release();
  }

  /** The release: after the minimum press, the jiggle, the swell going back, the light fading. */
  release() {
    const held = performance.now() - this.downAt;
    setTimeout(() => {
      const kick = WOBBLE_KICK * clamp(motion.style.wobble, 0, 3) * clamp(this.press.value, 0, 1.1);
      this.wobble.animateTo(0, { ...springs.wobble(), velocity: kick });
      this.press.animateTo(0, springs.pressOut());
      this.glow.animateTo(0, springs.glowOut());
      this.px.animateTo(this.start.x, springs.position());
      this.py.animateTo(this.start.y, springs.position());
      this.stage.wake();
    }, Math.max(0, MIN_PRESS_MS - held));
    this.stage.wake();
  }

  /** A keyboard activation: the same press, no finger. */
  tap() {
    const b = this.el.getBoundingClientRect();
    this.start = { x: (b.width / 2) * this.stage.dpr, y: (b.height / 2) * this.stage.dpr };
    this.downAt = performance.now();
    this.px.snapTo(this.start.x);
    this.py.snapTo(this.start.y);
    this.press.animateTo(1, springs.pressIn());
    this.glow.animateTo(1, springs.glowIn());
    this.o.onClick?.(null);
    this.release();
  }

  /** Settles at once (an overlay opened by this press): critically damped, about 150 ms. */
  settle() {
    this.press.animateTo(0, springs.settle());
    this.wobble.animateTo(0, springs.settle());
    this.glow.animateTo(0, springs.settle());
    this.px.snapTo(this.start.x);
    this.py.snapTo(this.start.y);
    this.stage.wake();
  }

  /** The layer transform [sx, sy, tx, ty] in device px for a control of size w x h dp (liquidPressTransform). */
  transform() {
    const [w, h] = this.o.getSizeDp();
    const u = this.stage.u;
    const m = motion.style;
    const progress = this.press.value;
    const scale = mix(1, 1 + (4 * clamp(m.press, 0, 2.5)) / h, progress);
    const offX = (this.px.value - this.start.x) / u;
    const offY = (this.py.value - this.start.y) / u;
    const stretch = clamp(m.stretch, 0, 2.5);
    const k = 0.05 * stretch;
    const maxOff = Math.min(w, h) * MAX_LEAN;
    const maxDim = Math.max(w, h);
    const tx = maxOff * Math.tanh((k * offX) / maxOff);
    const ty = maxOff * Math.tanh((k * offY) / maxOff);
    const maxDrag = (4 * stretch) / h;
    const ang = Math.atan2(offY, offX);
    const wb = this.wobble.value;
    const wobX = wb * Math.min(2.5 / w, 0.045);
    const wobY = wb * Math.min(2.5 / h, 0.045);
    const sx = scale + softCap(maxDrag * Math.abs((Math.cos(ang) * offX) / maxDim) * Math.min(w / h, 1)) + wobX;
    const sy = scale + softCap(maxDrag * Math.abs((Math.sin(ang) * offY) / maxDim) * Math.min(h / w, 1)) - wobY;
    return [sx, sy, tx * u, ty * u];
  }

  get glowValue() { return clamp(this.glow.value, 0, 1); }
  get glowPos() { return [this.px.value, this.py.value]; }
}
