// @vitest-environment happy-dom
import { emptyLibrary } from '@omaboard/core';
import type { Library } from '@omaboard/core';
import { MemoryStore } from '@omaboard/store';
import type { ApplyOptions } from '@omaboard/store';
import { describe, expect, it } from 'vitest';
import { mountBoard } from '../src/index';
import { library, site } from './library';
import { click, fakeScheme, flush, mount, names, part, press, title } from './mount';

describe('the grid pane', () => {
  it('shows the active group as a pane of tiles, its title in the border', async () => {
    const { main } = await mount(library());
    expect(title(main)).toBe('2 Work 30');
    expect(part(main, 'pane').hasAttribute('data-active')).toBe(true);
    const tiles = part(main, 'grid').querySelectorAll<HTMLAnchorElement>('a.ob-tile');
    expect(tiles).toHaveLength(30);
    expect(tiles[0]?.getAttribute('href')).toBe('https://site1.example.com/');
    expect(tiles[0]?.rel).toBe('noopener noreferrer');
    expect(tiles[0]?.title).toBe('Site 1 description');
    expect(names(main).slice(0, 2)).toEqual(['Site 1', 'Site 2']);
  });

  it('lists the groups with their numbers and marks the one in view', async () => {
    const { main } = await mount(library());
    const groups = [...part(main, 'groups').querySelectorAll('button')];
    expect(groups.map((button) => button.textContent)).toEqual(['1Start', '2Work', '3Empty']);
    expect(groups.map((button) => button.getAttribute('aria-current'))).toEqual([null, 'true', null]);
    expect(part(main, 'keys').textContent).toBe('1–3 group · f jump');
  });

  it('opens on the first group when the library names none, or one it does not have', async () => {
    const none = await mount({ ...library(), settings: { ...library().settings, activeGroup: null } });
    expect(title(none.main)).toBe('1 Start 3');
    const gone = await mount({ ...library(), settings: { ...library().settings, activeGroup: 'g9' } });
    expect(title(gone.main)).toBe('1 Start 3');
  });

  it('shows a site that is no web address as a plain tile, never as a link', async () => {
    const { main } = await mount(library());
    press('1');
    const note = part(main, 'grid').querySelector('[data-index="2"]') as HTMLElement;
    expect(note.tagName).toBe('DIV');
    expect(note.hasAttribute('href')).toBe(false);
    const lib = library();
    const [start] = lib.groups;
    const broken = await mount({ ...lib, groups: [{ ...(start as Library['groups'][0]), sites: [site('s1', 'Broken', 'not an address')] }] });
    expect(part(broken.main, 'grid').querySelector('.ob-tile')?.tagName).toBe('DIV');
  });

  it('says so when the group has no sites, and when there are no groups', async () => {
    const { main } = await mount(library());
    press('3');
    expect(part(main, 'empty').textContent).toBe('No sites in this group yet.');
    expect(part(main, 'grid').children).toHaveLength(0);
    const bare = await mount(emptyLibrary());
    expect(title(bare.main)).toBe('no groups');
    expect(part(bare.main, 'empty').textContent).toBe('No groups yet.');
    expect(part(bare.main, 'keys').textContent).toBe('');
  });

  it('shows names and addresses as text, never as markup', async () => {
    const lib = library();
    const marked: Library = {
      ...lib,
      groups: lib.groups.map((group, g) =>
        g === 1 ? { ...group, name: '<b>Work</b>', sites: [{ ...(group.sites[0] as Library['groups'][0]['sites'][0]), name: '<img src=x onerror=alert(1)>' }] } : group,
      ),
    };
    const { main } = await mount(marked);
    expect(main.querySelector('b, img[src="x"]')).toBeNull();
    expect(names(main)).toEqual(['<img src=x onerror=alert(1)>']);
    expect(title(main)).toBe('2 <b>Work</b> 1');
  });
});

describe('a library the store had to recover', () => {
  it('says what happened, as text, in the status line', async () => {
    const main = document.createElement('main');
    document.body.append(main);
    const store = new MemoryStore({ initial: library });
    const load = store.load.bind(store);
    store.load = async () => ({ ...(await load()), notice: 'The stored library could not be read <b>here</b>.' });
    const stop = await mountBoard(main, store, { colorScheme: fakeScheme(true) });
    try {
      expect(part(main, 'notice').textContent).toBe('The stored library could not be read <b>here</b>.');
      expect(part(main, 'notice').getAttribute('role')).toBe('alert');
    } finally {
      stop();
    }
    const { main: fine } = await mount(library());
    expect(fine.querySelector('[data-part="notice"]')).toBeNull();
  });
});

