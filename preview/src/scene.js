// The backdrop the glass bends: the app's wallpaper and a document page.
//
// A browser will not let a shader read arbitrary page pixels, so the glass refracts a scene we draw
// ourselves into a texture (and show behind it). The wall's colours are the app's Aurora
// wallpaper (ui/theme/ClearTheme.kt, light and dark); the page is a crop of the app's own PDF viewer
// screenshot, so the lens has real text and an edge to bend.

const THEMES = {
  light: {
    wall: ['#9AB4DC', '#B3C5E8', '#A8BEE3'],
    // colour, alpha (ClearTheme weights), x, y, radius as fractions of the viewport
    blobs: [
      ['#CDF2F3', 0.62, 0.14, 0.1, 0.6],
      ['#D9C3F4', 0.58, 0.86, 0.18, 0.55],
      ['#F7BEDD', 0.36, 0.8, 0.84, 0.6],
      ['#8AA4D7', 0.42, 0.16, 0.8, 0.55],
      ['#FFFFFF', 0.2, 0.5, 0.42, 0.4],
    ],
  },
  dark: {
    wall: ['#0A0B1E', '#14123A', '#0B1030'],
    blobs: [
      ['#1E6FD9', 0.46, 0.14, 0.1, 0.6],
      ['#7C3AED', 0.52, 0.86, 0.18, 0.55],
      ['#D62C86', 0.26, 0.8, 0.84, 0.6],
      ['#3B4FD8', 0.42, 0.16, 0.8, 0.55],
      ['#A5B4FF', 0.07, 0.5, 0.42, 0.4],
    ],
  },
};

// the text area of assets/04-pdf-viewer.png, without the app's own bars
const CROP = { sx: 0, sy: 215, sw: 687, sh: 950 };

export async function loadSheet(src = 'assets/04-pdf-viewer.png') {
  const img = new Image();
  img.src = src;
  await img.decode();
  return img;
}

/** Paints the scene into a 2D canvas of W x H device px. Returns the page's rect. */
export function paintScene(canvas, W, H, { theme, sheet, stage, u, sheetTopDp, sheetWidthDp }) {
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  const t = THEMES[theme] ?? THEMES.light;

  const lin = ctx.createLinearGradient(0, 0, 0, H);
  lin.addColorStop(0, t.wall[0]);
  lin.addColorStop(0.5, t.wall[1]);
  lin.addColorStop(1, t.wall[2]);
  ctx.fillStyle = lin;
  ctx.fillRect(0, 0, W, H);

  const big = Math.max(W, H);
  for (const [color, alpha, fx, fy, fr] of t.blobs) {
    const r = fr * big;
    const g = ctx.createRadialGradient(fx * W, fy * H, 0, fx * W, fy * H, r);
    g.addColorStop(0, hexA(color, alpha));
    g.addColorStop(1, hexA(color, 0));
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
  }

  const dw = sheetWidthDp * u;
  const dh = (CROP.sh / CROP.sw) * dw;
  const dx = stage.l;
  const dy = stage.t + sheetTopDp * u;
  ctx.save();
  ctx.shadowColor = theme === 'dark' ? 'rgba(0,0,0,0.5)' : 'rgba(30,40,80,0.28)';
  ctx.shadowBlur = 28 * u;
  ctx.shadowOffsetY = 8 * u;
  ctx.fillStyle = '#fff';
  ctx.fillRect(dx, dy, dw, dh);
  ctx.restore();
  ctx.drawImage(sheet, CROP.sx, CROP.sy, CROP.sw, CROP.sh, dx, dy, dw, dh);
  return { x: dx, y: dy, w: dw, h: dh };
}

/** Mean luminance (0..1) of a device-px rect of the scene: what the app's rememberGlassLuminance reads. */
export function sampleLuminance(canvas, rect, side = 12) {
  const tmp = sampleLuminance.canvas ?? (sampleLuminance.canvas = document.createElement('canvas'));
  tmp.width = side;
  tmp.height = side;
  const c = tmp.getContext('2d', { willReadFrequently: true });
  c.imageSmoothingEnabled = true;
  c.imageSmoothingQuality = 'high';
  c.clearRect(0, 0, side, side);
  const x = Math.max(0, Math.min(canvas.width - 1, rect.x));
  const y = Math.max(0, Math.min(canvas.height - 1, rect.y));
  const w = Math.max(1, Math.min(canvas.width - x, rect.w));
  const h = Math.max(1, Math.min(canvas.height - y, rect.h));
  c.drawImage(canvas, x, y, w, h, 0, 0, side, side);
  const d = c.getImageData(0, 0, side, side).data;
  let sum = 0;
  for (let i = 0; i < d.length; i += 4) sum += (0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2]) / 255;
  return sum / (side * side);
}

function hexA(hex, a) {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}
