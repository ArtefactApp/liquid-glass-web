// DampedDragAnimation (ui/glass/Press.kt): a value a finger drags (a toggle or slider thumb, a tab blob).
// It follows on a stiff spring, swells while held, and its velocity is tracked so it can stretch along its travel.
import { Spring, motion } from '../src/spring.js';
import { clamp } from './theme.js';

export class DampedDrag {
  /**
   * @param o { value, range: [lo, hi], pressedScale, onDragStart(), onDrag(dxPx), onDragStop(didDrag), onTap?() }
   */
  constructor(stage, el, o) {
    this.stage = stage;
    this.el = el;
    this.o = o;
    this.range = o.range ?? [0, 1];
    this.pressedScale = o.pressedScale ?? 1.5;
    this.smooth = !!o.smooth; // a swell that eases in and out, without the jelly's bounce
    const thr = o.threshold ?? 0.001;
    this.valueS = new Spring(o.value ?? 0, thr);
    this.pressS = new Spring(0, 0.001);
    this.sx = new Spring(1, 0.001);
    this.sy = new Spring(1, 0.001);
    this.velS = new Spring(0, 0.5);
    this.all = [this.valueS, this.pressS, this.sx, this.sy, this.velS];
    this.dragging = false;
    this.didDrag = false;
    this.pointerId = null;
    this.lastX = 0;
    this.releaseAfterSettle = false;
    this.unTick = stage.addTicker((dt) => this.tick(dt));
    el.addEventListener('pointerdown', (e) => this.#down(e));
    el.addEventListener('pointermove', (e) => this.#move(e));
    el.addEventListener('pointerup', (e) => this.#up(e));
    el.addEventListener('pointercancel', (e) => this.#up(e));
    el.style.touchAction = 'none';
  }

  get value() { return this.valueS.value; }
  get target() { return this.valueS.target; }
  get progress() { return (this.value - this.range[0]) / (this.range[1] - this.range[0]); }
  get pressProgress() { return clamp(this.pressS.value, 0, 1); }
  get scaleX() { return this.sx.value; }
  get scaleY() { return this.sy.value; }

  tick(dt) {
    let moving = false;
    const before = this.valueS.value;
    for (const s of this.all) moving = s.step(dt) || moving;
    const v = dt > 0 ? (this.valueS.value - before) / dt : 0;
    this.velS.value = v * 0.35 + this.velS.value * 0.65; // a smoothed speed, for the stretch along the travel
    if (this.releaseAfterSettle && !this.dragging) {
      const near = (this.range[1] - this.range[0]) * 0.025;
      if (Math.abs(this.valueS.value - this.valueS.target) < near) { this.releaseAfterSettle = false; this.release(); }
    }
    return moving || Math.abs(this.velS.value) > 0.01;
  }

  press() {
    this.pressS.animateTo(1, { damping: 1, stiffness: 1000, threshold: 0.001 });
    this.sx.animateTo(this.pressedScale, { damping: this.smooth ? 1 : motion.damping(0.6), stiffness: motion.stiffness(250), threshold: 0.001 });
    this.sy.animateTo(this.pressedScale, { damping: this.smooth ? 1 : motion.damping(0.7), stiffness: motion.stiffness(250), threshold: 0.001 });
    this.stage.wake();
  }
  release() {
    this.pressS.animateTo(0, { damping: 1, stiffness: 1000, threshold: 0.001 });
    this.sx.animateTo(1, { damping: this.smooth ? 1 : motion.damping(0.6), stiffness: motion.stiffness(250), threshold: 0.001 });
    this.sy.animateTo(1, { damping: this.smooth ? 1 : motion.damping(0.7), stiffness: motion.stiffness(250), threshold: 0.001 });
    this.stage.wake();
  }
  updateValue(v) {
    this.valueS.animateTo(clamp(v, this.range[0], this.range[1]), { damping: 1, stiffness: 1000, threshold: 0.001 });
    this.stage.wake();
  }
  /** Slides to v with the thumb swelling on the way, then lets it go (animateToValue). */
  animateToValue(v, spec = null) {
    this.press();
    if (spec) { this.valueS.animateTo(clamp(v, this.range[0], this.range[1]), spec); this.stage.wake(); } else this.updateValue(v);
    this.releaseAfterSettle = true;
  }

  #down(e) {
    if (this.pointerId !== null) return;
    this.el.setPointerCapture(e.pointerId);
    this.pointerId = e.pointerId;
    this.dragging = true;
    this.didDrag = false;
    this.lastX = e.clientX;
    this.releaseAfterSettle = false;
    this.o.onDragStart?.(e);
    this.press();
  }
  #move(e) {
    if (this.pointerId !== e.pointerId) return;
    const dx = (e.clientX - this.lastX) * this.stage.dpr;
    this.lastX = e.clientX;
    if (dx !== 0) this.didDrag = true;
    this.o.onDrag?.(dx, e);
    this.stage.wake();
  }
  #up(e) {
    if (this.pointerId !== e.pointerId) return;
    this.pointerId = null;
    this.dragging = false;
    this.o.onDragStop?.(this.didDrag, e);
    this.release();
  }
}