describe('the number keys', () => {
  it('switch the group through the store, one settings.set per key', async () => {
    const { main, store } = await mount(library());
    const calls: unknown[] = [];
    const apply = store.apply.bind(store);
    store.apply = (id: string, params?: unknown, options?: ApplyOptions) => {
      calls.push([id, params]);
      return apply(id, params, options);
    };
    const event = press('1');
    expect(event.defaultPrevented).toBe(true);
    // the pane follows the key at once, before the store answers
    expect(title(main)).toBe('1 Start 3');
    await flush();
    expect(calls).toEqual([['settings.set', { activeGroup: 'g1' }]]);
    expect((await store.load()).library.settings.activeGroup).toBe('g1');
    expect(title(main)).toBe('1 Start 3');
    expect(names(main)).toEqual(['Mail', 'News', 'Note']);
  });

  it('leave a number past the last group, a held modifier and a text field to the browser', async () => {
    const { main, store } = await mount(library());
    const before = (await store.load()).history.snapshots.length;
    expect(press('4').defaultPrevented).toBe(false);
    expect(press('1', { ctrlKey: true }).defaultPrevented).toBe(false);
    expect(press('1', { altKey: true }).defaultPrevented).toBe(false);
    const input = document.createElement('input');
    main.append(input);
    expect(press('1', {}, input).defaultPrevented).toBe(false);
    expect(press('x').defaultPrevented).toBe(false);
    await flush();
    expect(title(main)).toBe('2 Work 30');
    expect((await store.load()).history.snapshots).toHaveLength(before);
  });

  it('switch the group from the group list too', async () => {
    const { main, store } = await mount(library());
    click(part(main, 'groups').querySelectorAll('button')[0]);
    await flush();
    expect(title(main)).toBe('1 Start 3');
    expect((await store.load()).library.settings.activeGroup).toBe('g1');
  });

  it('do nothing on the group already in view', async () => {
    const { store } = await mount(library());
    const before = (await store.load()).history.snapshots.length;
    expect(press('2').defaultPrevented).toBe(true);
    await flush();
    expect((await store.load()).history.snapshots).toHaveLength(before);
  });

  it('go back to the stored group when the store refuses the change', async () => {
    const { main, store } = await mount(library());
    store.apply = () => Promise.reject(new Error('the disk is full'));
    const errors: unknown[] = [];
    const original = console.error;
    console.error = (...args: unknown[]) => errors.push(args);
    try {
      press('1');
      expect(title(main)).toBe('1 Start 3');
      await flush();
      expect(title(main)).toBe('2 Work 30');
      expect(errors).toHaveLength(1);
    } finally {
      console.error = original;
    }
  });

  it('follow a group change made elsewhere, in another tab or by an agent', async () => {
    const { main, store } = await mount(library());
    await store.apply('settings.set', { activeGroup: 'g3' });
    await flush();
    expect(title(main)).toBe('3 Empty 0');
  });

  it('tell the host the group in view, once per change', async () => {
    const told: string[] = [];
    const { main } = await mount(library(), { onGroup: (id) => told.push(id) });
    press('1');
    press('1');
    await flush();
    press('3');
    await flush();
    expect(told).toEqual(['g2', 'g1', 'g3']);
    expect(title(main)).toBe('3 Empty 0');
  });
});

