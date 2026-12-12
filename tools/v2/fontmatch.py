"""Find the font, weight and size of a line of text in a reference image.
usage: python -I fontmatch.py <image> <x0,y0,x1,y1> "<text>" <light|dark> <fonts dir> [families...]
Prints the best matches: family, weight, size (px), position of the text's left/top in the image, score."""
import sys, os
import numpy as np, cv2
from PIL import Image, ImageDraw, ImageFont

img, box, text, polarity, fdir = sys.argv[1:6]
fams = sys.argv[6:] or ["Inter.ttf"]
x0, y0, x1, y1 = map(int, box.split(","))
ref = np.asarray(Image.open(img).convert("L")).astype(np.float32)
crop = ref[y0:y1, x0:x1]
bg = cv2.GaussianBlur(cv2.medianBlur(crop.astype(np.uint8), 31).astype(np.float32), (0, 0), 8)
m = (crop - bg) if polarity == "light" else (bg - crop)
m = np.clip(m / max(1, np.percentile(m, 99.5)), 0, 1).astype(np.float32)

def render(path, wght, size):
    f = ImageFont.truetype(path, size)
    try:
        axes = f.get_variation_axes()
        vals = [wght if a["name"] in (b"Weight", "Weight") else (min(max(float(os.environ.get("OPSZ", size)), a["minimum"]), a["maximum"]) if a["name"] in (b"Optical size", "Optical size", b"Optical Size", "Optical Size") else a["default"]) for a in axes]
        f.set_variation_by_axes(vals)
    except Exception:
        pass
    l, t, r, b = f.getbbox(text)
    W, H = r - l + 8, b - t + 8
    im = Image.new("L", (W, H), 0)
    ImageDraw.Draw(im).text((4 - l, 4 - t), text, font=f, fill=255)
    return np.asarray(im).astype(np.float32) / 255, (4 - l, 4 - t)

WEIGHTS = [int(w) for w in os.environ.get('WEIGHTS', '300,350,400,450,500,550,600,650,700,750,800').split(',')]
best = []
for fam in fams:
    path = os.path.join(fdir, fam)
    for wght in WEIGHTS:
        lo, hi = (float(v) for v in os.environ.get('SIZES', f'{max(8, (y1 - y0) * 0.35)},{(y1 - y0) * 1.3}').split(','))
        for size in np.arange(lo, hi, 0.25):
            g, off = render(path, wght, float(size))
            if g.shape[0] >= m.shape[0] or g.shape[1] >= m.shape[1]:
                continue
            r = cv2.matchTemplate(m, g, cv2.TM_CCORR_NORMED)
            _, s, _, loc = cv2.minMaxLoc(r)
            best.append((s, fam, wght, float(size), x0 + loc[0] + off[0], y0 + loc[1] + off[1]))
best.sort(reverse=True)
for s, fam, w, size, x, y in best[:6]:
    f = ImageFont.truetype(os.path.join(fdir, fam), size)
    asc = f.getmetrics()[0]
    print(f"{s:.4f}  {fam:14s} w{w}  {size:.2f}px  left x={x}  baseline y={y + asc}")
