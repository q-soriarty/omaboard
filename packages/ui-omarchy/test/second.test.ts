// @vitest-environment happy-dom
import { writeLibraryFile } from '@omaboard/core';
import type { Layout, Library } from '@omaboard/core';
import type { ApplyOptions } from '@omaboard/store';
import { afterEach, describe, expect, it } from 'vitest';
import { memoryPrefs } from '../src/index';
import type { PagePrefs, PrefValues } from '../src/index';
import { library } from './library';
import { PAGE_HINTS, PAGE_HINTS_WIDE, click, fakeScheme, flush, hint, hints, mount, names, part, press, title } from './mount';

// The second pane on ultrawide screens: shown from 2800 CSS px, `secondGroup` its group, `shift+1-8` puts a group in
// it, `tab` moves the focus between the panes, the jump codes act on the pane with the focus.

/** Sizes the window, which the page's default width query reads (happy-dom's own handle on it). */
const setViewport = (size: { width: number; height: number }): void =>
  (window as unknown as { happyDOM: { setViewport(size: { width: number; height: number }): void } }).happyDOM.setViewport(size);

/** The library opens on Work (30 sites); the second pane shows Start (mail, news, a note) unless a test says else. */
const SECOND = 'g1';

const second = (main: HTMLElement): HTMLElement => part(main, 'pane-second');
const panes = (main: HTMLElement): number => main.querySelectorAll('[data-part="pane"], [data-part="pane-second"]').length;
/** The second pane's title as it reads, without the hint that it can be focused. */
const secondTitle = (main: HTMLElement): string => rawSecondTitle(main).replace(' · tab to focus', '');
const rawSecondTitle = (main: HTMLElement): string =>
  [...part(main, 'pane-title-second').children].map((node) => node.textContent ?? '').join(' ');
const secondNames = (main: HTMLElement): string[] =>
  [...part(main, 'grid-second').querySelectorAll('.ob-tile .ob-name')].map((node) => node.textContent ?? '');
const focusOn = (main: HTMLElement): 'first' | 'second' => (part(main, 'pane').hasAttribute('data-active') ? 'first' : 'second');

/** `shift+n`: the digit is the physical key, the symbol in `key` is the layout's (the Hungarian one gives a quote). */
const shiftDigit = (n: number, init: KeyboardEventInit = {}): KeyboardEvent =>
  press("'", { code: `Digit${n}`, shiftKey: true, ...init });

/** A wide page with the second pane on `group`; `wide` flips the width, `prefs` is what the page keeps. */
async function wideBoard(group: string | null = SECOND, lib: Library = library(), options: { open?: (url: string) => void } = {}) {
  const wide = fakeScheme(true);
  const values: PrefValues[] = [];
  const prefs: PagePrefs = memoryPrefs(group ? { secondGroup: group } : {}, (kept) => values.push(kept));
  const mounted = await mount(lib, { wide, prefs, ...options });
  return { ...mounted, wide, prefs, values };
}

afterEach(() => {
  setViewport({ width: 1024, height: 768 });
});