describe('the jump codes', () => {
  /** A board whose `open` and `openBehind` only write the address down. */
  async function codesBoard(withBehind = true) {
    const opened: string[] = [];
    const mounted = await mount(library(), {
      open: (url) => opened.push(`front ${url}`),
      ...(withBehind && { openBehind: (url: string) => opened.push(`behind ${url}`) }),
    });
    return { ...mounted, opened };
  }

  const shown = (main: HTMLElement): boolean => part(main, 'page').hasAttribute('data-codes');

  it('show on f, and a letter opens the tile of the group in view', async () => {
    const { main, opened } = await codesBoard();
    press('1');
    expect(shown(main)).toBe(false);
    expect(press('f').defaultPrevented).toBe(true);
    expect(shown(main)).toBe(true);
    const codes = [...part(main, 'grid').querySelectorAll('.ob-code')].map((node) => node.textContent);
    expect(codes).toEqual(['a', 's', 'd']);
    expect(part(main, 'keys').textContent).toBe('letter open · shift behind · esc cancel');
    press('s');
    expect(opened).toEqual(['front https://news.example.org/']);
    expect(shown(main)).toBe(false);
    expect(part(main, 'keys').textContent).toBe('1–3 group · f jump');
  });

  it('take two letters in a group with more tiles than letters, and dim the tiles the first leaves out', async () => {
    const { main, opened } = await codesBoard();
    press('f');
    expect(part(main, 'grid').querySelector('[data-index="0"] .ob-code')?.textContent).toBe('aa');
    press('s');
    expect(part(main, 'grid').querySelectorAll('.ob-tile.off')).toHaveLength(26);
    expect(part(main, 'keys').textContent).toBe('s… · shift behind · esc cancel');
    press('d');
    expect(opened).toEqual(['front https://site29.example.com/']);
    expect(part(main, 'grid').querySelectorAll('.ob-tile.off')).toHaveLength(0);
  });

  it('stay shown across a group key, for the next group', async () => {
    const { main, opened } = await codesBoard();
    press('f');
    press('1');
    expect(shown(main)).toBe(true);
    expect(title(main)).toBe('1 Start 3');
    press('a');
    expect(opened).toEqual(['front https://mail.example.com/']);
  });

  it('open the tile behind this tab with Shift, and in front when the host cannot open behind', async () => {
    const behind = await codesBoard();
    press('1');
    press('f');
    expect(press('Shift', { shiftKey: true }).defaultPrevented).toBe(true);
    press('S', { shiftKey: true });
    expect(behind.opened).toEqual(['behind https://news.example.org/']);
  });

  it('open in front when the host has no tab behind', async () => {
    const front = await codesBoard(false);
    press('1');
    press('f');
    press('A', { shiftKey: true });
    expect(front.opened).toEqual(['front https://mail.example.com/']);
  });

  it('open nothing for a tile that is no web address', async () => {
    const { main, opened } = await codesBoard();
    press('1');
    press('f');
    press('d');
    expect(opened).toEqual([]);
    expect(shown(main)).toBe(false);
  });

  it('go away on Escape, on a letter no tile has and on a modifier key, and open nothing', async () => {
    const { main, opened } = await codesBoard();
    press('f');
    press('Escape');
    expect(shown(main)).toBe(false);
    press('f');
    press('m');
    expect(shown(main)).toBe(false);
    press('f');
    expect(press('l', { ctrlKey: true }).defaultPrevented).toBe(false);
    expect(shown(main)).toBe(false);
    expect(opened).toEqual([]);
  });

  it('do not show in a group without sites, nor for a held f', async () => {
    const { main } = await codesBoard();
    press('f', { repeat: true });
    expect(shown(main)).toBe(false);
    press('3');
    press('f');
    expect(shown(main)).toBe(false);
  });

  it('go away when the group in view loses its last site elsewhere', async () => {
    const { main, store } = await codesBoard();
    press('1');
    await flush();
    press('f');
    for (const id of ['s1', 's2', 's3']) await store.apply('site.remove', { site: id });
    await flush();
    expect(shown(main)).toBe(false);
  });

  it('open in a new tab of their own when the host gives no opener', async () => {
    const calls: unknown[][] = [];
    const original = window.open;
    window.open = ((...args: unknown[]) => {
      calls.push(args);
      return null;
    }) as typeof window.open;
    try {
      await mount(library());
      press('1');
      press('f');
      press('a');
      expect(calls).toEqual([['https://mail.example.com/', '_blank', 'noopener']]);
    } finally {
      window.open = original;
    }
  });
});

describe('stopping the board', () => {
  it('takes its keys, its listeners and its colours away', async () => {
    const { main, store, stop } = await mount(library());
    stop();
    press('1');
    await flush();
    expect((await store.load()).library.settings.activeGroup).toBe('g2');
    expect(document.documentElement.style.getPropertyValue('--bg')).toBe('');
    expect(main.isConnected).toBe(true);
  });
});
