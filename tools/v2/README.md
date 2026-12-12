# Rebuilding a reference design

The V2 screens are live components: each card is the engine's glass over the photo behind it, every label live text in
the matched face, every glyph an SVG, the ticks, chips and scrubber working. Only the pictures a design shows on a card
(an album cover, a photo note, the highlights' photo) are pictures. A live card cannot match its reference exactly:
inside a card the reference shows a backdrop that its glass bent, and that backdrop is gone once the card is painted out.
The scores measure how close the live glass comes (about 23 to 26 dB; the old baked plates reached 40 to 48).

- `python -I v2/backdrops.py all`: the photo behind each design with its cards painted out (`<screen>-bg.png`).
- `python -I v2/content.py`: the pictures on the cards, with rounded, feathered and faded edges.
- `?p=refH:30,refA:40,sat:1.4,wash:-0.05` on `v2.html` tunes a screen's cards against the score (wash: white +a, black -a).

The steps below made the earlier exact plates, and still measure fonts and positions:

The V2 screens (`preview/v2.html`) were measured from their reference images with these tools. The references and
everything derived from them live in `preview/assets/local/` (git-ignored: they are other people's work).

1. `python -I v2/fontmatch.py <ref> <x0,y0,x1,y1> "<text>" light|dark <fonts dir> <font files>`: font, weight, size,
   left edge and baseline of a line of text, by normalised correlation of glyph masks (`OPSZ`, `WEIGHTS`, `SIZES` narrow it).
2. `SHELL_MODE=keep python -I v2/plates.py <screen>`: the background plate, the reference with its interface inpainted
   away (the cards' glass shells kept).
3. `python -I v2/masks.py <screen>`: exact masks of labels and glyphs. For a mark of colour c over plate p the reference
   is p + a(c - p), so a is solved per pixel; writes `<screen>-<name>.png` and `<screen>-masks.json` (the page reads it).
4. `node tools/v2shot.mjs <screen> <w> <h> out.png` renders the screen at its reference size; `python -I v2/score.py
   <ref> out.png <prefix>` scores it (mean error, share within 4 and 12 levels, PSNR) and writes a heat map.
5. `node tools/v2-test.mjs <dir>` checks the screens' interactions.