describe('the second pane', () => {
  it('shows from 2800 CSS px on and not below, as the width changes', async () => {
    const { main, wide } = await wideBoard();
    expect(panes(main)).toBe(2);
    expect(part(main, 'page').hasAttribute('data-second')).toBe(true);
    wide.set(false);
    expect(panes(main)).toBe(1);
    expect(part(main, 'page').hasAttribute('data-second')).toBe(false);
    expect(main.querySelector('[data-part="grid-second"]')).toBeNull();
    wide.set(true);
    expect(panes(main)).toBe(2);
  });

  it('follows the width of the window when the host gives no query', async () => {
    setViewport({ width: 2799, height: 1440 });
    const narrow = await mount(library(), { colorScheme: fakeScheme(true), prefs: memoryPrefs({ secondGroup: SECOND }) });
    expect(panes(narrow.main)).toBe(1);
    narrow.stop();
    setViewport({ width: 2800, height: 1440 });
    const wide = await mount(library(), { colorScheme: fakeScheme(true), prefs: memoryPrefs({ secondGroup: SECOND }) });
    expect(panes(wide.main)).toBe(2);
  });

  it('shows the group of the secondGroup preference, next to the first pane, with its title in the border', async () => {
    const { main } = await wideBoard();
    expect(title(main)).toBe('2 Work 30 sites');
    expect(secondTitle(main)).toBe('1 Start 3 sites');
    expect(secondNames(main)).toEqual(['Mail', 'News', 'Note']);
    // the first pane comes first in the page, the second before the side column
    const order = [...part(main, 'page').children].map((node) => (node as HTMLElement).dataset['part']);
    expect(order.slice(0, 3)).toEqual(['pane', 'pane-second', 'side']);
    // a site that is no web address stays a plain tile
    expect(part(main, 'grid-second').querySelector('[data-index="2"]')?.tagName).toBe('DIV');
  });

  it('shows the same view as the first pane: grid, list and compact', async () => {
    for (const layout of ['grid', 'list', 'compact'] as Layout[]) {
      const lib = library();
      const { main } = await wideBoard(SECOND, { ...lib, settings: { ...lib.settings, layout } });
      expect(part(main, 'grid').dataset['layout']).toBe(layout);
      expect(part(main, 'grid-second').dataset['layout']).toBe(layout);
      expect(second(main).dataset['layout']).toBe(layout);
      const header = part(main, 'grid-second').querySelector('[data-part="list-header"]');
      expect(header !== null).toBe(layout === 'list');
      if (layout === 'list') {
        expect(part(main, 'grid-second').querySelector('.ob-address')?.textContent).toBe('mail.example.com');
      }
    }
  });

  it('follows a change of the view through the store, in both panes', async () => {
    const { main, store } = await wideBoard();
    await store.apply('settings.set', { layout: 'compact' });
    await flush();
    expect(part(main, 'grid').dataset['layout']).toBe('compact');
    expect(part(main, 'grid-second').dataset['layout']).toBe('compact');
  });

  it('says how to put a group in it while the preference names none', async () => {
    const { main } = await wideBoard(null);
    expect(secondTitle(main)).toBe('no group');
    expect(part(main, 'empty-second').textContent).toBe('Shift and a number key, a shift-click on a group, or a group dragged here, puts a group here.');
    expect(part(main, 'grid-second').hidden).toBe(true);
  });

  it('says so when its group has no sites', async () => {
    const { main } = await wideBoard('g3');
    expect(secondTitle(main)).toBe('3 Empty 0 sites');
    expect(part(main, 'empty-second').textContent).toBe('No sites in this group yet.');
  });

  it('adds the tab hint to the status line only while it shows', async () => {
    const { main, wide } = await wideBoard();
    expect(hints(main)).toBe(PAGE_HINTS_WIDE);
    wide.set(false);
    expect(hints(main)).toBe(PAGE_HINTS);
  });
});

describe('shift and a number key', () => {
  it('puts that group in the second pane and remembers it as the preference, not in the library', async () => {
    const { main, prefs, values, store } = await wideBoard();
    const before = (await store.load()).history.snapshots.length;
    expect(shiftDigit(2).defaultPrevented).toBe(true);
    expect(secondTitle(main)).toBe('2 Work 30 sites');
    expect(prefs.get('secondGroup')).toBe('g2');
    expect(values.at(-1)).toEqual({ secondGroup: 'g2' });
    // the first pane did not move, and the library has no new snapshot to undo
    expect(title(main)).toBe('2 Work 30 sites');
    expect((await store.load()).history.snapshots.length).toBe(before);
  });

  it('works on the physical key, whatever symbol the layout gives', async () => {
    const { main } = await wideBoard('g2');
    press('!', { code: 'Digit1', shiftKey: true });
    expect(secondTitle(main)).toBe('1 Start 3 sites');
    press('3', { code: 'Digit3', shiftKey: true });
    expect(secondTitle(main)).toBe('3 Empty 0 sites');
  });

  it('leaves alone a group the library does not have, 9, and any other modifier', async () => {
    const { main, prefs } = await wideBoard();
    expect(shiftDigit(5).defaultPrevented).toBe(false);
    expect(shiftDigit(9).defaultPrevented).toBe(false);
    expect(shiftDigit(2, { ctrlKey: true }).defaultPrevented).toBe(false);
    expect(shiftDigit(2, { altKey: true }).defaultPrevented).toBe(false);
    expect(prefs.get('secondGroup')).toBe(SECOND);
    expect(secondTitle(main)).toBe('1 Start 3 sites');
  });

  it('does nothing below 2800 px, and in a text field', async () => {
    const { main, wide, prefs } = await wideBoard();
    wide.set(false);
    expect(shiftDigit(2).defaultPrevented).toBe(false);
    wide.set(true);
    const input = document.createElement('input');
    main.append(input);
    press("'", { code: 'Digit2', shiftKey: true }, input);
    expect(prefs.get('secondGroup')).toBe(SECOND);
  });

  it('keeps the plain number keys for the first pane', async () => {
    const { main } = await wideBoard();
    press('1');
    expect(title(main)).toBe('1 Start 3 sites');
    expect(secondTitle(main)).toBe('1 Start 3 sites');
    press('3');
    expect(title(main)).toBe('3 Empty 0 sites');
    expect(secondTitle(main)).toBe('1 Start 3 sites');
  });
});

