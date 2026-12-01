// @vitest-environment happy-dom
import { emptyLibrary } from '@omaboard/core';
import type { Library } from '@omaboard/core';
import type { ApplyOptions } from '@omaboard/store';
import { describe, expect, it, vi } from 'vitest';
import type { Favicon, FaviconSource } from '../src/index';
import { library } from './library';
import { PAGE_HINTS, click, flush, hints, mount, names, part, press, title } from './mount';

// Editing sites, seen as a user does: keys and clicks on the page, then what the library holds and what undo takes
// back. Every command goes through the store; the tests read the library from it.

interface Applier { apply: (id: string, params?: unknown, options?: ApplyOptions) => Promise<unknown> }

/** The commands the page runs through the store, with their options. */
function watch(store: Applier): unknown[][] {
  const calls: unknown[][] = [];
  const apply = store.apply.bind(store);
  store.apply = (id, params, options) => {
    calls.push([id, params, options]);
    return apply(id, params, options);
  };
  return calls;
}

const windowOf = (main: HTMLElement): HTMLElement => part(main, 'window');
const noWindow = (main: HTMLElement): boolean => main.querySelector('[data-part="window"]') === null;
const field = (main: HTMLElement, label: string): HTMLInputElement => {
  const node = windowOf(main).querySelector<HTMLInputElement>(`#ob-field-${label.replace(/\s+/g, '-')}`);
  if (!node) throw new Error(`no field ${label}`);
  return node;
};
const problem = (main: HTMLElement, name: string): HTMLElement => {
  const node = windowOf(main).querySelector<HTMLElement>(`p.ob-error[data-field="${name}"]`);
  if (!node) throw new Error(`no problem slot ${name}`);
  return node;
};

/** Types into a field of the window as a user does: the value, then the `input` event. */
function type(node: HTMLInputElement, value: string): void {
  node.value = value;
  node.dispatchEvent(new Event('input', { bubbles: true }));
}

const choose = (node: HTMLInputElement, value: string): void => {
  node.value = value;
  node.dispatchEvent(new Event('change', { bubbles: true }));
};

const submit = async (from: Element): Promise<void> => {
  press('Enter', { ctrlKey: true }, from);
  await flush();
};

interface Loads { load(): Promise<{ library: Library; history: { snapshots: readonly unknown[] } }> }

const sites = async (store: Loads, group: string): Promise<string[]> =>
  ((await store.load()).library.groups.find((entry) => entry.id === group)?.sites ?? []).map((site) => site.name);

const snapshots = async (store: Loads): Promise<number> => (await store.load()).history.snapshots.length;

const cursor = (main: HTMLElement): string => part(main, 'grid').querySelector('[data-cursor] .ob-name')?.textContent ?? '';

/** A board on the Start group (Mail, News, Note). */
async function start(options: Parameters<typeof mount>[1] = {}) {
  const mounted = await mount(library(), options);
  press('1');
  return mounted;
}

