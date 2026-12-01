// @vitest-environment happy-dom
import { emptyLibrary } from '@omaboard/core';
import type { ImportGroup, Library } from '@omaboard/core';
import type { ApplyOptions } from '@omaboard/store';
import { describe, expect, it, vi } from 'vitest';
import type { FaviconSource } from '../src/index';
import { library } from './library';
import { BARE_HINTS, click, flush, hints, mount, names, part, press, title } from './mount';

// Editing groups, seen as a user does: keys and clicks on the page, then what the library holds and what undo takes
// back. The library of the tests has Start (3 sites), Work (30) and Empty (0); Work is in view first.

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

interface Loads { load(): Promise<{ library: Library; history: { snapshots: readonly unknown[] } }> }

const groupNames = async (store: Loads): Promise<string[]> => (await store.load()).library.groups.map((group) => group.name);
const snapshots = async (store: Loads): Promise<number> => (await store.load()).history.snapshots.length;

/** The rows of the groups pane as they read: number, name and what stands after them. */
/** A row as it reads: its number, name and count, and the note it carries (not its buttons). */
const rows = (main: HTMLElement): string[] =>
  [...part(main, 'group-list').querySelectorAll('.ob-grow')].map((row) =>
    [...row.children]
      .filter((node) => !node.matches('.ob-grow-tools'))
      .map((node) => (node.matches('.ob-grow-ask') ? (node.querySelector('.ob-grow-note')?.textContent ?? '') : (node.textContent ?? '')))
      .join(' '),
  );
const cursorRow = (main: HTMLElement): string => part(main, 'group-list').querySelector('[data-cursor] .ob-grow-name')?.textContent ?? '';
const windowOf = (main: HTMLElement): HTMLElement => part(main, 'window');
const noWindow = (main: HTMLElement): boolean => main.querySelector('[data-part="window"]') === null;
const field = (main: HTMLElement, label: string): HTMLInputElement => {
  const node = windowOf(main).querySelector<HTMLInputElement>(`#ob-field-${label.replace(/\s+/g, '-')}`);
  if (!node) throw new Error(`no field ${label}`);
  return node;
};
const type = (node: HTMLInputElement, value: string): void => {
  node.value = value;
  node.dispatchEvent(new Event('input', { bubbles: true }));
};
const submit = async (from: Element): Promise<void> => {
  press('Enter', { ctrlKey: true }, from);
  await flush();
};

/** Edit mode with the focus on the groups, Start in view. */
async function onGroups(options: Parameters<typeof mount>[1] = {}) {
  const mounted = await mount(library(), options);
  press('1');
  press('e');
  press('Tab');
  return mounted;
}

describe('the groups pane', () => {
  it('lists the groups in the side column, between the clock and the to-dos, with their sites', async () => {
    const { main } = await mount(library());
    const side = part(main, 'side');
    expect([...side.children].map((node) => (node as HTMLElement).dataset['part'])).toEqual(['clock', 'groups-pane', 'todo']);
    expect([...(part(side, 'groups-pane').querySelector('.ob-pane-title')?.children ?? [])].map((node) => node.textContent)).toEqual(['groups', '3']);
    expect(rows(main)).toEqual(['1 Start 3', '2 Work 30', '3 Empty empty']);
    expect(part(main, 'group-list').querySelector('[data-active] .ob-grow-name')?.textContent).toBe('Work');
  });

  it('puts a group in view with a click, and draws names as text', async () => {
    const lib = library();
    const { main } = await mount({ ...lib, groups: lib.groups.map((group, i) => (i === 0 ? { ...group, name: '<b>Start</b>' } : group)) });
    click(part(main, 'group-list').querySelectorAll('.ob-grow')[0]);
    expect(title(main)).toBe('1 <b>Start</b> 3 sites');
    expect(part(main, 'group-list').querySelector('b')).toBeNull();
    expect(part(main, 'group-list').querySelector('[data-active]')?.textContent).toContain('<b>Start</b>');
  });
});

