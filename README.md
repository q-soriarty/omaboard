# omaboard

[![CI](https://github.com/q-soriarty/omaboard/actions/workflows/ci.yml/badge.svg?branch=develop)](https://github.com/q-soriarty/omaboard/actions/workflows/ci.yml)

A start page for the browser's new tab, made for [Omarchy](https://omarchy.org): your sites in tiled panes, keyboard
first, in the colours and font of the active Omarchy theme. Without Omarchy it falls back to bundled Omarchy palettes.

## Status

Beta in progress. The extension (`0.1.0-beta.1`) works; the Omarchy-style page is being built under the epic
[#1](https://github.com/q-soriarty/omaboard/issues/1), and until it lands the new tab still shows the page inherited
from h-board. There is no release yet.

## One mode

omaboard is one local extension for Chromium browsers. There is no server, no account and no web version.

- **Your library** (groups, sites, to-dos, settings and their snapshots) lives in the browser profile, in the
  extension's local storage. Nothing is sent anywhere.
- **Between machines**, use Export and Import in the settings: the JSON file carries the whole library.
- **Agents**: a local MCP bridge, so your own AI can manage the library, is planned
  ([#29](https://github.com/q-soriarty/omaboard/issues/29)) and not built yet.

The plan is in [`ideas/ARCHITECTURE.md`](ideas/ARCHITECTURE.md) (in Hungarian).

## Install

Load the beta unpacked in Chrome, Brave, Edge or Helium: see [`INSTALL.md`](INSTALL.md).

### The native host (Omarchy only)

The extension will follow the active Omarchy theme through a small native messaging host (the extension side is
planned, [#17](https://github.com/q-soriarty/omaboard/issues/17)). The host itself installs today. Load the extension
first, copy its id from the extensions page, then run:

```bash
just native-install <extension-id>
```

It writes the host under `~/.local/share/omaboard/` and its manifest for Chromium, Chrome and Brave under `~/.config/`;
nothing outside your home is touched. The extension will ask for the `nativeMessaging` permission only when you
switch the theme on in its settings.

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
