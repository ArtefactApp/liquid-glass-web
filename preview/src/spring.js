// Springs and motion settings, ported from the Artefact app (ui/glass/Motion.kt, Press.kt).
//
// Compose's spring(dampingRatio, stiffness) is a unit-mass damped oscillator:
//     x'' = -k (x - target) - 2 ζ √k x'
// so it has an exact solution. Stepping that solution (not an Euler approximation) keeps the web
// motion identical to the app's for the same two numbers, at any frame rate.

export class Spring {
  constructor(value = 0, threshold = 0.001) {
    this.value = value;
    this.velocity = 0;
    this.target = value;
    this.damping = 1;
    this.stiffness = 200;
    this.threshold = threshold;
    this.running = false;
  }

  /** Compose's Animatable.animateTo(target, spring(...), initialVelocity). Velocity is kept unless one is given. */
  animateTo(target, { damping = 1, stiffness = 200, threshold = this.threshold, velocity } = {}) {
    this.target = target;
    this.damping = damping;
    this.stiffness = stiffness;
    this.threshold = threshold;
    if (velocity !== undefined) this.velocity = velocity;
    this.running = true;
  }

  snapTo(v) {
    this.value = v;
    this.target = v;
    this.velocity = 0;
    this.running = false;
  }

  /** Advance by dt seconds. Returns true while still moving. */
  step(dt) {
    if (!this.running) return false;
    const k = this.stiffness;
    const z = this.damping;
    const w0 = Math.sqrt(k);
    const y0 = this.value - this.target;
    const v0 = this.velocity;
    let y;
    let v;
    if (z < 1) {
      const wd = w0 * Math.sqrt(1 - z * z);
      const e = Math.exp(-z * w0 * dt);
      const c = Math.cos(wd * dt);
      const s = Math.sin(wd * dt);
      const b = (v0 + z * w0 * y0) / wd;
      y = e * (y0 * c + b * s);
      v = e * (v0 * c - ((z * w0 * v0 + k * y0) / wd) * s);
    } else {
      const e = Math.exp(-w0 * dt);
      const b = v0 + w0 * y0;
      y = e * (y0 + b * dt);
      v = e * (v0 - w0 * b * dt);
    }
    this.value = this.target + y;
    this.velocity = v;
    // Compose's rest test: displacement under the threshold and velocity under 62.5 x the threshold
    if (Math.abs(y) < this.threshold && Math.abs(v) < this.threshold * 62.5) {
      this.value = this.target;
      this.velocity = 0;
      this.running = false;
    }
    return this.running;
  }
}

// MotionStyle presets, as in Motion.kt. The app ships Bouncy as its default.
export const MOTION_STYLES = {
  calm: { bounce: 0.2, speed: 1.45, press: 0.6, wobble: 0, stretch: 0.5, bloom: 0.5 },
  normal: { bounce: 0.5, speed: 1, press: 1, wobble: 1, stretch: 1, bloom: 1 },
  bouncy: { bounce: 0.75, speed: 0.92, press: 1.3, wobble: 1.6, stretch: 1.2, bloom: 1.2 },
  jelly: { bounce: 0.95, speed: 0.82, press: 1.6, wobble: 2.2, stretch: 1.5, bloom: 1.5 },
};

const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));

export const motion = {
  style: MOTION_STYLES.bouncy,
  /** A designed damping ratio at the user's bounce: 1.6x calmer at 0, 0.4x springier at 1. */
  damping(designed) {
    return clamp(designed * (1 + (0.5 - this.style.bounce) * 1.2), 0.12, 0.98);
  },
  stiffness(designed) {
    return designed * clamp(this.style.speed, 0.4, 2.5);
  },
};

// The named springs the glass uses (Motion.kt GlassMotion, Press.kt InteractiveHighlight).
export const springs = {
  morphOpen: () => ({ damping: Math.max(motion.damping(0.6), 0.3), stiffness: motion.stiffness(150), threshold: 0.001 }),
  morphClose: () => ({ damping: 1, stiffness: motion.stiffness(150), threshold: 0.01 }),
  morphChosen: () => ({ damping: 1, stiffness: motion.stiffness(300), threshold: 0.03 }),
  pressIn: () => ({ damping: motion.damping(0.66), stiffness: motion.stiffness(620), threshold: 0.001 }),
  pressOut: () => ({ damping: motion.damping(0.5), stiffness: motion.stiffness(380), threshold: 0.001 }),
  position: () => ({ damping: motion.damping(0.52), stiffness: motion.stiffness(360), threshold: 0.01 }),
  wobble: () => ({ damping: motion.damping(0.42), stiffness: motion.stiffness(420), threshold: 0.001 }),
  glowIn: () => ({ damping: 1, stiffness: motion.stiffness(900), threshold: 0.001 }),
  glowOut: () => ({ damping: 1, stiffness: motion.stiffness(380), threshold: 0.001 }),
  settle: () => ({ damping: 1, stiffness: 1400, threshold: 0.004 }),
  rowIn: () => ({ damping: 1, stiffness: 1800, threshold: 0.0005 }),
  rowOut: () => ({ damping: 1, stiffness: 420, threshold: 0.0005 }),
};

export const WOBBLE_KICK = 34; // initial velocity of the release jiggle
export const PRESS_KICK = 10; // and of the press-down dip
export const MIN_PRESS_MS = 90; // a quick tap is held this long so the press is seen
export const ROW_PRESSED_SCALE = 0.97;