describe('moving the focus', () => {
  it('moves it between the sites and the groups with tab, in edit mode only', async () => {
    const { main } = await mount(library());
    press('1');
    expect(press('Tab').defaultPrevented).toBe(false);
    press('e');
    expect(press('Tab').defaultPrevented).toBe(true);
    expect(part(main, 'page').hasAttribute('data-groups-focus')).toBe(true);
    expect(part(main, 'groups-pane').hasAttribute('data-focus')).toBe(true);
    expect(part(main, 'groups-pane').querySelector('.ob-pane-title')?.textContent).toBe('groups · edit mode3');
    expect(cursorRow(main)).toBe('Start');
    expect(hints(main)).toBe('↵ grab · ↑↓ move · r rename · x delete · n new group · u undo · shift u redo · tab sites · esc done');
    press('Tab');
    expect(part(main, 'page').hasAttribute('data-groups-focus')).toBe(false);
    expect(hints(main)).toBe('↵ grab · ←↑↓→ move · m to group · r edit site · x delete · u undo · shift u redo · tab groups · esc done');
  });

  it('leaves the groups when edit mode ends, and keeps the sites keys to the sites', async () => {
    const { main } = await onGroups();
    // the sites' keys do nothing while the groups have the focus
    expect(press('ArrowRight').defaultPrevented).toBe(true);
    expect(press('m').defaultPrevented).toBe(true);
    expect(main.querySelector('[data-grab]')).toBeNull();
    press('Escape');
    expect(part(main, 'page').hasAttribute('data-edit')).toBe(false);
    expect(part(main, 'page').hasAttribute('data-groups-focus')).toBe(false);
    expect(part(main, 'groups-pane').querySelector('.ob-pane-title')?.textContent).toBe('groups3');
    press('e');
    expect(part(main, 'page').hasAttribute('data-groups-focus')).toBe(false);
    expect(names(main)).toEqual(['Mail', 'News', 'Note']);
  });

  it('puts the next group in view with the arrows, and the number keys still choose', async () => {
    const { main } = await onGroups();
    press('ArrowDown');
    expect(title(main)).toBe('2 Work 30 sites · edit mode');
    expect(cursorRow(main)).toBe('Work');
    press('ArrowDown');
    press('ArrowDown');
    expect(cursorRow(main)).toBe('Empty');
    press('ArrowUp');
    press('1');
    expect(cursorRow(main)).toBe('Start');
  });

  it('takes the cursor with a click on a row, and puts the focus on the groups', async () => {
    const { main } = await mount(library());
    press('1');
    press('e');
    click(part(main, 'group-list').querySelectorAll('.ob-grow')[1]);
    expect(part(main, 'page').hasAttribute('data-groups-focus')).toBe(true);
    expect(cursorRow(main)).toBe('Work');
  });
});

