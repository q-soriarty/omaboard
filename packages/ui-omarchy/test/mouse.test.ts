// @vitest-environment happy-dom
import { emptyLibrary } from '@omaboard/core';
import type { Library } from '@omaboard/core';
import type { ApplyOptions } from '@omaboard/store';
import { describe, expect, it } from 'vitest';
import { memoryPrefs } from '../src/index';
import type { PagePrefs, PrefValues } from '../src/index';
import { library } from './library';
import { PAGE_HINTS, click, fakeScheme, flush, hint, hints, mount, names, part, press, title } from './mount';

// Keyboard first, never keyboard only: every action the keys do has a mouse path. These tests walk the paths: the
// hints of the status line as buttons, edit mode, sites and groups with clicks and drags, the second pane, the to-dos.
// Every change is still one command through the store, and one undo takes it back.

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

/** A drag event: the page keeps what is in hand itself, so the browser's data transfer is not needed. */
const dragEvent = (type: string): Event => new Event(type, { bubbles: true, cancelable: true });

/** Drags `from` over `to` and drops it there, as the mouse does it. Returns whether the drop was allowed. */
function drag(from: Element, to: Element): boolean {
  from.dispatchEvent(dragEvent('dragstart'));
  const over = dragEvent('dragover');
  to.dispatchEvent(over);
  const drop = dragEvent('drop');
  to.dispatchEvent(drop);
  from.dispatchEvent(dragEvent('dragend'));
  return over.defaultPrevented && drop.defaultPrevented;
}

const tile = (main: HTMLElement, index: number): HTMLElement => {
  const found = part(main, 'grid').querySelector<HTMLElement>(`.ob-tile[data-index="${index}"]`);
  if (!found) throw new Error(`no tile ${index}`);
  return found;
};
const control = (node: Element, act: string): HTMLElement => {
  const found = node.querySelector<HTMLElement>(`[data-act="${act}"]`);
  if (!found) throw new Error(`no control ${act}`);
  return found;
};
const groupRows = (main: HTMLElement): HTMLElement[] => [...part(main, 'group-list').querySelectorAll<HTMLElement>('.ob-grow')];
const groupNames = async (store: { load(): Promise<{ library: Library }> }): Promise<string[]> =>
  (await store.load()).library.groups.map((group) => group.name);
const siteNames = async (store: { load(): Promise<{ library: Library }> }, group: string): Promise<string[]> =>
  ((await store.load()).library.groups.find((entry) => entry.id === group)?.sites ?? []).map((site) => site.name);
const windowOf = (main: HTMLElement): HTMLElement => part(main, 'window');
const noWindow = (main: HTMLElement): boolean => main.querySelector('[data-part="window"]') === null;
const cursor = (main: HTMLElement): string => part(main, 'grid').querySelector('[data-cursor] .ob-name')?.textContent ?? '';

/** A board on the Start group (Mail, News, Note), edit mode on. */
async function editing(lib: Library = library(), options: Parameters<typeof mount>[1] = {}) {
  const mounted = await mount(lib, options);
  press('1');
  click(hint(mounted.main, 'e'));
  return mounted;
}