describe('edit mode', () => {
  it('turns on with e, draws the pane in the edit state and shows the editing keys', async () => {
    const { main } = await start();
    expect(press('e').defaultPrevented).toBe(true);
    expect(part(main, 'page').hasAttribute('data-edit')).toBe(true);
    expect(part(main, 'pane').hasAttribute('data-edit')).toBe(true);
    expect(title(main)).toBe('1 Start 3 sites · edit mode');
    expect(part(main, 'edit-done').textContent).toBe('escdone');
    expect(hints(main)).toBe('↵ grab · ←↑↓→ move · m to group · r edit site · x delete · u undo · shift u redo · tab groups · esc done');
    expect(cursor(main)).toBe('Mail');
  });

  it('turns off with e or Escape', async () => {
    const { main } = await start();
    press('e');
    press('e');
    expect(part(main, 'page').hasAttribute('data-edit')).toBe(false);
    expect(title(main)).toBe('1 Start 3 sites');
    expect(main.querySelector('[data-part="edit-done"]')).toBeNull();
    expect(hints(main)).toBe(PAGE_HINTS);
    press('e');
    press('Escape');
    expect(part(main, 'page').hasAttribute('data-edit')).toBe(false);
    expect(part(main, 'grid').querySelector('[data-cursor]')).toBeNull();
  });

  it('leaves e to a text field and to a held modifier', async () => {
    const { main } = await start();
    const text = document.createElement('input');
    main.append(text);
    expect(press('e', {}, text).defaultPrevented).toBe(false);
    expect(press('e', { ctrlKey: true }).defaultPrevented).toBe(false);
    expect(press('e', { repeat: true }).defaultPrevented).toBe(false);
    expect(part(main, 'page').hasAttribute('data-edit')).toBe(false);
  });

  it('moves the cursor with the arrows and keeps it on the tiles', async () => {
    const { main } = await start();
    press('e');
    press('ArrowRight');
    expect(cursor(main)).toBe('News');
    press('ArrowRight');
    press('ArrowRight');
    expect(cursor(main)).toBe('Note');
    press('ArrowLeft');
    expect(cursor(main)).toBe('News');
    press('ArrowUp');
    press('ArrowUp');
    expect(cursor(main)).toBe('Mail');
  });

  it('moves a row at a time by the number of columns the grid has', async () => {
    const { main } = await mount(library());
    part(main, 'grid').style.gridTemplateColumns = '100px 100px 100px 100px';
    press('e');
    press('ArrowDown');
    expect(cursor(main)).toBe('Site 5');
    press('ArrowRight');
    press('ArrowUp');
    expect(cursor(main)).toBe('Site 2');
  });

  it('takes the cursor with a click and opens the site window, and opens no site in edit mode', async () => {
    const { main } = await start();
    press('e');
    const clicked = new MouseEvent('click', { bubbles: true, cancelable: true });
    part(main, 'grid').querySelector('[data-index="1"]')?.dispatchEvent(clicked);
    expect(clicked.defaultPrevented).toBe(true);
    expect(cursor(main)).toBe('News');
    expect(part(main, 'window-title').textContent).toBe('edit site');
    expect(field(main, 'name').value).toBe('News');
    press('Escape');
    press('e');
    const open = new MouseEvent('click', { bubbles: true, cancelable: true });
    part(main, 'grid').querySelector('[data-index="1"]')?.dispatchEvent(open);
    expect(open.defaultPrevented).toBe(false);
    expect(noWindow(main)).toBe(true);
  });

  it('shows no jump codes: f does nothing in edit mode', async () => {
    const { main } = await start();
    press('e');
    expect(press('f').defaultPrevented).toBe(true);
    expect(part(main, 'page').hasAttribute('data-codes')).toBe(false);
  });

  it('keeps the group keys, with the cursor on the first site of the group it opens', async () => {
    const { main } = await mount(library());
    press('e');
    press('1');
    expect(title(main)).toBe('1 Start 3 sites · edit mode');
    expect(cursor(main)).toBe('Mail');
    press('3');
    expect(title(main)).toBe('3 Empty 0 sites · edit mode');
    expect(cursor(main)).toBe('');
    // keys that need a site do nothing here
    expect(press('x').defaultPrevented).toBe(false);
    expect(press('r').defaultPrevented).toBe(false);
  });

  it('is left alone by a key it does not use, and by the Enter of a focused button', async () => {
    const { main } = await start();
    press('e');
    expect(press('q').defaultPrevented).toBe(false);
    const button = part(main, 'add-site');
    expect(press('Enter', {}, button).defaultPrevented).toBe(false);
    expect(hints(main)).toContain('↵ grab');
  });
});

