// @vitest-environment happy-dom
import type { Layout, Library } from '@omaboard/core';
import type { ApplyOptions } from '@omaboard/store';
import { MemoryStore } from '@omaboard/store';
import { describe, expect, it } from 'vitest';
import { library, site } from './library';
import { click, flush, mount, names, part, press } from './mount';

// The list and the compact view: `settings.layout` picks the view, `v` changes it through the store.

/** Counts every command the page runs through the store, with its parameters. */
function countApplies(store: MemoryStore): unknown[] {
  const calls: unknown[] = [];
  const apply = store.apply.bind(store);
  store.apply = (id: string, params?: unknown, options?: ApplyOptions) => {
    calls.push([id, params]);
    return apply(id, params, options);
  };
  return calls;
}

/** The library with the view `layout`, opened on the Start group (three sites). */
const viewing = (layout: Layout): Library => {
  const lib = library();
  return { ...lib, settings: { ...lib.settings, layout, activeGroup: 'g1' } };
};

const grid = (main: HTMLElement): HTMLElement => part(main, 'grid');
const layoutOf = (main: HTMLElement): string | undefined => grid(main).dataset['layout'];
const views = (main: HTMLElement): HTMLElement[] => [...part(main, 'views').querySelectorAll<HTMLElement>('button')];
const rows = (main: HTMLElement): HTMLElement[] => [...grid(main).querySelectorAll<HTMLElement>('.ob-tile')];

