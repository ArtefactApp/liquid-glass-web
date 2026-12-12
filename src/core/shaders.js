// GLSL ES 3.00 ports of the Artefact app's glass shaders (library version).
//
// The refraction lens and rim highlight are adapted from AndroidLiquidGlass by Kyant0
//   https://github.com/Kyant0/AndroidLiquidGlass   (Apache License 2.0, Copyright 2025 Kyant)
//   backdrop/.../Shaders.kt, effects/ColorFilter.kt
// The liquid morph and the press glow are Artefact's own: ui/glass/LiquidMorph.kt, ui/glass/Press.kt.
//
// Glass here refracts what has ALREADY been drawn under it (the frame so far), which is how the app's
// layer backdrops stack: each glass element is handed a copy of its region (`uSrc`, located by `uRegion`).

export const VERT = `#version 300 es
uniform vec4 uQuad;   // x, y, w, h in px of the target
uniform vec2 uRes;    // size of the target
uniform float uFlip;  // 1 for offscreen targets (row 0 = top, same as the frame)
out vec2 vPos;
void main() {
  vec2 c = vec2(float(gl_VertexID & 1), float((gl_VertexID >> 1) & 1));
  vec2 pos = uQuad.xy + c * uQuad.zw;
  vPos = pos;
  vec2 ndc = pos / uRes * 2.0 - 1.0;
  ndc.y = uFlip > 0.5 ? ndc.y : -ndc.y;
  gl_Position = vec4(ndc, 0.0, 1.0);
}`;

// Draws a texture 1:1, optionally under a flat dim (a dialog's scrim)
export const BLIT = `#version 300 es
precision highp float;
in vec2 vPos;
out vec4 outColor;
uniform sampler2D uSrc;
uniform vec2 uRes;
uniform vec4 uDim;
void main() {
  vec3 c = textureLod(uSrc, vPos / uRes, 0.0).rgb;
  outColor = vec4(mix(c, uDim.rgb, uDim.a), 1.0);
}`;

// A rasterised piece of text or an icon (premultiplied), drawn over the frame at a box, optionally clipped to a rounded
// rectangle (the tab bar's tinted labels, the drip menu's rows while it pours).
export const INK = `#version 300 es
precision highp float;
in vec2 vPos;
out vec4 outColor;
uniform sampler2D uSrc;
uniform vec4 uBox;     // where the picture goes: x, y, w, h in frame px
uniform float uAlpha;
uniform vec2 uFade;      // a band (frame px, top to bottom) over which the draw fades out: a clipped pane's bottom edge
float fadeAt(float y) { return uFade.y > uFade.x ? 1.0 - smoothstep(uFade.x, uFade.y, y) : 1.0; }
uniform float uUseClip;
uniform vec4 uClip;    // x, y, w, h
uniform float uClipR;
uniform vec4 uColor;   // the ink's colour (straight alpha); the picture is a white mask
uniform float uImage;  // 1: the picture is drawn in its own colours (premultiplied), not as a mask
void main() {
  vec2 uv = (vPos - uBox.xy) / uBox.zw;
  vec4 c = texture(uSrc, uv);
  float m = 1.0;
  if (uUseClip > 0.5) {
    vec2 q = abs(vPos - (uClip.xy + uClip.zw * 0.5)) - (uClip.zw * 0.5 - vec2(uClipR));
    float d = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - uClipR;
    m = clamp(0.5 - d, 0.0, 1.0);
    if (uUseClip > 1.5) m = 1.0 - m; // 2: keep what is outside
  }
  outColor = (uImage > 0.5 ? c * (uAlpha * m) : vec4(uColor.rgb, 1.0) * (c.a * uColor.a * uAlpha * m)) * fadeAt(vPos.y);
}`;