describe('moving a group', () => {
  it('takes a group in hand, moves it with the arrows and drops it with one command', async () => {
    const { main, store } = await onGroups();
    const calls = watch(store);
    const before = await snapshots(store);
    press('Enter');
    expect(hints(main)).toBe('↑↓ move · ↵ drop · esc cancel');
    expect(part(main, 'group-list').querySelector('[data-grab] .ob-grow-note')?.textContent).toBe('↑↓ move   ↵ drop');
    press('ArrowDown');
    press('ArrowDown');
    // the row lies where it would land, and the numbers follow
    expect(rows(main).map((row) => row.split(' ')[1])).toEqual(['Work', 'Empty', 'Start']);
    expect(rows(main).map((row) => row.split(' ')[0])).toEqual(['1', '2', '3']);
    expect(await groupNames(store)).toEqual(['Start', 'Work', 'Empty']);
    press('Enter');
    await flush();
    expect(calls).toEqual([['group.move', { group: 'g1', to: 2 }, { alone: true }]]);
    expect(await groupNames(store)).toEqual(['Work', 'Empty', 'Start']);
    expect(await snapshots(store)).toBe(before + 1);
    // the moved group stays in view, with the cursor on it
    expect(cursorRow(main)).toBe('Start');
    expect(title(main)).toBe('3 Start 3 sites · edit mode');
    await store.undo();
    await flush();
    expect(rows(main).map((row) => row.split(' ')[1])).toEqual(['Start', 'Work', 'Empty']);
  });

  it('leaves u, shift u and the restore panel to the page, with the groups in focus', async () => {
    const { main, store } = await onGroups();
    press('Enter');
    press('ArrowDown');
    press('Enter');
    await flush();
    expect(await groupNames(store)).toEqual(['Work', 'Start', 'Empty']);
    expect(press('u').defaultPrevented).toBe(true);
    await flush();
    expect(await groupNames(store)).toEqual(['Start', 'Work', 'Empty']);
    press('U', { shiftKey: true });
    await flush();
    expect(await groupNames(store)).toEqual(['Work', 'Start', 'Empty']);
    press('R', { shiftKey: true });
    expect(main.querySelector('[data-part="snapshots"]')).not.toBeNull();
  });

  it('keeps the places it cannot pass, and runs no command for a drop where it was taken', async () => {
    const { main, store } = await onGroups();
    const calls = watch(store);
    press('Enter');
    press('ArrowUp');
    press('Enter');
    await flush();
    press('Enter');
    press('ArrowDown');
    press('ArrowUp');
    press('Enter');
    await flush();
    expect(calls).toEqual([]);
    expect(await groupNames(store)).toEqual(['Start', 'Work', 'Empty']);
    expect(cursorRow(main)).toBe('Start');
  });

  it('puts a group in hand back with Escape, and keeps the number keys until it is dropped', async () => {
    const { main, store } = await onGroups();
    const calls = watch(store);
    press('Enter');
    press('ArrowDown');
    expect(press('2').defaultPrevented).toBe(true);
    press('Escape');
    expect(main.querySelector('[data-grab]')).toBeNull();
    expect(part(main, 'page').hasAttribute('data-edit')).toBe(true);
    expect(rows(main).map((row) => row.split(' ')[1])).toEqual(['Start', 'Work', 'Empty']);
    expect(calls).toEqual([]);
  });

  it('shows what core refuses, as text', async () => {
    const { main, store } = await onGroups();
    press('Enter');
    press('ArrowDown');
    store.apply = () => Promise.reject(new Error('to: must be at most 2'));
    press('Enter');
    await flush();
    expect(part(main, 'group-problem').textContent).toBe('to: must be at most 2');
    expect(part(main, 'group-problem').hidden).toBe(false);
    press('ArrowDown');
    expect(part(main, 'group-problem').hidden).toBe(true);
  });
});

describe('renaming a group', () => {
  it('opens the window on r, with the name selected, and renames with one command', async () => {
    const { main, store } = await onGroups();
    const calls = watch(store);
    const before = await snapshots(store);
    expect(press('r').defaultPrevented).toBe(true);
    expect(part(main, 'window-title').textContent).toBe('rename group');
    expect(field(main, 'name').value).toBe('Start');
    expect(main.querySelector('#ob-field-position')).toBeNull();
    type(field(main, 'name'), 'Home');
    await submit(field(main, 'name'));
    expect(calls).toEqual([['group.rename', { group: 'g1', name: 'Home' }, { alone: true }]]);
    expect(noWindow(main)).toBe(true);
    expect(await groupNames(store)).toEqual(['Home', 'Work', 'Empty']);
    expect(await snapshots(store)).toBe(before + 1);
    expect(title(main)).toBe('1 Home 3 sites · edit mode');
    await store.undo();
    await flush();
    expect(rows(main)[0]).toBe('1 Start 3');
  });

  it('runs no command for an unchanged name, and shows a refused name next to its field', async () => {
    const { main, store } = await onGroups();
    const calls = watch(store);
    press('r');
    await submit(field(main, 'name'));
    expect(noWindow(main)).toBe(true);
    expect(calls).toEqual([]);
    press('r');
    type(field(main, 'name'), '  ');
    await submit(field(main, 'name'));
    expect(windowOf(main).querySelector('p.ob-error[data-field="name"]')?.textContent).toBe('name: must not be empty');
    expect(field(main, 'name').getAttribute('aria-invalid')).toBe('true');
    expect(await groupNames(store)).toEqual(['Start', 'Work', 'Empty']);
    press('Escape');
    expect(noWindow(main)).toBe(true);
  });
});