describe('the views', () => {
  it('open in the view the library holds, grid by default', async () => {
    const plain = await mount(library());
    expect(layoutOf(plain.main)).toBe('grid');
    expect(part(plain.main, 'pane').dataset['layout']).toBe('grid');
    for (const layout of ['list', 'compact'] as const) {
      const { main } = await mount(viewing(layout));
      expect(layoutOf(main)).toBe(layout);
      expect(part(main, 'pane').dataset['layout']).toBe(layout);
    }
  });

  it('name the three views in the pane border and mark the one in view', async () => {
    const { main } = await mount(viewing('list'));
    expect(views(main).map((button) => button.textContent)).toEqual(['grid', 'list', 'compact']);
    expect(views(main).map((button) => button.getAttribute('aria-pressed'))).toEqual(['false', 'true', 'false']);
  });

  it('show a row per site in the list: icon, name, address, description, and a header over the columns', async () => {
    const { main } = await mount(viewing('list'));
    const header = part(main, 'list-header');
    expect([...header.children].map((cell) => cell.textContent)).toEqual(['', 'name', 'address', 'description', 'key']);
    expect(grid(main).firstElementChild).toBe(header);
    const [mail, , note] = rows(main) as [HTMLElement, HTMLElement, HTMLElement];
    expect([...mail.children].map((cell) => cell.className)).toEqual(['ob-icon', 'ob-name', 'ob-address', 'ob-description', 'ob-code']);
    expect(mail.querySelector('.ob-address')?.textContent).toBe('mail.example.com');
    expect(mail.querySelector('.ob-description')?.textContent).toBe('Mail description');
    expect(names(main)).toEqual(['Mail', 'News', 'Note']);
    // a site that is no web address shows the text it has, and is still no link
    expect(note.querySelector('.ob-address')?.textContent).toBe('javascript:alert(1)');
    expect(note.tagName).toBe('DIV');
  });

  it('show the host and path of an address without its scheme, the root and a trailing slash left out', async () => {
    const lib = viewing('list');
    const [start] = lib.groups;
    const sites = [
      site('a', 'A', 'https://example.com/'),
      site('b', 'B', 'https://example.com/docs/'),
      site('c', 'C', 'http://localhost:8080/x?y=1#z'),
    ];
    const { main } = await mount({ ...lib, groups: [{ ...(start as Library['groups'][0]), sites }] });
    expect([...grid(main).querySelectorAll('.ob-address')].map((node) => node.textContent)).toEqual([
      'example.com',
      'example.com/docs',
      'localhost:8080/x',
    ]);
  });

  it('show names, addresses and descriptions as text, never as markup', async () => {
    const lib = viewing('list');
    const [start] = lib.groups;
    const mark = '<img src=x onerror=alert(1)>';
    const sites = [{ ...site('a', mark, 'not an address'), description: mark }];
    const { main } = await mount({ ...lib, groups: [{ ...(start as Library['groups'][0]), sites }] });
    expect(grid(main).querySelector('img')).toBeNull();
    expect(grid(main).querySelector('.ob-name')?.textContent).toBe(mark);
    expect(grid(main).querySelector('.ob-address')?.textContent).toBe('not an address');
    expect(grid(main).querySelector('.ob-description')?.textContent).toBe(mark);
  });

  it('draw the compact view with the name only, and no list header', async () => {
    const { main } = await mount(viewing('compact'));
    expect(main.querySelector('[data-part="list-header"]')).toBeNull();
    expect(grid(main).querySelector('.ob-address, .ob-description')).toBeNull();
    expect(rows(main).map((tile) => [...tile.children].map((cell) => cell.className))).toEqual(
      Array(3).fill(['ob-icon', 'ob-name', 'ob-code']),
    );
    // the description is still the tile's tooltip
    expect(rows(main)[0]?.title).toBe('Mail description');
  });

  it('draw the grid tile with the address and the description under the name, and no list header', async () => {
    const { main } = await mount(viewing('grid'));
    expect(main.querySelector('[data-part="list-header"]')).toBeNull();
    const [mail] = rows(main) as [HTMLElement];
    expect([...mail.children].map((cell) => cell.className)).toEqual(['ob-icon', 'ob-name', 'ob-address', 'ob-description', 'ob-code']);
    expect(mail.querySelector('.ob-address')?.textContent).toBe('mail.example.com');
    expect(mail.querySelector('.ob-description')?.textContent).toBe('Mail description');
  });

  it('give a grid tile with no description no description line', async () => {
    const lib = viewing('grid');
    const [start] = lib.groups;
    const sites = [{ ...site('a', 'A', 'https://a.example.com/'), description: '' }, site('b', 'B', 'https://b.example.com/')];
    const { main } = await mount({ ...lib, groups: [{ ...(start as Library['groups'][0]), sites }] });
    const [bare, described] = rows(main) as [HTMLElement, HTMLElement];
    expect([...bare.children].map((cell) => cell.className)).toEqual(['ob-icon', 'ob-name', 'ob-address', 'ob-code']);
    expect(bare.title).toBe('');
    expect(described.querySelector('.ob-description')?.textContent).toBe('B description');
  });

  it('draw no header over a group without sites', async () => {
    const lib = viewing('list');
    const { main } = await mount({ ...lib, settings: { ...lib.settings, activeGroup: 'g3' } });
    // no header and no tile, only the new site tile
    expect(grid(main).querySelectorAll('.ob-tile')).toHaveLength(0);
    expect([...grid(main).children].map((node) => (node as HTMLElement).dataset['part'])).toEqual(['add-site']);
    expect(part(main, 'empty').querySelector('.ob-empty-title')?.textContent).toBe('Empty is empty');
  });

  it('keep the jump codes working in every view', async () => {
    for (const layout of ['grid', 'list', 'compact'] as const) {
      const opened: string[] = [];
      const { main } = await mount(viewing(layout), { open: (url) => opened.push(url) });
      press('f');
      expect(part(main, 'page').hasAttribute('data-codes')).toBe(true);
      expect([...grid(main).querySelectorAll('.ob-code')].map((node) => node.textContent)).toEqual(['a', 's', 'd']);
      press('s');
      expect(opened).toEqual(['https://news.example.org/']);
    }
  });
});

