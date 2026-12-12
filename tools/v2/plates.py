"""Background plates for the V2 screens: each reference with its interface removed (inpainted), so the rebuilt glass
and text can be drawn over exactly what was behind them.
usage: python -I plates.py <screen> (player | plan | shopping | split) [--show]"""
import sys, os, json
import numpy as np, cv2
from PIL import Image

SRC = os.path.join(os.path.dirname(os.path.abspath(__file__)), "../../preview/assets/local/v2/ref")
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "../../preview/assets/local/v2")
os.makedirs(OUT, exist_ok=True)

def rr_mask(shape, x0, y0, x1, y1, r, grow=0):
    """filled rounded rect"""
    m = np.zeros(shape, np.uint8)
    x0, y0, x1, y1, r = x0 - grow, y0 - grow, x1 + grow, y1 + grow, max(0, r + grow)
    x0, y0, x1, y1, r = (int(round(v)) for v in (x0, y0, x1, y1, r))
    cv2.rectangle(m, (x0 + r, y0), (x1 - r, y1), 255, -1)
    cv2.rectangle(m, (x0, y0 + r), (x1, y1 - r), 255, -1)
    for cx, cy in ((x0 + r, y0 + r), (x1 - r, y0 + r), (x0 + r, y1 - r), (x1 - r, y1 - r)):
        cv2.circle(m, (cx, cy), r, 255, -1, lineType=cv2.LINE_AA)
    return m

def ring(shape, rect, r, out, inn):
    return cv2.subtract(rr_mask(shape, *rect, r, grow=out), rr_mask(shape, *rect, r, grow=-inn))

def strokes(img, box, polarity="light", thresh=18, dilate=4):
    """the light (or dark) marks inside a box: text, icons, a slider"""
    x0, y0, x1, y1 = box
    g = cv2.cvtColor(img, cv2.COLOR_RGB2GRAY).astype(np.float32)
    crop = g[y0:y1, x0:x1]
    bg = cv2.GaussianBlur(cv2.medianBlur(crop.astype(np.uint8), 31).astype(np.float32), (0, 0), 6)
    d = (crop - bg) if polarity == "light" else (bg - crop)
    m = np.zeros(g.shape, np.uint8)
    m[y0:y1, x0:x1] = (d > thresh).astype(np.uint8) * 255
    return cv2.dilate(m, np.ones((dilate * 2 + 1, dilate * 2 + 1), np.uint8))

def bright(img, b, lum=170, dilate=5):
    """marks brighter than an absolute level (solid white icons, where a local background estimate fails)"""
    x0, y0, x1, y1 = b
    g = cv2.cvtColor(img, cv2.COLOR_RGB2GRAY)
    m = np.zeros(g.shape, np.uint8); m[y0:y1, x0:x1] = (g[y0:y1, x0:x1] > lum).astype(np.uint8) * 255
    return cv2.dilate(m, np.ones((dilate * 2 + 1, dilate * 2 + 1), np.uint8))

def box(shape, b, pad=0):
    m = np.zeros(shape, np.uint8); x0, y0, x1, y1 = b
    m[max(0, y0 - pad):y1 + pad, max(0, x0 - pad):x1 + pad] = 255; return m

def build(name, ref_name, parts):
    img = np.asarray(Image.open(f"{SRC}/{ref_name}").convert("RGB"))
    sh = img.shape[:2]
    mask = np.zeros(sh, np.uint8)
    for p in parts(img, sh):
        mask = cv2.bitwise_or(mask, p)
    plate = cv2.inpaint(cv2.cvtColor(img, cv2.COLOR_RGB2BGR), mask, 9, cv2.INPAINT_TELEA)
    # a light blur only where it was filled, so the fill blends into the soft photo around it
    soft = cv2.GaussianBlur(plate, (0, 0), 3)
    w = cv2.GaussianBlur(mask.astype(np.float32) / 255, (0, 0), 2)[..., None]
    plate = (plate * (1 - w) + soft * w).astype(np.uint8)
    cv2.imwrite(f"{OUT}/{name}-plate{'-shell' if SHELL else ''}.png", plate)
    Image.fromarray(mask).save(f"{OUT}/{name}-mask.png")
    print(name, "plate written,", int((mask > 0).mean() * 1000) / 10, "% of the picture filled")

SHELL = os.environ.get("SHELL_MODE") == "keep"   # keep the reference's own card shell (rim, bevel) in the plate