describe('adding a site', () => {
  it('opens the new site window on n, in the group in view, with the focus on the address', async () => {
    const { main } = await start();
    expect(press('n').defaultPrevented).toBe(true);
    expect(windowOf(main).getAttribute('role')).toBe('dialog');
    expect(part(main, 'window-title').textContent).toBe('new site');
    expect(part(main, 'window-in').textContent).toBe('in1 Start');
    expect(document.activeElement).toBe(field(main, 'address'));
    expect(field(main, 'group').value).toBe('g1');
    // the jump code the site would get: the next after the three there are
    expect(field(main, 'jump code').value).toBe('f');
  });

  it('adds the site with one command, as one change that one undo takes back', async () => {
    const { main, store } = await start();
    const calls = watch(store);
    const before = await snapshots(store);
    press('n');
    type(field(main, 'address'), ' https://new.example.com/ ');
    type(field(main, 'name'), 'New one');
    type(field(main, 'description'), 'About it');
    await submit(field(main, 'name'));
    expect(calls).toEqual([
      ['site.add', { group: 'g1', name: 'New one', url: ' https://new.example.com/ ', description: 'About it', icon: null }, { alone: true }],
    ]);
    expect(noWindow(main)).toBe(true);
    expect(names(main)).toEqual(['Mail', 'News', 'Note', 'New one']);
    expect(title(main)).toBe('1 Start 4 sites');
    expect(await snapshots(store)).toBe(before + 1);
    // core trimmed the address; the site follows its group's icon mode
    const added = (await store.load()).library.groups[0]?.sites[3];
    expect(added).toMatchObject({ url: 'https://new.example.com/', description: 'About it', icon: null });
    await store.undo();
    await flush();
    expect(names(main)).toEqual(['Mail', 'News', 'Note']);
  });

  it('adds on Enter in a field and on the add button, and cancels on Escape, the button and the scrim', async () => {
    const { main, store } = await start();
    press('n');
    type(field(main, 'address'), 'https://a.example.com/');
    type(field(main, 'name'), 'A');
    press('Enter', {}, field(main, 'address'));
    await flush();
    expect(await sites(store, 'g1')).toContain('A');
    press('n');
    type(field(main, 'address'), 'https://b.example.com/');
    type(field(main, 'name'), 'B');
    click(part(main, 'submit'));
    await flush();
    expect(await sites(store, 'g1')).toContain('B');

    const before = await snapshots(store);
    press('n');
    press('Escape');
    expect(noWindow(main)).toBe(true);
    press('n');
    click(part(main, 'cancel'));
    expect(noWindow(main)).toBe(true);
    press('n');
    click(part(main, 'window-scrim'));
    expect(noWindow(main)).toBe(true);
    press('n');
    click(part(windowOf(main), 'window-title'));
    expect(noWindow(main)).toBe(false);
    expect(await snapshots(store)).toBe(before);
  });

  it('shows what core refuses next to the field it names, and keeps the window and the library', async () => {
    const { main, store } = await start();
    const before = await snapshots(store);
    press('n');
    type(field(main, 'address'), 'github.com/basecamp/omarchy');
    await submit(field(main, 'address'));
    expect(problem(main, 'url').textContent).toBe('url: must be an http or https address');
    expect(problem(main, 'url').hidden).toBe(false);
    expect(problem(main, 'name').textContent).toBe('name: must not be empty');
    expect(field(main, 'address').getAttribute('aria-invalid')).toBe('true');
    expect(field(main, 'address').getAttribute('aria-describedby')).toBe(problem(main, 'url').id);
    // each problem sits under its own field
    expect(problem(main, 'url').previousElementSibling).toBe(field(main, 'address'));
    expect(noWindow(main)).toBe(false);
    expect(await snapshots(store)).toBe(before);
    expect(await sites(store, 'g1')).toEqual(['Mail', 'News', 'Note']);

    // another scheme is refused the same way; the field that is fine now loses its problem
    type(field(main, 'address'), 'javascript:alert(1)');
    type(field(main, 'name'), 'Fixed');
    await submit(field(main, 'name'));
    expect(problem(main, 'url').textContent).toBe('url: must be an http or https address');
    expect(problem(main, 'name').hidden).toBe(true);
    expect(field(main, 'name').hasAttribute('aria-invalid')).toBe(false);

    type(field(main, 'address'), 'https://fixed.example.com/');
    await submit(field(main, 'name'));
    expect(noWindow(main)).toBe(true);
    expect(await sites(store, 'g1')).toContain('Fixed');
  });

  it('shows a problem no field owns in the window, as text', async () => {
    const { main, store } = await start();
    press('e');
    press('r');
    await store.apply('site.remove', { site: 's1' });
    type(field(main, 'name'), 'Gone');
    await submit(field(main, 'name'));
    expect(part(main, 'window-error').hidden).toBe(false);
    expect(part(main, 'window-error').textContent).toBe('site: no site s1');
  });

  it('opens from the new site tile, which is no site tile, and which an empty group has too', async () => {
    const { main } = await start();
    const add = part(main, 'add-site');
    expect(add.textContent).toBe('+ new siten');
    expect(add.classList.contains('ob-tile')).toBe(false);
    expect(names(main)).toEqual(['Mail', 'News', 'Note']);
    click(add);
    expect(noWindow(main)).toBe(false);
    press('Escape');
    press('3');
    expect(part(main, 'add-site')).toBeTruthy();
    // n adds to the empty group
    press('n');
    expect(part(main, 'window-in').textContent).toBe('in3 Empty');
  });

  it('does nothing without a group, and for a held key or a text field', async () => {
    const bare = await mount(emptyLibrary());
    // a site needs a group: n asks for a new group there instead (group-edit.test.ts)
    press('n');
    expect(part(bare.main, 'window-title').textContent).toBe('new group');
    press('Escape');
    expect(noWindow(bare.main)).toBe(true);
    const { main } = await start();
    expect(press('n', { repeat: true }).defaultPrevented).toBe(false);
    const text = document.createElement('input');
    main.append(text);
    expect(press('n', {}, text).defaultPrevented).toBe(false);
    expect(noWindow(main)).toBe(true);
  });

  it('shows names and descriptions in the window as text, never as markup', async () => {
    const { main } = await start();
    press('n');
    type(field(main, 'name'), '<img src=x onerror=alert(1)>');
    type(field(main, 'description'), '<b>bold</b>');
    expect(part(main, 'preview').querySelector('img, b')).toBeNull();
    expect(part(main, 'preview').textContent).toContain('<img src=x onerror=alert(1)>');
    expect(part(main, 'preview').textContent).toContain('<b>bold</b>');
  });

  it('keeps its keys to the window while it is open: the page behind does not hear them', async () => {
    const { main } = await start();
    press('n');
    for (const key of ['e', 'n', '2', 'f']) press(key, {}, field(main, 'name'));
    // from a button, which is no text field
    const button = windowOf(main).querySelector<HTMLElement>('.ob-mode') as HTMLElement;
    for (const key of ['e', '2', 'f']) press(key, {}, button);
    expect(part(main, 'page').hasAttribute('data-edit')).toBe(false);
    expect(title(main)).toBe('1 Start 3 sites');
    expect(part(main, 'page').hasAttribute('data-codes')).toBe(false);
  });

  it('keeps Tab inside the window and puts the focus back where it was', async () => {
    const { main } = await start();
    // an element the board does not redraw
    const opener = document.createElement('button');
    main.append(opener);
    opener.focus();
    press('n');
    const focusable = [...windowOf(main).querySelectorAll<HTMLElement>('input, textarea, select, button')].filter((node) => node.tabIndex >= 0);
    const first = focusable[0] as HTMLElement;
    const last = focusable[focusable.length - 1] as HTMLElement;
    last.focus();
    expect(press('Tab', {}, last).defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(first);
    expect(press('Tab', { shiftKey: true }, first).defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(last);
    field(main, 'name').focus();
    expect(press('Tab', {}, field(main, 'name')).defaultPrevented).toBe(false);
    press('Escape');
    expect(document.activeElement).toBe(opener);
  });

  it('adds to the group chosen in the window and shows that group', async () => {
    const { main, store } = await start();
    press('n');
    choose(field(main, 'group'), 'g2');
    expect(part(main, 'window-in').textContent).toBe('in2 Work');
    type(field(main, 'address'), 'https://work.example.com/');
    type(field(main, 'name'), 'Work thing');
    await submit(field(main, 'name'));
    expect((await sites(store, 'g2')).at(-1)).toBe('Work thing');
    expect(title(main)).toBe('2 Work 31 sites');
  });
});

describe('the icon modes', () => {
  /** A favicon source the test controls: `allow` and `find` are spies. */
  function source(allowed: boolean, found?: Favicon) {
    const allow = vi.fn(() => Promise.resolve(allowed));
    const find = vi.fn(() => Promise.resolve(found));
    return { allow, find } satisfies FaviconSource;
  }
  const mode = (main: HTMLElement, name: string): HTMLElement => {
    const node = windowOf(main).querySelector<HTMLElement>(`.ob-mode[data-mode="${name}"]`);
    if (!node) throw new Error(`no mode ${name}`);
    return node;
  };
  const checked = (main: HTMLElement): string[] =>
    [...windowOf(main).querySelectorAll<HTMLElement>('.ob-mode')].filter((node) => node.getAttribute('aria-checked') === 'true').map((node) => node.dataset['mode'] ?? '');
  const note = (main: HTMLElement): string => (part(main, 'favicon-note').hidden ? '' : (part(main, 'favicon-note').textContent ?? ''));

  /** Opens the window on a new site with a valid address. */
  async function open(favicons: FaviconSource | undefined) {
    const mounted = await start(favicons ? { favicons } : {});
    press('n');
    type(field(mounted.main, 'address'), 'https://icon.example.com/');
    type(field(mounted.main, 'name'), 'Icon');
    return mounted;
  }

  it('offers brand, favicon, phosphor and initial, with the group’s own mode chosen', async () => {
    const { main } = await open(undefined);
    expect([...windowOf(main).querySelectorAll('.ob-mode .ob-mode-name')].map((node) => node.textContent)).toEqual(['brand', 'favicon', 'phosphor', 'initial']);
    expect(windowOf(main).querySelector('[role="radiogroup"]')).toBeTruthy();
    expect(checked(main)).toEqual(['phosphor']);
    expect(note(main)).toBe('');
  });

  it('keeps a site on its group’s mode until a mode is chosen, then saves the choice for the site', async () => {
    const { main, store } = await open(undefined);
    click(mode(main, 'initial'));
    expect(checked(main)).toEqual(['initial']);
    expect(part(main, 'preview').querySelector('.ob-initial')?.textContent).toBe('i');
    await submit(field(main, 'name'));
    expect((await store.load()).library.groups[0]?.sites.at(-1)).toMatchObject({ name: 'Icon', icon: 'initial' });
  });

  it('asks for the favicon permission in the click that chooses the mode, and for no other mode', async () => {
    const favicons = source(true);
    const { main, store } = await open(favicons);
    click(mode(main, 'brand'));
    click(mode(main, 'initial'));
    click(mode(main, 'phosphor'));
    expect(favicons.allow).not.toHaveBeenCalled();
    click(mode(main, 'favicon'));
    // asked inside the click itself, before anything has waited
    expect(favicons.allow).toHaveBeenCalledTimes(1);
    expect(checked(main)).toEqual(['phosphor']);
    await flush();
    expect(checked(main)).toEqual(['favicon']);
    // it is asked once: the mode already chosen does not ask again
    click(mode(main, 'favicon'));
    expect(favicons.allow).toHaveBeenCalledTimes(1);
    await submit(field(main, 'name'));
    expect((await store.load()).library.groups[0]?.sites.at(-1)).toMatchObject({ icon: 'favicon' });
  });

  it('looks for the stored favicon of the address once the mode is chosen, and says what it found', async () => {
    const favicons = source(true, { image: 'data:image/png;base64,AAAA' });
    const { main } = await open(favicons);
    click(mode(main, 'favicon'));
    await flush();
    expect(favicons.find).toHaveBeenCalledWith('https://icon.example.com/');
    expect(note(main)).toBe('the browser has this favicon stored. nothing is downloaded.');
    expect(part(main, 'favicon-note').dataset['state']).toBe('found');
    expect(part(main, 'preview').querySelector('img')?.getAttribute('src')).toBe('data:image/png;base64,AAAA');
  });

  it('says so when the browser has no favicon stored, and shows the glyph', async () => {
    const favicons = source(true);
    const { main } = await open(favicons);
    click(mode(main, 'favicon'));
    await flush();
    expect(note(main)).toBe('the browser has no favicon stored for this address yet. the glyph shows until it has.');
    expect(part(main, 'preview').querySelector('img')).toBeNull();
    expect(part(main, 'preview').querySelector('.ob-glyph')).toBeTruthy();
  });

  it('stays on the mode it had when the permission is refused, and says so', async () => {
    const favicons = source(false);
    const { main, store } = await open(favicons);
    click(mode(main, 'favicon'));
    await flush();
    expect(checked(main)).toEqual(['phosphor']);
    expect(note(main)).toBe('the browser did not allow favicons. nothing changed.');
    expect(part(main, 'favicon-note').dataset['state']).toBe('refused');
    await submit(field(main, 'name'));
    expect((await store.load()).library.groups[0]?.sites.at(-1)).toMatchObject({ icon: null });
    // a rejected request counts as a refusal
    const broken = { allow: vi.fn(() => Promise.reject(new Error('no'))), find: vi.fn(() => Promise.resolve(undefined)) };
    const again = await open(broken);
    click(mode(again.main, 'favicon'));
    await flush();
    expect(checked(again.main)).toEqual(['phosphor']);
  });

  it('chooses the favicon mode without a source, and says the glyph shows', async () => {
    const { main } = await open(undefined);
    click(mode(main, 'favicon'));
    expect(checked(main)).toEqual(['favicon']);
    expect(note(main)).toBe('this browser page cannot read favicons. the glyph shows instead.');
  });
});

describe('editing a site', () => {
  it('opens the edit window on r with the fields of the site under the cursor', async () => {
    const { main } = await start();
    press('e');
    press('ArrowRight');
    expect(press('r').defaultPrevented).toBe(true);
    expect(part(main, 'window-title').textContent).toBe('edit site');
    expect(part(main, 'submit').textContent).toBe('ctrl ↵save');
    expect(field(main, 'address').value).toBe('https://news.example.org/');
    expect(field(main, 'name').value).toBe('News');
    expect(field(main, 'description').value).toBe('News description');
    expect(field(main, 'group').value).toBe('g1');
    expect(field(main, 'jump code').value).toBe('s');
    expect(part(main, 'window-in').textContent).toBe('in1 Start');
  });

  it('changes what changed with one command, as one change that one undo takes back', async () => {
    const { main, store } = await start();
    const calls = watch(store);
    const before = await snapshots(store);
    press('e');
    press('r');
    type(field(main, 'name'), 'Post');
    await submit(field(main, 'name'));
    expect(calls).toEqual([['site.update', { site: 's1', name: 'Post' }, { alone: true }]]);
    expect(names(main)).toEqual(['Post', 'News', 'Note']);
    expect(noWindow(main)).toBe(true);
    expect(cursor(main)).toBe('Post');
    expect(await snapshots(store)).toBe(before + 1);
    await store.undo();
    await flush();
    expect(names(main)).toEqual(['Mail', 'News', 'Note']);
  });

  it('runs no command when nothing changed', async () => {
    const { main, store } = await start();
    const calls = watch(store);
    press('e');
    press('r');
    await submit(field(main, 'name'));
    expect(calls).toEqual([]);
    expect(noWindow(main)).toBe(true);
  });

  it('moves the site to another group with a second command that joins the first one’s snapshot', async () => {
    const { main, store } = await start();
    const calls = watch(store);
    const before = await snapshots(store);
    press('e');
    press('r');
    type(field(main, 'name'), 'Post');
    choose(field(main, 'group'), 'g3');
    await submit(field(main, 'name'));
    // `alone` goes to the first command only
    expect(calls).toEqual([
      ['site.update', { site: 's1', name: 'Post' }, { alone: true }],
      ['site.move', { site: 's1', group: 'g3', to: 0 }, undefined],
    ]);
    expect(await sites(store, 'g3')).toEqual(['Post']);
    expect(await sites(store, 'g1')).toEqual(['News', 'Note']);
    expect(await snapshots(store)).toBe(before + 1);
    // one undo takes both back
    await store.undo();
    await flush();
    expect(await sites(store, 'g3')).toEqual([]);
    expect(await sites(store, 'g1')).toEqual(['Mail', 'News', 'Note']);
    expect(names(main)).toEqual(['Mail', 'News', 'Note']);
  });

  it('moves a site on its own as one command that is alone', async () => {
    const { main, store } = await start();
    const calls = watch(store);
    press('e');
    press('r');
    choose(field(main, 'group'), 'g2');
    expect(field(main, 'jump code').value).toBe('sg');
    await submit(field(main, 'name'));
    expect(calls).toEqual([['site.move', { site: 's1', group: 'g2', to: 30 }, { alone: true }]]);
    expect(names(main)).toEqual(['News', 'Note']);
  });

  it('shows the problems of a bad address and keeps the site as it was', async () => {
    const { main, store } = await start();
    const before = await snapshots(store);
    press('e');
    press('r');
    type(field(main, 'address'), 'ftp://files.example.com/');
    await submit(field(main, 'name'));
    expect(problem(main, 'url').textContent).toBe('url: must be an http or https address');
    expect(noWindow(main)).toBe(false);
    expect(await snapshots(store)).toBe(before);
    expect((await store.load()).library.groups[0]?.sites[0]?.url).toBe('https://mail.example.com/');
  });

  it('changes the icon mode of the site and leaves its glyph alone', async () => {
    const { main, store } = await start();
    press('e');
    press('r');
    click(windowOf(main).querySelector('.ob-mode[data-mode="initial"]'));
    await submit(field(main, 'name'));
    expect((await store.load()).library.groups[0]?.sites[0]).toMatchObject({ icon: 'initial', glyph: 'envelope-simple' });
  });
});

describe('moving a site', () => {
  it('takes the tile in hand with Enter, moves it with the arrows and drops it with Enter, as one command', async () => {
    const { main, store } = await start();
    const calls = watch(store);
    const before = await snapshots(store);
    press('e');
    press('Enter');
    expect(hints(main)).toBe('←↑↓→ move · ↵ drop · esc cancel');
    expect(part(main, 'grid').querySelector('[data-grab] .ob-tile-note')?.textContent).toBe('←↑↓→ move   ↵ drop   esc cancel');
    press('ArrowRight');
    // moving is only seen in the page until the drop
    expect(names(main)).toEqual(['News', 'Mail', 'Note']);
    expect(calls).toEqual([]);
    expect(await sites(store, 'g1')).toEqual(['Mail', 'News', 'Note']);
    press('Enter');
    await flush();
    expect(calls).toEqual([['site.move', { site: 's1', to: 1 }, { alone: true }]]);
    expect(await sites(store, 'g1')).toEqual(['News', 'Mail', 'Note']);
    expect(names(main)).toEqual(['News', 'Mail', 'Note']);
    expect(cursor(main)).toBe('Mail');
    expect(hints(main)).toContain('↵ grab');
    expect(await snapshots(store)).toBe(before + 1);
    await store.undo();
    await flush();
    expect(names(main)).toEqual(['Mail', 'News', 'Note']);
  });

  it('keeps the list view\u2019s header and the new site tile where they are while a tile is in hand', async () => {
    const lib = library();
    const { main } = await mount({ ...lib, settings: { ...lib.settings, layout: 'list' } });
    press('1');
    press('e');
    press('Enter');
    press('ArrowRight');
    const children = [...part(main, 'grid').children].map((node) => node.getAttribute('data-part') ?? node.querySelector('.ob-name')?.textContent);
    expect(children).toEqual(['list-header', 'News', 'Mail', 'Note', 'add-site']);
    expect(part(main, 'views').firstElementChild?.getAttribute('data-part')).toBe('edit-done');
  });

  it('stops at the ends of the group, and drops where it started without a command', async () => {
    const { main, store } = await start();
    const calls = watch(store);
    press('e');
    press('Enter');
    press('ArrowLeft');
    expect(names(main)).toEqual(['Mail', 'News', 'Note']);
    press('ArrowRight');
    press('ArrowRight');
    press('ArrowRight');
    expect(names(main)).toEqual(['News', 'Note', 'Mail']);
    press('ArrowLeft');
    press('ArrowLeft');
    press('Enter');
    await flush();
    expect(calls).toEqual([]);
  });

  it('cancels with Escape: the tile goes back and nothing is run, and edit mode stays on', async () => {
    const { main, store } = await start();
    const calls = watch(store);
    press('e');
    press('Enter');
    press('ArrowRight');
    press('Escape');
    expect(names(main)).toEqual(['Mail', 'News', 'Note']);
    expect(part(main, 'page').hasAttribute('data-edit')).toBe(true);
    expect(part(main, 'grid').querySelector('[data-grab]')).toBeNull();
    await flush();
    expect(calls).toEqual([]);
    press('Escape');
    expect(part(main, 'page').hasAttribute('data-edit')).toBe(false);
  });

  it('sends a site to the end of another group with m and its number', async () => {
    const { main, store } = await start();
    const calls = watch(store);
    press('e');
    press('m');
    expect(hints(main)).toBe('1-3 to group · esc cancel');
    press('3');
    await flush();
    expect(calls).toEqual([['site.move', { site: 's1', group: 'g3', to: 0 }, { alone: true }]]);
    expect(await sites(store, 'g3')).toEqual(['Mail']);
    expect(names(main)).toEqual(['News', 'Note']);
    expect(cursor(main)).toBe('News');
    await store.undo();
    await flush();
    expect(names(main)).toEqual(['Mail', 'News', 'Note']);
  });

  it('runs nothing for the group it is in, for Escape, or when there is no other group', async () => {
    const { main, store } = await start();
    const calls = watch(store);
    press('e');
    press('m');
    press('1');
    press('m');
    press('Escape');
    expect(hints(main)).toContain('↵ grab');
    press('m');
    expect(press('q').defaultPrevented).toBe(false);
    await flush();
    expect(calls).toEqual([]);
    const { groups } = library();
    const one = await mount({ ...library(), groups: [groups[0] as Library['groups'][0]], settings: { ...library().settings, activeGroup: 'g1' } });
    press('e');
    press('m');
    expect(hints(one.main)).toContain('m to group');
    expect(hints(one.main)).not.toContain('1 to group');
  });
});

describe('deleting a site', () => {
  it('asks inline in red, and deletes on a second x, as one change that one undo takes back', async () => {
    const { main, store } = await start();
    const calls = watch(store);
    const before = await snapshots(store);
    press('e');
    press('x');
    const tile = part(main, 'grid').querySelector('[data-confirm]');
    expect(tile?.querySelector('.ob-name')?.textContent).toBe('Mail');
    expect(tile?.querySelector('.ob-tile-note')?.textContent).toBe('x again deletes');
    expect(hints(main)).toBe('x again deletes · esc cancel');
    expect(calls).toEqual([]);
    press('x');
    await flush();
    expect(calls).toEqual([['site.remove', { site: 's1' }, { alone: true }]]);
    expect(names(main)).toEqual(['News', 'Note']);
    expect(cursor(main)).toBe('News');
    expect(part(main, 'grid').querySelector('[data-confirm]')).toBeNull();
    expect(await snapshots(store)).toBe(before + 1);
    await store.undo();
    await flush();
    expect(names(main)).toEqual(['Mail', 'News', 'Note']);
  });

  it('asks no more when Escape or another key comes first, and deletes nothing', async () => {
    const { main, store } = await start();
    const calls = watch(store);
    press('e');
    press('x');
    press('Escape');
    expect(part(main, 'grid').querySelector('[data-confirm]')).toBeNull();
    expect(part(main, 'page').hasAttribute('data-edit')).toBe(true);
    press('x');
    press('ArrowRight');
    expect(part(main, 'grid').querySelector('[data-confirm]')).toBeNull();
    expect(cursor(main)).toBe('News');
    // the x that follows asks again instead of deleting
    press('x');
    expect(part(main, 'grid').querySelector('[data-confirm] .ob-name')?.textContent).toBe('News');
    await flush();
    expect(calls).toEqual([]);
    expect(await sites(store, 'g1')).toEqual(['Mail', 'News', 'Note']);
  });

  it('puts the cursor on the site before the last one when the last is deleted', async () => {
    const { main } = await start();
    press('e');
    press('ArrowRight');
    press('ArrowRight');
    press('x');
    press('x');
    await flush();
    expect(names(main)).toEqual(['Mail', 'News']);
    expect(cursor(main)).toBe('News');
  });

  it('leaves x alone outside edit mode', async () => {
    const { main, store } = await start();
    const calls = watch(store);
    expect(press('x').defaultPrevented).toBe(false);
    expect(press('r').defaultPrevented).toBe(false);
    expect(calls).toEqual([]);
    expect(part(main, 'grid').querySelector('[data-confirm]')).toBeNull();
  });

  it('shows what core refuses, as text under the pane', async () => {
    const { main, store } = await start();
    press('e');
    await store.apply('site.remove', { site: 's1' });
    // the cursor stays where it was: the next site
    store.apply = () => Promise.reject(new Error('site: no site s2'));
    press('x');
    press('x');
    await flush();
    expect(part(main, 'edit-problem').hidden).toBe(false);
    expect(part(main, 'edit-problem').textContent).toBe('site: no site s2');
    press('ArrowRight');
    press('x');
    expect(part(main, 'edit-problem').hidden).toBe(true);
  });
});

describe('stopping the board', () => {
  it('closes the window and stops hearing the editing keys', async () => {
    const { main, stop } = await start();
    press('n');
    expect(noWindow(main)).toBe(false);
    stop();
    expect(document.querySelector('[data-part="window"]')).toBeNull();
    expect(press('e').defaultPrevented).toBe(false);
  });
});
