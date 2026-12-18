# Contributing to liquid glass for the web

Thanks for helping! Bug reports, ideas and focused pull requests are all welcome.

## Before you start

- Look through the [open issues](https://github.com/ArtefactApp/liquid-glass-web/issues) first. For anything big, open an issue so we can agree on the approach before you write it.
- Keep a pull request to one change, with a clear description. For anything visible, attach a screenshot or a short recording, and say which browser and GPU you tried it on.

## Running it

```
pnpm install
pnpm preview          # http://127.0.0.1:5173/ , the gallery (Ctrl+C to stop)
```

The layout is described in the [README](README.md#layout): `src/` is the library, `demo/` is the gallery and docs, `tests/` and `tools/` are the Playwright tests and helper scripts.

## Tests

With `pnpm preview` running in another terminal:

```
pnpm test               # gallery, phone and widgets
pnpm test:verify        # the gallery again, proving every partial redraw matches a full one
pnpm test:docs          # Docs, Studio and the registry examples
pnpm test:react         # the no-build React example
```

Run the ones that cover what you changed, and say which you ran in the pull request. If you change how something is drawn, `pnpm test:verify` is the one that catches a partial redraw that differs from a full redraw.

## Rules of the code

- **One canvas.** Everything draws to the stage's single WebGL2 canvas. A component returns `{ el, … }`, and the DOM element keeps the hit target, focus, label and ARIA role, so keyboard and screen readers work as on any page. Do not replace that with canvas-only input.
- **Match the app.** The glass maths, springs and theme tokens follow the Android app (see the table in the README). If you change a value, say which app value it mirrors.
- **No fake glass in the library.** In `src/`, do not stand in for a glass surface with a translucent colour or a CSS `backdrop-filter`. Draw it with the stage. (The demo's own page chrome may use `backdrop-filter`.)
- **Relative paths only.** The site is served from a sub-path on GitHub Pages, so a root-absolute URL (`/src/...`) breaks it. Use relative paths.
- **No build step, no new runtime dependencies.** The library is plain ES modules that load straight in a browser. React is an optional peer dependency.
- **Pictures, fonts and sounds need a licence.** Add anything third-party to [NOTICE](NOTICE) and `src/licenses/`. Photos you do not have the right to publish go in `demo/assets/local/`, which is git-ignored.
- Match the code around your change: naming, comment density and idiom.

## Licence

By contributing you agree that your contribution is licensed under MIT OR Apache-2.0, like the rest of the project.
