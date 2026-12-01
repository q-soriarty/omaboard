import { spawnSync } from 'node:child_process';
import type { SpawnSyncReturns } from 'node:child_process';
import {
  chmodSync,
  cpSync,
  lstatSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  readlinkSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { find, scratch } from './host';

const here = dirname(fileURLToPath(import.meta.url));

export const BIN = join(here, '..', 'bin');
export const INSTALL = join(BIN, 'install.sh');
export const UNINSTALL = join(BIN, 'uninstall.sh');
export const MANIFEST = join(here, '..', '..', 'host-extension', 'public', 'manifest.json');

/** What each browser looks like on disk, relative to HOME, and the binary it puts on the PATH. */
export const BROWSERS = {
  chromium: { flags: '.config/chromium-flags.conf', folder: '.config/chromium', binary: 'chromium' },
  helium: { flags: '.config/helium-browser-flags.conf', folder: '.config/net.imput.helium', binary: 'helium-browser' },
  brave: { flags: '.config/brave-flags.conf', folder: '.config/BraveSoftware/Brave-Browser', binary: 'brave' },
  'brave-origin': {
    flags: '.config/brave-origin-flags.conf',
    folder: '.config/BraveSoftware/Brave-Origin',
    binary: 'brave-origin',
  },
} as const;
export type BrowserName = keyof typeof BROWSERS;
export const ALL: BrowserName[] = ['chromium', 'helium', 'brave', 'brave-origin'];

export const HOST_MANIFEST = 'NativeMessagingHosts/com.omaboard.theme.json';
export const HOOK = '.config/omarchy/hooks/post-update.d/omaboard';

/** The tools the scripts may use, and nothing else: a test that needs more fails, as it would on a bare machine. */
const TOOLS = ['cat', 'chmod', 'cp', 'dirname', 'grep', 'install', 'mkdir', 'rm', 'rmdir', 'sed', 'tail'];

/** A flags file as Omarchy writes it. */
export const OMARCHY_FLAGS = `--ozone-platform=wayland
--password-store=gnome-libsecret
--load-extension=/usr/share/omarchy/default/chromium/extensions/copy-url,/usr/share/omarchy/default/chromium/extensions/yt-dlp
--no-default-browser-check
`;

export interface World {
  home: string;
  /** Next to HOME; the scripts must leave it empty. */
  outside: string;
  /** The PATH folder: the tools, plus a stub for each browser on the machine. */
  bin: string;
  /** An unpacked extension to install. */
  extension: string;
  /** Where the installer puts the extension. */
  installed: string;
  run: (script: string, args?: string[], env?: Record<string, string>) => SpawnSyncReturns<string>;
}

export interface WorldOptions {
  /** Browsers whose binary is on the PATH. */
  binaries?: BrowserName[];
  /** Extra scripts for the PATH (name to body). */
  stubs?: Record<string, string>;
}

/** Write a file, with its folders. */
export function put(path: string, text: string): void {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, text);
}

/** A fake machine: an empty HOME, an unpacked extension, and a PATH with the named browsers on it. */
export function world(options: WorldOptions = {}): World {
  const root = scratch('omaboard-installer-');
  const home = join(root, 'home');
  const outside = join(root, 'outside');
  const bin = join(root, 'bin');
  const extension = join(root, 'extension');
  for (const folder of [home, outside, bin]) mkdirSync(folder);
  for (const tool of TOOLS) symlinkSync(find(tool), join(bin, tool));
  const stubs: Record<string, string> = { ...options.stubs };
  for (const name of options.binaries ?? []) stubs[BROWSERS[name].binary] = 'exit 0';
  for (const [name, body] of Object.entries(stubs)) {
    writeFileSync(join(bin, name), `#!${find('bash')}\n${body}\n`);
    chmodSync(join(bin, name), 0o755);
  }
  put(join(extension, 'manifest.json'), '{"manifest_version":3,"name":"omaboard","key":"AAAA"}\n');
  put(join(extension, 'newtab.html'), '<!doctype html>\n');
  put(join(extension, 'assets', 'board.js'), 'console.log(1);\n');

  const run = (script: string, args: string[] = [], env: Record<string, string> = {}) =>
    spawnSync(find('bash'), [script, ...args], {
      env: { HOME: home, PATH: bin, TMPDIR: outside, XDG_CONFIG_HOME: outside, XDG_DATA_HOME: outside, ...env },
      encoding: 'utf8',
    });
  return { home, outside, bin, extension, installed: join(home, '.local/share/omaboard/extension'), run };
}

/** Every file, folder and link under `root` with what it holds, to compare two states of a folder byte for byte. */
export function snapshot(root: string): Record<string, string> {
  const out: Record<string, string> = {};
  const walk = (base: string): void => {
    for (const entry of readdirSync(join(root, base), { withFileTypes: true })) {
      const path = join(base, entry.name);
      const full = join(root, path);
      if (entry.isSymbolicLink()) {
        out[path] = `link ${readlinkSync(full)}`;
      } else if (entry.isDirectory()) {
        out[path] = 'dir';
        walk(path);
      } else {
        out[path] = `file ${(lstatSync(full).mode & 0o777).toString(8)} ${JSON.stringify(readFileSync(full, 'utf8'))}`;
      }
    }
  };
  walk('');
  return out;
}

/** Copy the scripts into a fake checkout (`<root>/packages/host-native/bin`) and return its root. */
export function checkout(): string {
  const root = scratch('omaboard-checkout-');
  cpSync(BIN, join(root, 'packages', 'host-native', 'bin'), { recursive: true });
  return root;
}
