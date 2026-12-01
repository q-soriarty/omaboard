import { execFileSync, spawnSync } from 'node:child_process';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { HOST, INSTALL, SAMPLE_COLORS, currentTheme, find, frame, scratch, unframe } from './host';

const ID = 'abcdefghijklmnopabcdefghijklmnop';
const MANIFESTS = [
  '.config/chromium/NativeMessagingHosts/com.omaboard.theme.json',
  '.config/google-chrome/NativeMessagingHosts/com.omaboard.theme.json',
  '.config/BraveSoftware/Brave-Browser/NativeMessagingHosts/com.omaboard.theme.json',
];

/** Every file and folder under `root`, as paths relative to it. */
function listing(root: string, base = ''): string[] {
  return readdirSync(join(root, base), { withFileTypes: true }).flatMap((entry) => {
    const path = join(base, entry.name);
    return entry.isDirectory() ? [path, ...listing(root, path)] : [path];
  });
}

/** A world of two folders: `outside` is next to the fake HOME and must stay empty. */
function world(): { outside: string; home: string } {
  const root = scratch('omaboard-world-');
  const outside = join(root, 'outside');
  const home = join(root, 'home');
  execFileSync('mkdir', [outside, home]);
  return { outside, home };
}

function install(home: string, outside: string, args: string[]) {
  return spawnSync(find('bash'), [INSTALL, ...args], {
    env: { HOME: home, PATH: process.env.PATH, TMPDIR: outside, XDG_CONFIG_HOME: outside, XDG_DATA_HOME: outside },
    encoding: 'utf8',
  });
}

describe('install.sh', () => {
  it('writes the host manifest for Chromium, Chrome and Brave into the fake HOME', () => {
    const { home, outside } = world();
    const result = install(home, outside, [ID]);
    expect(result.status).toBe(0);

    const script = join(home, '.local', 'share', 'omaboard', 'omaboard-theme-host');
    for (const manifest of MANIFESTS) {
      const parsed: unknown = JSON.parse(readFileSync(join(home, manifest), 'utf8'));
      expect(parsed).toEqual({
        name: 'com.omaboard.theme',
        description: expect.any(String) as unknown,
        path: script,
        type: 'stdio',
        allowed_origins: [`chrome-extension://${ID}/`],
      });
      expect(parsed).not.toHaveProperty('key');
    }
  });

  it('installs the script, executable and identical to the package copy', () => {
    const { home, outside } = world();
    install(home, outside, [ID]);
    const script = join(home, '.local', 'share', 'omaboard', 'omaboard-theme-host');
    expect(readFileSync(script)).toEqual(readFileSync(HOST));
    expect(statSync(script).mode & 0o111).toBe(0o111);
  });

  it('touches nothing but those folders under HOME', () => {
    const { home, outside } = world();
    install(home, outside, [ID]);
    expect(listing(outside)).toEqual([]);
    const created = listing(home).filter((path) => !statSync(join(home, path)).isDirectory());
    expect(created.sort()).toEqual([...MANIFESTS, '.local/share/omaboard/omaboard-theme-host'].sort());
  });

  it('can be run again with another id, and the manifests follow it', () => {
    const { home, outside } = world();
    install(home, outside, [ID]);
    const other = 'ponmlkjihgfedcbaponmlkjihgfedcba';
    expect(install(home, outside, [other]).status).toBe(0);
    const parsed = JSON.parse(readFileSync(join(home, MANIFESTS[0] as string), 'utf8')) as { allowed_origins: string[] };
    expect(parsed.allowed_origins).toEqual([`chrome-extension://${other}/`]);
  });

  it('installs a script that answers a theme request when run through the manifest path', () => {
    const { home, outside } = world();
    install(home, outside, [ID]);
    currentTheme(home, 'catppuccin', SAMPLE_COLORS);
    const manifest = JSON.parse(readFileSync(join(home, MANIFESTS[0] as string), 'utf8')) as { path: string };
    const result = spawnSync(manifest.path, [], {
      input: frame('{"type":"theme"}'),
      env: { HOME: home, PATH: process.env.PATH },
    });
    expect(unframe(result.stdout)).toMatchObject({ type: 'theme', name: 'catppuccin' });
  });

  it.each([
    ['no id', []],
    ['an id that is too short', ['abcdef']],
    ['an id with a letter past p', ['abcdefghijklmnopabcdefghijklmnoz']],
    ['an id with a slash', ['abcdefghijklmnopabcdefghijklmno/']],
    ['two arguments', [ID, ID]],
  ])('refuses %s and writes nothing', (_label, args) => {
    const { home, outside } = world();
    const result = install(home, outside, args);
    expect(result.status).toBe(2);
    expect(result.stderr).toMatch(/usage|not an extension id/);
    expect(listing(home)).toEqual([]);
    expect(listing(outside)).toEqual([]);
  });

  it('refuses a HOME that is not an absolute folder', () => {
    const { outside } = world();
    const result = spawnSync(find('bash'), [INSTALL, ID], {
      env: { HOME: 'relative/home', PATH: process.env.PATH },
      encoding: 'utf8',
    });
    expect(result.status).toBe(1);
    expect(result.stderr).toMatch(/HOME/);
    expect(listing(outside)).toEqual([]);
  });
});