describe('the v key', () => {
  it('runs settings.set once and redraws in the next view: grid, list, compact, grid', async () => {
    const { main, store } = await mount(viewing('grid'));
    const calls = countApplies(store);
    const seen: string[] = [];
    for (const layout of ['list', 'compact', 'grid']) {
      expect(press('v').defaultPrevented).toBe(true);
      await flush();
      seen.push(layoutOf(main) ?? '');
      expect(calls.at(-1)).toEqual(['settings.set', { layout }]);
      expect((await store.load()).library.settings.layout).toBe(layout);
    }
    expect(seen).toEqual(['list', 'compact', 'grid']);
    expect(calls).toHaveLength(3);
    expect(views(main).map((button) => button.getAttribute('aria-pressed'))).toEqual(['true', 'false', 'false']);
  });

  it('keeps one snapshot of the change, and undo brings the view back, redo the other way', async () => {
    const { main, store } = await mount(viewing('grid'));
    const before = (await store.load()).history.snapshots.length;
    press('v');
    await flush();
    expect(layoutOf(main)).toBe('list');
    expect((await store.load()).history.snapshots).toHaveLength(before + 1);
    expect(part(main, 'list-header')).toBeTruthy();
    await store.undo();
    await flush();
    expect((await store.load()).library.settings.layout).toBe('grid');
    expect(layoutOf(main)).toBe('grid');
    expect(main.querySelector('[data-part="list-header"]')).toBeNull();
    await store.redo();
    await flush();
    expect(layoutOf(main)).toBe('list');
  });

  it('follows a change of the view made elsewhere, in another page or by an agent', async () => {
    const { main, store } = await mount(viewing('grid'));
    await store.apply('settings.set', { layout: 'compact' });
    await flush();
    expect(layoutOf(main)).toBe('compact');
  });

  it('keeps the group in view and the page-local state: no group change, and the preferences stay out of it', async () => {
    const { main, store } = await mount(viewing('grid'));
    press('2');
    expect(part(main, 'pane-title').textContent).toContain('Work');
    press('v');
    await flush();
    expect(part(main, 'pane-title').textContent).toContain('Work');
    expect((await store.load()).library.settings.activeGroup).toBe('g1');
  });

  it('is left to the browser with a held modifier or in a text field, and a held key changes the view once', async () => {
    const { main, store } = await mount(viewing('grid'));
    const calls = countApplies(store);
    for (const init of [{ ctrlKey: true }, { metaKey: true }, { altKey: true }]) {
      expect(press('v', init).defaultPrevented).toBe(false);
    }
    const field = document.createElement('input');
    document.body.append(field);
    expect(press('v', {}, field).defaultPrevented).toBe(false);
    expect(press('v', { repeat: true }).defaultPrevented).toBe(false);
    await flush();
    expect(calls).toEqual([]);
    expect(layoutOf(main)).toBe('grid');
    press('V');
    await flush();
    expect(calls).toHaveLength(1);
  });

  it('is a code letter, not a view change, while the jump codes show', async () => {
    const { main, store } = await mount(viewing('grid'));
    const calls = countApplies(store);
    press('f');
    press('v');
    await flush();
    expect(part(main, 'page').hasAttribute('data-codes')).toBe(false);
    expect(calls).toEqual([]);
    expect(layoutOf(main)).toBe('grid');
  });

  it('changes the view of a library with no groups, and draws no header over it', async () => {
    const { main, store } = await mount({ ...library(), groups: [] });
    press('v');
    await flush();
    expect((await store.load()).library.settings.layout).toBe('list');
    expect(layoutOf(main)).toBe('list');
    expect(main.querySelector('[data-part="list-header"]')).toBeNull();
  });
});

describe('the view names in the pane border', () => {
  it('run settings.set once for the view clicked, and nothing for the view in view', async () => {
    const { main, store } = await mount(viewing('grid'));
    const calls = countApplies(store);
    click(views(main)[0]);
    await flush();
    expect(calls).toEqual([]);
    click(views(main)[2]);
    await flush();
    expect(calls).toEqual([['settings.set', { layout: 'compact' }]]);
    expect(layoutOf(main)).toBe('compact');
    click(part(main, 'pane'));
    await flush();
    expect(calls).toHaveLength(1);
  });
});

describe('stopping the board', () => {
  it('takes the v key away', async () => {
    const { store, stop } = await mount(viewing('grid'));
    stop();
    press('v');
    await flush();
    expect((await store.load()).library.settings.layout).toBe('grid');
  });
});
