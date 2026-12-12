// The backdrop under the glass: the app's wallpaper, drawn the way ui/glass/Backdrops.kt draws it.
//
// With a photograph (the default for the website) the wall is that picture, covering the screen and nothing else:
// no veil, no fade, no filter. Without one:
//
// Aurora: the theme's wall gradient, then five radial blooms (colour at its strength, 0.55x, 0.18x, then
// clear) placed by the screen's "mood". In the light theme the moods Desk, Thoughts and Today lay the
// app's own painted sky over all of it, stretched to the screen (FillBounds).
import { THEMES, rgba } from './theme.js';

// Backdrops.kt AuroraMoods: bloom centres (aqua, lilac, pink, periwinkle, haze), radius as a fraction of the long side
export const MOODS = {
  Desk: { blobs: [[0, 0.58], [0.98, 0.44], [1, 0.1], [0.5, 1.08], [0.2, -0.05]], radius: 0.62, painting: 'sky_desk' },
  Thoughts: { blobs: [[0.05, 0.85], [0.6, 0.35], [0.95, 0.2], [0.4, 1.1], [0.1, 0]], radius: 0.68, painting: 'sky_thoughts' },
  Today: { blobs: [[0, 0.35], [0.9, 0.6], [0.95, 0.15], [0.3, 1.05], [0.5, 0]], radius: 0.7, painting: 'sky_today' },
  Files: { blobs: [[0.1, 0.3], [0.9, 0.7], [0.85, 0], [0.2, 1.05], [0.6, -0.1]], radius: 0.58 },
  Tools: { blobs: [[0.9, 0.25], [0.1, 0.65], [0, 0.05], [0.8, 1.05], [0.45, -0.08]], radius: 0.62 },
  Settings: { blobs: [[0.15, 0.15], [0.95, 0.85], [1, 0.3], [0.1, 1], [0.6, 0]], radius: 0.55 },
};

async function image(src) {
  const img = new Image();
  img.src = src;
  await img.decode();
  return img;
}

export async function loadImages(base = 'assets/') {
  const [sky_desk, sky_thoughts, sky_today, sheet, aurora, local, bigsur, ...walls] = await Promise.all([
    image(base + 'sky_desk.png'), image(base + 'sky_thoughts.png'), image(base + 'sky_today.png'), image(base + '04-pdf-viewer.png'),
    image(base + 'aurora.jpg'),
    image(base + 'local/wall.jpg').catch(() => null), // the owner's own picture: git-ignored, may be absent
    image(base + 'local/bigsur.jpg').catch(() => null), // Apple's Big Sur wallpaper, the owner's pick: git-ignored too
    // the owner's walls (photographs whose licences are not for publishing): git-ignored, each may be absent
    ...LOCAL_WALLS.map((n) => image(base + `local/walls/${n}.jpg`).catch(() => null)),
  ]);
  return { sky_desk, sky_thoughts, sky_today, sheet, aurora, local, bigsur, ...Object.fromEntries(LOCAL_WALLS.map((n, i) => [n, walls[i]])) };
}

// the text area of the app's PDF viewer screenshot, without its own bars
export const CROP = { sx: 0, sy: 215, sw: 687, sh: 950 };

// How each photograph is laid down: which part stays in view when the screen is narrower than the picture.
const PHOTOS = {
  aurora: { focusX: 0.42, focusY: 0.5 },
  local: { focusX: 0.5, focusY: 0.42 },
  bigsur: { focusX: 0.45, focusY: 0.5 },
  lake: { focusX: 0.4, focusY: 0.5 },      // a misty autumn forest over a still lake
  misurina: { focusX: 0.5, focusY: 0.5 },  // Misurina at sunset
  coast: { focusX: 0.45, focusY: 0.62 },   // Vernazza at dusk
  snow: { focusX: 0.5, focusY: 0.5 },      // a snowy forest from above
};
/** The owner's own walls, in assets/local/walls/<name>.jpg (git-ignored). */
export const LOCAL_WALLS = ['lake', 'misurina', 'coast', 'snow'];

function paintPhoto(ctx, { img, name }, W, H) {
  const P = PHOTOS[name];
  const s = Math.max(W / img.width, H / img.height);
  const dw = img.width * s, dh = img.height * s;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, (W - dw) * P.focusX, (H - dh) * P.focusY, dw, dh);
}

/** Paints the wall into a W x H canvas. opts: { theme, mood, images, sheet: {x, y, w} | null, photo: { img, name } | null } */
export function paintScene(canvas, W, H, { theme, mood = 'Desk', images, sheet = null, photo = null }) {
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  const t = THEMES[theme];
  const m = MOODS[mood] ?? MOODS.Desk;

  if (photo) {
    paintPhoto(ctx, photo, W, H);
    return paintSheet(ctx, t, images, sheet, canvas);
  }

  const lin = ctx.createLinearGradient(0, 0, 0, H);
  t.wall.forEach((c, i) => lin.addColorStop(i / (t.wall.length - 1), c));
  ctx.fillStyle = lin;
  ctx.fillRect(0, 0, W, H);

  const radius = Math.max(W, H) * m.radius;
  t.blooms.forEach(([color, strength], i) => {
    const [bx, by] = m.blobs[i % m.blobs.length];
    const cx = bx * W, cy = by * H;
    const [r, g, b] = rgba(color);
    const stop = (a) => `rgba(${Math.round(r * 255)},${Math.round(g * 255)},${Math.round(b * 255)},${a})`;
    const grad = ctx.createRadialGradient(cx, cy, 0, cx, cy, radius);
    grad.addColorStop(0, stop(strength));
    grad.addColorStop(0.333, stop(strength * 0.55)); // Brush.radialGradient spreads its 4 colours evenly
    grad.addColorStop(0.667, stop(strength * 0.18));
    grad.addColorStop(1, stop(0));
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, H);
  });

  // the mock's own painted sky, light theme only, over the blooms
  if (!t.dark && m.painting && images?.[m.painting]) {
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(images[m.painting], 0, 0, W, H);
  }

  return paintSheet(ctx, t, images, sheet, canvas);
}

/** A page of print, for the glass to bend (the app's PDF viewer). */
function paintSheet(ctx, t, images, sheet, canvas) {
  if (sheet && images?.sheet) {
    const dh = (CROP.sh / CROP.sw) * sheet.w;
    ctx.save();
    ctx.shadowColor = t.dark ? 'rgba(0,0,0,0.5)' : 'rgba(30,40,80,0.28)';
    ctx.shadowBlur = sheet.shadow ?? 28;
    ctx.shadowOffsetY = (sheet.shadow ?? 28) * 0.3;
    ctx.fillStyle = '#fff';
    ctx.fillRect(sheet.x, sheet.y, sheet.w, dh);
    ctx.restore();
    ctx.drawImage(images.sheet, CROP.sx, CROP.sy, CROP.sw, CROP.sh, sheet.x, sheet.y, sheet.w, dh);
  }
  return canvas;
}

/** Mean luminance (0..1) of a device-px rect of a scene canvas: what rememberGlassLuminance reads. */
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