// Separable gaussian in region space. uStride spaces the taps; uLod picks the mip that already
// averages the skipped texels, so a wide blur costs a handful of taps and does not alias.
export const BLUR = `#version 300 es
precision highp float;
in vec2 vPos;
out vec4 outColor;
uniform sampler2D uSrc;
uniform vec2 uRes;
uniform vec2 uDir;
uniform float uSigma;
uniform float uStride;
uniform float uLod;
void main() {
  vec2 uv = vPos / uRes;
  float s = max(uSigma, 0.001);
  int r = int(min(ceil(s * 3.0 / uStride), 24.0));
  vec3 acc = textureLod(uSrc, uv, uLod).rgb;
  float wsum = 1.0;
  for (int i = 1; i <= 24; i++) {
    if (i > r) break;
    float x = float(i) * uStride;
    float w = exp(-0.5 * x * x / (s * s));
    vec2 o = uDir * x / uRes;
    acc += w * (textureLod(uSrc, uv + o, uLod).rgb + textureLod(uSrc, uv - o, uLod).rgb);
    wsum += 2.0 * w;
  }
  outColor = vec4(acc / wsum, 1.0);
}`;

const SDF = `
float sdRoundedRect(vec2 c, vec2 hs, float r) {
  vec2 q = abs(c) - (hs - vec2(r));
  float outside = length(max(q, 0.0)) - r;
  float inside = min(max(q.x, q.y), 0.0);
  return outside + inside;
}
vec2 gradSdRoundedRect(vec2 c, vec2 hs, float r) {
  vec2 q = abs(c) - (hs - vec2(r));
  // never sign(0) or a zero-length normalise: on a capsule's centre line (radius = half its height) both happen, and
  // the NaN they give survives being multiplied by zero, a black hairline along the middle
  vec2 sg = vec2(c.x < 0.0 ? -1.0 : 1.0, c.y < 0.0 ? -1.0 : 1.0);
  if (q.x >= 0.0 || q.y >= 0.0) {
    vec2 m = max(q, 0.0);
    float l = length(m);
    return l > 1e-5 ? sg * m / l : (q.x > q.y ? vec2(sg.x, 0.0) : vec2(0.0, sg.y));
  } else {
    float gx = step(q.y, q.x);
    return sg * vec2(gx, 1.0 - gx);
  }
}
float circleMap(float x) { return 1.0 - sqrt(max(1.0 - x * x, 0.0)); }
`;

const GLASS_COMMON = `
${SDF}
uniform sampler2D uSrc;
uniform vec4 uRegion;  // where uSrc sits in frame px (x, y, w, h)
uniform vec3 uCtl;     // brightness, contrast, saturation

// Android's colour matrix (effects/ColorFilter.kt): rows [cr+cs cg cb] [cr cg+cs cb] [cr cg cb+cs], offset t
vec3 colorControls(vec3 c) {
  float invSat = 1.0 - uCtl.z;
  vec3 lw = vec3(0.213, 0.715, 0.072) * invSat;
  vec3 cr = uCtl.y * lw;
  float cs = uCtl.y * uCtl.z;
  float t = 0.5 - uCtl.y * 0.5 + uCtl.x;
  return clamp(vec3(
    dot(vec3(cr.x + cs, cr.y, cr.z), c),
    dot(vec3(cr.x, cr.y + cs, cr.z), c),
    dot(vec3(cr.x, cr.y, cr.z + cs), c)) + t, 0.0, 1.0);
}
vec3 fetch(vec2 p) { return colorControls(textureLod(uSrc, (p - uRegion.xy) / uRegion.zw, 0.0).rgb); }

// BlendMode.Hue (W3C non-separable): the source's hue at the backdrop's saturation and luminance
float lumOf(vec3 c) { return dot(c, vec3(0.3, 0.59, 0.11)); }
vec3 clipColor(vec3 c) {
  float l = lumOf(c), n = min(min(c.r, c.g), c.b), x = max(max(c.r, c.g), c.b);
  if (n < 0.0) c = l + (c - l) * l / (l - n);
  if (x > 1.0) c = l + (c - l) * (1.0 - l) / (x - l);
  return c;
}
vec3 setLum(vec3 c, float l) { return clipColor(c + (l - lumOf(c))); }
float satOf(vec3 c) { return max(max(c.r, c.g), c.b) - min(min(c.r, c.g), c.b); }
vec3 setSat(vec3 c, float s) {
  float mx = max(max(c.r, c.g), c.b), mn = min(min(c.r, c.g), c.b);
  if (mx <= mn) return vec3(0.0);
  return (c - mn) * s / (mx - mn);
}
vec3 hueBlend(vec3 cb, vec3 cs) { return setLum(setSat(cs, satOf(cb)), lumOf(cb)); }
`;

