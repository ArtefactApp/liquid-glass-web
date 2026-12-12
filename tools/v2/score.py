"""Scores a render against its reference: mean error, share of pixels within a few levels, PSNR; writes a heat map
(error x4) and a side-by-side at half size.   usage: python -I score.py <ref> <render> <outprefix> [x0,y0,x1,y1]"""
import sys, numpy as np
from PIL import Image
ref = np.asarray(Image.open(sys.argv[1]).convert("RGB")).astype(float)
ren = np.asarray(Image.open(sys.argv[2]).convert("RGB")).astype(float)
if len(sys.argv) > 4:
    x0, y0, x1, y1 = map(int, sys.argv[4].split(",")); ref, ren = ref[y0:y1, x0:x1], ren[y0:y1, x0:x1]
d = np.abs(ref - ren); mx = d.max(axis=2)
mse = (d ** 2).mean(); psnr = 10 * np.log10(255 ** 2 / max(mse, 1e-9))
print(f"mean error {d.mean():.2f}/255   pixels within 4: {(mx <= 4).mean()*100:.1f}%   within 12: {(mx <= 12).mean()*100:.1f}%   PSNR {psnr:.2f} dB")
Image.fromarray(np.clip(mx * 4, 0, 255).astype(np.uint8)).save(sys.argv[3] + "-heat.png")
a, b = Image.fromarray(ref.astype(np.uint8)), Image.fromarray(ren.astype(np.uint8))
w, h = a.width // 2, a.height // 2
sb = Image.new("RGB", (w * 2 + 10, h), "white"); sb.paste(a.resize((w, h)), (0, 0)); sb.paste(b.resize((w, h)), (w + 10, 0)); sb.save(sys.argv[3] + "-side.png")