describe('tab', () => {
  it('moves the focus between the panes and says so in the titles', async () => {
    const { main } = await wideBoard();
    expect(focusOn(main)).toBe('first');
    expect(second(main).hasAttribute('data-active')).toBe(false);
    expect(title(main)).toBe('2 Work 30 sites');
    expect(rawSecondTitle(main)).toBe('1 Start 3 sites · tab to focus');
    expect(press('Tab').defaultPrevented).toBe(true);
    expect(focusOn(main)).toBe('second');
    expect(second(main).hasAttribute('data-active')).toBe(true);
    expect(title(main)).toBe('2 Work 30 sites · tab to focus');
    expect(rawSecondTitle(main)).toBe('1 Start 3 sites');
    press('Tab');
    expect(focusOn(main)).toBe('first');
    expect(rawSecondTitle(main)).toBe('1 Start 3 sites · tab to focus');
  });

  it('ignores a held key, so the focus does not flicker', async () => {
    const { main } = await wideBoard();
    expect(press('Tab', { repeat: true }).defaultPrevented).toBe(true);
    expect(focusOn(main)).toBe('first');
  });

  it('is the browser\'s below 2800 px, with Shift, in a text field and in the side column', async () => {
    const { main, wide } = await wideBoard();
    expect(press('Tab', { shiftKey: true }).defaultPrevented).toBe(false);
    const input = document.createElement('input');
    main.append(input);
    expect(press('Tab', {}, input).defaultPrevented).toBe(false);
    expect(press('Tab', {}, part(main, 'side')).defaultPrevented).toBe(false);
    expect(focusOn(main)).toBe('first');
    wide.set(false);
    expect(press('Tab').defaultPrevented).toBe(false);
  });

  it('leaves the focus on the first pane when the page gets narrow and wide again: the focus is page state', async () => {
    const { main, wide } = await wideBoard();
    press('Tab');
    expect(focusOn(main)).toBe('second');
    wide.set(false);
    expect(part(main, 'pane').hasAttribute('data-active')).toBe(true);
    wide.set(true);
    expect(focusOn(main)).toBe('first');
  });

  it('keeps the focus out of the preferences and the library', async () => {
    const { prefs, values, store } = await wideBoard();
    const before = (await store.load()).history.snapshots.length;
    press('Tab');
    expect(prefs.get('secondGroup')).toBe(SECOND);
    expect(values).toEqual([]);
    expect((await store.load()).history.snapshots.length).toBe(before);
  });

  it('is the group editor\'s in edit mode, and edit mode takes the focus back to the first pane', async () => {
    const { main } = await wideBoard();
    press('Tab');
    expect(focusOn(main)).toBe('second');
    press('e');
    expect(part(main, 'page').hasAttribute('data-edit')).toBe(true);
    expect(focusOn(main)).toBe('first');
    // the group editor takes the key (sites and groups), not the second pane
    expect(press('Tab').defaultPrevented).toBe(true);
    expect(part(main, 'page').hasAttribute('data-groups-focus')).toBe(true);
    expect(focusOn(main)).toBe('first');
    // no hint in either title, nothing to focus
    expect(title(main)).toBe('2 Work 30 sites · edit mode');
    expect(rawSecondTitle(main)).toBe('1 Start 3 sites');
    press('Escape');
    expect(press('Tab').defaultPrevented).toBe(true);
    expect(focusOn(main)).toBe('second');
  });

  it('still lets shift and a number key choose in edit mode', async () => {
    const { main } = await wideBoard();
    press('e');
    shiftDigit(3);
    expect(secondTitle(main)).toBe('3 Empty 0 sites');
  });
});

