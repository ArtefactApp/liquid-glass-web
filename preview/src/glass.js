// WebGL2 renderer for the glass: one canvas, the scene drawn first, then each glass shape on top.
import { VERT, BLIT, BLUR, CIRCLE, LIQUID } from './shaders.js';

export class GlassRenderer {
  constructor(canvas) {
    const gl = canvas.getContext('webgl2', { alpha: false, antialias: false, premultipliedAlpha: true, preserveDrawingBuffer: true });
    if (!gl) throw new Error('WebGL2 is not available');
    this.gl = gl;
    this.canvas = canvas;
    this.vao = gl.createVertexArray();
    this.programs = {
      blit: this.#program(BLIT),
      blur: this.#program(BLUR),
      circle: this.#program(CIRCLE),
      liquid: this.#program(LIQUID),
    };
    this.W = 0;
    this.H = 0;
  }

  #program(frag) {
    const gl = this.gl;
    const sh = (type, src) => {
      const s = gl.createShader(type);
      gl.shaderSource(s, src);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) + '\n' + src.split('\n').map((l, i) => `${i + 1}: ${l}`).join('\n'));
      return s;
    };
    const p = gl.createProgram();
    gl.attachShader(p, sh(gl.VERTEX_SHADER, VERT));
    gl.attachShader(p, sh(gl.FRAGMENT_SHADER, frag));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    return { p, loc: new Map() };
  }

  #u(prog, name) {
    let l = prog.loc.get(name);
    if (l === undefined) {
      l = this.gl.getUniformLocation(prog.p, name);
      prog.loc.set(name, l);
    }
    return l;
  }

  #texture(w, h, mips = false) {
    const gl = this.gl;
    const t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, mips ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return t;
  }

  #target(tex) {
    const gl = this.gl;
    const f = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, f);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    return f;
  }

  resize(W, H) {
    const gl = this.gl;
    this.W = this.canvas.width = W;
    this.H = this.canvas.height = H;
    for (const k of ['sceneTex', 'tmpTex', 'blurTex']) if (this[k]) gl.deleteTexture(this[k]);
    for (const k of ['tmpFbo', 'blurFbo']) if (this[k]) gl.deleteFramebuffer(this[k]);
    this.sceneTex = this.#texture(W, H, true);
    this.tmpTex = this.#texture(W, H);
    this.blurTex = this.#texture(W, H);
    this.tmpFbo = this.#target(this.tmpTex);
    this.blurFbo = this.#target(this.blurTex);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  setScene(sceneCanvas) {
    const gl = this.gl;
    gl.bindTexture(gl.TEXTURE_2D, this.sceneTex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, sceneCanvas);
    gl.generateMipmap(gl.TEXTURE_2D);
  }

  #quad(prog, rect, flip) {
    const gl = this.gl;
    gl.uniform4f(this.#u(prog, 'uQuad'), rect.x, rect.y, rect.w, rect.h);
    gl.uniform2f(this.#u(prog, 'uRes'), this.W, this.H);
    gl.uniform1f(this.#u(prog, 'uFlip'), flip ? 1 : 0);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }

  /** Clears the frame to the scene. */
  begin() {
    const gl = this.gl;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, this.W, this.H);
    gl.disable(gl.BLEND);
    gl.disable(gl.SCISSOR_TEST);
    gl.bindVertexArray(this.vao);
    const pr = this.programs.blit;
    gl.useProgram(pr.p);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.sceneTex);
    gl.uniform1i(this.#u(pr, 'uSrc'), 0);
    this.#quad(pr, { x: 0, y: 0, w: this.W, h: this.H }, false);
  }

  /** The scene blurred by sigma (device px) inside region; returns the texture to refract. */
  blur(sigma, region) {
    if (sigma < 0.3) return this.sceneTex;
    const gl = this.gl;
    const stride = Math.max(1, Math.min(8, Math.floor(sigma / 2.5)));
    const r = Math.min(24, Math.ceil((sigma * 3) / stride)) * stride;
    const clip = (q) => {
      const x = Math.max(0, Math.floor(q.x));
      const y = Math.max(0, Math.floor(q.y));
      return { x, y, w: Math.min(this.W, Math.ceil(q.x + q.w)) - x, h: Math.min(this.H, Math.ceil(q.y + q.h)) - y };
    };
    const r1 = clip({ x: region.x - r, y: region.y - r, w: region.w + 2 * r, h: region.h + 2 * r });
    const r2 = clip(region);
    const pr = this.programs.blur;
    gl.useProgram(pr.p);
    gl.disable(gl.BLEND);
    gl.enable(gl.SCISSOR_TEST);
    gl.viewport(0, 0, this.W, this.H);
    gl.uniform1i(this.#u(pr, 'uSrc'), 0);
    gl.uniform1f(this.#u(pr, 'uSigma'), sigma);
    gl.uniform1f(this.#u(pr, 'uStride'), stride);
    gl.activeTexture(gl.TEXTURE0);

    gl.bindFramebuffer(gl.FRAMEBUFFER, this.tmpFbo);
    gl.scissor(r1.x, r1.y, r1.w, r1.h); // offscreen target: memory row = window y
    gl.bindTexture(gl.TEXTURE_2D, this.sceneTex);
    gl.uniform2f(this.#u(pr, 'uDir'), 1, 0);
    gl.uniform1f(this.#u(pr, 'uLod'), Math.log2(stride));
    this.#quad(pr, r1, true);

    gl.bindFramebuffer(gl.FRAMEBUFFER, this.blurFbo);
    gl.scissor(r2.x, r2.y, r2.w, r2.h);
    gl.bindTexture(gl.TEXTURE_2D, this.tmpTex);
    gl.uniform2f(this.#u(pr, 'uDir'), 0, 1);
    gl.uniform1f(this.#u(pr, 'uLod'), 0);
    this.#quad(pr, r2, true);

    gl.disable(gl.SCISSOR_TEST);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return this.blurTex;
  }

  #glassState(prog, src) {
    const gl = this.gl;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, this.W, this.H);
    gl.useProgram(prog.p);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, src);
    gl.uniform1i(this.#u(prog, 'uSrc'), 0);
  }

  /** A glass control: p = { box, xform, radius, refH, refA, depth, disp, ctl, rim, rimW, glow, glowPos, alpha }. */
  drawCircle(src, p) {
    const gl = this.gl;
    const pr = this.programs.circle;
    this.#glassState(pr, src);
    gl.uniform4f(this.#u(pr, 'uBox'), p.box.x, p.box.y, p.box.w, p.box.h);
    gl.uniform4f(this.#u(pr, 'uXform'), p.xform[0], p.xform[1], p.xform[2], p.xform[3]);
    gl.uniform1f(this.#u(pr, 'uRadius'), p.radius);
    gl.uniform1f(this.#u(pr, 'uRefH'), p.refH);
    gl.uniform1f(this.#u(pr, 'uRefA'), p.refA);
    gl.uniform1f(this.#u(pr, 'uDepth'), p.depth);
    gl.uniform1f(this.#u(pr, 'uDisp'), p.disp);
    gl.uniform3f(this.#u(pr, 'uCtl'), p.ctl[0], p.ctl[1], p.ctl[2]);
    gl.uniform1f(this.#u(pr, 'uRim'), p.rim);
    gl.uniform1f(this.#u(pr, 'uRimW'), p.rimW);
    gl.uniform1f(this.#u(pr, 'uGlow'), p.glow);
    gl.uniform2f(this.#u(pr, 'uGlowPos'), p.glowPos[0], p.glowPos[1]);
    gl.uniform1f(this.#u(pr, 'uAlpha'), p.alpha);
    const cx = p.box.x + p.box.w / 2 + p.xform[2];
    const cy = p.box.y + p.box.h / 2 + p.xform[3];
    const hw = (p.box.w / 2) * Math.abs(p.xform[0]) + 3;
    const hh = (p.box.h / 2) * Math.abs(p.xform[1]) + 3;
    this.#quad(pr, { x: cx - hw, y: cy - hh, w: hw * 2, h: hh * 2 }, false);
  }

  /** The drip morph: p = { quad, circle, rect, rectR, k, refH, refA, depth, disp, ctl, wash, rimA, alpha }. */
  drawLiquid(src, p) {
    const gl = this.gl;
    const pr = this.programs.liquid;
    this.#glassState(pr, src);
    gl.uniform3f(this.#u(pr, 'uCircle'), p.circle[0], p.circle[1], p.circle[2]);
    gl.uniform4f(this.#u(pr, 'uRect'), p.rect[0], p.rect[1], p.rect[2], p.rect[3]);
    gl.uniform1f(this.#u(pr, 'uRectR'), p.rectR);
    gl.uniform1f(this.#u(pr, 'uK'), p.k);
    gl.uniform1f(this.#u(pr, 'uRefH'), p.refH);
    gl.uniform1f(this.#u(pr, 'uRefA'), p.refA);
    gl.uniform1f(this.#u(pr, 'uDepth'), p.depth);
    gl.uniform1f(this.#u(pr, 'uDisp'), p.disp);
    gl.uniform3f(this.#u(pr, 'uCtl'), p.ctl[0], p.ctl[1], p.ctl[2]);
    gl.uniform4f(this.#u(pr, 'uWash'), p.wash[0], p.wash[1], p.wash[2], p.wash[3]);
    gl.uniform1f(this.#u(pr, 'uRimA'), p.rimA);
    gl.uniform1f(this.#u(pr, 'uAlpha'), p.alpha);
    this.#quad(pr, p.quad, false);
  }
}