describe('adding a group', () => {
  it('opens the new group window on n, as the last group, with the keys the page keeps out', async () => {
    const { main } = await onGroups();
    expect(press('n').defaultPrevented).toBe(true);
    expect(part(main, 'window-title').textContent).toBe('new group');
    expect(part(main, 'window-in').textContent).toBe('as4th group');
    expect(windowOf(main).getAttribute('role')).toBe('dialog');
    expect(document.activeElement).toBe(field(main, 'name'));
    expect(field(main, 'position').value).toBe('3');
    expect(field(main, 'number key').value).toBe('4');
    // the page behind does not hear the keys
    for (const key of ['e', 'x', '2', 'Tab']) press(key, {}, windowOf(main).querySelector('.ob-mode') as HTMLElement);
    expect(part(main, 'page').hasAttribute('data-edit')).toBe(true);
    expect(title(main)).toBe('1 Start 3 sites · edit mode');
  });

  it('adds the group with one command, shows it, and one undo takes it back', async () => {
    const { main, store } = await onGroups();
    const calls = watch(store);
    const before = await snapshots(store);
    press('n');
    type(field(main, 'name'), 'Infra');
    await submit(field(main, 'name'));
    expect(calls).toEqual([['group.add', { name: 'Infra', iconMode: 'phosphor' }, { alone: true }]]);
    expect(noWindow(main)).toBe(true);
    expect(await groupNames(store)).toEqual(['Start', 'Work', 'Empty', 'Infra']);
    expect(await snapshots(store)).toBe(before + 1);
    expect(title(main)).toBe('4 Infra 0 sites · edit mode');
    expect(cursorRow(main)).toBe('Infra');
    await store.undo();
    await flush();
    expect(rows(main)).toHaveLength(3);
  });

  it('puts it where the position says, in the same snapshot, with the icon mode picked', async () => {
    const { main, store } = await onGroups();
    const calls = watch(store);
    const before = await snapshots(store);
    press('n');
    const position = field(main, 'position');
    position.value = '1';
    position.dispatchEvent(new Event('change', { bubbles: true }));
    expect(part(main, 'window-in').textContent).toBe('as2nd group');
    expect(field(main, 'number key').value).toBe('2');
    click(windowOf(main).querySelector('[data-mode="initial"]'));
    expect(windowOf(main).querySelector('[data-mode="initial"]')?.getAttribute('aria-checked')).toBe('true');
    type(field(main, 'name'), 'Infra');
    await submit(field(main, 'name'));
    expect(calls).toEqual([
      ['group.add', { name: 'Infra', iconMode: 'initial' }, { alone: true }],
      ['group.move', { group: 'g4', to: 1 }, undefined],
    ]);
    expect(await groupNames(store)).toEqual(['Start', 'Infra', 'Work', 'Empty']);
    expect(await snapshots(store)).toBe(before + 1);
    expect(cursorRow(main)).toBe('Infra');
    await store.undo();
    await flush();
    expect(await groupNames(store)).toEqual(['Start', 'Work', 'Empty']);
  });

  it('has no number key for the tenth group, and counts places as a person does', async () => {
    const lib = library();
    const many = Array.from({ length: 22 }, (_, i) => ({ ...(lib.groups[2] as Library['groups'][0]), id: `x${i}`, name: `G${i + 1}` }));
    const { main } = await mount({ ...lib, groups: many, settings: { ...lib.settings, activeGroup: 'x0' } });
    press('e');
    press('Tab');
    press('n');
    expect(part(main, 'window-in').textContent).toBe('as23rd group');
    expect(field(main, 'number key').value).toBe('none');
    const position = field(main, 'position');
    for (const [value, text] of [['0', '1st'], ['1', '2nd'], ['2', '3rd'], ['10', '11th'], ['20', '21st']] as const) {
      position.value = value;
      position.dispatchEvent(new Event('change', { bubbles: true }));
      expect(part(main, 'window-in').textContent).toBe(`as${text} group`);
    }
  });

  it('shows what core refuses, cancels without a command, and opens from the new group row', async () => {
    const { main, store } = await onGroups();
    const before = await snapshots(store);
    click(part(main, 'add-group'));
    await submit(field(main, 'name'));
    expect(windowOf(main).querySelector('p.ob-error[data-field="name"]')?.textContent).toBe('name: must not be empty');
    click(part(main, 'cancel'));
    expect(noWindow(main)).toBe(true);
    click(part(main, 'add-group'));
    click(part(main, 'window-scrim'));
    expect(noWindow(main)).toBe(true);
    click(part(main, 'add-group'));
    press('Escape');
    expect(noWindow(main)).toBe(true);
    expect(await snapshots(store)).toBe(before);
  });

  it('asks for the favicons permission in the click that picks the mode, and says when it is refused', async () => {
    const allow = vi.fn(() => Promise.resolve(false));
    const favicons: FaviconSource = { allow, find: () => Promise.resolve(undefined) };
    const { main } = await onGroups({ favicons });
    press('n');
    click(windowOf(main).querySelector('[data-mode="favicon"]'));
    expect(allow).toHaveBeenCalledTimes(1);
    await flush();
    expect(part(main, 'favicon-note').textContent).toBe('the browser did not allow favicons. nothing changed.');
    expect(windowOf(main).querySelector('[data-mode="favicon"]')?.getAttribute('aria-checked')).toBe('false');
    allow.mockImplementation(() => Promise.resolve(true));
    click(windowOf(main).querySelector('[data-mode="favicon"]'));
    await flush();
    expect(windowOf(main).querySelector('[data-mode="favicon"]')?.getAttribute('aria-checked')).toBe('true');
    expect(part(main, 'favicon-note').textContent).toBe('sites show what the browser already stored. nothing is downloaded.');
  });

  it('picks the favicon mode without a source, with a note that the glyph shows', async () => {
    const { main } = await onGroups();
    press('n');
    click(windowOf(main).querySelector('[data-mode="favicon"]'));
    expect(part(main, 'favicon-note').textContent).toBe('this browser page cannot read favicons. the glyph shows instead.');
  });

  it('adds to a library without groups with n, in or out of edit mode', async () => {
    const { main, store } = await mount(emptyLibrary());
    expect(hints(main)).toBe(BARE_HINTS);
    expect(press('n').defaultPrevented).toBe(true);
    expect(part(main, 'window-in').textContent).toBe('as1st group');
    expect(press('n', { repeat: true }, field(main, 'name')).defaultPrevented).toBe(false);
    type(field(main, 'name'), 'First');
    await submit(field(main, 'name'));
    expect(await groupNames(store)).toEqual(['First']);
    expect(title(main)).toBe('1 First 0 sites');
  });
});

