# omaboard

[![CI](https://github.com/q-soriarty/omaboard/actions/workflows/ci.yml/badge.svg?branch=develop)](https://github.com/q-soriarty/omaboard/actions/workflows/ci.yml)
[![codecov](https://codecov.io/gh/q-soriarty/omaboard/graph/badge.svg)](https://codecov.io/gh/q-soriarty/omaboard)
[![bundle](https://codecov.io/gh/q-soriarty/omaboard/graph/bundle/omaboard-host-extension-esm/badge.svg)](https://codecov.io/gh/q-soriarty/omaboard/bundles/develop/omaboard-host-extension-esm)

A start page for the browser's new tab: your sites in groups you switch with a wheel, a clock, search, todos, and a
calm character field behind it all. A fork of [h-board](https://github.com/qubernetic/h-board) by Qubernetic (Apache-2.0).

> **Status: concept.** This repository holds the design, the code of the beta browser extension and the plans. There
> is no release yet. The plans are in Hungarian. The extension beta (`0.1.0-beta.1`) is loaded by hand: see
> [`INSTALL.md`](INSTALL.md).

## Three ways to use it

| | Web | Extension | Self-hosted server + extension |
|---|---|---|---|
| Runs from | a page you host yourself | the extension | the extension, connected to your own container |
| Your data | in the browser | in the browser | on your server, one library per user |
| Keyboard on a new tab | the browser keeps the focus in the address bar | at once | at once |
| AI agents (REST, MCP, agent keys) | no | no | yes |

The plan is in [`ideas/ARCHITECTURE.md`](ideas/ARCHITECTURE.md): one TypeScript code base, a core of commands shared
by the page, the server and its API, and a storage layer that each of the three swaps.

## What is here

| Path | What |
|---|---|
| `docs/design/omaboard.figcraft` | The design: a FigCraft file. Its page "Omarchy native" is the drawing of the start page; its data is the source of the sample library, and a test reads it. |
| `packages/` | The code of the beta, an npm workspace: `core`, `store`, `ui`, `host-extension`, `host-server`. `core` has the library model, its commands, JSON export and import, snapshots with undo, redo and restore, the sample library of the drawing, the layout rules of the start page, and the address-bar router; `store` runs the commands and keeps the library with its snapshots, in memory or in the extension's local storage; `ui` draws the start page (header, group wheel, cards, status bar, light and dark theme, the character field with the pointer trail), edits it (edit mode, the site dialog, moving cards, groups, to-dos, undo), keeps it safe (the restore panel on `v` or the status bar's "saved" sign, with a preview of each snapshot; JSON export and import in the settings), opens a card from the keyboard with its jump code (`f`, then the card's letter; a group number first for another group; Shift for a tab behind this one), with one keymap for the status bar and the tooltips, and shows home · standby with the omaboard mark after five minutes idle or on `s`, at the motion level of the settings (full, reduced or none; every movement is in [`packages/ui/MOTION.md`](packages/ui/MOTION.md)); `host-extension` packs the page into a Manifest V3 extension: the new tab, the settings page, the toolbar icon, the import from the browser's bookmarks and the keyword `h` in the address bar; `host-server` is a skeleton for now. |
| `ideas/` | The plans: architecture, requirements, feature ideas, market research and the extension-free experiment. |

## Develop

Node 22.13 or newer, npm and [`just`](https://just.systems).

```bash
npm ci                              # once per checkout
npx playwright install chromium     # once, for the smoke test
just ci                             # the gate CI runs: asset pins, lint, typecheck, tests, build, smoke test
just dev                            # the page with hot reload
just image                          # build the server image and ask its health route
```

`just build` (or `npm run build`) writes the unpacked extension into `packages/host-extension/dist/` and the same
files as `packages/host-extension/omaboard-0.1.0-beta.1.zip`; load that folder from `chrome://extensions` as
[`INSTALL.md`](INSTALL.md) describes for Chrome, Brave, Edge and Helium. `docker compose up --build` runs the server on `127.0.0.1:8787` (see `compose.yaml`).
The extension asks for `storage` and `offscreen` only; `bookmarks` is optional and asked for when you press
Import from bookmarks (in the settings, or in an empty group), where every bookmark folder with web addresses
becomes a group. `favicon` is optional too, asked for when you first switch a group (in the settings) or a site (in
its dialog) to the favicon icon mode. That mode shows only the favicons the browser has already stored: nothing is
fetched from a site or a third party, and no favicon is committed. A site the browser has none for shows its
Phosphor icon, or its initial when it has no Phosphor icon. A new tab opens the board in its own tab, so the keys work at once; the library, its snapshots and
the last searches stay in the extension's local storage, starting from the sample library. The toolbar button opens
the settings page, and its icon follows the browser's colour scheme. In the address bar, `h` and a space hand what
you type next to the board's router: a site's name, alias or host opens the site (`h gh`), a jump code opens a card
(`h a` in the group you saw last, `h 4a` or `h f4a` in group 4), a site and words search inside the site
(`h docs tokio`), and anything else goes to your engine; `h` alone opens the board. `just dev` shows the sample library from a
store in memory, with the search history in the page's memory.

`e2e/extension.spec.ts` loads the unpacked build into headless Chromium and opens a new tab; the other e2e tests
load the built pages from a static server.

The e2e tests (`just e2e`) also write screenshots of the start page to `test-results/screens/`, with the clock stopped
at 14:32:07 on Monday, 23 November 2026: the start page at several sizes (`start.spec.ts`), the open search
(`search.spec.ts`), the site dialog (`edit.spec.ts`; its icon choice is brand, Phosphor and initial, and the icon
picker under it makes the dialog taller) and home · standby (`motion.spec.ts`; the beta has no weather line).
`motion.spec.ts` also checks the frame times at 1920 px: at most 5% of the frames over 34 ms.
The rules of the code base are in [`CLAUDE.md`](CLAUDE.md).

## Licence

Apache-2.0 (see `LICENSE`), except the Qubernetic marks that remain as reference material of the origin (CC BY-ND
4.0) and the third-party fonts and icons listed in [`ATTRIBUTION.md`](ATTRIBUTION.md) and `NOTICE`. omaboard is a
fork of h-board by Qubernetic. "Qubernetic" and "h-board" are trademarks of Qubernetic.