describe('the hints of the status line', () => {
  it('are buttons where they name an action, and plain text where a click on a group, a site or a pane does it', async () => {
    const { main } = await mount(library());
    const kinds = [...part(main, 'keys').querySelectorAll<HTMLElement>('.ob-hint')].map((node) => [node.querySelector('.ob-key')?.textContent, node.tagName]);
    expect(kinds).toEqual([
      ['/', 'BUTTON'],
      ['1-3', 'SPAN'],
      ['f', 'SPAN'],
      ['e', 'BUTTON'],
      ['n', 'BUTTON'],
      ['t', 'BUTTON'],
      ['v', 'BUTTON'],
      ['p', 'BUTTON'],
      ['u', 'BUTTON'],
      ['shift u', 'BUTTON'],
      ['shift r', 'BUTTON'],
      ['s', 'BUTTON'],
    ]);
    expect(hints(main)).toBe(PAGE_HINTS);
  });

  it('keep the tab order of the page: the keys are the keyboard’s way, the buttons are not stops', async () => {
    const { main } = await mount(library());
    for (const button of part(main, 'keys').querySelectorAll<HTMLElement>('button')) expect(button.tabIndex).toBe(-1);
  });

  it('search opens the results with a click, as / does', async () => {
    const { main } = await mount(library());
    expect(part(main, 'launcher').hidden).toBe(true);
    click(hint(main, '/'));
    expect(part(main, 'launcher').hidden).toBe(false);
  });

  it('settings opens the settings window with a click, and the window’s own esc hint closes it', async () => {
    const { main } = await mount(library());
    click(hint(main, 's'));
    expect(part(main, 'settings')).toBeDefined();
    const close = [...part(main, 'settings').querySelectorAll<HTMLElement>('.ob-window-keys .ob-hint')].find((node) => node.textContent === 'escclose');
    expect(close?.tagName).toBe('BUTTON');
    click(close);
    expect(main.querySelector('[data-part="settings"]')).toBeNull();
  });

  it('to-do puts the focus in the to-do pane, as t does', async () => {
    const { main } = await mount(library());
    click(hint(main, 't'));
    expect(part(main, 'todo').contains(document.activeElement)).toBe(true);
  });

  it('new site opens the new site window, as n does', async () => {
    const { main } = await mount(library());
    press('1');
    click(hint(main, 'n'));
    expect(part(main, 'window-title').textContent).toBe('new site');
  });

  it('view, undo and redo run the commands the keys run, one snapshot each', async () => {
    const { main, store } = await mount(library());
    const calls = watch(store);
    expect(part(main, 'grid').dataset['layout']).toBe('grid');
    click(hint(main, 'v'));
    await flush();
    expect(part(main, 'grid').dataset['layout']).toBe('list');
    expect(calls).toEqual([['settings.set', { layout: 'list' }, undefined]]);
    click(hint(main, 'u'));
    await flush();
    expect(part(main, 'grid').dataset['layout']).toBe('grid');
    click(hint(main, 'shift u'));
    await flush();
    expect(part(main, 'grid').dataset['layout']).toBe('list');
  });

  it('restore opens the restore panel, as shift r does, and its footer keys are buttons too', async () => {
    const { main } = await mount(library());
    click(hint(main, 'v'));
    await flush();
    click(hint(main, 'shift r'));
    const panel = part(main, 'restore');
    const footer = [...panel.querySelectorAll<HTMLElement>('.ob-window-keys .ob-hint')].map((node) => [node.textContent, node.tagName]);
    expect(footer).toEqual([['↑↓choose', 'SPAN'], ['↵restore', 'BUTTON'], ['escclose', 'BUTTON']]);
    click([...panel.querySelectorAll<HTMLElement>('.ob-window-keys .ob-hint')][2]);
    expect(main.querySelector('[data-part="restore"]')).toBeNull();
  });

  it('are the same on a page without groups: search, to-do, undo, redo, restore, settings', async () => {
    const { main } = await mount(emptyLibrary());
    expect([...part(main, 'keys').querySelectorAll('button .ob-key')].map((node) => node.textContent)).toEqual(['/', 't', 'u', 'shift u', 'shift r', 's']);
  });

  it('end the jump codes with esc cancel', async () => {
    const { main } = await mount(library());
    press('1');
    press('f');
    expect(part(main, 'page').hasAttribute('data-codes')).toBe(true);
    click(hint(main, 'esc'));
    expect(part(main, 'page').hasAttribute('data-codes')).toBe(false);
  });
});

describe('edit mode by mouse', () => {
  it('turns on with the e hint, and off with the esc done marker in the pane’s border', async () => {
    const { main } = await mount(library());
    press('1');
    click(hint(main, 'e'));
    expect(part(main, 'page').hasAttribute('data-edit')).toBe(true);
    expect(part(main, 'edit-done').tagName).toBe('BUTTON');
    click(part(main, 'edit-done'));
    expect(part(main, 'page').hasAttribute('data-edit')).toBe(false);
  });

  it('turns off with the esc done hint too, and the hints of edit mode are buttons where they act', async () => {
    const { main } = await editing();
    const kinds = [...part(main, 'keys').querySelectorAll<HTMLElement>('.ob-hint')].map((node) => [node.querySelector('.ob-key')?.textContent, node.tagName]);
    expect(kinds).toEqual([
      ['↵', 'SPAN'],
      ['←↑↓→', 'SPAN'],
      ['m', 'SPAN'],
      ['r', 'BUTTON'],
      ['x', 'BUTTON'],
      ['u', 'BUTTON'],
      ['shift u', 'BUTTON'],
      ['tab', 'BUTTON'],
      ['esc', 'BUTTON'],
    ]);
    click(hint(main, 'esc'));
    expect(part(main, 'page').hasAttribute('data-edit')).toBe(false);
  });

  it('keeps the tiles as links outside edit mode, and makes them draggable inside it', async () => {
    const { main } = await mount(library());
    press('1');
    expect(tile(main, 0).draggable).not.toBe(true);
    expect(main.querySelector('.ob-tile-x')).toBeNull();
    click(hint(main, 'e'));
    expect(tile(main, 0).draggable).toBe(true);
    expect(main.querySelectorAll('.ob-tile-x').length).toBe(3);
  });
});

