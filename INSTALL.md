# Installing the omaboard beta

The beta (`0.1.0-beta.1`) is a Manifest V3 extension for Chromium browsers. It is not in any extension store yet.
On Omarchy one command installs it the way Omarchy installs its own extensions; in any other Chromium browser you
load it unpacked, in developer mode, by hand (see "Other browsers" below).

## On Omarchy

From a clone of this repository (Node 22.13 or newer; `just` is optional):

```bash
just install        # or: bash packages/host-native/bin/install.sh
```

It builds the extension when `packages/host-extension/dist/` is missing (`install.sh <folder>` installs the build in
that folder instead, for example an unzipped `omaboard-0.1.0-beta.1.zip`), and then, writing only under your home
folder:

- copies the extension to `~/.local/share/omaboard/extension`, and the theme host and a helper script beside it;
- adds that folder to the `--load-extension=` line of the flags file of each browser that looks installed (its
  binary is on the PATH, or its profile folder exists), in the way Omarchy's own migrations add its extensions: it
  appends `,<folder>` to an existing line, or adds a line of its own, and never adds it twice:

  | Browser | Flags file | Host manifest folder |
  |---|---|---|
  | Chromium | `~/.config/chromium-flags.conf` | `~/.config/chromium/NativeMessagingHosts` |
  | Helium | `~/.config/helium-browser-flags.conf` | `~/.config/net.imput.helium/NativeMessagingHosts` |
  | Brave | `~/.config/brave-flags.conf` | `~/.config/BraveSoftware/Brave-Browser/NativeMessagingHosts` |
  | Brave Origin | `~/.config/brave-origin-flags.conf` | `~/.config/BraveSoftware/Brave-Origin/NativeMessagingHosts` |

- writes the native messaging host manifest `com.omaboard.theme.json` into the host folder of each of those browsers.
  It names the extension by its fixed id, `licldddiohffdlaabippnmkflcbgihmi`, which the `key` in the extension's
  manifest gives it, so the theme host answers from the first start;
- installs `~/.config/omarchy/hooks/post-update.d/omaboard`, which Omarchy runs after every update and which puts
  the folder back on the flags files if the update rewrote them.

Restart the browser (every window, so it reads its flags again). The new tab is omaboard. The extension holds the
`nativeMessaging` permission from the start (it is in the manifest, nothing to switch on). With the palette set to
`omarchy` (the default) the page asks the theme host for the colours and font of the active Omarchy theme when it
opens and whenever the tab is shown again, so `omarchy theme set` shows on the board without a reload. The settings
say whether the host answered, and with which theme. Without the host, or on a machine that is not Omarchy, the page
uses a bundled palette and JetBrains Mono.

You can run `install` again at any time, for example after a new build: it replaces the copy and leaves the flags
files as they are. To take everything away again:

```bash
just uninstall      # or: bash packages/host-native/bin/uninstall.sh
```

It removes exactly what install added: the folder from each flags line (the line too when nothing else is on it, and
the file when install made it and it is empty again), the host manifests, the hook, `~/.local/share/omaboard` and
the folders install had to make. Everything else stays as it was. It does not touch the library in the browser
profile; export it first if you want to keep it. A flags file that had no newline at its end gets one from install,
and keeps it.

Chrome 137 and newer ignore `--load-extension`, so the flags route does not work there. Load the extension by hand
as below, from `~/.local/share/omaboard/extension` (or any folder), and, for the theme, install the host for it.
`install` does that when the browser is one it knows; for another one, copy
`~/.config/chromium/NativeMessagingHosts/com.omaboard.theme.json` into that browser's `NativeMessagingHosts` folder
(for Chrome `~/.config/google-chrome/NativeMessagingHosts`).

## Other browsers

These steps are the same in Chrome, Brave, Edge and Helium; only the address of the extensions page and the place of
the developer mode switch differ.

### 1. Get the build

Either unzip `omaboard-0.1.0-beta.1.zip` into a folder, or build it from a clone of this repository (Node 22.13 or
newer):

```bash
npm ci && npm run build
```

The build writes the unpacked extension into `packages/host-extension/dist/` and the same files as
`packages/host-extension/omaboard-0.1.0-beta.1.zip`.

Keep the folder where it is. The browser loads the extension from that folder every time it starts, and it knows
the extension by the folder's path: load it from another folder and you get a second extension, which starts
again from the sample library.

### 2. Turn off other new-tab extensions

Only one extension can take over the new tab. If another one does (Monknow, Momentum, Infinity New Tab and the
like), the browser shows that one and omaboard never opens. Turn the other one off on the extensions page before you
load omaboard, or remove it.

### 3. Load it

| Browser | Extensions page | Developer mode |
|---|---|---|
| Chrome | `chrome://extensions` | the switch at the top right |
| Brave | `brave://extensions` | the switch at the top right |
| Edge | `edge://extensions` | the switch in the left column (open the menu on a narrow window) |
| Helium | `chrome://extensions` | the switch at the top right |

1. Open the extensions page from the table, by typing its address into the address bar.
2. Turn developer mode on.
3. Press **Load unpacked** and choose the folder: `packages/host-extension/dist/`, or the folder you unzipped into
   (the one that holds `manifest.json`).
4. omaboard appears in the list as version `0.1.0-beta.1`. Pin its toolbar button if you want the settings one
   click away.

Open a new tab (Ctrl+T, or Cmd+T on a Mac). The browser may ask whether you meant to change the new tab page; keep
the change, or it turns omaboard off again. The board opens with the sample library, and the keys work at once:
`f4a` opens the first site of group 4 without a click.

The extension asks for local storage, native messaging (to ask the theme host, which only exists
after the Omarchy install above) and tabs (only to replace the browser's own new tab page that opens before
omaboard loads: when the browser starts, a tab still on that page is sent to omaboard, and no other tab is touched;
no address or title is kept, logged or sent anywhere). Two permissions are optional and asked for once,
when you first want them: the bookmarks (`bookmarks`) when you press Import from bookmarks in the settings, and the
favicons (`favicon`) when you first switch a group or a site to the favicon icon mode. The favicon mode shows only
the favicons the browser has already stored for the pages you visited; it fetches nothing. If you refuse, the icons
stay as they were.

## Your library

omaboard is one local extension, with no server and no account. Everything stays in the extension's local storage
in this browser profile; nothing is sent anywhere. Removing the extension removes the library with it, and loading
it from another folder starts again from the sample library. Before either, open the settings and press Export: the
JSON file it saves can be imported again.

To use the same library on another machine, export it here, install omaboard there and press Import in its settings.

## A newer build

Replace the files in the same folder with the new build, then press the reload arrow on omaboard's card on the
extensions page. The library stays.
