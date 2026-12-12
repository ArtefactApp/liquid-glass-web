// WebGL2 frame renderer. The frame is an offscreen texture; every glass element draws into it back to
// front, and refracts what is already there: before drawing, its region is copied out of the frame
// ("grab"), blurred, and handed to the glass shader. That is how the app's layer backdrops stack
// (a chip inside a card refracts the card), without a separate pass per component type.
import { VERT, BLIT, BLUR, SURFACE, FLAT, SHADOW, LIQUID, INK } from './shaders.js';

const SNAP = 32; // scratch textures come in multiples of this, so a pressed (scaled) control reuses its textures
// A strided blur reads a coarse mip level, whose texels average pixels up to this far past the point sampled. The
// region a glass reads is widened by it, so the stage redraws (and keeps) everything the blur can see.
const MIP_REACH = 16;
const reachOf = (s) => (s.refA || 0) + (s.blur || 0) * 3 + MIP_REACH + 6;

export class FrameRenderer {
  constructor(canvas) {
    const gl = canvas.getContext('webgl2', { alpha: false, antialias: false, premultipliedAlpha: true, preserveDrawingBuffer: true });
    if (!gl) throw new Error('WebGL2 is not available');
    this.gl = gl;
    this.canvas = canvas;
    this.vao = gl.createVertexArray();
    this.prog = {
      blit: this.#program(BLIT), blur: this.#program(BLUR), surface: this.#program(SURFACE),
      flat: this.#program(FLAT), shadow: this.#program(SHADOW), liquid: this.#program(LIQUID), ink: this.#program(INK),
    };
    // every sampler is texture unit 0: set once here, not on every draw
    for (const k of ['blit', 'blur', 'surface', 'liquid', 'ink']) {
      gl.useProgram(this.prog[k].p);
      gl.uniform1i(gl.getUniformLocation(this.prog[k].p, 'uSrc'), 0);
    }
    this.pool = new Map();
    this.W = 0;
    this.H = 0;
    this.scissor = null; // the part of the frame being redrawn, or null for all of it
    this.inkTex = new Map(); // id -> { tex, w, h }: rasterised text and icons
    this.bcache = new Map(); // layer command -> its last blurred backdrop, reused while nothing below it changes
    this.stats = { passes: 0, grabs: 0, hits: 0 };
  }