// A glass control or surface: Kyant's rounded-rect refraction with dispersion, the colour controls,
// then the surface layers in the order Buttons.kt / Surfaces.kt draw them (candy tint, wash, fill),
// the 45 degree rim highlight and the press glow, added. uXform is the press transform of the layer.
export const SURFACE = `#version 300 es
precision highp float;
in vec2 vPos;
out vec4 outColor;
${GLASS_COMMON}
uniform vec4 uBox;       // the layer, in frame px
uniform vec4 uXform;     // scaleX, scaleY, translateX, translateY
uniform float uRadius;
uniform float uRefH;
uniform float uRefA;
uniform float uDepth;
uniform float uDisp;
uniform vec4 uTint;      // candy: drawRect(t, Hue) then t at 0.75 / 0.8
uniform float uCandyBase;
uniform vec4 uWash;      // surface.glassTint(style), then the dim
uniform vec4 uDim;
uniform vec4 uFill;      // a colour painted over the glass (a chosen chip, a solid thumb)
uniform vec4 uEdge;      // a hairline just inside the outline
uniform float uEdgeW;
uniform float uRim;      // GlassStyle.highlight (0 = none)
uniform float uRimW;
uniform float uRimMode;  // 0 = Highlight.Default (45 degrees), 1 = Highlight.Ambient
uniform float uGlow;
uniform vec2 uGlowPos;
uniform float uAlpha;
uniform vec2 uFade;      // a band (frame px, top to bottom) over which the draw fades out: a clipped pane's bottom edge
float fadeAt(float y) { return uFade.y > uFade.x ? 1.0 - smoothstep(uFade.x, uFade.y, y) : 1.0; }
// an optional outline in polar form (the loader's morphing shapes): uShapeN radii around the centre, as fractions of
// the half size, the first at angle uShapeRot; 0 keeps the rounded rectangle
uniform float uBevel;    // a lit inner edge (0 = none): the band under the rim lighter toward the top left, darker away
uniform float uShapeN;
uniform float uShapeRot;
uniform float uShape[160];

float polarR(float a) {
  float t = fract((a - uShapeRot) / 6.2831853) * uShapeN;
  int i = int(floor(t)), n = int(uShapeN);
  int j = i + 1 >= n ? 0 : i + 1;
  return mix(uShape[i], uShape[j], fract(t));
}
float sdOutline(vec2 c, vec2 hs) {
  if (uShapeN < 1.0) return sdRoundedRect(c, hs, uRadius);
  float R = min(hs.x, hs.y);
  return (length(c) - polarR(atan(c.y, c.x)) * R) * 0.92;
}
vec2 gradOutline(vec2 c, vec2 hs, float gr) {
  if (uShapeN < 1.0) return gradSdRoundedRect(c, hs, gr);
  vec2 g = vec2(sdOutline(c + vec2(1.0, 0.0), hs) - sdOutline(c - vec2(1.0, 0.0), hs),
                sdOutline(c + vec2(0.0, 1.0), hs) - sdOutline(c - vec2(0.0, 1.0), hs));
  float l = length(g);
  return l > 0.0001 ? g / l : vec2(0.0, -1.0);
}

void main() {
  vec2 hs = uBox.zw * 0.5;
  vec2 ctr = uBox.xy + hs;
  vec2 c = (vPos - ctr - uXform.zw) / uXform.xy;
  float sd = sdOutline(c, hs);
  float cover = clamp(0.5 - sd, 0.0, 1.0);
  if (cover <= 0.0) { outColor = vec4(0.0); return; }

  vec2 coord = ctr + c;
  vec2 refracted = coord;
  vec2 disp = vec2(0.0);
  if (uRefH > 0.0 && uRefA > 0.0 && -sd < uRefH) {
    float s = min(sd, 0.0);
    float d = circleMap(1.0 - (-s) / uRefH) * (-uRefA);
    float gr = min(uRadius * 1.5, min(hs.x, hs.y));
    vec2 dir = length(c) > 0.0001 ? normalize(c) : vec2(0.0);
    vec2 grad = normalize(gradOutline(c, hs, gr) + uDepth * dir);
    refracted = coord + d * grad;
    float di = uDisp * ((c.x * c.y) / (hs.x * hs.y));
    disp = d * grad * di;
  }

  vec3 col;
  float spread = dot(disp, disp);
  if (uDisp < 0.5 || spread < 0.25) {
    col = fetch(refracted);
  } else if (spread < 4.0) {
    col = vec3(fetch(refracted + disp * 0.4286).r, fetch(refracted + disp * 0.0952).g, fetch(refracted - disp * 0.6667).b);
  } else {
    vec3 a = fetch(refracted + disp);
    vec3 b = fetch(refracted + disp * (2.0 / 3.0));
    vec3 cc = fetch(refracted + disp * (1.0 / 3.0));
    vec3 dd = fetch(refracted);
    vec3 e = fetch(refracted - disp * (1.0 / 3.0));
    vec3 f = fetch(refracted - disp * (2.0 / 3.0));
    vec3 g = fetch(refracted - disp);
    col.r = a.r / 3.5 + b.r / 3.5 + cc.r / 3.5 + g.r / 7.0;
    col.g = b.g / 7.0 + cc.g / 3.5 + dd.g / 3.5 + e.g / 3.5;
    col.b = e.b / 3.0 + f.b / 3.0 + g.b / 3.0;
  }

  // onDrawSurface
  if (uTint.a > 0.0) {
    if (uCandyBase > 0.5) col = mix(col, vec3(1.0), 0.42);
    col = mix(col, hueBlend(col, uTint.rgb), uTint.a);
    col = mix(col, uTint.rgb, uTint.a * (uCandyBase > 0.5 ? 0.8 : 0.75));
  }
  col = mix(col, uWash.rgb, uWash.a);
  col = mix(col, uDim.rgb, uDim.a);
  col = mix(col, uFill.rgb, uFill.a);
  if (uEdge.a > 0.0) col = mix(col, uEdge.rgb, uEdge.a * (1.0 - smoothstep(uEdgeW - 0.5, uEdgeW + 0.5, -sd)));

  // the rim highlight (Shaders.kt), added: Default is 0.5 white by |dot(normal, 45 degrees)|, Ambient the lit side
  if (uRim > 0.0) {
    float gr2 = min(uRadius * 1.5, min(hs.x, hs.y));
    vec2 gh = gradOutline(c, hs, gr2);
    float d = dot(gh, vec2(0.70710678, 0.70710678));
    float inten = uRimMode > 0.5 ? step(0.0, d) * abs(d) : abs(d) * 0.5;
    float band = 1.0 - smoothstep(uRimW - 0.5, uRimW + 0.5, -sd);
    col += vec3(inten * band * uRim);
  }

  if (uBevel > 0.0 && uRefH > 0.0) {
    vec2 gb = gradOutline(c, hs, min(uRadius * 1.5, min(hs.x, hs.y)));
    float bw = min(uRefH, 0.28 * min(hs.x, hs.y));   // the outer edge only: the middle stays clear
    float band = 1.0 - smoothstep(0.0, bw, -sd);
    band *= band;
    float lit = dot(gb, normalize(vec2(-0.6, -1.0)));
    col += vec3(uBevel * band * (lit > 0.0 ? 0.55 * lit : 0.3 * lit));
    col += vec3(uBevel * 0.06 * (1.0 - band));   // the body catches a little light too
  }

  // Press.kt: a white wash and a soft light under the finger, added
  if (uGlow > 0.0) {
    float rad = min(uBox.z, uBox.w) * 1.5;
    float dist = distance(c + hs, uGlowPos);
    float gi = clamp((dist - rad) / (rad * 0.5 - rad), 0.0, 1.0);
    gi = gi * gi * (3.0 - 2.0 * gi);
    col += vec3(0.08 * uGlow + 0.15 * uGlow * gi);
  }

  col = clamp(col, 0.0, 1.0);
  outColor = vec4(col * cover * uAlpha, cover * uAlpha) * fadeAt(vPos.y);
}`;

