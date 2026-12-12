"""The pictures a V2 card shows (a photo note's photo, the highlights' photo): cut from the label-free plate, with the
card's rounded corners, a feathered edge (so the live glass rim shows) and, for a note, a fade into the glass below.
Everything else on the cards is live. usage: python -I content.py"""
import os
import numpy as np, cv2
from PIL import Image

D = os.path.join(os.path.dirname(os.path.abspath(__file__)), "../../preview/assets/local/v2")

def rr_alpha(w, h, r, feather):
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32) + 0.5
    qx, qy = np.abs(xx - w / 2) - (w / 2 - r), np.abs(yy - h / 2) - (h / 2 - r)
    d = np.hypot(np.maximum(qx, 0), np.maximum(qy, 0)) + np.minimum(np.maximum(qx, qy), 0) - r
    return np.clip(-d / feather, 0, 1)

def cut(screen, name, box, r, fade=None, holes=()):
    plate = np.asarray(Image.open(f"{D}/{screen}-plate-shell.png").convert("RGB")).copy()
    if holes:
        m = np.zeros(plate.shape[:2], np.uint8)
        for (x0, y0, x1, y1, rr) in holes:
            cv2.rectangle(m, (x0 + rr, y0), (x1 - rr, y1), 255, -1); cv2.rectangle(m, (x0, y0 + rr), (x1, y1 - rr), 255, -1)
            for cx, cy in ((x0 + rr, y0 + rr), (x1 - rr, y0 + rr), (x0 + rr, y1 - rr), (x1 - rr, y1 - rr)): cv2.circle(m, (cx, cy), rr, 255, -1)
        m = cv2.dilate(m, np.ones((9, 9), np.uint8))
        plate = cv2.inpaint(plate, m, 15, cv2.INPAINT_TELEA)
        soft = cv2.GaussianBlur(plate, (0, 0), 8)
        w = cv2.GaussianBlur(m.astype(np.float32) / 255, (0, 0), 4)[..., None]
        plate = (plate * (1 - w) + soft * w).astype(np.uint8)
    x0, y0, x1, y1 = box
    crop = plate[y0:y1, x0:x1].astype(np.float32)
    h, w = crop.shape[:2]
    a = rr_alpha(w, h, r, 4.0)
    if fade:
        f0, f1 = fade
        t = np.clip((np.arange(h, dtype=np.float32) / h - f0) / (f1 - f0), 0, 1)
        a = a * (1 - t * t * (3 - 2 * t))[:, None]
    Image.fromarray(np.dstack([crop, a * 255]).clip(0, 255).astype(np.uint8), "RGBA").save(f"{D}/{screen}-{name}.png")
    print(screen, name, w, h)

cut("plan", "photo", (380, 321, 557, 511), 36, fade=(0.42, 0.9))
cut("split", "photo", (767, 302, 1022, 575), 40, fade=(0.42, 0.9))
cut("shopping", "photo", (652, 1080, 1063, 1462), 48, holes=[(725, 1362, 817, 1438, 38), (833, 1362, 1040, 1438, 38)])