describe('deleting a group', () => {
  it('asks inline in red, with the sites it would take along, and deletes on a second x', async () => {
    const { main, store } = await onGroups();
    const calls = watch(store);
    const before = await snapshots(store);
    press('x');
    const asking = part(main, 'group-list').querySelector('[data-confirm]');
    expect(asking?.querySelector('.ob-grow-note')?.textContent).toBe('x again deletes 3 sites · m moves them');
    expect(hints(main)).toBe('x again deletes · m moves the sites · esc cancel');
    expect(calls).toEqual([]);
    press('x');
    await flush();
    expect(calls).toEqual([['group.remove', { group: 'g1' }, { alone: true }]]);
    expect(await groupNames(store)).toEqual(['Work', 'Empty']);
    expect(await snapshots(store)).toBe(before + 1);
    // the group that took its place is in view
    expect(title(main)).toBe('1 Work 30 sites · edit mode');
    expect(cursorRow(main)).toBe('Work');
    await store.undo();
    await flush();
    expect(await groupNames(store)).toEqual(['Start', 'Work', 'Empty']);
    expect((await store.load()).library.groups[0]?.sites).toHaveLength(3);
  });

  it('says so for an empty group, and puts the one before it in view when the last goes', async () => {
    const { main, store } = await onGroups();
    press('3');
    press('x');
    expect(part(main, 'group-list').querySelector('[data-confirm] .ob-grow-note')?.textContent).toBe('x again deletes');
    expect(hints(main)).toBe('x again deletes · esc cancel');
    press('x');
    await flush();
    expect(await groupNames(store)).toEqual(['Start', 'Work']);
    expect(cursorRow(main)).toBe('Work');
  });

  it('drops the question on Escape or on any other key, which then does its own work', async () => {
    const { main, store } = await onGroups();
    const calls = watch(store);
    press('x');
    press('Escape');
    expect(main.querySelector('[data-confirm]')).toBeNull();
    expect(part(main, 'page').hasAttribute('data-edit')).toBe(true);
    press('x');
    press('ArrowDown');
    expect(main.querySelector('[data-confirm]')).toBeNull();
    expect(cursorRow(main)).toBe('Work');
    // a second x on another group asks again instead of deleting
    press('x');
    press('ArrowUp');
    press('x');
    expect(main.querySelector('[data-confirm]')).not.toBeNull();
    expect(calls).toEqual([]);
    expect(await groupNames(store)).toEqual(['Start', 'Work', 'Empty']);
  });

  it('does not delete on a held x', async () => {
    const { main, store } = await onGroups();
    press('x');
    press('x', { repeat: true });
    await flush();
    expect(await groupNames(store)).toEqual(['Start', 'Work', 'Empty']);
    expect(main.querySelector('[data-confirm]')).toBeNull();
  });

  it('moves the sites to another group on m and a number, then deletes the group, as one change', async () => {
    const { main, store } = await onGroups();
    const calls = watch(store);
    const before = await snapshots(store);
    press('x');
    press('m');
    expect(part(main, 'group-list').querySelector('[data-confirm] .ob-grow-note')?.textContent).toBe('1-3 moves the sites there');
    expect(hints(main)).toBe('1-3 to group · esc cancel');
    press('3');
    await flush();
    expect(calls.map(([id]) => id)).toEqual(['site.move', 'site.move', 'site.move', 'group.remove']);
    expect(calls.map(([, , options]) => options)).toEqual([{ alone: true }, undefined, undefined, undefined]);
    expect(calls[2]).toEqual(['site.move', { site: 's3', group: 'g3', to: 2 }, undefined]);
    const after = (await store.load()).library;
    expect(after.groups.map((group) => group.name)).toEqual(['Work', 'Empty']);
    expect(after.groups[1]?.sites.map((site) => site.name)).toEqual(['Mail', 'News', 'Note']);
    expect(await snapshots(store)).toBe(before + 1);
    expect(title(main)).toBe('2 Empty 3 sites · edit mode');
    await store.undo();
    await flush();
    const undone = (await store.load()).library;
    expect(undone.groups.map((group) => group.sites.length)).toEqual([3, 30, 0]);
  });

  it('puts the sites back where they were with Escape, and offers no move for one group or an empty one', async () => {
    const { main, store } = await onGroups();
    const calls = watch(store);
    press('x');
    press('m');
    press('1');
    await flush();
    // the group itself is no place to move to
    expect(calls).toEqual([]);
    press('x');
    press('m');
    press('Escape');
    expect(main.querySelector('[data-confirm]')).toBeNull();
    press('3');
    press('x');
    expect(hints(main)).not.toContain('moves the sites');
    press('m');
    expect(hints(main)).toBe('↵ grab · ↑↓ move · r rename · x delete · n new group · u undo · shift u redo · tab sites · esc done');
    expect(calls).toEqual([]);
  });

  it('shows a refusal as text and deletes nothing', async () => {
    const { main, store } = await onGroups();
    store.apply = () => Promise.reject(new Error('group: no group g1'));
    press('x');
    press('x');
    await flush();
    expect(part(main, 'group-problem').textContent).toBe('group: no group g1');
    expect(title(main)).toBe('1 Start 3 sites · edit mode');
  });
});

