"""Exact masks of labels and glyphs: for a mark of one colour c over the plate p, the reference is p + a (c - p), so a is
the projection of (ref - p) on (c - p). Writes RGBA PNGs (colour c, alpha a) cropped to the mark, and prints where.
usage: python -I masks.py <screen> (reads the SPEC below)"""
import sys, json
import numpy as np
from PIL import Image

import os
HERE = os.path.dirname(os.path.abspath(__file__))
SRC, OUT = os.path.join(HERE, "../../preview/assets/local/v2/ref"), os.path.join(HERE, "../../preview/assets/local/v2")

def extract(ref, plate, box, color=None, floor=0.03):
    x0, y0, x1, y1 = box
    r, p = ref[y0:y1, x0:x1], plate[y0:y1, x0:x1]
    d = r - p
    if color is None:  # the mark's colour: the reference at its most-changed pixels
        n = np.linalg.norm(d, axis=2); idx = np.argsort(n.ravel())[-max(6, n.size // 400):]
        color = r.reshape(-1, 3)[idx].mean(axis=0)
    c = np.array(color, float)
    v = c - p
    a = (d * v).sum(axis=2) / np.maximum((v * v).sum(axis=2), 1e-3 * 255 * 255)
    a = np.clip(a, 0, 1); a[a < floor] = 0
    ys, xs = np.where(a > 0.06)
    if not len(ys): return None
    X0, Y0, X1, Y1 = xs.min() - 2, ys.min() - 2, xs.max() + 3, ys.max() + 3
    X0, Y0 = max(0, X0), max(0, Y0)
    a = a[Y0:Y1, X0:X1]
    rgba = np.zeros(a.shape + (4,), np.uint8); rgba[..., :3] = np.clip(c, 0, 255).astype(np.uint8); rgba[..., 3] = (a * 255).round().astype(np.uint8)
    return rgba, (x0 + X0, y0 + Y0, a.shape[1], a.shape[0]), c

def crop_rgba(ref, plate, box, alpha_fn):
    """a mark of many colours (a filled check circle): its own pixels, with a geometric alpha"""
    x0, y0, x1, y1 = box
    yy, xx = np.mgrid[y0:y1, x0:x1].astype(float)
    a = np.clip(alpha_fn(xx, yy), 0, 1)
    # undo the blend with the plate where the shape is partly covered, so the edge composites back exactly
    r, p = ref[y0:y1, x0:x1], plate[y0:y1, x0:x1]
    col = np.where(a[..., None] > 0.02, (r - p * (1 - a[..., None])) / np.maximum(a[..., None], 0.02), r)
    rgba = np.zeros(a.shape + (4,), np.uint8); rgba[..., :3] = np.clip(col, 0, 255).astype(np.uint8); rgba[..., 3] = (a * 255).round().astype(np.uint8)
    return rgba, (x0, y0, x1 - x0, y1 - y0)

SPEC = {}
def run(screen, ref_name, items):
    ref = np.asarray(Image.open(f"{SRC}/{ref_name}").convert("RGB")).astype(float)
    plate = np.asarray(Image.open(f"{OUT}/{screen}-plate-shell.png").convert("RGB")).astype(float)
    out = {}
    for it in items:
        if it.get("circle"):
            cx, cy, rr = it["circle"]
            res = crop_rgba(ref, plate, (int(cx - rr - 2), int(cy - rr - 2), int(cx + rr + 3), int(cy + rr + 3)), lambda x, y: rr + 0.5 - np.hypot(x - cx, y - cy))
            rgba, (X, Y, W, H) = res; c = None
        else:
            res = extract(ref, plate, it["box"], it.get("color"))
            if res is None: print("nothing in", it["name"]); continue
            rgba, (X, Y, W, H), c = res
        Image.fromarray(rgba).save(f"{OUT}/{screen}-{it['name']}.png")
        out[it["name"]] = {"x": int(X), "y": int(Y), "w": int(W), "h": int(H), "color": None if c is None else [int(v) for v in c]}
        print(f"{it['name']:12s} x={X} y={Y} w={W} h={H}  colour {None if c is None else [int(v) for v in c]}")
    json.dump(out, open(f"{OUT}/{screen}-masks.json", "w"), indent=1)

BLUE = None
if __name__ == "__main__":
    s = sys.argv[1]
    if s == "plan":
        run("plan", "tt4.png", [
            {"name": "new", "box": (222, 352, 330, 402), "color": (255, 255, 255)},
            {"name": "plan", "box": (218, 402, 335, 452), "color": (255, 255, 255)},
            {"name": "check-on", "circle": (214.5, 503, 12)},
            {"name": "ring-gym", "box": (199, 535, 231, 566), "color": (255, 255, 255)},
            {"name": "ring-invest", "box": (199, 582, 231, 613), "color": (255, 255, 255)},
            {"name": "buy", "box": (232, 488, 330, 520), "color": (255, 255, 255)},
            {"name": "gym", "box": (232, 535, 300, 566), "color": (255, 255, 255)},
            {"name": "invest", "box": (232, 582, 300, 614), "color": (255, 255, 255)},
            {"name": "notes", "box": (398, 436, 530, 468), "color": (255, 255, 255)},
            {"name": "ago", "box": (398, 470, 480, 500), "color": (255, 255, 255)},
            {"name": "files", "box": (446, 585, 520, 612), "color": (255, 255, 255)},
            {"name": "doc", "box": (405, 586, 430, 612), "color": (255, 255, 255)},
        ])

    if s == "shopping":
        ref = np.asarray(Image.open(f"{SRC}/tt5.png").convert("RGB")).astype(float)
        blue = ref[690:735, 700:980].reshape(-1, 3); blue = blue[np.argsort(blue.sum(1))[:200]].mean(0)   # the crisp blue of "Thought"
        run("shopping", "tt5.png", [
            {"name": "shopping", "box": (178, 458, 488, 535)},
            {"name": "list", "box": (250, 535, 410, 604)},
            {"name": "check-on", "circle": (204, 696.5, 24.5)},
            {"name": "ring-fruits", "box": (176, 765, 233, 822)},
            {"name": "ring-grocery", "box": (176, 862, 233, 919)},
            {"name": "vegetables", "box": (246, 672, 428, 720), "color": (255, 255, 255)},
            {"name": "fruits", "box": (246, 768, 340, 818)},
            {"name": "grocery", "box": (246, 864, 386, 916)},
            {"name": "thought", "box": (680, 662, 1000, 755), "color": list(blue)},
            {"name": "ofthe", "box": (680, 755, 1000, 845), "color": list(blue)},
            {"name": "day", "box": (680, 845, 1000, 945), "color": list(blue)},
            {"name": "date", "box": (920, 948, 1045, 986)},
            {"name": "play", "box": (158, 1100, 205, 1155), "color": (255, 255, 255)},
            {"name": "wave", "box": (240, 1100, 425, 1228), "color": (255, 255, 255)},
            {"name": "highlights", "box": (682, 1115, 845, 1160), "color": (255, 255, 255)},
            {"name": "hdate", "box": (682, 1160, 845, 1196), "color": (255, 255, 255)},
            {"name": "plus5", "box": (742, 1376, 800, 1424), "color": (255, 255, 255)},
            {"name": "photoglyph", "box": (855, 1374, 905, 1426), "color": (255, 255, 255)},
            {"name": "photos", "box": (905, 1374, 1022, 1426), "color": (255, 255, 255)},
        ])

    if s == "split":
        W = (255, 255, 255)
        run("split", "tt6.png", [
            {"name": "new", "box": (240, 362, 365, 420), "color": W},
            {"name": "plan", "box": (230, 425, 380, 490), "color": W},
            {"name": "check-on", "circle": (219.5, 562.5, 16)},
            {"name": "ring-gym", "box": (200, 607, 240, 647), "color": W},
            {"name": "ring-invest", "box": (200, 671, 240, 711), "color": W},
            {"name": "buy", "box": (244, 545, 350, 582), "color": W},
            {"name": "gym", "box": (244, 610, 320, 645), "color": W},
            {"name": "invest", "box": (244, 674, 320, 710), "color": W},
            {"name": "notes", "box": (792, 468, 980, 512), "color": W},
            {"name": "ago", "box": (796, 518, 900, 560), "color": W},
            {"name": "files", "box": (862, 686, 960, 720), "color": W},
            {"name": "doc", "box": (804, 686, 838, 722), "color": W},
        ])
