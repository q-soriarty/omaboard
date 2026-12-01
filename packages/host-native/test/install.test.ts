import { createHash } from 'node:crypto';
import { chmodSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, symlinkSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { SAMPLE_COLORS, currentTheme, frame, unframe } from './host';
import { spawnSync } from 'node:child_process';
import {
  ALL,
  BIN,
  BROWSERS,
  HOOK,
  HOST_MANIFEST,
  INSTALL,
  MANIFEST,
  OMARCHY_FLAGS,
  checkout,
  put,
  snapshot,
  world,
} from './installer';

/** The extension id Chromium derives from a manifest `key`: sha256 of the DER key, 32 hex digits as letters a to p. */
function idOf(key: string): string {
  const hex = createHash('sha256').update(Buffer.from(key, 'base64')).digest('hex').slice(0, 32);
  return [...hex].map((digit) => String.fromCharCode('a'.charCodeAt(0) + parseInt(digit, 16))).join('');
}

const manifest = JSON.parse(readFileSync(MANIFEST, 'utf8')) as { key: string };
const ID = idOf(manifest.key);

describe('the extension id', () => {
  it('is the one the manifest key gives, and the host manifests name it', () => {
    const w = world({ binaries: ALL });
    expect(w.run(INSTALL, [w.extension]).status).toBe(0);
    for (const name of ALL) {
      const host = JSON.parse(readFileSync(join(w.home, BROWSERS[name].folder, HOST_MANIFEST), 'utf8')) as unknown;
      expect(host).toEqual({
        name: 'com.omaboard.theme',
        description: expect.any(String) as unknown,
        path: join(w.home, '.local/share/omaboard/omaboard-theme-host'),
        type: 'stdio',
        allowed_origins: [`chrome-extension://${ID}/`],
      });
      expect(host).not.toHaveProperty('key');
    }
  });

  it('is built from a public key only: a DER SubjectPublicKeyInfo, no private key anywhere in the repository', () => {
    const der = Buffer.from(manifest.key, 'base64');
    // SEQUENCE { SEQUENCE { rsaEncryption OID ... } BIT STRING }: what `openssl rsa -pubout -outform DER` writes
    expect(der.subarray(0, 4).toString('hex')).toBe('30820122');
    expect(der.subarray(4, 4 + 15).toString('hex')).toBe('300d06092a864886f70d0101010500');
    expect(idOf(manifest.key)).toMatch(/^[a-p]{32}$/);
    expect(readFileSync(MANIFEST, 'utf8')).not.toMatch(/PRIVATE/);
  });
});

describe('install.sh and the flags files', () => {
  it.each(ALL)('writes the flags file and the host manifest of %s alone when only it is on the machine', (name) => {
    const w = world({ binaries: [name] });
    const result = w.run(INSTALL, [w.extension]);
    expect(result.status, result.stderr).toBe(0);

    expect(readFileSync(join(w.home, BROWSERS[name].flags), 'utf8')).toBe(`--load-extension=${w.installed}\n`);
    expect(statSync(join(w.home, BROWSERS[name].folder, HOST_MANIFEST)).isFile()).toBe(true);
    for (const other of ALL.filter((candidate) => candidate !== name)) {
      expect(existsSync(join(w.home, BROWSERS[other].flags)), other).toBe(false);
      expect(existsSync(join(w.home, BROWSERS[other].folder)), other).toBe(false);
    }
  });

  it('appends the path to an existing --load-extension line and keeps every other line', () => {
    const w = world({ binaries: ['chromium'] });
    put(join(w.home, BROWSERS.chromium.flags), OMARCHY_FLAGS);
    expect(w.run(INSTALL, [w.extension]).status).toBe(0);
    expect(readFileSync(join(w.home, BROWSERS.chromium.flags), 'utf8')).toBe(
      OMARCHY_FLAGS.replace('yt-dlp\n', `yt-dlp,${w.installed}\n`),
    );
  });

  it('adds a line of its own to a file with other flags and no --load-extension line', () => {
    const w = world({ binaries: ['helium'] });
    put(join(w.home, BROWSERS.helium.flags), '--ozone-platform=wayland\n--enable-features=OverlayScrollbar\n');
    expect(w.run(INSTALL, [w.extension]).status).toBe(0);
    expect(readFileSync(join(w.home, BROWSERS.helium.flags), 'utf8')).toBe(
      `--ozone-platform=wayland\n--enable-features=OverlayScrollbar\n--load-extension=${w.installed}\n`,
    );
  });

  it('ends a last line that has no newline before it adds its own', () => {
    const w = world({ binaries: ['brave'] });
    put(join(w.home, BROWSERS.brave.flags), '--ozone-platform=wayland');
    expect(w.run(INSTALL, [w.extension]).status).toBe(0);
    expect(readFileSync(join(w.home, BROWSERS.brave.flags), 'utf8')).toBe(
      `--ozone-platform=wayland\n--load-extension=${w.installed}\n`,
    );
  });

  it('makes the file, and the folders above it, when there is none', () => {
    const w = world({ binaries: ['brave-origin'] });
    expect(w.run(INSTALL, [w.extension]).status).toBe(0);
    expect(readFileSync(join(w.home, BROWSERS['brave-origin'].flags), 'utf8')).toBe(`--load-extension=${w.installed}\n`);
  });

  it('leaves a file alone that already holds the path, in any place of the line, and all of them when run again', () => {
    const w = world({ binaries: ALL });
    const lines = [
      `--load-extension=${w.installed}\n`,
      `--load-extension=/a/one,${w.installed}\n`,
      `--load-extension=${w.installed},/a/one\n`,
      `--load-extension=/a/one,${w.installed},/a/two\n`,
    ];
    ALL.forEach((name, index) => put(join(w.home, BROWSERS[name].flags), `--flag\n${lines[index] as string}--other`));
    const before = snapshot(w.home);
    expect(w.run(INSTALL, [w.extension]).status).toBe(0);
    for (const name of ALL) {
      const path = BROWSERS[name].flags;
      expect(snapshot(w.home)[path]).toBe(before[path]);
    }
    const once = snapshot(w.home);
    expect(w.run(INSTALL, [w.extension]).status).toBe(0);
    expect(snapshot(w.home)).toEqual(once);
  });

  it('does not take a longer path that starts with its own for the path', () => {
    const w = world({ binaries: ['chromium'] });
    put(join(w.home, BROWSERS.chromium.flags), `--load-extension=${w.installed}-old\n`);
    expect(w.run(INSTALL, [w.extension]).status).toBe(0);
    expect(readFileSync(join(w.home, BROWSERS.chromium.flags), 'utf8')).toBe(
      `--load-extension=${w.installed}-old,${w.installed}\n`,
    );
  });

  it('edits the file a symlinked flags file points to, and keeps the link', () => {
    const w = world({ binaries: ['chromium'] });
    put(join(w.home, 'dotfiles', 'chromium-flags.conf'), OMARCHY_FLAGS);
    mkdirSync(join(w.home, '.config'), { recursive: true });
    symlinkSync(join(w.home, 'dotfiles', 'chromium-flags.conf'), join(w.home, BROWSERS.chromium.flags));
    expect(w.run(INSTALL, [w.extension]).status).toBe(0);
    expect(snapshot(w.home)[BROWSERS.chromium.flags]).toBe(`link ${join(w.home, 'dotfiles', 'chromium-flags.conf')}`);
    expect(readFileSync(join(w.home, 'dotfiles', 'chromium-flags.conf'), 'utf8')).toContain(`yt-dlp,${w.installed}\n`);
  });
});

describe('install.sh and the browsers it touches', () => {
  it('touches a browser whose profile folder exists even when its binary is not on the PATH', () => {
    const w = world();
    mkdirSync(join(w.home, BROWSERS.helium.folder), { recursive: true });
    expect(w.run(INSTALL, [w.extension]).status).toBe(0);
    expect(readFileSync(join(w.home, BROWSERS.helium.flags), 'utf8')).toBe(`--load-extension=${w.installed}\n`);
    expect(existsSync(join(w.home, BROWSERS.chromium.flags))).toBe(false);
  });

  it('touches a browser on the PATH under either of its binary names', () => {
    const w = world({ stubs: { 'brave-browser': 'exit 0', helium: 'exit 0' } });
    expect(w.run(INSTALL, [w.extension]).status).toBe(0);
    expect(existsSync(join(w.home, BROWSERS.brave.flags))).toBe(true);
    expect(existsSync(join(w.home, BROWSERS.helium.flags))).toBe(true);
    expect(existsSync(join(w.home, BROWSERS['brave-origin'].flags))).toBe(false);
  });

  it('leaves the flags file of a browser that does not look installed as it is', () => {
    const w = world({ binaries: ['chromium'] });
    put(join(w.home, BROWSERS.brave.flags), OMARCHY_FLAGS);
    const before = snapshot(w.home);
    expect(w.run(INSTALL, [w.extension]).status).toBe(0);
    expect(snapshot(w.home)[BROWSERS.brave.flags]).toBe(before[BROWSERS.brave.flags]);
    expect(existsSync(join(w.home, BROWSERS.brave.folder))).toBe(false);
  });

  it('with no browser at all copies the extension and the host, says so, and succeeds', () => {
    const w = world();
    const result = w.run(INSTALL, [w.extension]);
    expect(result.status, result.stderr).toBe(0);
    expect(result.stdout).toMatch(/no supported browser/);
    expect(existsSync(join(w.installed, 'manifest.json'))).toBe(true);
    expect(readdirSync(join(w.home, '.config')).sort()).toEqual(['omarchy']);
  });
});

describe('install.sh and the files it copies', () => {
  it('copies the extension whole and replaces an older copy', () => {
    const w = world({ binaries: ['chromium'] });
    expect(w.run(INSTALL, [w.extension]).status).toBe(0);
    expect(snapshot(w.installed)).toEqual(snapshot(w.extension));
    put(join(w.installed, 'stale.js'), 'old');
    put(join(w.extension, 'assets', 'new.js'), 'new');
    expect(w.run(INSTALL, [w.extension]).status).toBe(0);
    expect(snapshot(w.installed)).toEqual(snapshot(w.extension));
  });

  it('installs the host script, executable and identical to the package copy, and it answers a theme request', () => {
    const w = world({ binaries: ['chromium'] });
    expect(w.run(INSTALL, [w.extension]).status).toBe(0);
    const script = join(w.home, '.local/share/omaboard/omaboard-theme-host');
    expect(readFileSync(script)).toEqual(readFileSync(join(BIN, 'omaboard-theme-host')));
    expect(statSync(script).mode & 0o111).toBe(0o111);

    currentTheme(w.home, 'catppuccin', SAMPLE_COLORS);
    const host = JSON.parse(readFileSync(join(w.home, BROWSERS.chromium.folder, HOST_MANIFEST), 'utf8')) as {
      path: string;
    };
    const answer = spawnSync(host.path, [], {
      input: frame('{"type":"theme"}'),
      env: { HOME: w.home, PATH: process.env.PATH },
    });
    expect(unframe(answer.stdout)).toMatchObject({ type: 'theme', name: 'catppuccin' });
  });

  it('writes nothing but files under HOME, and the same set of files when run again', () => {
    const w = world({ binaries: ALL });
    expect(w.run(INSTALL, [w.extension]).status).toBe(0);
    expect(readdirSync(w.outside)).toEqual([]);
    const files = Object.entries(snapshot(w.home))
      .filter(([, what]) => what !== 'dir')
      .map(([path]) => path);
    expect(files.sort()).toEqual(
      [
        ...ALL.flatMap((name) => [BROWSERS[name].flags, join(BROWSERS[name].folder, HOST_MANIFEST)]),
        HOOK,
        '.local/share/omaboard/created',
        '.local/share/omaboard/lib.sh',
        '.local/share/omaboard/omaboard-theme-host',
        '.local/share/omaboard/extension/manifest.json',
        '.local/share/omaboard/extension/newtab.html',
        '.local/share/omaboard/extension/assets/board.js',
      ].sort(),
    );
    const once = snapshot(w.home);
    expect(w.run(INSTALL, [w.extension]).status).toBe(0);
    expect(snapshot(w.home)).toEqual(once);
  });
});

describe('install.sh and its source', () => {
  it('builds the extension when its folder is missing and none is given', () => {
    const repo = checkout();
    const w = world({
      binaries: ['chromium'],
      stubs: {
        npm: `echo "$@" >"${repo}/npm.args"\nmkdir -p "${repo}/packages/host-extension/dist"\necho '{"key":"AAAA"}' >"${repo}/packages/host-extension/dist/manifest.json"`,
      },
    });
    const result = w.run(join(repo, 'packages/host-native/bin/install.sh'));
    expect(result.status, result.stderr).toBe(0);
    expect(readFileSync(join(repo, 'npm.args'), 'utf8')).toBe('run build --workspace @omaboard/host-extension\n');
    expect(readFileSync(join(w.installed, 'manifest.json'), 'utf8')).toBe('{"key":"AAAA"}\n');
  });

  it('does not build when the folder is there, and never builds for a folder it was given', () => {
    const repo = checkout();
    put(join(repo, 'packages/host-extension/dist/manifest.json'), '{"key":"BBBB"}\n');
    const w = world({ stubs: { npm: `echo built >"${repo}/built"` } });
    expect(w.run(join(repo, 'packages/host-native/bin/install.sh')).status).toBe(0);
    expect(readFileSync(join(w.installed, 'manifest.json'), 'utf8')).toBe('{"key":"BBBB"}\n');
    expect(existsSync(join(repo, 'built'))).toBe(false);

    const empty = world({ stubs: { npm: `echo built >"${repo}/built"` } });
    mkdirSync(join(empty.home, 'nothing'));
    const result = empty.run(INSTALL, [join(empty.home, 'nothing')]);
    expect(result.status).toBe(1);
    expect(result.stderr).toMatch(/no unpacked extension/);
    expect(existsSync(join(repo, 'built'))).toBe(false);
  });

  it('refuses a build whose manifest has no key, because the host would not know it', () => {
    const w = world({ binaries: ['chromium'] });
    put(join(w.extension, 'manifest.json'), '{"manifest_version":3}\n');
    const result = w.run(INSTALL, [w.extension]);
    expect(result.status).toBe(1);
    expect(result.stderr).toMatch(/no "key"/);
    expect(snapshot(w.home)).toEqual({});
  });

  it('refuses two arguments, and a HOME that is not a plain absolute folder, and writes nothing', () => {
    const w = world({ binaries: ['chromium'] });
    expect(w.run(INSTALL, [w.extension, w.extension]).status).toBe(2);
    expect(w.run(INSTALL, [w.extension], { HOME: 'relative/home' }).status).toBe(1);
    const odd = join(w.outside, 'my home');
    mkdirSync(odd);
    const result = w.run(INSTALL, [w.extension], { HOME: odd });
    expect(result.status).toBe(1);
    expect(result.stderr).toMatch(/HOME may hold only/);
    expect(snapshot(w.home)).toEqual({});
    expect(snapshot(odd)).toEqual({});
  });
});

describe('the post-update hook', () => {
  const hook = (home: string) => join(home, HOOK);

  it('is an executable file in the folder omarchy-hook runs for a post-update', () => {
    const w = world({ binaries: ['chromium'] });
    expect(w.run(INSTALL, [w.extension]).status).toBe(0);
    expect(statSync(hook(w.home)).mode & 0o111).toBe(0o111);
    // omarchy-hook runs every file of ~/.config/omarchy/hooks/<name>.d except *.sample, through bash
    expect(HOOK).toBe('.config/omarchy/hooks/post-update.d/omaboard');
  });

  it('puts the path back on the flags files an update rewrote, and only on those that exist and look installed', () => {
    const w = world({ binaries: ['chromium', 'helium'] });
    expect(w.run(INSTALL, [w.extension]).status).toBe(0);
    // an update rewrites the Chromium flags file from Omarchy's defaults and removes the Helium one
    put(join(w.home, BROWSERS.chromium.flags), OMARCHY_FLAGS);
    chmodSync(join(w.home, BROWSERS.chromium.flags), 0o644);
    rmSync(join(w.home, BROWSERS.helium.flags));
    // and a flags file of a browser that is not installed
    put(join(w.home, BROWSERS.brave.flags), OMARCHY_FLAGS);

    const result = w.run(hook(w.home));
    expect(result.status, result.stderr).toBe(0);
    expect(readFileSync(join(w.home, BROWSERS.chromium.flags), 'utf8')).toBe(
      OMARCHY_FLAGS.replace('yt-dlp\n', `yt-dlp,${w.installed}\n`),
    );
    expect(existsSync(join(w.home, BROWSERS.helium.flags))).toBe(false);
    expect(readFileSync(join(w.home, BROWSERS.brave.flags), 'utf8')).toBe(OMARCHY_FLAGS);
  });

  it('changes nothing when the path is still there, or the extension is gone', () => {
    const w = world({ binaries: ['chromium'] });
    expect(w.run(INSTALL, [w.extension]).status).toBe(0);
    const installed = snapshot(w.home);
    expect(w.run(hook(w.home)).status).toBe(0);
    expect(snapshot(w.home)).toEqual(installed);

    put(join(w.home, BROWSERS.chromium.flags), OMARCHY_FLAGS);
    rmSync(w.installed, { recursive: true });
    expect(w.run(hook(w.home)).status).toBe(0);
    expect(readFileSync(join(w.home, BROWSERS.chromium.flags), 'utf8')).toBe(OMARCHY_FLAGS);
  });

  it('does nothing and succeeds when the helper it sources is gone', () => {
    const w = world({ binaries: ['chromium'] });
    expect(w.run(INSTALL, [w.extension]).status).toBe(0);
    rmSync(join(w.home, '.local/share/omaboard/lib.sh'));
    put(join(w.home, BROWSERS.chromium.flags), OMARCHY_FLAGS);
    expect(w.run(hook(w.home)).status).toBe(0);
    expect(readFileSync(join(w.home, BROWSERS.chromium.flags), 'utf8')).toBe(OMARCHY_FLAGS);
  });
});
