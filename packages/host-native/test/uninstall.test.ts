import { mkdirSync, readFileSync, readdirSync, symlinkSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { ALL, BROWSERS, HOOK, HOST_MANIFEST, INSTALL, OMARCHY_FLAGS, UNINSTALL, put, snapshot, world } from './installer';

/** Install, then uninstall, and say what changed in HOME between before and after. */
function roundTrip(w: ReturnType<typeof world>) {
  const before = snapshot(w.home);
  const installed = w.run(INSTALL, [w.extension]);
  expect(installed.status, installed.stderr).toBe(0);
  expect(snapshot(w.home)).not.toEqual(before);
  const removed = w.run(UNINSTALL);
  expect(removed.status, removed.stderr).toBe(0);
  return { before, after: snapshot(w.home) };
}

describe('uninstall.sh', () => {
  it('leaves an empty HOME empty again, with all four browsers installed', () => {
    const w = world({ binaries: ALL });
    const { after } = roundTrip(w);
    expect(after).toEqual({});
    expect(readdirSync(w.outside)).toEqual([]);
  });

  it('restores every file byte for byte when nothing else changed', () => {
    const w = world({ binaries: ALL });
    // chromium: Omarchy's line; helium: flags and no line, no newline at the end of the file would not come back, so
    // it ends with one; brave: nothing but its profile folder; brave-origin: its binary only
    put(join(w.home, BROWSERS.chromium.flags), OMARCHY_FLAGS);
    put(join(w.home, BROWSERS.helium.flags), '--ozone-platform=wayland\n\n# my flags\n--enable-features=OverlayScrollbar\n');
    mkdirSync(join(w.home, BROWSERS.brave.folder), { recursive: true });
    // other things that live next to ours
    put(join(w.home, BROWSERS.chromium.folder, 'NativeMessagingHosts/com.omarchy.ytdlp.json'), '{"name":"ytdlp"}\n');
    put(join(w.home, '.config/omarchy/hooks/post-update.d/show-update-notification.sample'), '#!/bin/bash\n');
    put(join(w.home, '.config/omarchy/hooks/theme-set.d/10-owe-sync'), '#!/bin/bash\n');
    put(join(w.home, '.local/share/other/file'), 'x');
    put(join(w.home, '.config/unrelated.conf'), 'a=b\n');

    const { before, after } = roundTrip(w);
    expect(after).toEqual(before);
  });

  it('removes what it added from a symlinked flags file and keeps the link', () => {
    const w = world({ binaries: ['chromium'] });
    put(join(w.home, 'dotfiles/chromium-flags.conf'), OMARCHY_FLAGS);
    mkdirSync(join(w.home, '.config'), { recursive: true });
    const link = join(w.home, BROWSERS.chromium.flags);
    symlinkSync(join(w.home, 'dotfiles/chromium-flags.conf'), link);
    const { before, after } = roundTrip(w);
    expect(after).toEqual(before);
  });

  it('takes only its own path off a line it shares with other extensions, wherever the others put it', () => {
    const w = world({ binaries: ALL });
    expect(w.run(INSTALL, [w.extension]).status).toBe(0);
    const ours = w.installed;
    const shared = [
      [`--load-extension=/a/one,/a/two,${ours}\n`, '--load-extension=/a/one,/a/two\n'],
      [`--load-extension=${ours},/a/one,/a/two\n`, '--load-extension=/a/one,/a/two\n'],
      [`--load-extension=/a/one,${ours},/a/two\n`, '--load-extension=/a/one,/a/two\n'],
      [`--load-extension=/a/one,/a/two\n--other\n`, '--load-extension=/a/one,/a/two\n--other\n'],
    ] as const;
    ALL.forEach((name, index) => put(join(w.home, BROWSERS[name].flags), `--first\n${shared[index]?.[0] ?? ''}`));
    expect(w.run(UNINSTALL).status).toBe(0);
    ALL.forEach((name, index) => {
      expect(readFileSync(join(w.home, BROWSERS[name].flags), 'utf8')).toBe(`--first\n${shared[index]?.[1] ?? ''}`);
    });
  });

  it('takes away a line that holds only its path, but keeps the file when the user put other flags in it since', () => {
    const w = world({ binaries: ['chromium', 'helium'] });
    expect(w.run(INSTALL, [w.extension]).status).toBe(0);
    put(join(w.home, BROWSERS.helium.flags), `--load-extension=${w.installed}\n--mine\n`);
    expect(w.run(UNINSTALL).status).toBe(0);
    expect(readFileSync(join(w.home, BROWSERS.helium.flags), 'utf8')).toBe('--mine\n');
    expect(snapshot(w.home)[BROWSERS.chromium.flags]).toBeUndefined();
  });

  it('removes the host manifests, the hook, the copied files and the state, of browsers installed or not', () => {
    const w = world({ binaries: ['chromium'] });
    expect(w.run(INSTALL, [w.extension]).status).toBe(0);
    // the machine changes: Chromium goes, and a browser omaboard knew shows up with a manifest from an older run
    put(join(w.home, BROWSERS['brave-origin'].folder, HOST_MANIFEST), '{}\n');
    put(join(w.home, BROWSERS['brave-origin'].flags), `--load-extension=${w.installed}\n--keep\n`);

    const result = w.run(UNINSTALL);
    expect(result.status, result.stderr).toBe(0);
    const left = Object.keys(snapshot(w.home));
    expect(left.filter((path) => path.includes('omaboard'))).toEqual([]);
    expect(left).not.toContain(HOOK);
    expect(readFileSync(join(w.home, BROWSERS['brave-origin'].flags), 'utf8')).toBe('--keep\n');
  });

  it('does nothing, and succeeds, when omaboard was never installed', () => {
    const w = world({ binaries: ALL });
    put(join(w.home, BROWSERS.chromium.flags), OMARCHY_FLAGS);
    put(join(w.home, '.config/anything'), 'x');
    const before = snapshot(w.home);
    const result = w.run(UNINSTALL);
    expect(result.status, result.stderr).toBe(0);
    expect(snapshot(w.home)).toEqual(before);
  });

  it('can be run twice', () => {
    const w = world({ binaries: ['chromium'] });
    const { after } = roundTrip(w);
    expect(w.run(UNINSTALL).status).toBe(0);
    expect(snapshot(w.home)).toEqual(after);
  });

  it('removes only the folders and files install made, even when the state file names others', () => {
    const w = world({ binaries: ['chromium'] });
    expect(w.run(INSTALL, [w.extension]).status).toBe(0);
    put(join(w.outside, 'precious'), 'keep');
    put(join(w.home, 'precious'), 'keep');
    const state = join(w.home, '.local/share/omaboard/created');
    put(state, `${readFileSync(state, 'utf8')}${w.outside}/precious\n${w.home}/../outside/precious\n${w.home}/precious\n`);
    expect(w.run(UNINSTALL).status).toBe(0);
    expect(readFileSync(join(w.outside, 'precious'), 'utf8')).toBe('keep');
    // a file the state names is taken away only when it is empty, so this one stays too
    expect(readFileSync(join(w.home, 'precious'), 'utf8')).toBe('keep');
  });

  it('refuses arguments and a HOME it cannot handle, and writes nothing', () => {
    const w = world({ binaries: ['chromium'] });
    expect(w.run(UNINSTALL, ['now']).status).toBe(2);
    expect(w.run(UNINSTALL, [], { HOME: 'relative/home' }).status).toBe(1);
    expect(snapshot(w.home)).toEqual({});
  });
});