describe('sites by mouse', () => {
  it('opens the site window on a click on a tile, with the cursor on it, and a click on cancel closes it', async () => {
    const { main } = await editing();
    click(tile(main, 1));
    expect(cursor(main)).toBe('News');
    expect(part(main, 'window-title').textContent).toBe('edit site');
    click(part(main, 'cancel'));
    expect(noWindow(main)).toBe(true);
  });

  it('opens the same window with the r hint', async () => {
    const { main } = await editing();
    click(hint(main, 'r'));
    expect(part(main, 'window-title').textContent).toBe('edit site');
    expect(windowOf(main).querySelector<HTMLInputElement>('#ob-field-name')?.value).toBe('Mail');
  });

  it('asks in red before it deletes: the × asks, cancel keeps the site, delete removes it with one command', async () => {
    const { main, store } = await editing();
    const calls = watch(store);
    click(control(tile(main, 1), 'delete'));
    const asking = part(main, 'grid').querySelector<HTMLElement>('[data-confirm]');
    expect(asking?.querySelector('.ob-name')?.textContent).toBe('News');
    expect(asking?.querySelector('.ob-tile-note')?.textContent).toBe('x again deletes');
    expect(calls).toEqual([]);
    click(control(asking as HTMLElement, 'cancel'));
    expect(main.querySelector('[data-confirm]')).toBeNull();
    expect(names(main)).toEqual(['Mail', 'News', 'Note']);
    click(control(tile(main, 1), 'delete'));
    click(control(part(main, 'grid').querySelector('[data-confirm]') as HTMLElement, 'confirm'));
    await flush();
    expect(calls).toEqual([['site.remove', { site: 's2' }, { alone: true }]]);
    expect(names(main)).toEqual(['Mail', 'Note']);
  });

  it('answers the hint for the x as well: x delete asks, x again deletes', async () => {
    const { main, store } = await editing();
    click(hint(main, 'x'));
    expect(main.querySelector('[data-confirm] .ob-name')?.textContent).toBe('Mail');
    expect(part(main, 'keys').textContent).toContain('again deletes');
    click(hint(main, 'x'));
    await flush();
    expect(await siteNames(store, 'g1')).toEqual(['News', 'Note']);
  });

  it('takes a deletion back with the u hint, in edit mode, and brings it back with shift u', async () => {
    const { main, store } = await editing();
    click(control(tile(main, 0), 'delete'));
    click(control(part(main, 'grid').querySelector('[data-confirm]') as HTMLElement, 'confirm'));
    await flush();
    expect(await siteNames(store, 'g1')).toEqual(['News', 'Note']);
    click(hint(main, 'u'));
    await flush();
    expect(await siteNames(store, 'g1')).toEqual(['Mail', 'News', 'Note']);
    expect(part(main, 'page').hasAttribute('data-edit')).toBe(true);
    click(hint(main, 'shift u'));
    await flush();
    expect(await siteNames(store, 'g1')).toEqual(['News', 'Note']);
  });

  it('moves a site by dragging it onto another: one site.move, one snapshot, one undo', async () => {
    const { main, store } = await editing();
    const calls = watch(store);
    const before = (await store.load()).history.snapshots.length;
    expect(drag(tile(main, 0), tile(main, 2))).toBe(true);
    await flush();
    expect(calls).toEqual([['site.move', { site: 's1', to: 2 }, { alone: true }]]);
    expect(names(main)).toEqual(['News', 'Note', 'Mail']);
    expect((await store.load()).history.snapshots.length).toBe(before + 1);
    expect(cursor(main)).toBe('Mail');
    click(hint(main, 'u'));
    await flush();
    expect(names(main)).toEqual(['Mail', 'News', 'Note']);
  });

  it('moves a site up the same way, and to the end when it falls on the new site tile', async () => {
    const { main, store } = await editing();
    expect(drag(tile(main, 2), tile(main, 0))).toBe(true);
    await flush();
    expect(await siteNames(store, 'g1')).toEqual(['Note', 'Mail', 'News']);
    expect(drag(tile(main, 0), part(main, 'add-site'))).toBe(true);
    await flush();
    expect(await siteNames(store, 'g1')).toEqual(['Mail', 'News', 'Note']);
  });

  it('runs no command for a drop on the site itself, or on nothing, and marks the place a drag is over', async () => {
    const { main, store } = await editing();
    const calls = watch(store);
    drag(tile(main, 1), tile(main, 1));
    tile(main, 0).dispatchEvent(dragEvent('dragstart'));
    tile(main, 2).dispatchEvent(dragEvent('dragover'));
    expect(tile(main, 2).hasAttribute('data-drop')).toBe(true);
    expect(tile(main, 0).hasAttribute('data-dragging')).toBe(true);
    part(main, 'grid').dispatchEvent(dragEvent('drop'));
    tile(main, 0).dispatchEvent(dragEvent('dragend'));
    await flush();
    expect(main.querySelector('[data-drop], [data-dragging]')).toBeNull();
    expect(calls).toEqual([]);
    expect(await siteNames(store, 'g1')).toEqual(['Mail', 'News', 'Note']);
  });

  it('sends a site to another group when it is dropped on that group in the groups pane: one command, as m and a number key', async () => {
    const { main, store } = await editing();
    const calls = watch(store);
    expect(drag(tile(main, 1), groupRows(main)[2] as HTMLElement)).toBe(true);
    await flush();
    expect(calls).toEqual([['site.move', { site: 's2', group: 'g3', to: 0 }, { alone: true }]]);
    expect(await siteNames(store, 'g1')).toEqual(['Mail', 'Note']);
    expect(await siteNames(store, 'g3')).toEqual(['News']);
    click(hint(main, 'u'));
    await flush();
    expect(await siteNames(store, 'g1')).toEqual(['Mail', 'News', 'Note']);
  });

  it('drops a site on the group it is in as nothing at all', async () => {
    const { main, store } = await editing();
    const calls = watch(store);
    drag(tile(main, 1), groupRows(main)[0] as HTMLElement);
    await flush();
    expect(calls).toEqual([]);
  });

  it('does not drag a tile outside edit mode, or while a window is open', async () => {
    const { main } = await mount(library());
    press('1');
    const outside = dragEvent('dragstart');
    tile(main, 0).dispatchEvent(outside);
    expect(outside.defaultPrevented).toBe(false);
    expect(tile(main, 0).hasAttribute('data-dragging')).toBe(false);
    click(hint(main, 'e'));
    click(tile(main, 0));
    const during = dragEvent('dragstart');
    tile(main, 1).dispatchEvent(during);
    expect(during.defaultPrevented).toBe(true);
    expect(tile(main, 1).hasAttribute('data-dragging')).toBe(false);
  });

  it('goes back to the sites’ keys on a click on a tile while the groups have the keys', async () => {
    const { main } = await editing();
    press('Tab');
    expect(part(main, 'page').hasAttribute('data-groups-focus')).toBe(true);
    click(tile(main, 2));
    expect(part(main, 'page').hasAttribute('data-groups-focus')).toBe(false);
    expect(cursor(main)).toBe('Note');
  });
});

