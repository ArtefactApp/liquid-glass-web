// Colours, glass presets and motion tokens, read from the Artefact Android source
// (ui/theme/ClearTheme.kt, ui/glass/Style.kt, ui/glass/Surfaces.kt, ui/glass/Overlays.kt).

/** '#RRGGBB' + alpha -> [r, g, b, a] in 0..1 */
export function rgba(hex, a = 1) {
  const n = parseInt(hex.slice(1), 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255, a];
}
export const css = (c, a = c[3]) => `rgba(${Math.round(c[0] * 255)},${Math.round(c[1] * 255)},${Math.round(c[2] * 255)},${a})`;

// Candy (ClearTheme.kt): the same in light and dark
export const Candy = {
  Tomato: '#FF5B4F', Tangerine: '#FF9F0A', Lemon: '#FFC21A', Lime: '#34C759',
  Mint: '#00BFB3', Sky: '#0A84FF', Grape: '#5E5CE6', Bubblegum: '#FF4F8B',
};

const INK_LIGHT = '#172033';
const INK_DARK = '#EEF1FF';

export const THEMES = {
  light: {
    dark: false,
    wall: ['#9AB4DC', '#B3C5E8', '#A8BEE3'],
    blooms: [['#CDF2F3', 0.62], ['#D9C3F4', 0.58], ['#F7BEDD', 0.36], ['#8AA4D7', 0.42], ['#FFFFFF', 0.2]],
    ink: INK_LIGHT, inkRgb: rgba(INK_LIGHT),
    inkSoft: 'rgba(23,32,51,.64)', inkFaint: 'rgba(23,32,51,.40)',
    glass: rgba('#FFFFFF', 0.26),                 // clear.glass
    frost: rgba('#F3F6FC', 0.82),                 // clear.frost
    menuWash: rgba('#FFFFFF', 0.5),               // MenuLightWash
    track: rgba('#787878', 0.2),                  // toggle / slider track
    rim: 0.7,
    dim: [1, 1, 1],                               // glassDim: milk in light
  },
  dark: {
    dark: true,
    wall: ['#0A0B1E', '#14123A', '#0B1030'],
    blooms: [['#1E6FD9', 0.46], ['#7C3AED', 0.52], ['#D62C86', 0.26], ['#3B4FD8', 0.42], ['#A5B4FF', 0.07]],
    ink: INK_DARK, inkRgb: rgba(INK_DARK),
    inkSoft: 'rgba(238,241,255,.68)', inkFaint: 'rgba(238,241,255,.44)',
    glass: rgba('#C9D2FF', 0.11),
    frost: rgba('#1A1B3C', 0.9),
    menuWash: rgba('#101014', 0.54),              // MenuDarkWash
    track: rgba('#787880', 0.36),
    rim: 0.26,
    dim: rgba('#0B0F1A'),                         // glassDim: smoke in dark
  },
};

// GlassStyle presets (Style.kt). depth / chroma are the booleans as 0/1.
export const STYLES = {
  default: { blur: 1, refH: 1, refA: 1, depth: 0, chroma: 0, sat: 1.5, bright: 0, tint: 1, highlight: 1 },
  frosted: { blur: 2.4, refH: 1, refA: 0.7, depth: 0, chroma: 0, sat: 1.3, bright: 0, tint: 1.8, highlight: 1 },
  crystal: { blur: 0.3, refH: 1.5, refA: 1.6, depth: 1, chroma: 1, sat: 1.7, bright: 0, tint: 0.6, highlight: 1 },
  lite: { blur: 0, refH: 0, refA: 0, depth: 0, chroma: 0, sat: 1.5, bright: 0, tint: 1.4, highlight: 1 },
};

/** Color.glassTint(style): the wash's alpha at the preset's tint */
export const glassTint = (c, style) => [c[0], c[1], c[2], Math.min(1, Math.max(0, c[3] * style.tint))];

/** glassDim (Surfaces.kt): the dimming layer that carries words over the wallpaper */
export function glassDim(theme, style, heavy = false) {
  const k = 0.4 * Math.min(1.8, Math.max(0.5, style.tint));
  if (theme.dark) return [theme.dim[0], theme.dim[1], theme.dim[2], (heavy ? 0.5 : 0.36) * k];
  return [1, 1, 1, (heavy ? 0.56 : 0.4) * k];
}

// Dimensions the app uses (dp)
export const DP = {
  headerButton: 40, minTouch: 48, pillHeight: 48, chipHeight: 40,
  cardRadius: 28, panelRadius: 28, menuRadius: 24, dialogRadius: 34, sheetRadius: 32,
  toggle: { trackW: 64, trackH: 28, thumbW: 40, thumbH: 24, pad: 2, drag: 20 },
  sliderTrack: 6,
};

export const mix = (a, b, t) => a + (b - a) * t;
export const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));
export const ease = (x) => { const c = clamp(x, 0, 1); return c * c * (3 - 2 * c); };
export const signedLum = (l) => { const x = l * 2 - 1; return Math.sign(x) * x * x; };
