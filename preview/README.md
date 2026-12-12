# Artefact glass for the web

The Android app's liquid glass, drawn with WebGL from the same maths, so a web page can wear it. Two pages:

- **`gallery.html`** is every glass component in one place: buttons, surfaces, controls, overlays, the drip menu,
  and the app's home screen widgets. Switch panes with the iOS 26 style tab bar (its search button opens a search
  field). Text and icons are drawn into the glass scene too, so glass over them bends them.
- **`crystal-menu.html`** is the first, single-component preview (the drip menu on a PDF page).

## Run it

```
pnpm install
pnpm preview          # http://127.0.0.1:5173/gallery.html  (localhost only; Ctrl+C to stop)
```

The strip on the page switches the glass preset (Default, Frosted, **Crystal**, Lite), the theme, and the
motion style (Calm, Normal, **Bouncy** = the app's default, Jelly). Add
`?pane=overlays&preset=crystal&theme=dark&motion=jelly` to the address to start there.

## Components (`preview/lib/`)

| Web | Android source (`ui/glass/`) | File |
|---|---|---|
| `GlassCircle`, `GlassPill`, `GlassChip`, `GlassBackButton`, `BarGlyphButton` | `Buttons.kt` | `controls.js`, `surfaces.js` |
| `GlassTextAction`, `GlassRadio`, `GlassTick` | `Pages.kt` | `controls.js`, `switches.js` |
| `GlassCard`, `GlassPanel` | `Surfaces.kt` | `surfaces.js` |
| `GlassBar`: a glass capsule of `BarGlyphButton`s, as in the viewer's toolbar (no single function in the app) | `Buttons.kt` | `surfaces.js` |
| `GlassToggle`, `GlassSlider` | `Controls.kt` | `switches.js` |
| `GlassLoader` | `Loader.kt` | `switches.js` |
| `GlassTabs` (the app's tab bar: a lens that slides and stretches between tabs) | `Tabs.kt` | `tabs.js` |
| `GlassTabBar` (iOS 26: icons, a grey pill that turns into a lens when held, a search button that opens a field; `labels: true` adds names), `GlassSegmented` | measured from Apple's iOS 26 images | `apple.js` |
| `ListCard` + `CheckPill`, `NoteCard`, `RecentCard`, `StarredCard`: the app's home screen widgets | `home/Cards.kt`, `widget/*.kt` | `widgets.js` |
| Text and icons drawn in the scene, adaptive ink (WCAG contrast) | web addition | `ink.js` |
| `GlassSearch` (a circle that expands into a search capsule), `GlassStepper`, `GlassProgress` | web additions | `search.js`, `switches.js` |
| `GlassDialog`, `GlassSheet` (drag down to dismiss), `GlassToast`, `GlassRow`, `GlassTextField` | `Overlays.kt` | `overlays.js`, `surfaces.js`, `switches.js` |
| `GlassMorphMenu` (the drip menu: the one popover menu) | `LiquidMorph.kt`, `MorphButton.kt` | `overlays.js` |
| Press swell, lean, jiggle, glow | `Press.kt` | `press.js` |
| Lens refraction, chromatic fringe, depth, rim | `backdrop/Shaders.kt` (Kyant, Apache-2.0) | `shaders.js` |
| The four presets, theme tokens, spacing | `Style.kt`, `ClearTheme.kt` | `theme.js` |
| Springs, Bouncy / Calm / Jelly | `Motion.kt` | `../src/spring.js` |

The springs are Compose's, solved exactly, so the same two numbers move the same way.

Everything draws to one canvas in back-to-front layers. Each glass element is handed a copy of what is
already under it, so a button on a card refracts the card, and a dialog refracts the page and the card.
The DOM keeps the hit targets, focus rings, labels and ARIA roles (`button`, `switch`, `slider`, `radio`,
`tablist`, `dialog`, `menu`), so keyboard and screen readers work as on any page.

## Options worth knowing

- `GlassTabs(stage, { tabs, lens, tint, slide, pressedScale })`: `lens: 'glass'` (default) is a clear refracting lens
  like Apple's tab bar, `'color'` the app's near-white pill. `tint` is the one colour of the label and icon under the
  lens (default `'#0A84FF'`); `false` keeps the ordinary ink, `true` uses each tab's own accent. `slide` is the spring
  the lens glides on (default damping 0.8, stiffness 260; the app's is a stiff 1000).
- Slider and toggle thumbs always wear the Default glass, whatever the preset.
- `stage.setSpeed(x)` scales every animation (default 1.3).

## Text and icons inside the glass

Page text and SVG icons are drawn into the WebGL frame (`lib/ink.js`) at the depth of the glass that owns them, so a
lens, a sheet or a dialog above them bends and blurs them as in the app. The page's own copies stay, invisible, for
clicks, focus, selection and screen readers. Inputs stay real text.

**Adaptive ink** (on by default, the strip's Ink switch): ink in the theme's colour turns dark or light by the WCAG
contrast it would have against what is behind it (the photo's relative luminance, the page of print, and the glass's
own wash). Controls in one row decide together, it only flips when the other ink is clearly better (15% hysteresis),
and it crossfades. Candy buttons, tinted labels and frosted dialogs keep their designed ink.

## Cards of liquid glass (`lib/cards.js`, `lib/widgets.js`)

The Widgets pane shows cards built from the same glass as the tab bar, chips and circles, so the glass profile
(Default, Frosted, Crystal, Lite) changes them all alike. Every colour, size and picture is an option.

| Component | What it is |
|---|---|
| `ListCard({ glass: true, colors })` | a checklist: dot-type title, glass pills that tick (a plan, a shopping list) |
| `GlassPhotoNoteCard({ src, fade })` | a photo note: the picture fades into the glass (`fade: [from, to]`), nothing behind it |
| `GlassPhotoCard({ src, chips })` | a photo filling the card, its title, glass chips over it |
| `GlassFilesCard`, `GlassThoughtCard` | files with a glass button; a thought, softer line by line |
| `GlassVoiceCard({ src })` | a voice note whose ovals follow the live sound: tap to play or pause, press and hold to record (R on a keyboard) |
| `GlassPlayerCard({ art, title, artist, total })` | a music player: art (a picture, a gif, svg markup or any element), a scrubber you drag, replay, previous, play/pause, next, share |
| `ListCard`, `NoteCard`, `ThoughtCard`, `VoiceCard`, `RecentCard`, `StarredCard`, `CollectionCard` | the app's own desk cards, in its tones (`lib/widgets.js`) |
| `Bento(...cards)`, `Stack(...cards)` | layouts that keep cards level: two columns sharing row heights; a column whose last card fills it |

Each card is one component: `GlassPhotoCard(stage, { src, title, subtitle, chips })` returns the whole card, glass,
picture, words and chips together; nothing has to be assembled by hand. Overlays take `blurDp` (16 by default, the
pop-up menu's); the tab bar and segmented control take `pill` (the resting grey), `lens` (the held lens's glass) and
`smooth` (false for a bouncy lens).

Pictures in the demo are public domain (the aurora) or the app's own; the player's gif and tune were made for it.
`pnpm test:widgets` drives every one of them (ticks, chips, the player's clock and seeking, the gif, recording and
playing back a voice note, a dialog's buttons, the search field).

Walls: the strip's Wall list offers the photographs present. Your own go in `preview/assets/local/walls/`
(`lake.jpg`, `misurina.jpg`, `coast.jpg`, `snow.jpg`; git-ignored, so pictures not cleared for publishing stay yours);
without them the page falls back to the aurora.

## The wall behind the glass

The glass needs something to bend, so the page has a photograph behind it (the **Wall** switch in the strip):

- **Big Sur**: Apple's macOS Big Sur wallpaper, the owner's pick (default when present; git-ignored, not for publishing).
- **Street photo**: a picture the owner picked. It lives in `preview/assets/local/`, which is git-ignored, because its
  photographer and license are unknown. It is used when present and never published.
- **Aurora photo**: *Aurora borealis over Eielson Air Force Base, Alaska*, a US Air Force photo in the public domain
  (`assets/CREDITS-aurora.txt`). This is what a fresh checkout shows.
- **Soft wall**: the app's own painted aurora, a plain gradient.

The photographs are shown exactly as they are: no veil, fade or filter. Each has a focus point for when the screen is
narrower than the picture. Add `?bg=aurora` (or `local`, `wall`) to choose.

## Tests

```
pnpm test:gallery           # every component with real input, Chromium (27 checks)
node tools/gallery-test.mjs shots-gallery firefox      # also: webkit
pnpm test:gallery-phone     # 390 px, real touch, tap-through guard on the drip menu
pnpm test:live              # the first preview: press, open, jelly overshoot, Escape, drag-off
```

## What is different or missing

- The glass bends what the canvas holds. A browser cannot let a shader read arbitrary page pixels, so glass
  cannot refract ordinary page text. Under an overlay the labels fade out instead, where Android blurs them.
- Not pixel-identical: the blur kernel and colour pipeline differ from Android's. The maths and the
  constants are the same.
- Adaptive ink is off, as it is by default in the app. Long-press bloom and haptics are not ported.
- `GlassLoader` approximates Material 3 Expressive's loading indicator with a morphing rounded polygon.
- Fonts: the app's interface face is **Outfit**. `DESIGN.md` still says Plus Jakarta Sans.

## Licences

See `../NOTICE`. The lens shaders are adapted from AndroidLiquidGlass by Kyant (Apache-2.0).