describe('groups by mouse', () => {
  it('shows a group on a click on its row, in or out of edit mode', async () => {
    const { main } = await mount(library());
    click(groupRows(main)[0]);
    expect(title(main)).toBe('1 Start 3 sites');
    click(hint(main, 'e'));
    click(groupRows(main)[1]);
    expect(title(main)).toBe('2 Work 30 sites · edit mode');
  });

  it('offers rename and × on the rows in edit mode only', async () => {
    const { main } = await mount(library());
    expect(main.querySelector('.ob-grow-tool')).toBeNull();
    click(hint(main, 'e'));
    expect(groupRows(main).map((row) => [...row.querySelectorAll('.ob-grow-tool')].map((node) => node.textContent))).toEqual([
      ['rename', '×'],
      ['rename', '×'],
      ['rename', '×'],
    ]);
  });

  it('renames with the rename control: the window opens on that group, and the command is group.rename', async () => {
    const { main, store } = await editing();
    const calls = watch(store);
    click(control(groupRows(main)[1] as HTMLElement, 'rename'));
    expect(part(main, 'window-title').textContent).toBe('rename group');
    const name = windowOf(main).querySelector<HTMLInputElement>('#ob-field-name') as HTMLInputElement;
    expect(name.value).toBe('Work');
    name.value = 'Job';
    name.dispatchEvent(new Event('input', { bubbles: true }));
    click(part(main, 'submit'));
    await flush();
    expect(calls).toEqual([['group.rename', { group: 'g2', name: 'Job' }, { alone: true }]]);
    expect(await groupNames(store)).toEqual(['Start', 'Job', 'Empty']);
  });

  it('asks before it deletes a group: the × asks, delete removes group and sites with one command, cancel keeps them', async () => {
    const { main, store } = await editing();
    const calls = watch(store);
    click(control(groupRows(main)[2] as HTMLElement, 'delete'));
    const asking = groupRows(main)[2] as HTMLElement;
    expect(asking.hasAttribute('data-confirm')).toBe(true);
    expect(asking.querySelector('.ob-grow-note')?.textContent).toBe('x again deletes');
    expect([...asking.querySelectorAll('.ob-grow-ask button')].map((node) => node.textContent)).toEqual(['delete', 'cancel']);
    click(control(asking, 'cancel'));
    expect(main.querySelector('.ob-grow[data-confirm]')).toBeNull();
    click(control(groupRows(main)[2] as HTMLElement, 'delete'));
    click(control(groupRows(main)[2] as HTMLElement, 'confirm'));
    await flush();
    expect(calls).toEqual([['group.remove', { group: 'g3' }, { alone: true }]]);
    expect(await groupNames(store)).toEqual(['Start', 'Work']);
    click(hint(main, 'u'));
    await flush();
    expect(await groupNames(store)).toEqual(['Start', 'Work', 'Empty']);
  });

  it('moves the sites of a group first with move the sites…, then a click on the group they go to', async () => {
    const { main, store } = await editing();
    const calls = watch(store);
    click(control(groupRows(main)[0] as HTMLElement, 'delete'));
    const asking = groupRows(main)[0] as HTMLElement;
    expect(asking.querySelector('.ob-grow-note')?.textContent).toBe('x again deletes 3 sites · m moves them');
    click(control(asking, 'relocate'));
    expect(groupRows(main)[0]?.querySelector('.ob-grow-note')?.textContent).toBe('1-3 moves the sites there');
    click(groupRows(main)[2]);
    await flush();
    expect(calls.map(([id]) => id)).toEqual(['site.move', 'site.move', 'site.move', 'group.remove']);
    expect(await groupNames(store)).toEqual(['Work', 'Empty']);
    expect(await siteNames(store, 'g3')).toEqual(['Mail', 'News', 'Note']);
    click(hint(main, 'u'));
    await flush();
    expect(await groupNames(store)).toEqual(['Start', 'Work', 'Empty']);
    expect(await siteNames(store, 'g1')).toEqual(['Mail', 'News', 'Note']);
  });

  it('reorders by dragging a group onto another: one group.move, one undo', async () => {
    const { main, store } = await editing();
    const calls = watch(store);
    expect(drag(groupRows(main)[0] as HTMLElement, groupRows(main)[2] as HTMLElement)).toBe(true);
    await flush();
    expect(calls).toEqual([['group.move', { group: 'g1', to: 2 }, { alone: true }]]);
    expect(await groupNames(store)).toEqual(['Work', 'Empty', 'Start']);
    click(hint(main, 'u'));
    await flush();
    expect(await groupNames(store)).toEqual(['Start', 'Work', 'Empty']);
  });

  it('takes no group drag outside edit mode for a reorder', async () => {
    const { main, store } = await mount(library());
    const calls = watch(store);
    drag(groupRows(main)[0] as HTMLElement, groupRows(main)[2] as HTMLElement);
    await flush();
    expect(calls).toEqual([]);
  });

  it('adds a group with the + new group row, or with the button of the empty page when there are none', async () => {
    const { main } = await mount(library());
    click(part(main, 'add-group'));
    expect(part(main, 'window-title').textContent).toBe('new group');
    click(part(main, 'cancel'));
    const empty = await mount(emptyLibrary());
    click(part(empty.main, 'empty').querySelector('[data-act="add-group"]'));
    expect(part(empty.main, 'window-title').textContent).toBe('new group');
  });

  it('hands the keys of the groups back and forth with the tab hint', async () => {
    const { main } = await editing();
    click(hint(main, 'tab'));
    expect(part(main, 'page').hasAttribute('data-groups-focus')).toBe(true);
    expect([...part(main, 'keys').querySelectorAll('button .ob-key')].map((node) => node.textContent)).toEqual(['r', 'x', 'n', 'u', 'shift u', 'tab', 'esc']);
    click(hint(main, 'tab'));
    expect(part(main, 'page').hasAttribute('data-groups-focus')).toBe(false);
  });

  it('answers the groups’ hints with the groups’ keys: r renames, x asks, x again deletes, esc leaves', async () => {
    const { main, store } = await editing();
    click(hint(main, 'tab'));
    click(hint(main, 'r'));
    expect(part(main, 'window-title').textContent).toBe('rename group');
    click(part(main, 'cancel'));
    click(hint(main, 'x'));
    expect(groupRows(main)[0]?.hasAttribute('data-confirm')).toBe(true);
    click(hint(main, 'esc'));
    expect(main.querySelector('.ob-grow[data-confirm]')).toBeNull();
    click(hint(main, 'x'));
    click(hint(main, 'x'));
    await flush();
    expect(await groupNames(store)).toEqual(['Work', 'Empty']);
    click(hint(main, 'esc'));
    expect(part(main, 'page').hasAttribute('data-edit')).toBe(false);
  });
});