describe('the jump codes', () => {
  const shown = (main: HTMLElement): boolean => part(main, 'page').hasAttribute('data-codes');

  it('act on the first pane while it has the focus, and show on its tiles only', async () => {
    const opened: string[] = [];
    const { main } = await wideBoard(SECOND, library(), { open: (url) => opened.push(url) });
    press('f');
    expect(shown(main)).toBe(true);
    // Work has 30 sites: two-letter codes
    expect(part(main, 'grid').querySelector('[data-index="0"] .ob-code')?.textContent).toBe('aa');
    press('a');
    press('s');
    expect(opened).toEqual(['https://site2.example.com/']);
    expect(shown(main)).toBe(false);
  });

  it('act on the second pane once it has the focus', async () => {
    const opened: string[] = [];
    const { main } = await wideBoard(SECOND, library(), { open: (url) => opened.push(url) });
    press('Tab');
    press('f');
    expect(shown(main)).toBe(true);
    expect([...part(main, 'grid-second').querySelectorAll('.ob-code')].map((node) => node.textContent)).toEqual(['a', 's', 'd']);
    press('s');
    expect(opened).toEqual(['https://news.example.org/']);
    expect(shown(main)).toBe(false);
  });

  it('dim the tiles the typed letters leave out in the focused pane only', async () => {
    const { main } = await wideBoard(SECOND, library(), { open: () => undefined });
    press('f');
    press('s');
    expect(part(main, 'grid').querySelectorAll('.ob-tile.off')).toHaveLength(26);
    expect(part(main, 'grid-second').querySelectorAll('.ob-tile.off')).toHaveLength(0);
  });

  it('do not start on a focused pane that has no sites, and stop when its group goes empty', async () => {
    const { main } = await wideBoard('g3');
    press('Tab');
    press('f');
    expect(shown(main)).toBe(false);
    press('Tab');
    press('f');
    expect(shown(main)).toBe(true);
    shiftDigit(3);
    press('Tab');
    expect(shown(main)).toBe(false);
  });

  it('open a site behind this tab with Shift, in the second pane too', async () => {
    const opened: string[] = [];
    const { main } = await mountBehind(opened);
    press('Tab');
    press('f');
    press('A', { shiftKey: true });
    expect(opened).toEqual(['behind https://mail.example.com/']);
    expect(shown(main)).toBe(false);
  });
});

/** A wide board with the second pane on Start and a host that can open behind. */
async function mountBehind(opened: string[]) {
  const wide = fakeScheme(true);
  const mounted = await mount(library(), {
    wide,
    prefs: memoryPrefs({ secondGroup: SECOND }),
    open: (url) => opened.push(`front ${url}`),
    openBehind: (url) => opened.push(`behind ${url}`),
  });
  return mounted;
}

describe('a deleted group', () => {
  it('sets the preference to null and leaves the pane without a group', async () => {
    const { main, store, prefs, values } = await wideBoard('g3');
    expect(secondTitle(main)).toBe('3 Empty 0 sites');
    await store.apply('group.remove', { group: 'g3' });
    await flush();
    expect(prefs.get('secondGroup')).toBeNull();
    expect(values.at(-1)).toEqual({ secondGroup: null });
    expect(secondTitle(main)).toBe('no group');
    expect(panes(main)).toBe(2);
  });

  it('does so below 2800 px as well, so a wide page later does not show a ghost', async () => {
    const { main, store, prefs, wide } = await wideBoard('g3');
    wide.set(false);
    await store.apply('group.remove', { group: 'g3' });
    await flush();
    expect(prefs.get('secondGroup')).toBeNull();
    wide.set(true);
    expect(secondTitle(main)).toBe('no group');
  });

  it('drops a preference the library never had', async () => {
    const { main, prefs } = await wideBoard('g9');
    expect(prefs.get('secondGroup')).toBeNull();
    expect(secondTitle(main)).toBe('no group');
  });

  it('keeps the preference when another group goes', async () => {
    const { store, prefs } = await wideBoard('g1');
    await store.apply('group.remove', { group: 'g3' });
    await flush();
    expect(prefs.get('secondGroup')).toBe('g1');
  });

  it('follows the group when it is renamed or gains a site', async () => {
    const { main, store } = await wideBoard('g1');
    await store.apply('group.rename', { group: 'g1', name: 'Home' });
    await flush();
    expect(secondTitle(main)).toBe('1 Home 3 sites');
    expect(names(main)).toHaveLength(30);
  });
});

