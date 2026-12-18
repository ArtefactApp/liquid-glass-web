# Liquid glass for the web

[Artefact](https://github.com/ArtefactApp/Artefact)'s liquid glass as a web component library: the Android app's
glass (refraction, chromatic fringe, rim light, press swell and jiggle, Compose's springs) drawn with WebGL2 from the
same maths, so it looks the same in every browser. Text and icons are drawn into the glass scene too, so glass over
them bends them.

**[Live demo: the component gallery](https://artefactapp.github.io/liquid-glass-web/)** · [Docs](https://artefactapp.github.io/liquid-glass-web/demo/docs.html) · [React example](https://artefactapp.github.io/liquid-glass-web/demo/react.html)

```
pnpm install
pnpm preview          # http://127.0.0.1:5173/  → the gallery (localhost only; Ctrl+C to stop)
```

## Layout

```
src/                  the library
  index.js            every public export, from one place
  styles/glass.css    the components' styles (link it on any page that uses the library)
  core/               the stage (one WebGL canvas, every glass layer), renderer, shaders, ink layer, press and drag
                      physics, springs, theme tokens, the wall (scene.js)
  components/         buttons, surfaces, controls, tabs, the iOS 26 tab bar, search, overlays, cards, the app's desk cards
  icons/              Lucide (the app's set) and Material Rounded glyphs (with their SVG sources)
  assets/fonts/       Outfit, Doto, DM Serif Display, Plus Jakarta Sans, Fraunces, Bricolage Grotesque (OFL)
  licenses/           third-party licences
demo/                 the gallery: index.html, gallery.js, gallery.css, and its pictures and sounds (assets/)
tests/                gallery.test.mjs, phone.test.mjs, widgets.test.mjs (Playwright)
tools/                the local server, screenshots, profiling
```

## Using it

```html
<link rel="stylesheet" href="src/styles/glass.css">
<canvas id="gl"></canvas>
<main id="page"></main>
<div id="overlays"></div>
<script type="module">
  import { GlassStage, GlassTabBar, GlassCard, GlassPlayerCard } from './src/index.js';
  const stage = new GlassStage(document.getElementById('gl'), { theme: 'light', preset: 'crystal' });
  await stage.init();
  stage.baseEl = document.getElementById('page');
  stage.overlayRoot = document.getElementById('overlays');
  stage.ink.watch(stage.baseEl);            // draw the page's text and icons into the scene
  stage.baseEl.append(GlassPlayerCard(stage, { title: 'Glass Morning', artist: 'Artefact', src: 'tune.wav' }).el);
</script>
```

Every component returns `{ el, … }`: put `el` in the page, the stage draws its glass. The DOM keeps the hit targets,
focus, labels and ARIA roles (`button`, `switch`, `slider`, `radio`, `checkbox`, `tablist`, `dialog`, `menu`), so
keyboard and screen readers work as on any page.

## React, Docs and Studio

React 18+ bindings are available from `liquid-glass-web/react` (React and React DOM are optional peer dependencies).
Wrap the client UI in `<GlassProvider>` and use the exported components and `useGlassStage()` hook; `GlassCard` and
`GlassPanel` render React children into their glass body. See [`demo/react.html`](demo/react.html) for a runnable
no-build example. The gallery's code button opens the separate desktop-first documentation site at
[`demo/docs.html`](demo/docs.html). It provides hash-routed component pages, live previews and framework examples
from the shared registry. Open Studio from an entry to tune component and stage options and share the tuned URL.

## Components

| Web | Android source (`ui/glass/`) | File |
|---|---|---|
| `GlassCircle`, `GlassPill`, `GlassChip`, `GlassBackButton`, `GlassTextAction` | `Buttons.kt`, `Pages.kt` | `components/buttons.js` |
| `GlassCard`, `GlassPanel`, `GlassBar`, `GlassRow`, `BarGlyphButton` | `Surfaces.kt`, `Buttons.kt` | `components/surfaces.js` |
| `GlassToggle`, `GlassSlider`, `GlassRadio`, `GlassTick`, `GlassLoader`, `GlassTextField`, `GlassStepper`, `GlassProgress` | `Controls.kt`, `Pages.kt`, `Loader.kt` | `components/controls.js` |
| `GlassTabs` (the app's tab bar: a lens that slides and stretches between tabs) | `Tabs.kt` | `components/tabs.js` |
| `GlassTabBar` (iOS 26: icons, a grey pill that turns into a lens when held, a search button that opens a field), `GlassSegmented` | measured from Apple's iOS 26 images | `components/tabbar.js` |
| `GlassSearch` (a circle that expands into a search capsule) | web addition | `components/search.js` |
| `GlassDialog`, `GlassSheet` (drag down to dismiss), `GlassToast`, `GlassMorphMenu` (the drip menu) | `Overlays.kt`, `LiquidMorph.kt` | `components/overlays.js` |
| `GlassPlayerCard`, `GlassPhotoNoteCard`, `GlassPhotoCard`, `GlassFilesCard`, `GlassThoughtCard`, `GlassVoiceCard`, `Bento`, `Stack` | web, after the app's cards | `components/cards.js` |
| `ListCard` (also in glass), `CheckPill`, `NoteCard`, `ThoughtCard`, `VoiceCard`, `RecentCard`, `StarredCard`, `CollectionCard` | `home/Cards.kt` | `components/widgets.js` |
| Press swell, lean, jiggle, glow | `Press.kt` | `core/press.js` |
| Lens refraction, chromatic fringe, depth, rim | `backdrop/Shaders.kt` (Kyant, Apache-2.0) | `core/shaders.js` |
| The four glass profiles, theme tokens, spacing | `Style.kt`, `ClearTheme.kt` | `core/theme.js` |
| Springs, Bouncy / Calm / Jelly | `Motion.kt` | `core/spring.js` |

Each card is one component: `GlassPhotoCard(stage, { src, title, subtitle, chips })` returns the whole card, glass,
picture, words and chips together. Every colour, size and picture is an option.

## Options worth knowing

- **One glass.** Every surface (the tab bar and its search button, chips, circles, cards, dialogs, sheets, toasts)
  wears the same glass at the chosen profile (Default, Frosted, Crystal, Lite: `stage.setPreset`).
- **Tab bar**: `GlassTabBar(stage, { tabs, search, labels, pill, lens, smooth })`. Icons only unless `labels: true`;
  `pill` is the resting grey, `lens` the held lens's glass (`LENS`), `smooth: false` brings back a bouncy lens.
  `search: { placeholder, onInput, … }` folds the bar into a circle and opens a field beside it.
- **Overlays** take `blurDp` (16 by default, the drip menu's); a dialog's buttons fade and grow with it.
- **Cards**: the player plays a `src` (or keeps its own clock), its art takes a picture, a gif, svg markup or any
  element; a photo note's picture fades into the glass (`fade: [from, to]`); the voice card's ovals follow the live
  sound while it plays or records (tap to play, press and hold to record).
- **Adaptive ink** (on): words in the theme's ink turn dark or light by their WCAG contrast against what is behind them.
- **Clipping**: `stage.setClip(fromZ, toZ, rect)` keeps a scrolling pane's glass and words off a dock above it.
- `stage.setSpeed(x)` scales every animation (default 1.3). Slider and toggle thumbs always wear the Default glass.

## How it draws

Everything draws to one canvas, back to front. Each glass element is handed a copy of what is already under it, so a
button on a card bends the card, and a dialog bends the page. Frames are diffed: only what changed is redrawn (a
scissored region), blurred backdrops are kept and reused, and while an overlay is open the page under its scrim is kept
too, so a sheet sliding in draws only itself. `?verify=1` proves each partial frame pixel-identical to a full redraw.

## The wall

The glass needs something to bend. The demo's Wall list offers the photographs present in `demo/assets/local/walls/`
(the owner's: `lake.jpg`, `misurina.jpg`, `coast.jpg`, `snow.jpg`) and `demo/assets/local/bigsur.jpg`. That folder is
git-ignored: those pictures are not cleared for publishing. A fresh checkout shows the public-domain aurora
(`demo/assets/CREDITS-aurora.txt`). Photographs are shown as they are: no veil, fade or filter.

## Tests

```
pnpm preview                 # the tests need the server
pnpm test:gallery            # every component with real input (Chromium; pass firefox or webkit to the script)
pnpm test:verify             # the same, with every partial redraw checked against a full one
pnpm test:phone              # 390 px, real touch
pnpm test:widgets            # the cards driven end to end: ticks, chips, the player, the gif, recording a voice note
pnpm test:docs               # Docs, Studio, clipboard and executable registry examples
pnpm test:react              # the no-build React example and state-driven controls
```

## Licences

MIT OR Apache-2.0 (`LICENSE-MIT`, `LICENSE-APACHE`). Third-party material is listed in [NOTICE](NOTICE): the lens
shaders are adapted from AndroidLiquidGlass by Kyant (Apache-2.0); fonts are OFL; icons are Lucide (ISC) and Material
(Apache-2.0).