describe('the second pane by mouse', () => {
  async function wide(group: string | null = null) {
    const query = fakeScheme(true);
    const values: PrefValues[] = [];
    const prefs: PagePrefs = memoryPrefs(group ? { secondGroup: group } : {}, (kept) => values.push(kept));
    const mounted = await mount(library(), { wide: query, prefs });
    return { ...mounted, prefs };
  }
  const focusOn = (main: HTMLElement): 'first' | 'second' => (part(main, 'pane').hasAttribute('data-active') ? 'first' : 'second');

  it('gives a pane the focus on a click on its space, and keeps it on a click on a link or a button', async () => {
    const { main } = await wide('g1');
    expect(focusOn(main)).toBe('first');
    click(part(main, 'pane-second'));
    expect(focusOn(main)).toBe('second');
    click(part(main, 'pane'));
    expect(focusOn(main)).toBe('first');
    click(part(main, 'pane-second').querySelector('.ob-tile'));
    expect(focusOn(main)).toBe('first');
  });

  it('leaves the focus alone in edit mode, which works on the first pane only', async () => {
    const { main } = await wide('g1');
    click(hint(main, 'e'));
    click(part(main, 'pane-second'));
    expect(focusOn(main)).toBe('first');
  });

  it('puts a group in the second pane with the ◨ on its row, except the group that is already there', async () => {
    const { main, prefs } = await wide('g1');
    expect(groupRows(main).map((row) => row.querySelector('.ob-grow-tool')?.textContent ?? null)).toEqual([null, '◨', '◨']);
    click(groupRows(main)[2]?.querySelector('.ob-grow-tool'));
    expect(prefs.get('secondGroup')).toBe('g3');
    expect(title(main).startsWith('2 Work')).toBe(true);
    expect(part(main, 'pane-title-second').textContent).toContain('Empty');
  });

  it('shows no ◨ while the page is too narrow for the pane', async () => {
    const query = fakeScheme(false);
    const { main } = await mount(library(), { wide: query });
    expect(main.querySelector('.ob-grow-tool')).toBeNull();
  });

  it('shows the group dropped on the pane, never a change of the library', async () => {
    const { main, store, prefs } = await wide();
    const calls = watch(store);
    expect(drag(groupRows(main)[0] as HTMLElement, part(main, 'pane-second'))).toBe(true);
    expect(prefs.get('secondGroup')).toBe('g1');
    expect(calls).toEqual([]);
    expect(part(main, 'pane-title-second').textContent).toContain('Start');
  });

  it('allows no drop on the pane of a site', async () => {
    const { main } = await wide();
    click(hint(main, 'e'));
    const over = dragEvent('dragover');
    tile(main, 0).dispatchEvent(dragEvent('dragstart'));
    part(main, 'pane-second').dispatchEvent(over);
    expect(over.defaultPrevented).toBe(false);
    tile(main, 0).dispatchEvent(dragEvent('dragend'));
  });
});