describe('the groups pane', () => {
  const rows = (main: HTMLElement): HTMLElement[] => [...part(main, 'group-list').querySelectorAll<HTMLElement>('.ob-grow')];
  const marked = (main: HTMLElement): boolean[] => rows(main).map((row) => row.hasAttribute('data-second'));

  it('marks the group of the second pane apart from the group in view, only while the pane shows', async () => {
    const { main, wide } = await wideBoard();
    // Work is in view (data-active, the bar), Start is in the second pane (data-second, the mark)
    expect(rows(main).map((row) => row.hasAttribute('data-active'))).toEqual([false, true, false]);
    expect(marked(main)).toEqual([true, false, false]);
    expect(rows(main).map((row) => row.querySelector('.ob-grow-mark')?.textContent ?? null)).toEqual(['◨', null, null]);
    expect(rows(main)[0]?.querySelector('.ob-grow-count')?.textContent).toBe('3 ◨');
    wide.set(false);
    expect(marked(main)).toEqual([false, false, false]);
    wide.set(true);
    expect(marked(main)).toEqual([true, false, false]);
  });

  it('follows the group the second pane is given, and marks none while it has none', async () => {
    const { main } = await wideBoard(null);
    expect(marked(main)).toEqual([false, false, false]);
    shiftDigit(3);
    expect(marked(main)).toEqual([false, false, true]);
    expect(rows(main)[2]?.querySelector('.ob-grow-count')?.textContent).toBe('empty ◨');
  });

  it('marks the group in view too when both panes show it', async () => {
    const { main } = await wideBoard('g2');
    expect(rows(main).map((row) => [row.hasAttribute('data-active'), row.hasAttribute('data-second')])).toEqual([
      [false, false],
      [true, true],
      [false, false],
    ]);
  });
});

describe('the split preference', () => {
  /** A page of this width, the preference as given. */
  async function board(width: boolean, split?: 'auto' | 'on' | 'off', lib: Library = library()) {
    const wide = fakeScheme(width);
    const values: PrefValues[] = [];
    const prefs: PagePrefs = memoryPrefs({ secondGroup: SECOND, ...(split && { split }) }, (kept) => values.push(kept));
    const mounted = await mount(lib, { wide, prefs });
    return { ...mounted, wide, prefs, values };
  }

  it('is auto at first: two panes only while the page is wide', async () => {
    const { main, wide, prefs } = await board(false);
    expect(prefs.get('split')).toBeUndefined();
    expect(panes(main)).toBe(1);
    wide.set(true);
    expect(panes(main)).toBe(2);
  });

  it('on shows two panes at any width, off shows one at any width', async () => {
    const narrow = await board(false, 'on');
    expect(panes(narrow.main)).toBe(2);
    expect(part(narrow.main, 'page').hasAttribute('data-second')).toBe(true);
    expect(secondNames(narrow.main)).toEqual(['Mail', 'News', 'Note']);
    expect(hints(narrow.main)).toBe(PAGE_HINTS_WIDE.replace('split auto', 'split on'));
    narrow.wide.set(true);
    expect(panes(narrow.main)).toBe(2);
    narrow.stop();
    const wide = await board(true, 'off');
    expect(panes(wide.main)).toBe(1);
    expect(hints(wide.main)).toBe(PAGE_HINTS.replace('split auto', 'split off'));
    expect(press('Tab').defaultPrevented).toBe(false);
    expect(shiftDigit(2).defaultPrevented).toBe(false);
    wide.wide.set(false);
    expect(panes(wide.main)).toBe(1);
  });

  it('goes round auto, on, off with the p key, and keeps each in the preferences only', async () => {
    const { main, prefs, values, store } = await board(false);
    const before = (await store.load()).history.snapshots.length;
    expect(press('p').defaultPrevented).toBe(true);
    expect(prefs.get('split')).toBe('on');
    expect(panes(main)).toBe(2);
    press('p');
    expect(prefs.get('split')).toBe('off');
    expect(panes(main)).toBe(1);
    press('p');
    expect(prefs.get('split')).toBe('auto');
    expect(values.map((kept) => kept.split)).toEqual(['on', 'off', 'auto']);
    // no held repeat, no modifier
    press('p', { repeat: true });
    press('p', { ctrlKey: true });
    expect(prefs.get('split')).toBe('auto');
    expect((await store.load()).history.snapshots.length).toBe(before);
  });

  it('is a button in the status line, which does what the key does', async () => {
    const { main, prefs } = await board(false);
    click(hint(main, 'p'));
    expect(prefs.get('split')).toBe('on');
    expect(hint(main, 'p').textContent).toBe('psplit on');
    expect(panes(main)).toBe(2);
  });

  it('never reaches the library, a snapshot or an export', async () => {
    const { main, store, prefs } = await board(false);
    const before = (await store.load()).history.snapshots.length;
    press('p');
    await flush();
    const state = await store.load();
    expect(prefs.get('split')).toBe('on');
    expect(state.history.snapshots).toHaveLength(before);
    expect(JSON.stringify(state)).not.toContain('"split"');
    expect(writeLibraryFile(state.library)).not.toContain('split');
    expect(panes(main)).toBe(2);
  });
});

