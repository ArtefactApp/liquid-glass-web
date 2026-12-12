"""The photo behind each V2 design with every card taken out, so the cards can be live glass over it.

Inside a card the reference shows the backdrop through frosted glass: blurred, with a wash. Where a card shows the
backdrop (a list, a thought), its middle keeps that blurred view, shifted to the level of the photo around the card,
and the band under the rim (where the glass bends what is behind) is filled smoothly between the two. Where a card
shows a picture of its own (highlights, image notes, files), all of it is filled smoothly from the photo around it.

usage: python -I backdrops.py <screen>|all      reads <screen>-plate-shell.png (the reference without its labels)
writes <screen>-bg.png next to it."""
import sys, os
import numpy as np, cv2
from PIL import Image

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "../../preview/assets/local/v2")

# x0, y0, x1, y1, radius, shows the backdrop (True) or a picture of its own (False)
CARDS = {
    "player": [(275.6, 232.9, 1323, 966, 144, True)],
    "plan": [(178, 322, 376, 633, 32, True), (380, 321, 557, 511, 36, False), (380, 515, 557, 634, 36, False)],
    "shopping": [(135, 405, 528, 966, 48, True), (652, 628, 1063, 1008, 50, True), (135, 1081, 528, 1244, 48, True), (652, 1080, 1063, 1462, 48, False)],
    "split": [(170, 314, 440, 742, 40, True), (767, 302, 1022, 575, 40, False), (767, 583, 1022, 754, 40, False)],
}
# what sits on a card and is not the backdrop showing through (the album art, the rows' pills): filled smoothly too
NOT_BACKDROP = {
    "player": [(345, 296, 620, 570)],
    "plan": [(183, 468, 372, 628)],
    "shopping": [(145, 640, 518, 950), (150, 1095, 440, 1235)],
    "split": [(178, 522, 432, 732)],
}

def rr(shape, x0, y0, x1, y1, r, grow=0.0):
    """a filled rounded rect, anti-aliased (float 0..1)"""
    yy, xx = np.mgrid[0:shape[0], 0:shape[1]].astype(np.float32) + 0.5
    x0, y0, x1, y1, r = x0 - grow, y0 - grow, x1 + grow, y1 + grow, max(0.0, r + grow)
    cx, cy, hw, hh = (x0 + x1) / 2, (y0 + y1) / 2, (x1 - x0) / 2, (y1 - y0) / 2
    qx, qy = np.abs(xx - cx) - (hw - r), np.abs(yy - cy) - (hh - r)
    d = np.hypot(np.maximum(qx, 0), np.maximum(qy, 0)) + np.minimum(np.maximum(qx, qy), 0) - r
    return np.clip(0.5 - d, 0, 1)

def fill(img, known, iters=400):
    """smooth (harmonic) fill of the unknown pixels from the known ones: push-pull, then relaxation"""
    k = known.astype(np.float32)
    levels = [(img * k[..., None], k)]
    while min(levels[-1][1].shape) > 8:
        a, w = levels[-1]
        levels.append((cv2.pyrDown(a), cv2.pyrDown(w)))
    est = None
    for a, w in reversed(levels):
        if est is not None:
            up = cv2.resize(est, (w.shape[1], w.shape[0]), interpolation=cv2.INTER_LINEAR)
            ww = np.clip(w * 4, 0, 1)[..., None]
            est = np.where(w[..., None] > 1e-4, a / np.maximum(w[..., None], 1e-6), up) * ww + up * (1 - ww)
        else:
            est = a / np.maximum(w[..., None], 1e-6)
    out = np.where(known[..., None] > 0.5, img, est)
    # relax: each unknown pixel becomes the mean of its neighbours (Laplace's equation), the known ones stay
    unk = known < 0.5
    ys, xs = np.where(unk)
    if not len(ys): return out
    y0, y1, x0, x1 = max(0, ys.min() - 2), ys.max() + 3, max(0, xs.min() - 2), xs.max() + 3
    sub, su = out[y0:y1, x0:x1].copy(), unk[y0:y1, x0:x1]
    for _ in range(iters):
        nb = cv2.blur(sub, (3, 3))
        sub[su] = nb[su]
    out[y0:y1, x0:x1] = sub
    return out

def build(screen):
    plate = np.asarray(Image.open(f"{OUT}/{screen}-plate-shell.png").convert("RGB")).astype(np.float32)
    sh = plate.shape[:2]
    hole = np.zeros(sh, np.float32)
    for (x0, y0, x1, y1, r, _) in CARDS[screen]:
        hole = np.maximum(hole, rr(sh, x0, y0, x1, y1, r, grow=5))
    known = (hole < 0.02).astype(np.float32)
    smooth = fill(plate, known)
    soft = cv2.GaussianBlur(plate, (0, 0), 6)
    base, kn = smooth.copy(), known.copy()
    for (x0, y0, x1, y1, r, see) in CARDS[screen]:
        if not see: continue
        # the middle of the card: the frosted view of the backdrop, without the rim's bending and the glass's wash
        m = float(np.clip(0.16 * min(x1 - x0, y1 - y0), 22, 70))
        inner = rr(sh, x0, y0, x1, y1, r, grow=-m) > 0.5
        for (a, b, c, d) in NOT_BACKDROP.get(screen, []):
            inner[max(0, b - 12):d + 12, max(0, a - 12):c + 12] = False
        edge = inner & (rr(sh, x0, y0, x1, y1, r, grow=-m - 10) < 0.5)
        shift = (soft[edge] - smooth[edge]).mean(axis=0)              # the wash: how much lighter the glass reads
        base[inner] = (soft - shift)[inner]
        kn[inner] = 1
    out = fill(base, kn, iters=300) if (kn > known).any() else smooth  # the band under each rim, between the two
    # a whisper of grain where it was filled, like the photo's own
    rng = np.random.default_rng(7)
    grain = cv2.GaussianBlur(rng.normal(0, 1.4, sh).astype(np.float32), (0, 0), 0.7)[..., None]
    out = out + grain * (1 - known[..., None])
    w = hole[..., None]
    out = plate * (1 - w) + out * w
    Image.fromarray(np.clip(out + 0.5, 0, 255).astype(np.uint8)).save(f"{OUT}/{screen}-bg.png")
    print(screen, "backdrop written")

if __name__ == "__main__":
    for s in (CARDS if sys.argv[1] == "all" else [sys.argv[1]]):
        build(s)