describe('shift-click on a group, as shift and a number key', () => {
  const shiftClick = (node: Element | undefined): void => {
    node?.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, shiftKey: true }));
  };

  it('shows the group in the second pane, never a change of the library, and leaves the first pane alone', async () => {
    const query = fakeScheme(true);
    const prefs: PagePrefs = memoryPrefs({ secondGroup: 'g1' });
    const { main, store } = await mount(library(), { wide: query, prefs });
    const calls = watch(store);
    shiftClick(groupRows(main)[2]);
    expect(prefs.get('secondGroup')).toBe('g3');
    expect(part(main, 'pane-title-second').textContent).toContain('Empty');
    expect(title(main).startsWith('2 Work')).toBe(true);
    expect(prefs.get('group')).toBeUndefined();
    expect(calls).toEqual([]);
    // a plain click still shows the group in the first pane
    click(groupRows(main)[0]);
    expect(title(main).startsWith('1 Start')).toBe(true);
    expect(prefs.get('secondGroup')).toBe('g3');
  });

  it('does nothing while the second pane is not there, as shift and a number key does nothing', async () => {
    const query = fakeScheme(false);
    const prefs: PagePrefs = memoryPrefs({ secondGroup: 'g1' });
    const { main } = await mount(library(), { wide: query, prefs });
    shiftClick(groupRows(main)[2]);
    expect(prefs.get('secondGroup')).toBe('g1');
    expect(title(main).startsWith('2 Work')).toBe(true);
    expect(prefs.get('group')).toBeUndefined();
  });

  it('works in edit mode too, where shift and a number key does', async () => {
    const query = fakeScheme(true);
    const prefs: PagePrefs = memoryPrefs({ secondGroup: 'g1' });
    const { main } = await mount(library(), { wide: query, prefs });
    click(hint(main, 'e'));
    shiftClick(groupRows(main)[2]);
    expect(prefs.get('secondGroup')).toBe('g3');
    expect(title(main).startsWith('2 Work')).toBe(true);
  });
});