describe('m and tab: the keyboard way to the other pane', () => {
  const watchApply = (store: { apply: (id: string, params?: unknown, options?: ApplyOptions) => Promise<unknown> }): unknown[][] => {
    const calls: unknown[][] = [];
    const apply = store.apply.bind(store);
    store.apply = (id, params, options) => {
      calls.push([id, params, options]);
      return apply(id, params, options);
    };
    return calls;
  };

  it('sends the cursor\'s site to the end of the other pane\'s group: one command, one snapshot, one undo', async () => {
    const { main, store } = await wideBoard();
    const calls = watchApply(store);
    const before = (await store.load()).history.snapshots.length;
    press('e');
    press('m');
    expect(hints(main)).toBe('1-3 to group · tab other pane · esc cancel');
    expect(press('Tab').defaultPrevented).toBe(true);
    await flush();
    expect(calls).toEqual([['site.move', { site: 's10', group: 'g1', to: 3 }, { alone: true }]]);
    expect(secondNames(main)).toEqual(['Mail', 'News', 'Note', 'Site 1']);
    expect(names(main)).toHaveLength(29);
    expect((await store.load()).history.snapshots.length).toBe(before + 1);
    // `m` is over, and tab is the group editor's again
    expect(hints(main)).toContain('↵ grab');
    press('u');
    await flush();
    expect(secondNames(main)).toEqual(['Mail', 'News', 'Note']);
    expect(names(main)).toHaveLength(30);
  });

  it('is a button in the status line, and shows only while another group is in the other pane', async () => {
    const { main, store } = await wideBoard();
    const calls = watchApply(store);
    press('e');
    press('m');
    click(hint(main, 'tab'));
    await flush();
    expect(calls).toHaveLength(1);
    // the group in view in both panes: nowhere to go
    press('e');
    press('Escape');
    shiftDigit(2);
    press('e');
    press('m');
    expect(hints(main)).toBe('1-3 to group · esc cancel');
    press('Tab');
    await flush();
    expect(calls).toHaveLength(1);
  });

  it('leaves tab to the group editor when m is not waiting, and the number keys working as before', async () => {
    const { main, store } = await wideBoard();
    const calls = watchApply(store);
    press('e');
    expect(press('Tab').defaultPrevented).toBe(true);
    expect(part(main, 'page').hasAttribute('data-groups-focus')).toBe(true);
    press('Tab');
    press('m');
    press('1');
    await flush();
    expect(calls).toEqual([['site.move', { site: 's10', group: 'g1', to: 3 }, { alone: true }]]);
  });

  it('works at a narrow width with the split on', async () => {
    const wide = fakeScheme(false);
    const prefs: PagePrefs = memoryPrefs({ secondGroup: SECOND, split: 'on' });
    const { main } = await mount(library(), { wide, prefs });
    press('e');
    press('m');
    press('Tab');
    await flush();
    expect(secondNames(main)).toEqual(['Mail', 'News', 'Note', 'Site 1']);
  });
});
