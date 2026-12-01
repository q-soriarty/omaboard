# Asset attribution

Every non-code asset in this repository (icons, images, fonts, design files) is listed here with its author, source
and licence.

**Policy:** omaboard ships no favicons, logos or other images taken from the sites it links to, and fetches none from
a site or a third party. The favicon icon mode shows only the favicons the browser has already stored, behind the
optional `favicon` permission; they stay in the browser and are never committed. Every asset is
original, CC0, OSI open source or under a Creative Commons licence that allows redistribution. omaboard is a fork of h-board by Qubernetic (see `NOTICE`). The Qubernetic
mark, micro mark and lockup (and the renderings made from them) are by Qubernetic under the Creative Commons
Attribution-NoDerivatives 4.0 International licence (CC BY-ND 4.0, https://creativecommons.org/licenses/by-nd/4.0/):
they may be shared unchanged with credit to Qubernetic, not changed, and are not under Apache-2.0. The licence grants
no trademark rights: the names and marks stay trademarks of Qubernetic. No Qubernetic file ships in the built
extension. The one place the marks remain is the design file `docs/design/omaboard.figcraft`, whose first page is the
origin's drawing (see its row below).

**Pins:** the files copied from elsewhere, and the files rendered or written here, are pinned
by sha256 in `.config/assets.toml`; `just assets` (part of `just ci`) fails on a missing or changed file.

| File | Author | Source | Licence | Use |
|---|---|---|---|---|
| `packages/ui/assets/mark.json` | omaboard contributors | a plain placeholder: four tiles in a 2 × 2 grid on a grid of 76 × 40 characters, written by a small script, not taken from any other source. Replaced by the real mark in a later change | Apache-2.0 | the mark on the home · standby page, bundled with the page |
| `packages/host-extension/public/icons/mark.svg`, `packages/host-extension/public/icons/mark-on-dark.svg` | omaboard contributors | a plain placeholder drawn for this repository: four rounded tiles in a 2 × 2 grid. `mark.svg` switches its ink by `prefers-color-scheme`; `mark-on-dark.svg` has the light ink. Replaced by the real icons in a later change | Apache-2.0 | the favicon of the extension pages (`mark.svg`); `mark-on-dark.svg` is kept beside it for dark backgrounds |
| `packages/host-extension/public/icons/<size>.png` (16, 32, 48, 128), `packages/host-extension/public/icons/toolbar-on-<mode>-<size>.png` (16, 24, 32) | omaboard contributors | the same 2 × 2 tile grid, drawn on a dark rounded tile for the extension icon and bare for the toolbar; written by a small script, not taken from any other source | Apache-2.0 | the extension icon and its toolbar icon |
| `docs/design/omaboard.figcraft` | omaboard contributors; its first page, "Qubernetic Start", is the drawing of h-board by h-board contributors (Qubernetic), with the Qubernetic lockup and emblem as vectors and text | drawn in FigCraft; the first page comes from the origin's design file, which h-board's generator script made; copied here as one file, unchanged from the working drawing: a zip archive of `document.json`, a thumbnail and two 32 × 32 px pictures, the favicons of github.com and claude.ai that the two favicon tiles show | Apache-2.0, except the Qubernetic lockup and emblem on the first page and the lockup on the page "Omarchy (experiment)": CC BY-ND 4.0, trademark of Qubernetic; the two favicon pictures are the marks of their owners (trademarks), shown only to illustrate the favicon icon mode | the design file; the page "Omarchy native" is the drawing of the start page and the source of the sample library; the page "Extension icon" holds the icon drawings |
| `packages/ui/assets/img/lockup-horizontal-<mode>.svg` | omaboard contributors | a plain placeholder drawn for this repository: the 2 × 2 tile grid and the word "omaboard". Replaced by the real logo in a later change | Apache-2.0 | the logo in the page's header |
| `packages/ui/assets/fonts/IBMPlexMono-<weight>.woff2`, `packages/ui/assets/fonts/IBMPlexSans-Variable.woff2`, `packages/ui/assets/fonts/OFL-IBM-Plex.txt` | IBM Corp. | IBM Plex (https://github.com/IBM/plex), taken from the Qubernetic brand repository, tag v0.3.2, `fonts/`, unchanged | OFL-1.1 | the page's typefaces, bundled with the page; licence text in `OFL-IBM-Plex.txt` beside them |
| `packages/ui/assets/fonts/Phosphor.ttf`, `packages/ui/assets/fonts/LICENSE-Phosphor.txt`, `packages/ui/assets/fonts/phosphor-map.json` | Phosphor Icons (Helena Zhang, Tobias Fried) | https://github.com/phosphor-icons/web, release 2.1.1, `src/regular/Phosphor.ttf` and `LICENSE`, unchanged; the map lists the font's code points | MIT | the page's icon font, and the code point of each icon name |
| `packages/ui/assets/brands/*.svg`, `packages/ui/assets/brands/NOTICE` | Simple Icons contributors; the marks belong to their owners | Simple Icons 16.38.1 (https://github.com/simple-icons/simple-icons), `icons/<slug>.svg`, copied unchanged; the notice is written here and lists the brand guidelines | CC0-1.0; the marks are trademarks of their owners | the brand marks a site's card can show, bundled with the page and never fetched |