describe('dragging between the two panes', () => {
  /** Two panes: Work (30 sites) in the first, `group` in the second; edit mode on unless `edit` is false. */
  async function split(group = 'g1', edit = true) {
    const query = fakeScheme(true);
    const prefs: PagePrefs = memoryPrefs({ secondGroup: group });
    const mounted = await mount(library(), { wide: query, prefs });
    if (edit) click(hint(mounted.main, 'e'));
    return { ...mounted, prefs, query };
  }
  const other = (main: HTMLElement, index: number): HTMLElement => {
    const found = part(main, 'grid-second').querySelector<HTMLElement>(`.ob-tile[data-index="${index}"]`);
    if (!found) throw new Error(`no second tile ${index}`);
    return found;
  };
  const otherNames = (main: HTMLElement): string[] =>
    [...part(main, 'grid-second').querySelectorAll('.ob-tile .ob-name')].map((node) => node.textContent ?? '');

  it('moves a site from the first pane to the tile it is dropped on in the second: one site.move, one snapshot, one undo', async () => {
    const { main, store } = await split();
    const calls = watch(store);
    const before = (await store.load()).history.snapshots.length;
    expect(drag(tile(main, 0), other(main, 1))).toBe(true);
    await flush();
    expect(calls).toEqual([['site.move', { site: 's10', group: 'g1', to: 1 }, { alone: true }]]);
    expect(otherNames(main)).toEqual(['Mail', 'Site 1', 'News', 'Note']);
    expect(names(main)).toHaveLength(29);
    expect(names(main)[0]).toBe('Site 2');
    expect((await store.load()).history.snapshots.length).toBe(before + 1);
    click(hint(main, 'u'));
    await flush();
    expect(otherNames(main)).toEqual(['Mail', 'News', 'Note']);
    expect(names(main)[0]).toBe('Site 1');
    expect(names(main)).toHaveLength(30);
  });

  it('moves it to the end of the other pane\'s group when it falls on the pane or its grid instead of a tile', async () => {
    const { main, store } = await split();
    const calls = watch(store);
    expect(drag(tile(main, 0), part(main, 'pane-second'))).toBe(true);
    await flush();
    expect(calls).toEqual([['site.move', { site: 's10', group: 'g1', to: 3 }, { alone: true }]]);
    expect(otherNames(main)).toEqual(['Mail', 'News', 'Note', 'Site 1']);
    expect(drag(tile(main, 0), part(main, 'grid-second'))).toBe(true);
    await flush();
    expect(otherNames(main)).toEqual(['Mail', 'News', 'Note', 'Site 1', 'Site 2']);
  });

  it('moves a site the other way: onto a tile of the first pane before it, and onto its free space to the end', async () => {
    const { main, store } = await split();
    const calls = watch(store);
    expect(drag(other(main, 0), tile(main, 2))).toBe(true);
    await flush();
    expect(calls).toEqual([['site.move', { site: 's1', group: 'g2', to: 2 }, { alone: true }]]);
    expect(names(main).slice(0, 4)).toEqual(['Site 1', 'Site 2', 'Mail', 'Site 3']);
    expect(otherNames(main)).toEqual(['News', 'Note']);
    expect(cursor(main)).toBe('Mail');
    expect(drag(other(main, 0), part(main, 'pane'))).toBe(true);
    await flush();
    expect(names(main).slice(-2)).toEqual(['Site 30', 'News']);
    expect(drag(other(main, 0), part(main, 'add-site'))).toBe(true);
    await flush();
    expect(names(main).slice(-2)).toEqual(['News', 'Note']);
    expect(otherNames(main)).toEqual([]);
  });

  it('reorders the sites of the second pane among themselves', async () => {
    const { main, store } = await split();
    const calls = watch(store);
    expect(drag(other(main, 0), other(main, 2))).toBe(true);
    await flush();
    expect(calls).toEqual([['site.move', { site: 's1', to: 2 }, { alone: true }]]);
    expect(otherNames(main)).toEqual(['News', 'Note', 'Mail']);
    // a site on itself, or on the free space of its own pane, is no move
    calls.length = 0;
    drag(other(main, 1), other(main, 1));
    const over = dragEvent('dragover');
    other(main, 0).dispatchEvent(dragEvent('dragstart'));
    part(main, 'pane-second').dispatchEvent(over);
    other(main, 0).dispatchEvent(dragEvent('dragend'));
    expect(over.defaultPrevented).toBe(false);
    expect(calls).toEqual([]);
  });

  it('puts a site in an empty group of the second pane', async () => {
    const { main, store } = await split('g3');
    const calls = watch(store);
    expect(drag(tile(main, 1), part(main, 'pane-second'))).toBe(true);
    await flush();
    expect(calls).toEqual([['site.move', { site: 's11', group: 'g3', to: 0 }, { alone: true }]]);
    expect(otherNames(main)).toEqual(['Site 2']);
  });

  it('allows no drop on a second pane that has no group', async () => {
    const query = fakeScheme(true);
    const { main } = await mount(library(), { wide: query, prefs: memoryPrefs() });
    click(hint(main, 'e'));
    const over = dragEvent('dragover');
    tile(main, 0).dispatchEvent(dragEvent('dragstart'));
    part(main, 'pane-second').dispatchEvent(over);
    expect(over.defaultPrevented).toBe(false);
    tile(main, 0).dispatchEvent(dragEvent('dragend'));
  });

  it('drags in edit mode only, as the first pane does: out of it the tiles of both panes are links', async () => {
    const { main, store } = await split('g1', false);
    const calls = watch(store);
    expect(other(main, 0).draggable).not.toBe(true);
    const start = dragEvent('dragstart');
    other(main, 0).dispatchEvent(start);
    expect(start.defaultPrevented).toBe(false);
    expect(other(main, 0).hasAttribute('data-dragging')).toBe(false);
    expect(drag(tile(main, 0), part(main, 'pane-second'))).toBe(false);
    expect(drag(other(main, 0), part(main, 'pane'))).toBe(false);
    await flush();
    expect(calls).toEqual([]);
    click(hint(main, 'e'));
    expect(other(main, 0).draggable).toBe(true);
    click(hint(main, 'esc'));
    expect(other(main, 0).draggable).not.toBe(true);
  });

  it('marks the pane or the tile a drag is over, the same outline on both panes, and takes it off at the end', async () => {
    const { main } = await split();
    tile(main, 0).dispatchEvent(dragEvent('dragstart'));
    other(main, 1).dispatchEvent(dragEvent('dragover'));
    expect(other(main, 1).hasAttribute('data-drop')).toBe(true);
    expect(part(main, 'pane-second').hasAttribute('data-drop')).toBe(false);
    part(main, 'pane-second').dispatchEvent(dragEvent('dragover'));
    expect(part(main, 'pane-second').hasAttribute('data-drop')).toBe(true);
    expect(other(main, 1).hasAttribute('data-drop')).toBe(false);
    tile(main, 0).dispatchEvent(dragEvent('dragend'));
    expect(main.querySelector('[data-drop], [data-dragging]')).toBeNull();
    other(main, 0).dispatchEvent(dragEvent('dragstart'));
    part(main, 'pane').dispatchEvent(dragEvent('dragover'));
    expect(part(main, 'pane').hasAttribute('data-drop')).toBe(true);
    other(main, 0).dispatchEvent(dragEvent('dragend'));
    expect(main.querySelector('[data-drop], [data-dragging]')).toBeNull();
  });

  it('follows no link of the second pane in edit mode, and follows it out of edit mode', async () => {
    const { main } = await split('g1', false);
    const free = new MouseEvent('click', { bubbles: true, cancelable: true });
    other(main, 0).dispatchEvent(free);
    expect(free.defaultPrevented).toBe(false);
    click(hint(main, 'e'));
    const held = new MouseEvent('click', { bubbles: true, cancelable: true });
    other(main, 0).dispatchEvent(held);
    expect(held.defaultPrevented).toBe(true);
  });

  it('does not drag a tile of the second pane while a window is open', async () => {
    const { main } = await split();
    click(tile(main, 0));
    const during = dragEvent('dragstart');
    other(main, 1).dispatchEvent(during);
    expect(during.defaultPrevented).toBe(true);
    expect(other(main, 1).hasAttribute('data-dragging')).toBe(false);
  });

  it('does it at a narrow width as well, with the split on', async () => {
    const query = fakeScheme(false);
    const prefs: PagePrefs = memoryPrefs({ secondGroup: 'g1', split: 'on' });
    const { main, store } = await mount(library(), { wide: query, prefs });
    click(hint(main, 'e'));
    expect(drag(tile(main, 0), part(main, 'pane-second'))).toBe(true);
    await flush();
    expect(await siteNames(store, 'g1')).toEqual(['Mail', 'News', 'Note', 'Site 1']);
  });
});

