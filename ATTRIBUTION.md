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
extension: the files listed below under `mock/`, `extension/` and `docs/design/` are the origin's reference material
and are removed by later changes of this fork.

**Pins:** the files copied from elsewhere, and the files rendered or written here, are pinned
by sha256 in `.config/assets.toml`; `just assets` (part of `just ci`) fails on a missing or changed file.

| File | Author | Source | Licence | Use |
|---|---|---|---|---|
| `mock/img/lockup-horizontal-<mode>.svg` | Qubernetic | the Qubernetic brand repository, tag v0.3.2, `logo/svg/`, unchanged | CC BY-ND 4.0; trademark of Qubernetic | the logo in the mock's header |
| `docs/design/gen/lockup-horizontal-<mode>.svg`, `docs/design/gen/mark-<mode>.svg` | Qubernetic | the Qubernetic brand repository, tag v0.3.2, `logo/svg/`, unchanged | CC BY-ND 4.0; trademark of Qubernetic | placed in the FigCraft design by `docs/design/gen/build.py` |
| `docs/design/gen/mark.json` | Qubernetic | the Qubernetic emblem as a grid of 76 × 40 characters, from the qubernetic.com character field (`mark.ts`) | CC BY-ND 4.0; trademark of Qubernetic | the emblem on the origin's home · standby page (reference only, not shipped) |
| `packages/ui/assets/mark.json` | omaboard contributors | a plain placeholder: four tiles in a 2 × 2 grid on a grid of 76 × 40 characters, written by a small script, not taken from any other source. Replaced by the real mark in a later change | Apache-2.0 | the mark on the home · standby page, bundled with the page |
| `extension/icons/mark-on-dark.svg` | Qubernetic | the Qubernetic brand repository, tag v0.3.2, `logo/svg/mark-micro-dark.svg`, unchanged | CC BY-ND 4.0; trademark of Qubernetic | the mark in the dev prototype's settings header (not shipped) |
| `mock/favicon.svg`, `extension/icons/mark.svg` | Qubernetic | the micro mark of the brand repository, tag v0.3.2, with its ink switched by `prefers-color-scheme` | CC BY-ND 4.0; trademark of Qubernetic | favicon of the mock and the dev prototype (not shipped) |
| `extension/icons/<size>.png`, `extension/icons/toolbar-on-<mode>-<size>.png` | Qubernetic | rendered from the micro mark of the brand repository, tag v0.3.2 (on a dark tile, or bare for the toolbar) | CC BY-ND 4.0; trademark of Qubernetic | the dev prototype's icon and toolbar icon (not shipped) |
| `packages/host-extension/public/icons/mark.svg`, `packages/host-extension/public/icons/mark-on-dark.svg` | omaboard contributors | a plain placeholder drawn for this repository: four rounded tiles in a 2 × 2 grid. `mark.svg` switches its ink by `prefers-color-scheme`; `mark-on-dark.svg` has the light ink. Replaced by the real icons in a later change | Apache-2.0 | the favicon of the extension pages (`mark.svg`); `mark-on-dark.svg` is kept beside it for dark backgrounds |
| `packages/host-extension/public/icons/<size>.png` (16, 32, 48, 128), `packages/host-extension/public/icons/toolbar-on-<mode>-<size>.png` (16, 24, 32) | omaboard contributors | the same 2 × 2 tile grid, drawn on a dark rounded tile for the extension icon and bare for the toolbar; written by a small script, not taken from any other source | Apache-2.0 | the extension icon and its toolbar icon |
| `docs/design/h-board.figcraft`, `docs/design/png/*.png` | h-board contributors (Qubernetic); the Qubernetic marks by Qubernetic | made by `docs/design/gen/build.py` in FigCraft | Apache-2.0, except the marks: CC BY-ND 4.0, trademarks of Qubernetic | the design file and its pictures |
| `mock/fonts/IBMPlexMono-<weight>.woff2`, `mock/fonts/IBMPlexSans-Variable.woff2` | IBM Corp. | IBM Plex (https://github.com/IBM/plex), taken from the Qubernetic brand repository, tag v0.3.2, `fonts/`, unchanged | OFL-1.1 | the mock's typefaces; licence text in `mock/fonts/OFL-IBM-Plex.txt` |
| `mock/fonts/OFL-IBM-Plex.txt` | IBM Corp. | the Qubernetic brand repository, tag v0.3.2, `fonts/ibm-plex-mono/OFL.txt`, unchanged | OFL-1.1 | the licence of the Plex files beside it |
| `mock/fonts/Phosphor.ttf`, `docs/design/gen/phosphor-map.json` | Phosphor Icons (Helena Zhang, Tobias Fried) | https://github.com/phosphor-icons/web, release 2.1.1, `src/regular/Phosphor.ttf`; the map lists its code points | MIT | the icon font; licence text in `mock/fonts/LICENSE-Phosphor.txt` |
| `mock/fonts/LICENSE-Phosphor.txt` | Phosphor Icons | https://github.com/phosphor-icons/web, release 2.1.1, `LICENSE` | MIT | the licence of the Phosphor font |
| `packages/ui/assets/img/lockup-horizontal-<mode>.svg` | omaboard contributors | a plain placeholder drawn for this repository: the 2 × 2 tile grid and the word "omaboard". Replaced by the real logo in a later change | Apache-2.0 | the logo in the page's header |
| `packages/ui/assets/fonts/IBMPlexMono-<weight>.woff2`, `packages/ui/assets/fonts/IBMPlexSans-Variable.woff2`, `packages/ui/assets/fonts/OFL-IBM-Plex.txt` | IBM Corp. | IBM Plex (https://github.com/IBM/plex), taken from the Qubernetic brand repository, tag v0.3.2, `fonts/`, unchanged | OFL-1.1 | the page's typefaces, bundled with the page; licence text in `OFL-IBM-Plex.txt` beside them |
| `packages/ui/assets/fonts/Phosphor.ttf`, `packages/ui/assets/fonts/LICENSE-Phosphor.txt`, `packages/ui/assets/fonts/phosphor-map.json` | Phosphor Icons (Helena Zhang, Tobias Fried) | https://github.com/phosphor-icons/web, release 2.1.1, `src/regular/Phosphor.ttf` and `LICENSE`, unchanged; the map is a copy of `docs/design/gen/phosphor-map.json` and lists the font's code points | MIT | the page's icon font, and the code point of each icon name |
| `packages/ui-omarchy/assets/fonts/Phosphor.ttf`, `packages/ui-omarchy/assets/fonts/LICENSE-Phosphor.txt`, `packages/ui-omarchy/assets/fonts/phosphor-map.json` | Phosphor Icons (Helena Zhang, Tobias Fried) | https://github.com/phosphor-icons/web, release 2.1.1, `src/regular/Phosphor.ttf` and `LICENSE`, unchanged; byte copies of the files in `packages/ui/assets/fonts/`, the map listing the font's code points | MIT | the Omarchy page's icon font, and the code point of each icon name |
| `mock/icons/brands/*.svg`, `mock/icons/brands.js` | Simple Icons contributors; the marks belong to their owners | Simple Icons 16.38.1 (https://github.com/simple-icons/simple-icons), unchanged; see `mock/icons/brands/NOTICE` | CC0-1.0; the marks are trademarks of their owners | brand marks on the cards of the mock |
| `packages/ui/assets/brands/*.svg`, `packages/ui/assets/brands/NOTICE` | Simple Icons contributors; the marks belong to their owners | Simple Icons 16.38.1 (https://github.com/simple-icons/simple-icons), `icons/<slug>.svg`, copied unchanged from `mock/icons/brands/`; the notice is written here and lists the brand guidelines | CC0-1.0; the marks are trademarks of their owners | the brand marks a site's card can show, bundled with the page and never fetched |
