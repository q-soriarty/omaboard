# omaboard

[![CI](https://github.com/q-soriarty/omaboard/actions/workflows/ci.yml/badge.svg?branch=develop)](https://github.com/q-soriarty/omaboard/actions/workflows/ci.yml)

A start page for the browser's new tab, made for [Omarchy](https://omarchy.org): your sites in tiled panes, keyboard
first, in the colours and font of the active Omarchy theme. Without Omarchy it falls back to bundled Omarchy palettes.

## Status

Beta in progress. The extension (`0.1.0-beta.1`) works and the self-hosted server is a skeleton; the Omarchy-style page is being
built under the epic [#1](https://github.com/q-soriarty/omaboard/issues/1), and until it lands the new tab still shows
the page inherited from h-board. There is no release yet.

## Three ways to use it

| | Web | Extension | Self-hosted server + extension |
|---|---|---|---|
| Runs from | a page you host yourself | the extension | the extension, connected to your own container |
| Your data | in the browser | in the browser | on your server, one library per user |
| Status | later | beta | beta (server skeleton) |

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
just image                          # build the server image and ask its health route
```

`just build` writes the unpacked extension into `packages/host-extension/dist/` and the same files as a zip next to
it. `docker compose up --build` runs the server on `127.0.0.1:8787`.

## Licence

Apache-2.0 (see `LICENSE`). omaboard is a fork of [h-board](https://github.com/qubernetic/h-board) by Qubernetic, the
origin of its code; the third-party fonts and icons are listed in [`ATTRIBUTION.md`](ATTRIBUTION.md) and `NOTICE`.
