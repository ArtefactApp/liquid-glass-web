// GLSL ES 3.00 ports of the Artefact app's glass shaders.
//
// The refraction lens and rim highlight are adapted from AndroidLiquidGlass by Kyant0
//   https://github.com/Kyant0/AndroidLiquidGlass   (Apache License 2.0, Copyright 2025 Kyant)
//   android/backdrop/.../Shaders.kt, effects/ColorFilter.kt
// The liquid morph (metaball union of the button's circle and the menu) and the press glow are
// Artefact's own: ui/glass/LiquidMorph.kt, ui/glass/Press.kt.
//
// AGSL -> GLSL is mechanical: float2/half4 -> vec2/vec4, `content.eval(p)` -> a texture fetch at
// p / resolution. The maths is untouched. Lengths are in device pixels, as they are on Android.

export const VERT = `#version 300 es
uniform vec4 uQuad;   // x, y, w, h in device px (window space, y down)
uniform vec2 uRes;
uniform float uFlip;  // 1 when drawing into an offscreen texture (row 0 = top, like the uploaded scene)
out vec2 vPos;
void main() {
  vec2 c = vec2(float(gl_VertexID & 1), float((gl_VertexID >> 1) & 1));
  vec2 pos = uQuad.xy + c * uQuad.zw;
  vPos = pos;
  vec2 ndc = pos / uRes * 2.0 - 1.0;
  ndc.y = uFlip > 0.5 ? ndc.y : -ndc.y;
  gl_Position = vec4(ndc, 0.0, 1.0);
}`;

export const BLIT = `#version 300 es
precision highp float;
in vec2 vPos;
out vec4 outColor;
uniform sampler2D uSrc;
uniform vec2 uRes;
void main() { outColor = vec4(textureLod(uSrc, vPos / uRes, 0.0).rgb, 1.0); }`;

// Separable gaussian, one axis per pass. uSigma is the standard deviation in device px
// (Android's RenderEffect.createBlurEffect radius is the same quantity).
export const BLUR = `#version 300 es
precision highp float;
in vec2 vPos;
out vec4 outColor;
uniform sampler2D uSrc;
uniform vec2 uRes;
uniform vec2 uDir;
uniform float uSigma;
uniform float uStride;   // px between taps: wide blurs sample every few px ...
uniform float uLod;      // ... from the mip level that already averages the texels skipped (no aliasing)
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

// Shared: backdrop/Shaders.kt RoundedRectSDF, effects/ColorFilter.kt colorControlsColorFilter
const COMMON = `
float sdRoundedRect(vec2 c, vec2 hs, float r) {
  vec2 q = abs(c) - (hs - vec2(r));
  float outside = length(max(q, 0.0)) - r;
  float inside = min(max(q.x, q.y), 0.0);
  return outside + inside;
}
vec2 gradSdRoundedRect(vec2 c, vec2 hs, float r) {
  vec2 q = abs(c) - (hs - vec2(r));
  if (q.x >= 0.0 || q.y >= 0.0) {
    return sign(c) * normalize(max(q, 0.0));
  } else {
    float gx = step(q.y, q.x);
    return sign(c) * vec2(gx, 1.0 - gx);
  }
}
float circleMap(float x) { return 1.0 - sqrt(max(1.0 - x * x, 0.0)); }

uniform sampler2D uSrc;
uniform vec2 uRes;
uniform vec3 uCtl;   // brightness, contrast, saturation (colorControls; vibrancy is saturation 1.5)

// Android's colour matrix: rows [cr+cs cg cb], [cr cg+cs cb], [cr cg cb+cs], offset t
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
vec3 fetch(vec2 p) { return colorControls(textureLod(uSrc, p / uRes, 0.0).rgb); }
`;

// A glass control (GlassCircle and friends): Kyant's rounded-rect refraction with dispersion, the
// colour controls, the 45 degree rim highlight, and the press glow (Press.kt). uXform is the press
// transform of the layer (scale about its centre, then translate): the glass is computed in the
// layer's own space and the whole layer is scaled, as Compose's graphicsLayer does.
export const CIRCLE = `#version 300 es
precision highp float;
in vec2 vPos;
out vec4 outColor;
${COMMON}
uniform vec4 uBox;      // layer rect, window px
uniform vec4 uXform;    // scaleX, scaleY, translateX, translateY (px)
uniform float uRadius;
uniform float uRefH;
uniform float uRefA;
uniform float uDepth;
uniform float uDisp;
uniform float uRim;     // GlassStyle.highlight
uniform float uRimW;    // rim band width, px
uniform float uGlow;    // press glow 0..1
uniform vec2 uGlowPos;  // layer-local px
uniform float uAlpha;

