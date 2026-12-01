// @vitest-environment happy-dom
import { readLibraryFile, writeLibraryFile } from '@omaboard/core';
import type { Library } from '@omaboard/core';
import { MemoryStore } from '@omaboard/store';
import { describe, expect, it } from 'vitest';
import { memoryPrefs, readPrefs } from '../src/index';
import type { FaviconSource } from '../src/index';
import { library } from './library';
import { click, flush, mount, part, press, title } from './mount';

// The settings window: opened with `s`, two columns, every change saved at once.

/** The test library with its one site that is no web address given one: an import refuses that site. */
const valid = (): Library => {
  const lib = library();
  const [start, ...rest] = lib.groups as [Library['groups'][0], ...Library['groups']];
  const sites = start.sites.map((site) => (site.id === 's3' ? { ...site, url: 'https://note.example.com/' } : site));
  return { ...lib, groups: [{ ...start, sites }, ...rest] };
};

const win = (main: HTMLElement): HTMLElement => part(main, 'settings');
const isOpen = (main: HTMLElement): boolean => main.querySelector('[data-part="settings"]') !== null;
const open = async (main: HTMLElement): Promise<void> => {
  press('s');
  await flush();
  expect(isOpen(main)).toBe(true);
};
/** The choice `value` of the field `field`. */
const choice = (main: HTMLElement, field: string, value: string): HTMLElement => {
  const node = win(main).querySelector<HTMLElement>(`[data-field="${field}"] [data-value="${value}"]`);
  if (!node) throw new Error(`no ${field} ${value}`);
  return node;
};
/** The values of a field's choices that are checked. */
const checked = (main: HTMLElement, field: string): string[] =>
  [...win(main).querySelectorAll<HTMLElement>(`[data-field="${field}"] [aria-checked="true"]`)].map((node) => node.dataset['value'] ?? '');
const texts = (nodes: Iterable<Element>): string[] => [...nodes].map((node) => node.textContent ?? '');

/** The library as the store holds it. */
const held = async (store: MemoryStore): Promise<Library> => (await store.load()).library;

/** Puts `file` in the window's import input and tells the page, as the browser does after the user picks a file. */
async function importFile(main: HTMLElement, text: string, name = 'library.json'): Promise<void> {
  const input = win(main).querySelector<HTMLInputElement>('[data-part="settings-import-file"]') as HTMLInputElement;
  Object.defineProperty(input, 'files', { value: [new File([text], name, { type: 'application/json' })], configurable: true });
  input.dispatchEvent(new Event('change', { bubbles: true }));
  await flush();
}

const favicons = (allowed: boolean | Error): FaviconSource & { asked: number } => {
  const source = {
    asked: 0,
    allow: () => {
      source.asked += 1;
      return allowed instanceof Error ? Promise.reject(allowed) : Promise.resolve(allowed);
    },
    find: () => Promise.resolve(undefined),
  };
  return source;
};

