# Asset attribution

Every non-code asset in this repository (icons, images, fonts, design files) is listed here with its author, source
and licence.

**Policy:** omaboard ships no favicons, logos or other images taken from the sites it links to, and fetches none from
a site or a third party. The favicon icon mode shows only the favicons the browser has already stored, behind the
optional `favicon` permission; they stay in the browser and are never committed. Every asset is
original, CC0, OSI open source or under a Creative Commons licence that allows redistribution. omaboard is a fork of
h-board by Qubernetic (see `NOTICE`). No Qubernetic mark, micro mark, lockup or logo, and no favicon or logo of another
site, remains in this repository; the names "Qubernetic" and "h-board" stay trademarks of Qubernetic.

**Pins:** the files copied from elsewhere, and the files rendered or written here, are pinned
by sha256 in `.config/assets.toml`; `just assets` (part of `just ci`) fails on a missing or changed file.

| File | Author | Source | Licence | Use |
|---|---|---|---|---|
| `packages/host-extension/public/icons/<size>.png` (16, 32, 48, 128) | omaboard contributors | our own drawing: line art in #9ECE6A on a transparent background, four tiles in a 2 × 2 grid with the top-left one filled, the style of Omarchy's own extension icons; option A of the page "Extension icon" in `docs/design/omaboard.figcraft`, drawn by `scripts/draw-icons.mjs` (run by hand), not taken from any other source. The toolbar icon is not a file: the service worker draws it at run time, the filled tile in the palette's accent and the outlined ones in its text colour, on its background, with the same numbers (`packages/host-extension/src/icon.ts`) | Apache-2.0 | the extension icon (the manifest's `icons`), the toolbar icon until a page reports its colours, and the favicon of the settings page |
| `docs/design/omaboard.figcraft` | omaboard contributors | drawn in FigCraft from the design of h-board (Apache-2.0); made from the working drawing by `scripts/clean-drawing.mjs`, which keeps the pages "Omarchy native" and "Extension icon" only, draws a plain grey square where a site's favicon was, and leaves no picture in the file; the file is one zip archive holding `document.json` | Apache-2.0 | the design file; the page "Omarchy native" is the drawing of the start page and the source of the sample library; the page "Extension icon" holds the icon drawings |
| `packages/ui-omarchy/assets/fonts/Phosphor.ttf`, `packages/ui-omarchy/assets/fonts/LICENSE-Phosphor.txt`, `packages/ui-omarchy/assets/fonts/phosphor-map.json` | Phosphor Icons (Helena Zhang, Tobias Fried) | https://github.com/phosphor-icons/web, release 2.1.1, `src/regular/Phosphor.ttf` and `LICENSE`, unchanged; the map listing the font's code points | MIT | the Omarchy page's icon font, and the code point of each icon name |
| `packages/ui-omarchy/assets/fonts/JetBrainsMono-Regular.woff2`, `packages/ui-omarchy/assets/fonts/JetBrainsMono-Bold.woff2`, `packages/ui-omarchy/assets/fonts/OFL-JetBrainsMono.txt` | The JetBrains Mono Project Authors (JetBrains s.r.o.) | JetBrains Mono (https://github.com/JetBrains/JetBrainsMono), release v2.304, `JetBrainsMono-2.304.zip`: `fonts/webfonts/JetBrainsMono-Regular.woff2`, `fonts/webfonts/JetBrainsMono-Bold.woff2` and `OFL.txt`, unchanged | OFL-1.1 | the Omarchy page's fallback typeface, bundled with the page and used when the native theme host does not name a font; licence text in `OFL-JetBrainsMono.txt` beside them |
| `packages/ui-omarchy/assets/brands/*.svg`, `packages/ui-omarchy/assets/brands/NOTICE` | Simple Icons contributors; the marks belong to their owners | Simple Icons 16.38.1 (https://github.com/simple-icons/simple-icons), `icons/<slug>.svg`, copied unchanged; the notice is written here and lists the brand guidelines | CC0-1.0; the marks are trademarks of their owners | the brand marks a site's tile shows in the brand icon mode, drawn in one colour (the palette's text role), bundled with the page and never fetched |