// A flat rounded rectangle (a toggle's track, a tab's pill, a chip's paint).
export const FLAT = `#version 300 es
precision highp float;
in vec2 vPos;
out vec4 outColor;
${SDF}
uniform vec4 uBox;
uniform vec4 uXform;
uniform float uRadius;
uniform vec4 uColor;
uniform float uAlpha;
uniform vec2 uFade;      // a band (frame px, top to bottom) over which the draw fades out: a clipped pane's bottom edge
float fadeAt(float y) { return uFade.y > uFade.x ? 1.0 - smoothstep(uFade.x, uFade.y, y) : 1.0; }
void main() {
  vec2 hs = uBox.zw * 0.5;
  vec2 c = (vPos - (uBox.xy + hs) - uXform.zw) / uXform.xy;
  float cover = clamp(0.5 - sdRoundedRect(c, hs, uRadius), 0.0, 1.0);
  float a = uColor.a * cover * uAlpha;
  outColor = vec4(uColor.rgb * a, a) * fadeAt(vPos.y);
}`;

// A soft shadow outside a rounded rectangle (shadowElevation: it is not drawn under the glass).
export const SHADOW = `#version 300 es
precision highp float;
in vec2 vPos;
out vec4 outColor;
${SDF}
uniform vec4 uBox;
uniform float uRadius;
uniform float uBlur;
uniform vec2 uOffset;
uniform vec4 uColor;
uniform float uAlpha;
uniform vec2 uFade;      // a band (frame px, top to bottom) over which the draw fades out: a clipped pane's bottom edge
float fadeAt(float y) { return uFade.y > uFade.x ? 1.0 - smoothstep(uFade.x, uFade.y, y) : 1.0; }
void main() {
  vec2 hs = uBox.zw * 0.5;
  float sd = sdRoundedRect(vPos - (uBox.xy + hs) - uOffset, hs, uRadius);
  float outside = sdRoundedRect(vPos - (uBox.xy + hs), hs, uRadius);
  float s = max(uBlur * 0.5, 0.5);
  float a = uColor.a * exp(-0.5 * pow(max(sd, 0.0) / s, 2.0)) * smoothstep(-0.5, 0.5, outside) * uAlpha;
  outColor = vec4(uColor.rgb * a, a) * fadeAt(vPos.y);
}`;

