# omaboard

[![CI](https://github.com/q-soriarty/omaboard/actions/workflows/ci.yml/badge.svg?branch=develop)](https://github.com/q-soriarty/omaboard/actions/workflows/ci.yml)

A start page for the browser's new tab, made for [Omarchy](https://omarchy.org): your sites in tiled panes, keyboard
first, in the colours and font of the active Omarchy theme. Without Omarchy it falls back to bundled Omarchy palettes.

## Status

Beta in progress. The extension (`0.1.0-beta.1`) works and its new tab is the Omarchy-style page; the remaining work
is under the epic [#1](https://github.com/q-soriarty/omaboard/issues/1). There is no release yet.

## One mode

omaboard is one local extension for Chromium browsers. There is no server, no account and no web version.

- **Your library** (groups, sites, to-dos, settings and their snapshots) lives in the browser profile, in the
  extension's local storage. Nothing is sent anywhere.
- **Between machines**, use Export and Import in the settings: the JSON file carries the whole library.
- **Agents**: a local MCP bridge, so your own AI can manage the library, is planned
  ([#29](https://github.com/q-soriarty/omaboard/issues/29)) and not built yet.

The plan is in [`ideas/ARCHITECTURE.md`](ideas/ARCHITECTURE.md) (in Hungarian).

## Install

On Omarchy, from a clone of this repository:

```bash
just install        # or: bash packages/host-native/bin/install.sh
just uninstall      # takes away exactly what install added
```

It copies the built extension to `~/.local/share/omaboard/extension`, adds it to the `--load-extension=` line of the
flags file of each installed browser (Chromium, Helium, Brave, Brave Origin) in the way Omarchy's own migrations do,
installs the native theme host and its manifest with the extension's fixed id for each of them, and adds a
post-update hook that keeps the line after an Omarchy update. Restart the browser and the new tab is omaboard. It
writes only under your home folder. The theme host answers the page's colour and font request: the page asks it
when it opens and whenever the tab is shown again, so `omarchy theme set` shows on the board at once. The
`nativeMessaging` permission is part of the extension from the start, and so is `tabs`, used only to replace the
browser's own new tab page that opens before omaboard loads (the first tab of a start).

Other Chromium browsers (Chrome 137 and newer ignore `--load-extension`) load the beta unpacked by hand: see
[`INSTALL.md`](INSTALL.md), which also lists everything the installer writes.

## Develop

Node 22.13 or newer, npm and [`just`](https://just.systems). The rules for contributors and agents are in
[`CLAUDE.md`](CLAUDE.md).

```bash
npm ci                              # once per checkout
npx playwright install chromium     # once, for the smoke test
just ci                             # the gate CI runs: asset pins, lint, typecheck, tests with coverage, build, smoke test
just dev                            # the page with hot reload
just e2e                            # build, then the Playwright smoke test
```

`just build` writes the unpacked extension into `packages/host-extension/dist/` and the same files as a zip next to
it.

## Licence

Apache-2.0 (see `LICENSE`). omaboard is a fork of [h-board](https://github.com/qubernetic/h-board) by Qubernetic, the
origin of its code; the third-party fonts and icons are listed in [`ATTRIBUTION.md`](ATTRIBUTION.md) and `NOTICE`.
