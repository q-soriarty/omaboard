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
| `packages/ui/assets/mark.json` | omaboard contributors | a plain placeholder: four tiles in a 2 × 2 grid on a grid of 76 × 40 characters, written by a small script, not taken from any other source. Replaced by the real mark in a later change | Apache-2.0 | the mark on the home · standby page, bundled with the page |
| `packages/host-extension/public/icons/mark.svg`, `packages/host-extension/public/icons/mark-on-dark.svg` | omaboard contributors | a plain placeholder drawn for this repository: four rounded tiles in a 2 × 2 grid. `mark.svg` switches its ink by `prefers-color-scheme`; `mark-on-dark.svg` has the light ink. Replaced by the real icons in a later change | Apache-2.0 | the favicon of the extension pages (`mark.svg`); `mark-on-dark.svg` is kept beside it for dark backgrounds |
| `packages/host-extension/public/icons/<size>.png` (16, 32, 48, 128), `packages/host-extension/public/icons/toolbar-on-<mode>-<size>.png` (16, 24, 32) | omaboard contributors | the same 2 × 2 tile grid, drawn on a dark rounded tile for the extension icon and bare for the toolbar; written by a small script, not taken from any other source | Apache-2.0 | the extension icon and its toolbar icon |
| `docs/design/omaboard.figcraft` | omaboard contributors | drawn in FigCraft from the design of h-board (Apache-2.0); made from the working drawing by `scripts/clean-drawing.mjs`, which keeps the pages "Omarchy native" and "Extension icon" only, draws a plain grey square where a site's favicon was, and leaves no picture in the file; the file is one zip archive holding `document.json` | Apache-2.0 | the design file; the page "Omarchy native" is the drawing of the start page and the source of the sample library; the page "Extension icon" holds the icon drawings |
| `packages/ui/assets/img/lockup-horizontal-<mode>.svg` | omaboard contributors | a plain placeholder drawn for this repository: the 2 × 2 tile grid and the word "omaboard". Replaced by the real logo in a later change | Apache-2.0 | the logo in the page's header |
| `packages/ui/assets/fonts/IBMPlexMono-<weight>.woff2`, `packages/ui/assets/fonts/IBMPlexSans-Variable.woff2`, `packages/ui/assets/fonts/OFL-IBM-Plex.txt` | IBM Corp. | IBM Plex (https://github.com/IBM/plex), taken from the Qubernetic brand repository, tag v0.3.2, `fonts/`, unchanged | OFL-1.1 | the page's typefaces, bundled with the page; licence text in `OFL-IBM-Plex.txt` beside them |
| `packages/ui/assets/fonts/Phosphor.ttf`, `packages/ui/assets/fonts/LICENSE-Phosphor.txt`, `packages/ui/assets/fonts/phosphor-map.json` | Phosphor Icons (Helena Zhang, Tobias Fried) | https://github.com/phosphor-icons/web, release 2.1.1, `src/regular/Phosphor.ttf` and `LICENSE`, unchanged; the map lists the font's code points | MIT | the page's icon font, and the code point of each icon name |
| `packages/ui-omarchy/assets/fonts/Phosphor.ttf`, `packages/ui-omarchy/assets/fonts/LICENSE-Phosphor.txt`, `packages/ui-omarchy/assets/fonts/phosphor-map.json` | Phosphor Icons (Helena Zhang, Tobias Fried) | https://github.com/phosphor-icons/web, release 2.1.1, `src/regular/Phosphor.ttf` and `LICENSE`, unchanged; byte copies of the files in `packages/ui/assets/fonts/`, the map listing the font's code points | MIT | the Omarchy page's icon font, and the code point of each icon name |
| `packages/ui/assets/brands/*.svg`, `packages/ui/assets/brands/NOTICE` | Simple Icons contributors; the marks belong to their owners | Simple Icons 16.38.1 (https://github.com/simple-icons/simple-icons), `icons/<slug>.svg`, copied unchanged; the notice is written here and lists the brand guidelines | CC0-1.0; the marks are trademarks of their owners | the brand marks a site's card can show, bundled with the page and never fetched |