describe('opening and closing', () => {
  it('opens on s as a dialog over the page, in two columns, and closes on Escape', async () => {
    const { main } = await mount(library());
    expect(isOpen(main)).toBe(false);
    expect(press('s').defaultPrevented).toBe(true);
    const dialog = win(main);
    expect(dialog.getAttribute('role')).toBe('dialog');
    expect(dialog.getAttribute('aria-modal')).toBe('true');
    expect(dialog.querySelector('.ob-window-title')?.textContent).toBe('settings');
    expect(dialog.querySelector('.ob-window-in')?.textContent).toBe('saved at once');
    const columns = [...dialog.querySelectorAll('.ob-set-column')];
    expect(columns.map((column) => texts(column.querySelectorAll('.ob-set-section-title')))).toEqual([
      ['view', 'icons · Work', 'search', 'keys'],
      ['library', 'appearance'],
    ]);
    expect(texts(dialog.querySelectorAll('.ob-window-keys .ob-hint'))).toEqual(['tabnext field', '←→change', 'escclose']);
    press('Escape');
    expect(isOpen(main)).toBe(false);
  });

  it('closes with the close button and with a click on the scrim, but not with a click in the window', async () => {
    const { main } = await mount(library());
    await open(main);
    click(win(main));
    expect(isOpen(main)).toBe(true);
    click(part(main, 'settings-close'));
    expect(isOpen(main)).toBe(false);
    await open(main);
    click(part(main, 'settings-scrim'));
    expect(isOpen(main)).toBe(false);
  });

  it('opens at once when the host asks, and the key leaves the browser alone with a modifier or in a field', async () => {
    const open = await mount(library(), { openSettings: true });
    expect(isOpen(open.main)).toBe(true);
    const closed = await mount(library());
    for (const init of [{ ctrlKey: true }, { metaKey: true }, { altKey: true }, { repeat: true }]) expect(press('s', init).defaultPrevented).toBe(false);
    const field = document.createElement('input');
    document.body.append(field);
    expect(press('s', {}, field).defaultPrevented).toBe(false);
    expect(isOpen(closed.main)).toBe(false);
  });

  it('holds the page keys while it is open, and gives the focus back when it closes', async () => {
    const { main, store } = await mount(library());
    const before = document.createElement('button');
    document.body.append(before);
    before.focus();
    await open(main);
    expect(win(main).contains(document.activeElement)).toBe(true);
    press('v');
    press('2');
    press('s');
    await flush();
    expect((await held(store)).settings.layout).toBe('grid');
    expect(title(main)).toBe('2 Work 30 sites');
    press('Escape');
    expect(document.activeElement).toBe(before);
    press('v');
    await flush();
    expect((await held(store)).settings.layout).toBe('list');
  });

  it('keeps the focus inside the window when Tab leaves either end', async () => {
    const { main } = await mount(library());
    await open(main);
    const stops = [...win(main).querySelectorAll<HTMLElement>('button:not([disabled]), [tabindex="0"]:not([disabled])')].filter((node) => node.tabIndex === 0);
    const first = stops[0] as HTMLElement;
    const last = stops.at(-1) as HTMLElement;
    last.focus();
    expect(press('Tab', {}, last).defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(first);
    expect(press('Tab', { shiftKey: true }, first).defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(last);
    const middle = stops[1] as HTMLElement;
    middle.focus();
    expect(press('Tab', {}, middle).defaultPrevented).toBe(false);
  });

  it('is gone with the page', async () => {
    const { main, stop } = await mount(library());
    await open(main);
    stop();
    expect(isOpen(main)).toBe(false);
  });
});

describe('view, icons and search: library fields, set through core commands', () => {
  it('shows the view of the library, and a click or an arrow key changes it at once, as the v key does', async () => {
    const { main, store } = await mount(library());
    await open(main);
    expect(checked(main, 'layout')).toEqual(['grid']);
    click(choice(main, 'layout', 'compact'));
    await flush();
    expect((await held(store)).settings.layout).toBe('compact');
    expect(checked(main, 'layout')).toEqual(['compact']);
    expect(part(main, 'grid').dataset['layout']).toBe('compact');
    // the arrow keys change the choice and the focus follows it; the ends wrap
    choice(main, 'layout', 'compact').focus();
    expect(press('ArrowRight', {}, choice(main, 'layout', 'compact')).defaultPrevented).toBe(true);
    await flush();
    expect((await held(store)).settings.layout).toBe('grid');
    expect(document.activeElement).toBe(choice(main, 'layout', 'grid'));
    press('ArrowLeft', {}, choice(main, 'layout', 'grid'));
    await flush();
    expect((await held(store)).settings.layout).toBe('compact');
    // one snapshot per change, and undo takes the last back
    await store.undo();
    await flush();
    expect(checked(main, 'layout')).toEqual(['grid']);
  });

  it('leaves a modified arrow key alone', async () => {
    const { main, store } = await mount(library());
    await open(main);
    expect(press('ArrowRight', { altKey: true }, choice(main, 'layout', 'grid')).defaultPrevented).toBe(false);
    await flush();
    expect((await held(store)).settings.layout).toBe('grid');
  });

  it('follows a change made elsewhere, with the focus kept', async () => {
    const { main, store } = await mount(library());
    await open(main);
    choice(main, 'engine', 'google').focus();
    await store.apply('settings.set', { layout: 'list' });
    await flush();
    expect(checked(main, 'layout')).toEqual(['list']);
    expect(document.activeElement).toBe(choice(main, 'engine', 'google'));
  });

  it('sets the search engine', async () => {
    const { main, store } = await mount(library());
    await open(main);
    expect(texts(win(main).querySelectorAll('[data-field="engine"] button'))).toEqual(['duckduckgo', 'google', 'startpage']);
    expect(checked(main, 'engine')).toEqual(['ddg']);
    click(choice(main, 'engine', 'startpage'));
    await flush();
    expect((await held(store)).settings.engine).toBe('startpage');
    expect(checked(main, 'engine')).toEqual(['startpage']);
  });

  it('sets the icon mode of the group in view, by name in the heading, and of no other group', async () => {
    const { main, store } = await mount(library());
    await open(main);
    expect(checked(main, 'icons')).toEqual(['phosphor']);
    click(choice(main, 'icons', 'initial'));
    await flush();
    const groups = (await held(store)).groups;
    expect(groups.map((group) => group.iconMode)).toEqual(['phosphor', 'initial', 'phosphor']);
    expect(part(main, 'grid').querySelector('.ob-initial')).not.toBeNull();
    // the group in view changes: the window follows
    press('Escape');
    press('1');
    await open(main);
    expect(texts(win(main).querySelectorAll('.ob-set-section-title')).at(1)).toBe('icons · Start');
    expect(checked(main, 'icons')).toEqual(['phosphor']);
  });

  it('says so when there are no groups', async () => {
    const { main } = await mount({ ...library(), groups: [], settings: { ...library().settings, activeGroup: null } });
    await open(main);
    expect(win(main).querySelector('[data-field="icons"]')).toBeNull();
    expect(part(main, 'settings-icons').textContent).toContain('No groups yet.');
  });

  it('asks the browser for the favicon permission in the click that chooses favicons, and sets the mode once it is given', async () => {
    const source = favicons(true);
    const { main, store } = await mount(library(), { favicons: source });
    await open(main);
    click(choice(main, 'icons', 'favicon'));
    await flush();
    expect(source.asked).toBe(1);
    expect((await held(store)).groups[1]?.iconMode).toBe('favicon');
    expect(part(main, 'settings-icons').textContent).toContain('the board shows only icons the browser has already stored');
    // the other modes ask for nothing
    click(choice(main, 'icons', 'brand'));
    await flush();
    expect(source.asked).toBe(1);
  });

  it('leaves the mode and says why when the browser refuses, or fails', async () => {
    for (const answer of [false, new Error('no such permission')] as const) {
      const { main, store } = await mount(library(), { favicons: favicons(answer) });
      await open(main);
      click(choice(main, 'icons', 'favicon'));
      await flush();
      expect((await held(store)).groups[1]?.iconMode).toBe('phosphor');
      const notes = part(main, 'settings-icons-notes');
      expect(notes.dataset['kind']).toBe('problem');
      expect(notes.textContent).toBe(
        `favicons not shown: ${answer === false ? 'the browser did not allow it' : 'no such permission'}, Work stays on phosphor`,
      );
      press('Escape');
    }
  });

  it('sets the favicon mode without asking when the host has no favicon source', async () => {
    const { main, store } = await mount(library());
    await open(main);
    click(choice(main, 'icons', 'favicon'));
    await flush();
    expect((await held(store)).groups[1]?.iconMode).toBe('favicon');
  });

  it('shows a refusal of the store as text under its section', async () => {
    const { main, store } = await mount(library());
    await open(main);
    store.apply = () => Promise.reject(new Error('<b>nope</b>\nsecond line'));
    click(choice(main, 'engine', 'google'));
    await flush();
    const notes = part(main, 'settings-search-notes');
    expect(texts(notes.children)).toEqual(['<b>nope</b>', 'second line']);
    expect(notes.querySelector('b')).toBeNull();
    expect(notes.getAttribute('role')).toBe('alert');
  });
});

describe('the palette: a page-local preference', () => {
  it('offers omarchy and the seven bundled palettes, omarchy chosen at first, with the swatches of the palette in view', async () => {
    const { main } = await mount(library());
    await open(main);
    expect(texts(win(main).querySelectorAll('[data-field="palette"] button'))).toEqual([
      'omarchy',
      'tokyo night',
      'catppuccin latte',
      'gruvbox',
      'everforest',
      'nord',
      'rose pine',
      'kanagawa',
    ]);
    expect(checked(main, 'palette')).toEqual(['omarchy']);
    expect(document.documentElement.dataset['palette']).toBe('tokyo-night');
    expect(part(main, 'settings-swatches').children).toHaveLength(8);
    expect(part(main, 'settings-appearance').textContent).toContain('tokyo night · dark');
  });

  it('paints the page in the palette chosen, keeps it in the preferences, and lets omarchy go back', async () => {
    const heard: unknown[] = [];
    const prefs = memoryPrefs({}, (values) => heard.push(values));
    const { main } = await mount(library(), { prefs });
    await open(main);
    click(choice(main, 'palette', 'catppuccin-latte'));
    expect(document.documentElement.dataset['palette']).toBe('catppuccin-latte');
    expect(document.documentElement.dataset['mode']).toBe('light');
    expect(prefs.get('palette')).toBe('catppuccin-latte');
    expect(heard).toEqual([{ palette: 'catppuccin-latte' }]);
    expect(checked(main, 'palette')).toEqual(['catppuccin-latte']);
    expect(part(main, 'settings-appearance').textContent).toContain('catppuccin latte · light');
    // the same choice again changes nothing
    click(choice(main, 'palette', 'catppuccin-latte'));
    expect(heard).toHaveLength(1);
    click(choice(main, 'palette', 'omarchy'));
    expect(document.documentElement.dataset['palette']).toBe('tokyo-night');
    expect(prefs.get('palette')).toBe('omarchy');
  });

  it('opens in the palette the preferences hold', async () => {
    await mount(library(), { prefs: memoryPrefs({ palette: 'gruvbox' }) });
    expect(document.documentElement.dataset['palette']).toBe('gruvbox');
  });

  it('is not in the library, a snapshot or an export, and makes no snapshot', async () => {
    const { main, store } = await mount(library());
    const before = (await store.load()).history.snapshots.length;
    await open(main);
    click(choice(main, 'palette', 'nord'));
    await flush();
    const state = await store.load();
    expect(state.history.snapshots).toHaveLength(before);
    expect(JSON.stringify(state)).not.toContain('nord');
    expect(writeLibraryFile(state.library)).not.toContain('palette');
  });

  it('reads only a palette choice from what a host kept', () => {
    expect(readPrefs({ palette: 'nord', group: 'g1' })).toEqual({ palette: 'nord', group: 'g1' });
    expect(readPrefs({ palette: 'omarchy' })).toEqual({ palette: 'omarchy' });
    expect(readPrefs({ palette: 'solarized' })).toEqual({});
    expect(readPrefs({ palette: 3 })).toEqual({});
  });

  it('says there is no theme host when the page was given none, and has no switch', async () => {
    const { main, store } = await mount(library());
    await open(main);
    const place = part(main, 'settings-native-host');
    expect(place.querySelectorAll('button')).toHaveLength(0);
    expect(place.textContent).toBe('theme hostnone in this page');
    expect(place.querySelector('[role="status"]')?.getAttribute('data-state')).toBe('none');
    expect((await held(store)).settings).toEqual(library().settings);
  });
});

describe('export and import of the library', () => {
  it('exports the library as a JSON file through the library.export command, and makes no snapshot', async () => {
    const saved: [string, string][] = [];
    const { main, store } = await mount(library(), { save: (name, text) => saved.push([name, text]) });
    const before = (await store.load()).history.snapshots.length;
    await open(main);
    expect(part(main, 'settings-library').textContent).toContain(`${before} snapshot`);
    click(win(main).querySelector('[data-focus="button:export"]'));
    await flush();
    expect(saved).toHaveLength(1);
    const [name, text] = saved[0] as [string, string];
    expect(name).toMatch(/^omaboard-\d{4}-\d{2}-\d{2}\.json$/);
    expect(text).toBe(writeLibraryFile(library()));
    expect(part(main, 'settings-library-notes').textContent).toBe(`exported ${name}`);
    expect((await store.load()).history.snapshots).toHaveLength(before);
  });

  it('downloads the file itself when the host gives no way to save', async () => {
    const urls: Blob[] = [];
    const created = URL.createObjectURL;
    URL.createObjectURL = (blob: Blob | MediaSource) => {
      urls.push(blob as Blob);
      return 'blob:omaboard';
    };
    const clicks: string[] = [];
    const proto = HTMLAnchorElement.prototype;
    const click = proto.click;
    proto.click = function (this: HTMLAnchorElement) {
      clicks.push(`${this.download} ${this.href}`);
    };
    try {
      const { main } = await mount(library());
      await open(main);
      win(main).querySelector<HTMLElement>('[data-focus="button:export"]')?.click();
      await flush();
      expect(clicks).toHaveLength(1);
      expect(clicks[0]).toMatch(/^omaboard-\d{4}-\d{2}-\d{2}\.json blob:omaboard/);
      expect(await (urls[0] as Blob).text()).toBe(writeLibraryFile(library()));
    } finally {
      URL.createObjectURL = created;
      proto.click = click;
    }
  });

  it('round-trips: an export imported into another board gives the same library', async () => {
    const saved: string[] = [];
    const first = await mount(valid(), { save: (_name, text) => saved.push(text) });
    await open(first.main);
    click(win(first.main).querySelector('[data-focus="button:export"]'));
    await flush();
    const text = saved[0] as string;
    press('Escape');

    const other = { ...valid(), groups: [], todos: [] };
    const second = await mount(other);
    await open(second.main);
    await importFile(second.main, text);
    expect(await held(second.store)).toEqual(valid());
    expect(readLibraryFile(text).problems).toEqual([]);
    expect(part(second.main, 'settings-library-notes').textContent).toBe('imported 3 groups, 33 sites, 0 to-dos');
    expect(part(second.main, 'settings-library-notes').dataset['kind']).toBe('ok');
    // the page shows the imported library, and one undo takes the import back
    expect(texts(second.main.querySelectorAll('.ob-grow .ob-grow-name'))).toEqual(['Start', 'Work', 'Empty']);
    await second.store.undo();
    await flush();
    expect((await held(second.store)).groups).toEqual([]);
  });

  it('shows every problem of a file by its field and imports nothing', async () => {
    const { main, store } = await mount(valid());
    await open(main);
    interface Bad {
      groups: [{ sites: [unknown, unknown, { url: string }] }, { name: string }, { iconMode: string }];
    }
    const bad = JSON.parse(writeLibraryFile(valid())) as Bad;
    bad.groups[0].sites[2].url = 'javascript:alert(1)';
    bad.groups[1].name = '';
    bad.groups[2].iconMode = 'sparkle';
    await importFile(main, JSON.stringify(bad), 'mine.json');
    const notes = part(main, 'settings-library-notes');
    expect(notes.dataset['kind']).toBe('problem');
    const lines = texts(notes.children);
    expect(lines[0]).toBe('mine.json was not imported:');
    expect(lines).toHaveLength(4);
    expect(lines.slice(1).map((line) => line.split(':')[0])).toEqual(['groups[0].sites[2].url', 'groups[1].name', 'groups[2].iconMode']);
    expect(await held(store)).toEqual(valid());
  });

  it('says what is wrong with a file that is not JSON or not an omaboard file', async () => {
    const { main, store } = await mount(valid());
    await open(main);
    await importFile(main, 'not json at all');
    expect(texts(part(main, 'settings-library-notes').children)[1]).toMatch(/^file: is not JSON/);
    await importFile(main, JSON.stringify({ app: 'other', schema: 1 }));
    expect(texts(part(main, 'settings-library-notes').children)).toEqual(['library.json was not imported:', 'app: must be "omaboard"']);
    expect(await held(store)).toEqual(valid());
  });

  it('shows the refusal of the store when the command itself fails', async () => {
    const { main, store } = await mount(valid());
    await open(main);
    store.apply = () => Promise.reject(new Error('too big'));
    await importFile(main, writeLibraryFile(valid()), 'big.json');
    expect(texts(part(main, 'settings-library-notes').children)).toEqual(['big.json was not imported:', 'too big']);
  });

  it('reports a file the browser cannot read, and ignores a pick of nothing', async () => {
    const { main, store } = await mount(valid());
    await open(main);
    const input = win(main).querySelector<HTMLInputElement>('[data-part="settings-import-file"]') as HTMLInputElement;
    const unreadable = { name: 'gone.json', text: () => Promise.reject(new Error('gone')) };
    Object.defineProperty(input, 'files', { value: [unreadable], configurable: true });
    input.dispatchEvent(new Event('change'));
    await flush();
    expect(texts(part(main, 'settings-library-notes').children)).toEqual(['gone.json: gone']);
    Object.defineProperty(input, 'files', { value: [], configurable: true });
    input.dispatchEvent(new Event('change'));
    await flush();
    expect(await held(store)).toEqual(valid());
  });

  it('opens the file picker from the import button', async () => {
    const { main } = await mount(valid());
    await open(main);
    const input = win(main).querySelector<HTMLInputElement>('[data-part="settings-import-file"]') as HTMLInputElement;
    let picked = 0;
    input.click = () => {
      picked += 1;
    };
    click(win(main).querySelector('[data-focus="button:import"]'));
    expect(picked).toBe(1);
    expect(input.accept).toContain('json');
  });
});

describe('restore', () => {
  it('has a restore button that closes the settings and opens the restore panel', async () => {
    const { main, store } = await mount(library());
    await store.apply('site.remove', { site: 's1' }, { alone: true });
    await flush();
    await open(main);
    expect(texts(win(main).querySelectorAll('.ob-set-actions button'))).toEqual(['export', 'import', 'restore…']);
    click(win(main).querySelector('[data-focus="button:restore…"]'));
    expect(isOpen(main)).toBe(false);
    expect(main.querySelector('[data-part="restore"]')).not.toBeNull();
  });
});

describe('the split view: a page-local preference', () => {
  it('is offered under view as auto, on and off, auto chosen at first', async () => {
    const { main } = await mount(library());
    await open(main);
    expect(texts(win(main).querySelectorAll('[data-field="split"] button'))).toEqual(['auto', 'on', 'off']);
    expect(checked(main, 'split')).toEqual(['auto']);
    expect(part(main, 'settings-view').querySelector('[data-field="split"]')).not.toBeNull();
  });

  it('shows two panes at once when on is chosen, keeps the choice in the preferences, and takes them away for off', async () => {
    const heard: unknown[] = [];
    const prefs = memoryPrefs({ secondGroup: 'g1' }, (values) => heard.push(values));
    const { main } = await mount(library(), { prefs });
    await open(main);
    expect(main.querySelector('[data-part="pane-second"]')).toBeNull();
    click(choice(main, 'split', 'on'));
    expect(prefs.get('split')).toBe('on');
    expect(checked(main, 'split')).toEqual(['on']);
    expect(main.querySelector('[data-part="pane-second"]')).not.toBeNull();
    expect(heard).toEqual([{ secondGroup: 'g1', split: 'on' }]);
    // the same choice again changes nothing
    click(choice(main, 'split', 'on'));
    expect(heard).toHaveLength(1);
    click(choice(main, 'split', 'off'));
    expect(prefs.get('split')).toBe('off');
    expect(main.querySelector('[data-part="pane-second"]')).toBeNull();
  });

  it('is not in the library, a snapshot or an export, and makes no snapshot', async () => {
    const { main, store } = await mount(library());
    const before = (await store.load()).history.snapshots.length;
    await open(main);
    click(choice(main, 'split', 'on'));
    await flush();
    const state = await store.load();
    expect(state.history.snapshots).toHaveLength(before);
    expect(JSON.stringify(state)).not.toContain('"split"');
    expect(writeLibraryFile(state.library)).not.toContain('split');
  });
});