void main() {
  vec2 hs = uBox.zw * 0.5;
  vec2 ctr = uBox.xy + hs;
  vec2 c = (vPos - ctr - uXform.zw) / uXform.xy;       // layer-local, centred
  float sd = sdRoundedRect(c, hs, uRadius);
  float cover = clamp(0.5 - sd, 0.0, 1.0);
  if (cover <= 0.0) { outColor = vec4(0.0); return; }

  vec2 coord = ctr + c;                                  // the backdrop point this layer pixel stands over
  vec2 refracted = coord;
  vec2 disp = vec2(0.0);
  if (uRefH > 0.0 && uRefA > 0.0 && -sd < uRefH) {
    float s = min(sd, 0.0);
    float d = circleMap(1.0 - (-s) / uRefH) * (-uRefA);  // the app passes -refractionAmount
    float gr = min(uRadius * 1.5, min(hs.x, hs.y));
    vec2 dir = length(c) > 0.0001 ? normalize(c) : vec2(0.0);
    vec2 grad = normalize(gradSdRoundedRect(c, hs, gr) + uDepth * dir);
    refracted = coord + d * grad;
    float di = uDisp * ((c.x * c.y) / (hs.x * hs.y));
    disp = d * grad * di;
  }

  vec3 col;
  float spread = dot(disp, disp);
  if (uDisp < 0.5 || spread < 0.25) {
    col = fetch(refracted);
  } else if (spread < 4.0) {
    // three taps at the centroids of the seven-tap weights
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

  // DefaultHighlightShaderString: white 0.5 * |dot(outward normal, light)|, an inner hairline, added
  float gr2 = min(uRadius * 1.5, min(hs.x, hs.y));
  vec2 gh = gradSdRoundedRect(c, hs, gr2);
  float inten = abs(dot(gh, vec2(0.70710678, 0.70710678)));
  float band = 1.0 - smoothstep(uRimW - 0.5, uRimW + 0.5, -sd);
  col += vec3(0.5 * inten * band * uRim);

  // Press.kt: a white wash plus a soft light under the finger, added
  if (uGlow > 0.0) {
    float rad = min(uBox.z, uBox.w) * 1.5;
    float dist = distance(c + hs, uGlowPos);
    float gi = clamp((dist - rad) / (rad * 0.5 - rad), 0.0, 1.0);
    gi = gi * gi * (3.0 - 2.0 * gi);
    col += vec3(0.08 * uGlow + 0.15 * uGlow * gi);
  }

  col = clamp(col, 0.0, 1.0);
  outColor = vec4(col * cover * uAlpha, cover * uAlpha);
}`;

// The drip morph (LiquidMorph.kt): LiquidSdf + LiquidRefractionShader + LiquidSurfaceShader in one pass.
export const LIQUID = `#version 300 es
precision highp float;
in vec2 vPos;
out vec4 outColor;
${COMMON}
uniform vec3 uCircle;   // cx, cy, r (window px)
uniform vec4 uRect;     // l, t, r, b
uniform float uRectR;
uniform float uK;       // the neck: 0 once the circle has melted into the menu
uniform float uRefH;
uniform float uRefA;
uniform float uDepth;
uniform float uDisp;
uniform vec4 uWash;     // menu milk or smoke, straight alpha
uniform float uRimA;
uniform float uAlpha;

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
    // the centre and size each part bends around: the circle's for the circle, the menu's for the
    // menu, blended across the neck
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

  // LiquidSurfaceShader: the wash and a lit rim, over the glass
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
  outColor = vec4(outP, outA) * uAlpha;
}`;