describe('the empty group', () => {
  const folder: ImportGroup = { name: 'Reading', sites: [{ name: 'Blog', url: 'https://blog.example.com/' }] };
  const second: ImportGroup = { name: 'Tools', sites: [{ name: 'Cal', url: 'https://cal.example.com/' }, { name: 'Maps', url: 'https://maps.example.com/' }] };

  it('says how to add sites, with the new site tile and the other groups, and nothing in a group with sites', async () => {
    const { main } = await mount(library(), { bookmarks: () => Promise.resolve(undefined) });
    expect(part(main, 'empty').hidden).toBe(true);
    press('3');
    const empty = part(main, 'empty');
    expect(empty.hidden).toBe(false);
    expect(empty.querySelector('.ob-empty-title')?.textContent).toBe('Empty is empty');
    expect(empty.querySelector('.ob-empty-body')?.textContent).toBe('add a site by hand, or pull in a bookmarks folder from the browser.');
    expect([...empty.querySelectorAll('.ob-empty-key')].map((node) => node.textContent)).toEqual(['nnew site', 'iimport bookmarks', '1-3other group']);
    expect(part(main, 'add-site')).toBeTruthy();
    click(empty.querySelector('[data-act="add-site"]'));
    expect(part(main, 'window-in').textContent).toBe('in3 Empty');
  });

  it('offers no import without the bookmarks, and no other group when there is none', async () => {
    const lib = library();
    const { main } = await mount({ ...lib, groups: [lib.groups[2] as Library['groups'][0]], settings: { ...lib.settings, activeGroup: 'g3' } });
    expect([...part(main, 'empty').querySelectorAll('.ob-empty-key')].map((node) => node.textContent)).toEqual(['nnew site']);
    expect(press('i').defaultPrevented).toBe(false);
  });

  it('writes the name of a group with a name that is markup as text', async () => {
    const lib = library();
    const { main } = await mount({ ...lib, groups: lib.groups.map((group, i) => (i === 2 ? { ...group, name: '<img src=x onerror=alert(1)>' } : group)) });
    press('3');
    expect(part(main, 'empty').querySelector('img')).toBeNull();
    expect(part(main, 'empty').querySelector('.ob-empty-title')?.textContent).toBe('<img src=x onerror=alert(1)> is empty');
  });

  it('imports the bookmarks on i, as the groups of the folders, in one change that one undo takes back', async () => {
    const read = vi.fn(() => Promise.resolve([folder, second]));
    const { main, store } = await mount(library(), { bookmarks: read });
    const calls = watch(store);
    const before = await snapshots(store);
    press('3');
    expect(press('i').defaultPrevented).toBe(true);
    expect(read).toHaveBeenCalledTimes(1);
    await flush();
    expect(calls).toEqual([['group.import', { groups: [folder, second] }, { alone: true }]]);
    expect(await groupNames(store)).toEqual(['Start', 'Work', 'Empty', 'Reading', 'Tools']);
    expect(await snapshots(store)).toBe(before + 1);
    // the first imported group is in view
    expect(title(main)).toBe('4 Reading 1 site');
    await store.undo();
    await flush();
    expect(await groupNames(store)).toEqual(['Start', 'Work', 'Empty']);
  });

  it('imports with a click on the button, and asks for the permission in that click', async () => {
    let asked = false;
    const read = vi.fn(() => {
      asked = true;
      return Promise.resolve([folder]);
    });
    const { main, store } = await mount(library(), { bookmarks: read });
    press('3');
    click(part(main, 'empty').querySelector('[data-act="import"]'));
    // read is called inside the click, before anything waits
    expect(asked).toBe(true);
    await flush();
    expect(await groupNames(store)).toContain('Reading');
  });

  it('works only on a group without sites, and not twice at once', async () => {
    const read = vi.fn(() => new Promise<readonly ImportGroup[]>(() => undefined));
    const { main } = await mount(library(), { bookmarks: read });
    expect(press('i').defaultPrevented).toBe(false);
    press('3');
    press('i');
    press('i');
    click(part(main, 'empty').querySelector('[data-act="import"]'));
    expect(read).toHaveBeenCalledTimes(1);
  });

  it('says so, as text, when the browser does not allow it, finds no folder, or fails', async () => {
    for (const [read, text] of [
      [() => Promise.resolve(undefined), 'bookmarks not imported: the browser did not allow it'],
      [() => Promise.resolve([] as ImportGroup[]), 'bookmarks not imported: no folder holds a web address'],
      [() => Promise.reject(new Error('the bookmarks cannot be read')), 'bookmarks not imported: the bookmarks cannot be read'],
    ] as const) {
      const { main, store } = await mount(library(), { bookmarks: read });
      press('3');
      press('i');
      await flush();
      expect(part(main, 'group-problem').textContent).toBe(text);
      expect(await groupNames(store)).toEqual(['Start', 'Work', 'Empty']);
      // it can be tried again
      press('i');
    }
  });

  it('shows what core refuses in the import as text', async () => {
    const { main, store } = await mount(library(), { bookmarks: () => Promise.resolve([{ name: 'x', sites: [{ name: 'Bad', url: 'javascript:1' }] }]) });
    press('3');
    press('i');
    await flush();
    expect(part(main, 'group-problem').textContent).toContain('url: must be an http or https address');
    expect(await groupNames(store)).toEqual(['Start', 'Work', 'Empty']);
  });

  it('offers the library without groups a new group and the import', async () => {
    const { main, store } = await mount(emptyLibrary(), { bookmarks: () => Promise.resolve([folder]) });
    const empty = part(main, 'empty');
    expect(empty.querySelector('.ob-empty-title')?.textContent).toBe('no groups yet');
    expect([...empty.querySelectorAll('.ob-empty-key')].map((node) => node.textContent)).toEqual(['nnew group', 'iimport bookmarks']);
    click(empty.querySelector('[data-act="add-group"]'));
    expect(part(main, 'window-title').textContent).toBe('new group');
    press('Escape');
    press('i');
    await flush();
    expect(await groupNames(store)).toEqual(['Reading']);
    expect(part(main, 'empty').hidden).toBe(true);
  });

  it('keeps the import to the empty group while the site window is open', async () => {
    const read = vi.fn(() => Promise.resolve([folder]));
    const { main } = await mount(library(), { bookmarks: read });
    press('3');
    press('n');
    expect(part(main, 'window-title').textContent).toBe('new site');
    press('i', {}, part(main, 'window').querySelector('select') as HTMLElement);
    expect(read).not.toHaveBeenCalled();
  });
});