def player(img, sh):
    card = (275.6, 232.9, 1323, 966)
    if not SHELL: yield ring(sh, card, 144, 8, 30)                      # the rim and the bevel
    yield strokes(img, (640, 350, 1170, 520), thresh=10)                # title, artist
    yield strokes(img, (380, 645, 1245, 705), thresh=10)                # times
    yield strokes(img, (375, 715, 1250, 765), thresh=8)                 # slider
    yield bright(img, (385, 785, 1240, 890), lum=175, dilate=6)         # controls (solid icons)
    yield strokes(img, (385, 785, 1240, 890), thresh=10, dilate=5)      # controls (outlined icons)
    if not SHELL: yield cv2.subtract(rr_mask(sh, 1180, 240, 1323, 966, 0), rr_mask(sh, *card, 144, grow=-48)) & rr_mask(sh, *card, 144, grow=8)  # the thick right bevel

def circle(sh, cx, cy, r):
    m = np.zeros(sh, np.uint8); cv2.circle(m, (int(round(cx)), int(round(cy))), int(round(r)), 255, -1, lineType=cv2.LINE_AA); return m

def plan(img, sh):
    # tt4: the dot-matrix title, the row labels and check circles, the cards' labels, the files card's doc glyph
    yield strokes(img, (220, 352, 335, 452), thresh=10, dilate=3)       # NEW PLAN
    for y in (503, 550, 597): yield circle(sh, 214.5, y, 15)            # the three check circles
    yield strokes(img, (232, 488, 330, 616), thresh=10, dilate=3)       # Buy food, GYM, Invest
    yield strokes(img, (398, 436, 530, 500), thresh=10, dilate=3)       # Image Notes, 2h ago
    yield strokes(img, (446, 585, 520, 612), thresh=10, dilate=3)       # Your files
    yield strokes(img, (405, 586, 430, 612), thresh=12, dilate=2)       # the doc glyph in its circle

def shopping(img, sh):
    yield strokes(img, (178, 458, 488, 604), polarity="dark", thresh=12, dilate=3)   # Shopping List (dots)
    yield circle(sh, 204, 696.5, 27)                                                  # the white check disc
    for y in (793, 890): yield circle(sh, 204, y, 27)                                 # the rings
    yield strokes(img, (246, 672, 428, 720), thresh=10, dilate=3)                     # Vegetables (white)
    yield strokes(img, (246, 772, 350, 818), polarity="dark", thresh=10, dilate=3)    # Fruits (its line only: the pills' gap stays)
    yield strokes(img, (246, 868, 386, 914), polarity="dark", thresh=10, dilate=3)    # Grocery
    yield strokes(img, (680, 662, 1000, 945), polarity="dark", thresh=5, dilate=10)   # Thought of the day (it softens line by line)
    yield strokes(img, (920, 948, 1045, 986), polarity="dark", thresh=5, dilate=3)    # 1 Jun 2026
    yield strokes(img, (158, 1100, 205, 1155), thresh=8, dilate=4)                    # play
    yield strokes(img, (240, 1100, 425, 1232), thresh=4, dilate=7)                    # the waveform's soft bars, glow and all
    yield strokes(img, (682, 1115, 845, 1196), thresh=10, dilate=3)                   # Highlights, 25 May 2026
    yield strokes(img, (742, 1376, 800, 1424), thresh=10, dilate=3)                   # +5
    yield strokes(img, (855, 1374, 1022, 1426), thresh=10, dilate=3)                  # photo glyph, Photos

def split(img, sh):
    yield strokes(img, (232, 362, 380, 490), thresh=10, dilate=3)        # NEW PLAN
    for y in (562.5, 626.5, 690.5): yield circle(sh, 219.5, y, 19)       # the three check circles
    yield strokes(img, (244, 545, 350, 710), thresh=10, dilate=3)        # Buy food, GYM, Invest
    yield strokes(img, (792, 468, 980, 560), thresh=10, dilate=3)        # Image Notes, 2h ago
    yield strokes(img, (862, 686, 960, 720), thresh=10, dilate=3)        # Your files
    yield strokes(img, (804, 686, 838, 722), thresh=12, dilate=2)        # the doc glyph

SCREENS = {"player": ("tt3.png", player), "plan": ("tt4.png", plan), "shopping": ("tt5.png", shopping), "split": ("tt6.png", split)}
if __name__ == "__main__":
    n = sys.argv[1]
    build(n, *SCREENS[n])