describe('dragging a group onto either pane', () => {
  async function split() {
    const query = fakeScheme(true);
    const prefs: PagePrefs = memoryPrefs({ secondGroup: 'g3' });
    const mounted = await mount(library(), { wide: query, prefs });
    return { ...mounted, prefs, query };
  }

  it('shows the group in the first pane when it is dropped there: page state, no command, no snapshot', async () => {
    const { main, store, prefs } = await split();
    const calls = watch(store);
    const before = (await store.load()).history.snapshots.length;
    expect(title(main).startsWith('2 Work')).toBe(true);
    expect(drag(groupRows(main)[0] as HTMLElement, part(main, 'pane'))).toBe(true);
    await flush();
    expect(title(main).startsWith('1 Start')).toBe(true);
    expect(prefs.get('group')).toBe('g1');
    expect(prefs.get('secondGroup')).toBe('g3');
    expect(calls).toEqual([]);
    expect((await store.load()).history.snapshots.length).toBe(before);
  });

  it('shows it in the second pane when it is dropped there, and on a tile or the grid of either pane', async () => {
    const { main, prefs } = await split();
    expect(drag(groupRows(main)[0] as HTMLElement, tile(main, 3))).toBe(true);
    expect(title(main).startsWith('1 Start')).toBe(true);
    expect(drag(groupRows(main)[1] as HTMLElement, part(main, 'grid-second'))).toBe(true);
    expect(prefs.get('secondGroup')).toBe('g2');
    expect(part(main, 'pane-title-second').textContent).toContain('Work');
  });

  it('draws the same accent outline on the pane it is over, either one', async () => {
    const { main } = await split();
    groupRows(main)[0]?.dispatchEvent(dragEvent('dragstart'));
    part(main, 'pane').dispatchEvent(dragEvent('dragover'));
    expect(part(main, 'pane').hasAttribute('data-drop')).toBe(true);
    expect(part(main, 'pane-second').hasAttribute('data-drop')).toBe(false);
    part(main, 'pane-second').dispatchEvent(dragEvent('dragover'));
    expect(part(main, 'pane-second').hasAttribute('data-drop')).toBe(true);
    groupRows(main)[0]?.dispatchEvent(dragEvent('dragend'));
    expect(main.querySelector('[data-drop]')).toBeNull();
  });

  it('allows no drop on the first pane without the split view', async () => {
    const query = fakeScheme(false);
    const prefs: PagePrefs = memoryPrefs();
    const { main } = await mount(library(), { wide: query, prefs });
    const over = dragEvent('dragover');
    groupRows(main)[0]?.dispatchEvent(dragEvent('dragstart'));
    part(main, 'pane').dispatchEvent(over);
    expect(over.defaultPrevented).toBe(false);
    groupRows(main)[0]?.dispatchEvent(dragEvent('dragend'));
    expect(prefs.get('group')).toBeUndefined();
  });
});