  #program(frag) {
    const gl = this.gl;
    const compile = (type, src) => {
      const s = gl.createShader(type);
      gl.shaderSource(s, src);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
        throw new Error(gl.getShaderInfoLog(s) + '\n' + src.split('\n').map((l, i) => `${i + 1}: ${l}`).join('\n'));
      }
      return s;
    };
    const p = gl.createProgram();
    gl.attachShader(p, compile(gl.VERTEX_SHADER, VERT));
    gl.attachShader(p, compile(gl.FRAGMENT_SHADER, frag));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    return { p, loc: new Map() };
  }

  #set(prog, name, v) {
    const gl = this.gl;
    let l = prog.loc.get(name);
    if (l === undefined) { l = gl.getUniformLocation(prog.p, name); prog.loc.set(name, l); }
    if (l === null) return;
    if (typeof v === 'number') gl.uniform1f(l, v);
    else if (v.length > 4) gl.uniform1fv(l, v);
    else if (v.length === 2) gl.uniform2f(l, v[0], v[1]);
    else if (v.length === 3) gl.uniform3f(l, v[0], v[1], v[2]);
    else gl.uniform4f(l, v[0], v[1], v[2], v[3]);
  }

  #tex(w, h, levels = 1, mips = false) {
    const gl = this.gl;
    const t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texStorage2D(gl.TEXTURE_2D, levels, gl.RGBA8, w, h);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, mips ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return t;
  }

  #fbo(tex) {
    const gl = this.gl;
    const f = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, f);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    return f;
  }

  resize(W, H) {
    const gl = this.gl;
    if (this.frameTex) { gl.deleteTexture(this.frameTex); gl.deleteFramebuffer(this.frameFbo); gl.deleteTexture(this.sceneTex); gl.deleteTexture(this.baseTex); }
    for (const s of this.pool.values()) this.#free(s);
    this.pool.clear();
    this.clearCache();
    this.W = this.canvas.width = W;
    this.H = this.canvas.height = H;
    this.frameTex = this.#tex(W, H);
    this.frameFbo = this.#fbo(this.frameTex);
    this.sceneTex = this.#tex(W, H);
    this.baseTex = this.#tex(W, H); // the frame as it stood under an overlay's scrim (see saveBase)
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  #free(s) {
    const gl = this.gl;
    for (const t of [s.grab, s.tmp, s.blur]) gl.deleteTexture(t);
    for (const f of [s.tmpFbo, s.blurFbo]) gl.deleteFramebuffer(f);
  }

  /** Uploads the 2D scene canvas (the wall) as the frame's starting point. */
  setScene(sceneCanvas) {
    const gl = this.gl;
    gl.bindTexture(gl.TEXTURE_2D, this.sceneTex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, sceneCanvas);
    this.clearCache(); // a new wall: every kept backdrop is stale
  }

  /** Puts a 2D canvas (text or an icon, drawn at device resolution) into a texture of its own. */
  inkUpload(id, canvas) {
    const gl = this.gl;
    let t = this.inkTex.get(id);
    if (!t) {
      const tex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      t = { tex };
      this.inkTex.set(id, t);
    }
    gl.bindTexture(gl.TEXTURE_2D, t.tex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, canvas);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
  }

  inkFree(id) {
    const t = this.inkTex.get(id);
    if (t) { this.gl.deleteTexture(t.tex); this.inkTex.delete(id); }
  }

  clearCache() {
    const gl = this.gl;
    for (const e of this.bcache.values()) { gl.deleteTexture(e.tex); gl.deleteFramebuffer(e.fbo); }
    this.bcache.clear();
  }

  /** A texture of its own to keep a blurred backdrop in (the pooled scratch ones are reused by the next glass). */
  #entry(key, w, h) {
    const gl = this.gl;
    let e = this.bcache.get(key);
    if (e && (e.w !== w || e.h !== h)) { gl.deleteTexture(e.tex); gl.deleteFramebuffer(e.fbo); e = null; }
    if (!e) {
      if (this.bcache.size >= 16) {
        const [k, old] = this.bcache.entries().next().value;
        gl.deleteTexture(old.tex); gl.deleteFramebuffer(old.fbo); this.bcache.delete(k);
      }
      const tex = this.#tex(w, h);
      e = { w, h, tex, fbo: this.#fbo(tex), sig: '' };
    }
    this.bcache.delete(key);
    this.bcache.set(key, e); // most recently used last
    return e;
  }

  #scratch(w, h) {
    const gl = this.gl;
    const sw = Math.min(this.W, Math.ceil(w / SNAP) * SNAP);
    const sh = Math.min(this.H, Math.ceil(h / SNAP) * SNAP);
    const key = `${sw}x${sh}`;
    let s = this.pool.get(key);
    if (s) { this.pool.delete(key); this.pool.set(key, s); return s; } // most recently used last
    if (this.pool.size >= 24) { const [oldKey, old] = this.pool.entries().next().value; this.#free(old); this.pool.delete(oldKey); }
    const levels = Math.floor(Math.log2(Math.max(sw, sh))) + 1;
    s = { sw, sh, grab: this.#tex(sw, sh, levels, true), tmp: this.#tex(sw, sh), blur: this.#tex(sw, sh) };
    s.tmpFbo = this.#fbo(s.tmp);
    s.blurFbo = this.#fbo(s.blur);
    this.pool.set(key, s);
    return s;
  }

  #state(blend) {
    const gl = this.gl;
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.frameFbo);
    gl.viewport(0, 0, this.W, this.H);
    const sc = this.scissor;
    if (sc) { gl.enable(gl.SCISSOR_TEST); gl.scissor(sc.x, sc.y, sc.w, sc.h); } else gl.disable(gl.SCISSOR_TEST);
    if (blend) { gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); } else gl.disable(gl.BLEND);
  }

  #quad(prog, rect, res, flip) {
    const gl = this.gl;
    this.#set(prog, 'uQuad', [rect.x, rect.y, rect.w, rect.h]);
    this.#set(prog, 'uRes', res);
    this.#set(prog, 'uFlip', flip ? 1 : 0);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    this.stats.passes++;
  }

  /**
   * Starts a frame from the scene. With a scissor ({x, y, w, h}, frame px) only that part is redrawn and the rest
   * of the frame keeps what it had.
   */
  begin(scissor = null, fromBase = false) {
    const gl = this.gl;
    this.stats = { passes: 0, grabs: 0, hits: 0 };
    this.scissor = scissor;
    gl.bindVertexArray(this.vao);
    this.#state(false);
    const pr = this.prog.blit;
    gl.useProgram(pr.p);
    this.#set(pr, 'uFade', this.fade ?? [0, 0]);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, fromBase ? this.baseTex : this.sceneTex);
    this.#set(pr, 'uDim', [0, 0, 0, 0]);
    this.#quad(pr, { x: 0, y: 0, w: this.W, h: this.H }, [this.W, this.H], true); // into the frame: row = window y (the scene and the kept page alike)
  }

  /**
   * Keeps the frame as it is now (everything under an overlay's scrim), in `region` or all of it, so a frame in which
   * only the scrim and the overlays change can start from it (begin(null, true)) instead of drawing the page again.
   */
  saveBase(region = null) {
    const gl = this.gl, R = region ?? { x: 0, y: 0, w: this.W, h: this.H };
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.frameFbo);
    gl.bindTexture(gl.TEXTURE_2D, this.baseTex);
    gl.copyTexSubImage2D(gl.TEXTURE_2D, 0, R.x, R.y, R.x, R.y, R.w, R.h);
  }

  /** Puts the finished frame on the canvas (only the redrawn part: the canvas keeps the rest). */
  end() {
    const gl = this.gl;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, this.W, this.H);
    gl.disable(gl.BLEND);
    const sc = this.scissor;
    // the canvas's rows run bottom-up, the frame's top-down
    if (sc) { gl.enable(gl.SCISSOR_TEST); gl.scissor(sc.x, this.H - (sc.y + sc.h), sc.w, sc.h); } else gl.disable(gl.SCISSOR_TEST);
    const pr = this.prog.blit;
    gl.useProgram(pr.p);
    this.#set(pr, 'uFade', this.fade ?? [0, 0]);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.frameTex);
    this.#set(pr, 'uDim', [0, 0, 0, 0]);
    this.#quad(pr, { x: 0, y: 0, w: this.W, h: this.H }, [this.W, this.H], false);
  }

  /** A flat rounded rectangle: spec = { box, radius, color: [r,g,b,a], alpha, xform? }. */
  flat(s) {
    const gl = this.gl;
    this.#state(true);
    const pr = this.prog.flat;
    gl.useProgram(pr.p);
    this.#set(pr, 'uFade', this.fade ?? [0, 0]);
    const xf = s.xform ?? [1, 1, 0, 0];
    this.#set(pr, 'uBox', [s.box.x, s.box.y, s.box.w, s.box.h]);
    this.#set(pr, 'uXform', xf);
    this.#set(pr, 'uRadius', s.radius);
    this.#set(pr, 'uColor', s.color);
    this.#set(pr, 'uAlpha', s.alpha ?? 1);
    const cx = s.box.x + s.box.w / 2 + xf[2], cy = s.box.y + s.box.h / 2 + xf[3];
    const hw = (s.box.w / 2) * Math.abs(xf[0]) + 2, hh = (s.box.h / 2) * Math.abs(xf[1]) + 2;
    this.#quad(pr, { x: cx - hw, y: cy - hh, w: hw * 2, h: hh * 2 }, [this.W, this.H], true);
  }

  /** A rasterised piece of text or an icon: spec = { tex, box, alpha, clip?: { x, y, w, h, r } }. */
  ink(s) {
    const t = this.inkTex.get(s.tex);
    if (!t) return;
    const gl = this.gl;
    this.#state(true);
    const pr = this.prog.ink;
    gl.useProgram(pr.p);
    this.#set(pr, 'uFade', this.fade ?? [0, 0]);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, t.tex);
    this.#set(pr, 'uBox', [s.box.x, s.box.y, s.box.w, s.box.h]);
    this.#set(pr, 'uAlpha', s.alpha);
    this.#set(pr, 'uColor', s.color ?? [1, 1, 1, 1]);
    this.#set(pr, 'uImage', s.image ? 1 : 0);
    this.#set(pr, 'uUseClip', s.clip ? (s.clip.invert ? 2 : 1) : 0);
    if (s.clip) { this.#set(pr, 'uClip', [s.clip.x, s.clip.y, s.clip.w, s.clip.h]); this.#set(pr, 'uClipR', s.clip.r); }
    this.#quad(pr, s.box, [this.W, this.H], true);
  }

  /** Dims everything drawn so far (a scrim). */
  dim(color, alpha = 1) {
    this.flat({ box: { x: 0, y: 0, w: this.W, h: this.H }, radius: 0, color, alpha });
  }

  /** A soft shadow outside a rounded rect: spec = { box, radius, blur, offset: [x,y], color, alpha }. */
  shadow(s) {
    const gl = this.gl;
    this.#state(true);
    const pr = this.prog.shadow;
    gl.useProgram(pr.p);
    this.#set(pr, 'uFade', this.fade ?? [0, 0]);
    this.#set(pr, 'uBox', [s.box.x, s.box.y, s.box.w, s.box.h]);
    this.#set(pr, 'uRadius', s.radius);
    this.#set(pr, 'uBlur', s.blur);
    this.#set(pr, 'uOffset', s.offset);
    this.#set(pr, 'uColor', s.color);
    this.#set(pr, 'uAlpha', s.alpha ?? 1);
    const m = s.blur * 2 + Math.abs(s.offset[1]) + 4;
    this.#quad(pr, { x: s.box.x - m, y: s.box.y - m, w: s.box.w + 2 * m, h: s.box.h + 2 * m }, [this.W, this.H], true);
  }

  /**
   * Copies region R out of the frame and blurs it by sigma (px). Returns { tex, region }.
   * `cache` ({ key, ok, store }) lets a big blur be kept: when `ok` (nothing below this glass has changed) and the
   * region and sigma are the same as when it was kept, the kept texture is exact and nothing is copied or blurred.
   * Only a glass that is `store`d claims an entry: one that is merely redrawn because something above it moved. A glass
   * that changes every frame (a press, a fade) would only churn textures.
   */
  #backdrop(R, sigma, cache = null) {
    const gl = this.gl;
    const x = Math.max(0, Math.floor(R.x)), y = Math.max(0, Math.floor(R.y));
    const sc = this.#scratch(Math.min(this.W - x, Math.ceil(R.w + (R.x - x))), Math.min(this.H - y, Math.ceil(R.h + (R.y - y))));
    const region = [x, y, sc.sw, sc.sh];
    const big = cache && sigma >= 0.3 && sc.sw * sc.sh >= 20000;
    const keep = big && cache.store;
    const sig = big ? `${x},${y},${sc.sw},${sc.sh},${sigma.toFixed(3)}` : '';
    if (big && cache.ok) {
      const e = this.bcache.get(cache.key);
      if (e && e.sig === sig) { this.bcache.delete(cache.key); this.bcache.set(cache.key, e); this.stats.hits++; return { tex: e.tex, region }; }
    }
    this.stats.grabs++;
    // recomputed without being kept: whatever was kept for this glass describes an older backdrop now, so drop it
    if (big && !keep && !cache.ok) { const old = this.bcache.get(cache.key); if (old) old.sig = ''; }
    const cw = Math.min(sc.sw, this.W - x), ch = Math.min(sc.sh, this.H - y);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.frameFbo);
    gl.bindTexture(gl.TEXTURE_2D, sc.grab);
    gl.copyTexSubImage2D(gl.TEXTURE_2D, 0, 0, 0, x, y, cw, ch);
    if (sigma < 0.3) return { tex: sc.grab, region };

    const stride = Math.max(1, Math.min(8, Math.floor(sigma / 2.5)));
    if (stride > 1) gl.generateMipmap(gl.TEXTURE_2D);
    const pr = this.prog.blur;
    gl.useProgram(pr.p);
    this.#set(pr, 'uFade', this.fade ?? [0, 0]);
    gl.disable(gl.BLEND);
    gl.disable(gl.SCISSOR_TEST);
    gl.viewport(0, 0, sc.sw, sc.sh);
    this.#set(pr, 'uSigma', sigma);
    this.#set(pr, 'uStride', stride);
    gl.activeTexture(gl.TEXTURE0);
    const full = { x: 0, y: 0, w: sc.sw, h: sc.sh };
    gl.bindFramebuffer(gl.FRAMEBUFFER, sc.tmpFbo);
    gl.bindTexture(gl.TEXTURE_2D, sc.grab);
    this.#set(pr, 'uDir', [1, 0]);
    this.#set(pr, 'uLod', Math.log2(stride));
    this.#quad(pr, full, [sc.sw, sc.sh], true);
    let target = sc.blurFbo, out = sc.blur;
    if (keep) { const e = this.#entry(cache.key, sc.sw, sc.sh); e.sig = sig; target = e.fbo; out = e.tex; }
    gl.bindFramebuffer(gl.FRAMEBUFFER, target);
    gl.bindTexture(gl.TEXTURE_2D, sc.tmp);
    this.#set(pr, 'uDir', [0, 1]);
    this.#set(pr, 'uLod', 0);
    this.#quad(pr, full, [sc.sw, sc.sh], true);
    return { tex: out, region };
  }

  #offFrame(b) { return b.x >= this.W || b.y >= this.H || b.x + b.w <= 0 || b.y + b.h <= 0; }

  #bounds(box, xf, reach) {
    const cx = box.x + box.w / 2 + xf[2], cy = box.y + box.h / 2 + xf[3];
    const hw = (box.w / 2) * Math.abs(xf[0]) + reach, hh = (box.h / 2) * Math.abs(xf[1]) + reach;
    return { x: cx - hw, y: cy - hh, w: hw * 2, h: hh * 2 };
  }

  /**
   * Where a command paints (`draw`) and, for glass, what else it reads (`reach`: its backdrop), in frame px.
   * The stage uses these to redraw only what a change can touch.
   */
  boundsOf(kind, s) {
    if (kind === 'flat') {
      const xf = s.xform ?? [1, 1, 0, 0];
      const cx = s.box.x + s.box.w / 2 + xf[2], cy = s.box.y + s.box.h / 2 + xf[3];
      const hw = (s.box.w / 2) * Math.abs(xf[0]) + 2, hh = (s.box.h / 2) * Math.abs(xf[1]) + 2;
      return { draw: { x: cx - hw, y: cy - hh, w: hw * 2, h: hh * 2 }, reach: null };
    }
    if (kind === 'shadow') {
      const m = s.blur * 2 + Math.abs(s.offset[1]) + 4;
      return { draw: { x: s.box.x - m, y: s.box.y - m, w: s.box.w + 2 * m, h: s.box.h + 2 * m }, reach: null };
    }
    if (kind === 'ink') return { draw: s.box, reach: null };
    if (kind === 'liquid') {
      return { draw: s.quad, reach: { x: s.quad.x - s.refA, y: s.quad.y - s.refA, w: s.quad.w + 2 * s.refA, h: s.quad.h + 2 * s.refA } };
    }
    const xf = s.xform ?? [1, 1, 0, 0];
    return { draw: this.#bounds(s.box, xf, 3), reach: this.#bounds(s.box, xf, reachOf(s)) };
  }

  /** Runs a recorded command. */
  exec(c) {
    // a clipped command (a pane's content, kept off the dock) draws only inside its clip, within the frame's scissor
    const saved = this.scissor;
    if (c.clip) {
      const b = saved ?? { x: 0, y: 0, w: this.W, h: this.H }, k = c.clip;
      const x0 = Math.max(b.x, k.x), y0 = Math.max(b.y, k.y), x1 = Math.min(b.x + b.w, k.x + k.w), y1 = Math.min(b.y + b.h, k.y + k.h);
      if (x1 <= x0 || y1 <= y0) return;
      this.scissor = { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
      if (k.fade) this.fade = [k.y + k.h - k.fade, k.y + k.h]; // it fades out over the clip's last `fade` px
    }
    try { this.#exec(c); } finally { this.scissor = saved; this.fade = null; }
  }

  #exec(c) {
    if (c.kind === 'glass') this.glass(c.spec, c.key ? { key: c.key, ok: c.cacheOk, store: c.store } : null);
    else if (c.kind === 'flat') this.flat(c.spec);
    else if (c.kind === 'shadow') this.shadow(c.spec);
    else if (c.kind === 'ink') this.ink(c.spec);
    else this.liquid(c.spec);
  }

  /** The frame as RGBA bytes, rows top-down (tests compare a partial redraw with a full one). */
  readFrame() {
    const gl = this.gl;
    const buf = new Uint8Array(this.W * this.H * 4);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.frameFbo);
    gl.readPixels(0, 0, this.W, this.H, gl.RGBA, gl.UNSIGNED_BYTE, buf);
    return buf;
  }

  /** Waits for the GPU (timing only): gl.finish() does not wait in Chromium, a pixel read-back does. */
  finish() {
    const gl = this.gl;
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.frameFbo);
    gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, this.sync ??= new Uint8Array(4));
  }

  /**
   * A glass element. spec = { box, radius, xform, blur (px sigma), refH, refA, depth, disp, ctl,
   *   tint, candyBase, wash, dim, fill, edge, edgeW, rim, rimW, rimMode, glow, glowPos, alpha }
   */
  glass(s, cache = null) {
    const gl = this.gl;
    const xf = s.xform ?? [1, 1, 0, 0];
    if (this.#offFrame(this.#bounds(s.box, xf, 3))) return; // scrolled out of the frame: nothing to draw, nothing to grab
    const R = this.#bounds(s.box, xf, reachOf(s));
    const bd = this.#backdrop(R, s.blur || 0, cache);
    this.#state(true);
    const pr = this.prog.surface;
    gl.useProgram(pr.p);
    this.#set(pr, 'uFade', this.fade ?? [0, 0]);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, bd.tex);
    const z = [0, 0, 0, 0];
    this.#set(pr, 'uRegion', bd.region);
    this.#set(pr, 'uCtl', s.ctl);
    this.#set(pr, 'uBox', [s.box.x, s.box.y, s.box.w, s.box.h]);
    this.#set(pr, 'uXform', xf);
    this.#set(pr, 'uRadius', s.radius);
    this.#set(pr, 'uRefH', s.refH || 0);
    this.#set(pr, 'uRefA', s.refA || 0);
    this.#set(pr, 'uDepth', s.depth || 0);
    this.#set(pr, 'uDisp', s.disp || 0);
    this.#set(pr, 'uTint', s.tint ?? z);
    this.#set(pr, 'uCandyBase', s.candyBase ? 1 : 0);
    this.#set(pr, 'uWash', s.wash ?? z);
    this.#set(pr, 'uDim', s.dim ?? z);
    this.#set(pr, 'uFill', s.fill ?? z);
    this.#set(pr, 'uEdge', s.edge ?? z);
    this.#set(pr, 'uEdgeW', s.edgeW ?? 1);
    this.#set(pr, 'uRim', s.rim ?? 0);
    this.#set(pr, 'uRimW', s.rimW ?? 1);
    this.#set(pr, 'uRimMode', s.rimMode ?? 0);
    this.#set(pr, 'uGlow', s.glow ?? 0);
    this.#set(pr, 'uGlowPos', s.glowPos ?? [0, 0]);
    this.#set(pr, 'uAlpha', s.alpha ?? 1);
    this.#set(pr, 'uBevel', s.bevel ?? 0);
    const n = s.shape ? s.shape.length : 0;
    this.#set(pr, 'uShapeN', n);
    if (n) { this.#set(pr, 'uShape', s.shape); this.#set(pr, 'uShapeRot', s.shapeRot ?? 0); }
    this.#quad(pr, this.#bounds(s.box, xf, 3), [this.W, this.H], true);
  }

  /** The drip morph. spec = { quad, circle, rect, rectR, k, refH, refA, depth, disp, ctl, wash, rimA, alpha, blur } */
  liquid(s) {
    const gl = this.gl;
    if (this.#offFrame(s.quad)) return;
    const R = { x: s.quad.x - s.refA, y: s.quad.y - s.refA, w: s.quad.w + 2 * s.refA, h: s.quad.h + 2 * s.refA };
    const bd = this.#backdrop(R, s.blur || 0);
    this.#state(true);
    const pr = this.prog.liquid;
    gl.useProgram(pr.p);
    this.#set(pr, 'uFade', this.fade ?? [0, 0]);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, bd.tex);
    this.#set(pr, 'uRegion', bd.region);
    this.#set(pr, 'uCtl', s.ctl);
    this.#set(pr, 'uCircle', s.circle);
    this.#set(pr, 'uRect', s.rect);
    this.#set(pr, 'uRectR', s.rectR);
    this.#set(pr, 'uK', s.k);
    this.#set(pr, 'uRefH', s.refH);
    this.#set(pr, 'uRefA', s.refA);
    this.#set(pr, 'uDepth', s.depth);
    this.#set(pr, 'uDisp', s.disp);
    this.#set(pr, 'uWash', s.wash);
    this.#set(pr, 'uRimA', s.rimA);
    this.#set(pr, 'uAlpha', s.alpha);
    this.#quad(pr, s.quad, [this.W, this.H], true);
  }
}