// The drip morph (LiquidMorph.kt): LiquidSdf + LiquidRefractionShader + LiquidSurfaceShader in one pass.
export const LIQUID = `#version 300 es
precision highp float;
in vec2 vPos;
out vec4 outColor;
${GLASS_COMMON}
uniform vec3 uCircle;
uniform vec4 uRect;
uniform float uRectR;
uniform float uK;
uniform float uRefH;
uniform float uRefA;
uniform float uDepth;
uniform float uDisp;
uniform vec4 uWash;
uniform float uRimA;
uniform float uAlpha;
uniform vec2 uFade;      // a band (frame px, top to bottom) over which the draw fades out: a clipped pane's bottom edge
float fadeAt(float y) { return uFade.y > uFade.x ? 1.0 - smoothstep(uFade.x, uFade.y, y) : 1.0; }

float sdCircle(vec2 p, vec2 c, float r) { return length(p - c) - r; }
float sdRRect(vec2 p, vec4 b, float r) {
  vec2 c = (b.xy + b.zw) * 0.5;
  vec2 hs = max((b.zw - b.xy) * 0.5, vec2(0.0));
  float rr = min(r, min(hs.x, hs.y));
  vec2 q = abs(p - c) - (hs - vec2(rr));
  return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - rr;
}
float smin(float a, float b, float kk) {
  if (kk <= 0.001) return min(a, b);
  float h = clamp(0.5 + 0.5 * (b - a) / kk, 0.0, 1.0);
  return mix(b, a, h) - kk * h * (1.0 - h);
}
float sdLiquid(vec2 p) { return smin(sdCircle(p, uCircle.xy, uCircle.z), sdRRect(p, uRect, uRectR), uK); }
vec2 gradLiquid(vec2 p) {
  float e = 1.0;
  vec2 g = vec2(sdLiquid(p + vec2(e, 0.0)) - sdLiquid(p - vec2(e, 0.0)),
                sdLiquid(p + vec2(0.0, e)) - sdLiquid(p - vec2(0.0, e)));
  float l = length(g);
  return l > 0.0001 ? g / l : vec2(0.0, -1.0);
}

void main() {
  vec2 p = vPos;
  float sd = sdLiquid(p);
  if (sd > 1.0) { outColor = vec4(0.0); return; }
  float cover = clamp(0.5 - sd, 0.0, 1.0);

  vec3 glass;
  if (-sd >= uRefH || uRefH <= 0.0 || uRefA <= 0.0) {
    glass = fetch(p);
  } else {
    float d = circleMap(1.0 - (-min(sd, 0.0)) / uRefH) * uRefA;
    float dc = sdCircle(p, uCircle.xy, uCircle.z);
    float dr = sdRRect(p, uRect, uRectR);
    float w = clamp(0.5 + 0.5 * (dr - dc) / max(uK, 1.0), 0.0, 1.0);
    vec2 rc = (uRect.xy + uRect.zw) * 0.5;
    vec2 rh = max((uRect.zw - uRect.xy) * 0.5, vec2(1.0));
    vec2 centre = mix(rc, uCircle.xy, w);
    vec2 hsz = mix(rh, vec2(max(uCircle.z, 1.0)), w);
    vec2 cen = p - centre;
    vec2 gr = gradLiquid(p);
    if (uDepth > 0.5 && length(cen) > 0.001) gr = normalize(gr + normalize(cen));
    vec2 refr = p - d * gr;
    glass = fetch(refr);
    if (uDisp > 0.5) {
      float inten = clamp((cen.x * cen.y) / max(hsz.x * hsz.y, 1.0), -1.0, 1.0);
      vec2 dv = -d * gr * inten;
      if (dot(dv, dv) >= 0.25) {
        glass = vec3(fetch(refr + dv * 0.4286).r, fetch(refr + dv * 0.0952).g, fetch(refr - dv * 0.6667).b);
      }
    }
  }

  vec2 gg = gradLiquid(p);
  vec2 light = normalize(vec2(-0.55, -1.0));
  float facing = max(dot(gg, light), 0.0) + 0.45 * max(dot(-gg, light), 0.0);
  float rim = (1.0 - smoothstep(0.0, 1.8, -sd)) * uRimA * (0.35 + 0.65 * facing);
  float a = uWash.a * cover;
  float r = rim * cover;
  vec3 surfP = uWash.rgb * a + vec3(r);
  float surfA = a + r * (1.0 - a);
  vec3 outP = surfP + (1.0 - surfA) * (glass * cover);
  float outA = surfA + (1.0 - surfA) * cover;
  outColor = vec4(outP, outA) * uAlpha * fadeAt(vPos.y);
}`;
