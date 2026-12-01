// @vitest-environment happy-dom
import { emptyHistory, record } from '@omaboard/core';
import type { History } from '@omaboard/core';
import { MemoryStore } from '@omaboard/store';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { sourceText, whenText } from '../src/restore-panel';
import { library } from './library';
import { click, flush, hints, mount, names, part, press, title } from './mount';

// Undo, redo and the restore panel, seen as a user does: keys and clicks on the page, then what the store holds.
// The clock is fixed (only `Date`, so timers still run) and moves when a test says so.

const at = (h: number, m: number, s = 0): number => new Date(2026, 11, 1, h, m, s).getTime();

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(at(14, 0));
});

afterEach(() => {
  vi.useRealTimers();
});

const agent = { kind: 'agent', key: 'claude', ownerScope: false } as const;

/** Removes a site, as its own snapshot, `minutes` after the last thing the test did. */
async function change(store: MemoryStore, site: string, minutes = 5): Promise<void> {
  vi.setSystemTime(Date.now() + minutes * 60_000);
  await store.apply('site.remove', { site }, { alone: true });
}

/** A board on the Start group (Mail, News, Note), at 14:00. */
async function start() {
  const mounted = await mount(library());
  press('1');
  return mounted;
}

const rows = (main: HTMLElement): HTMLElement[] => [...part(main, 'snapshots').querySelectorAll<HTMLElement>('.ob-snap')];
const text = (node: Element | null | undefined): string => node?.textContent ?? '';
const selected = (main: HTMLElement): string => text(part(main, 'snapshots').querySelector('[aria-selected="true"] .ob-snap-summary'));
const changes = (main: HTMLElement): string[] => [...part(main, 'restore-changes').children].map((node) => text(node));
const panelOpen = (main: HTMLElement): boolean => main.querySelector('[data-part="restore"]') !== null;

describe('undo and redo', () => {
  it('takes the last change back with u, and brings it back with shift u', async () => {
    const { main, store } = await start();
    await change(store, 's1');
    await flush();
    expect(names(main)).toEqual(['News', 'Note']);
    expect(press('u').defaultPrevented).toBe(true);
    await flush();
    expect(names(main)).toEqual(['Mail', 'News', 'Note']);
    expect(title(main)).toBe('1 Start 3 sites');
    expect(press('U', { shiftKey: true }).defaultPrevented).toBe(true);
    await flush();
    expect(names(main)).toEqual(['News', 'Note']);
  });

  it('goes through the store, and each step keeps a snapshot of its own', async () => {
    const { store } = await start();
    await change(store, 's1');
    const undo = vi.spyOn(store, 'undo');
    const redo = vi.spyOn(store, 'redo');
    press('u');
    await flush();
    press('U', { shiftKey: true });
    await flush();
    expect(undo).toHaveBeenCalledOnce();
    expect(redo).toHaveBeenCalledOnce();
    const { snapshots } = (await store.load()).history;
    expect(snapshots.map((snapshot) => snapshot.cause)).toEqual(['redo', 'undo', 'change', 'start']);
  });

  it('works in edit mode too, and leaves edit mode on', async () => {
    const { main, store } = await start();
    press('e');
    await change(store, 's2');
    await flush();
    expect(names(main)).toEqual(['Mail', 'Note']);
    expect(press('u').defaultPrevented).toBe(true);
    await flush();
    expect(names(main)).toEqual(['Mail', 'News', 'Note']);
    expect(part(main, 'page').hasAttribute('data-edit')).toBe(true);
    expect(hints(main)).toContain('↵ grab');
  });

  it('undoes an edit the page made, the whole of it', async () => {
    const { main } = await start();
    press('e');
    press('x');
    press('x');
    await flush();
    expect(names(main)).toEqual(['News', 'Note']);
    press('u');
    await flush();
    expect(names(main)).toEqual(['Mail', 'News', 'Note']);
  });

  it('takes back to-do edits made in the pane, and brings them back', async () => {
    const { main, store } = await start();
    const entry = part(main, 'todo-entry') as HTMLInputElement;
    entry.value = 'Pay the invoice';
    press('Enter', {}, entry);
    await flush();
    const items = (): string[] => [...part(main, 'todo-list').querySelectorAll('.ob-todo-text')].map((node) => text(node));
    expect(items()).toEqual(['Pay the invoice']);
    // the focus leaves the entry, as Escape in it does
    entry.blur();
    press('u');
    await flush();
    expect(items()).toEqual([]);
    expect((await store.load()).library.todos).toEqual([]);
    press('U', { shiftKey: true });
    await flush();
    expect(items()).toEqual(['Pay the invoice']);
    click(part(main, 'todo-list').querySelector('.ob-todo-item'));
    await flush();
    expect((await store.load()).library.todos[0]?.done).toBe(true);
    press('u');
    await flush();
    expect((await store.load()).library.todos[0]?.done).toBe(false);
  });

  it('takes an import back', async () => {
    const { main, store } = await mount();
    const first = title(main);
    const exported = await store.apply('library.export', {});
    await store.apply('group.rename', { group: (await store.load()).library.groups[1]?.id, name: 'Elsewhere' }, { alone: true });
    await flush();
    const renamed = title(main);
    expect(renamed).toContain('Elsewhere');
    await store.apply('library.import', { text: String(exported.value) }, { alone: true });
    await flush();
    expect(title(main)).toBe(first);
    press('u');
    await flush();
    expect(title(main)).toBe(renamed);
    press('U', { shiftKey: true });
    await flush();
    expect(title(main)).toBe(first);
  });

  it('does nothing, and says nothing, when there is nothing to take back or bring back', async () => {
    const { main, store } = await start();
    const before = (await store.load()).history.snapshots.length;
    expect(press('u').defaultPrevented).toBe(true);
    expect(press('U', { shiftKey: true }).defaultPrevented).toBe(true);
    await flush();
    expect((await store.load()).history.snapshots).toHaveLength(before);
    expect(names(main)).toEqual(['Mail', 'News', 'Note']);
  });

  it('leaves u to a text field, a held modifier and a held key', async () => {
    const { main, store } = await start();
    await change(store, 's1');
    await flush();
    const field = document.createElement('input');
    main.append(field);
    expect(press('u', {}, field).defaultPrevented).toBe(false);
    expect(press('u', { ctrlKey: true }).defaultPrevented).toBe(false);
    expect(press('u', { repeat: true }).defaultPrevented).toBe(false);
    await flush();
    expect(names(main)).toEqual(['News', 'Note']);
  });

  it('is a letter of the jump codes while they show, and undoes nothing then', async () => {
    const { main, store } = await start();
    await change(store, 's1');
    await flush();
    press('f');
    press('u');
    await flush();
    expect(names(main)).toEqual(['News', 'Note']);
  });

  it('names the key in the status line', async () => {
    const { main } = await start();
    expect(hints(main)).toBe('/ search · 1-3 group · f jump · e edit · n new site · t to-do · u undo');
  });

  it('logs a failed step and keeps the page', async () => {
    const { main, store } = await start();
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    vi.spyOn(store, 'undo').mockRejectedValue(new Error('storage is full'));
    press('u');
    await flush();
    expect(error).toHaveBeenCalledOnce();
    expect(names(main)).toEqual(['Mail', 'News', 'Note']);
    error.mockRestore();
  });
});

describe('the restore panel', () => {
  it('opens with shift r and lists the snapshots, newest first, with their source, cause and time', async () => {
    const { main, store } = await start();
    await change(store, 's1');
    vi.setSystemTime(at(14, 12, 30));
    await store.apply('site.update', { site: 's2', name: 'Press' }, { by: agent, alone: true });
    vi.setSystemTime(at(14, 20));
    await flush();
    expect(press('R', { shiftKey: true }).defaultPrevented).toBe(true);
    expect(panelOpen(main)).toBe(true);
    expect(text(part(main, 'restore').querySelector('.ob-window-title'))).toBe('restore');
    expect(text(part(main, 'restore-count'))).toBe('3 snapshots');
    expect(rows(main).map((row) => text(row.querySelector('.ob-snap-when')))).toEqual(['14:12:30', '14:05:00', '14:05:00']);
    expect(rows(main).map((row) => text(row.querySelector('.ob-snap-ago')))).toEqual(['7 min ago', '15 min ago', '15 min ago']);
    expect(rows(main).map((row) => text(row.querySelector('.ob-snap-who')))).toEqual(['agent claude · change', 'you · change', 'you · start']);
    expect(rows(main).map((row) => text(row.querySelector('.ob-snap-sites')))).toEqual(['32 sites', '32 sites', '33 sites']);
    expect(rows(main).map((row) => text(row.querySelector('.ob-snap-summary')))).toEqual([
      'now · edited Press in Start',
      '-Mail in Start',
      'starting point',
    ]);
  });

  it('puts the cursor on the snapshot before the newest and previews what restoring it changes', async () => {
    const { main, store } = await start();
    await change(store, 's1');
    await change(store, 's2');
    await flush();
    press('R', { shiftKey: true });
    expect(selected(main)).toBe('-Mail in Start');
    expect(text(part(main, 'restore-head'))).toBe('14:05:00 · you · change');
    expect(changes(main)).toEqual(['+News in Start']);
    press('ArrowDown');
    expect(selected(main)).toBe('starting point');
    expect(changes(main)).toEqual(['+2 sites in Start']);
    press('ArrowDown');
    expect(selected(main)).toBe('starting point');
    press('Home');
    expect(selected(main)).toBe('now · -News in Start');
    expect(changes(main)).toEqual(['this is the library as it is now.']);
    press('End');
    expect(selected(main)).toBe('starting point');
    press('ArrowUp');
    expect(selected(main)).toBe('-Mail in Start');
  });

  it('selects a snapshot by a click', async () => {
    const { main, store } = await start();
    await change(store, 's1');
    await change(store, 's2');
    await flush();
    press('R', { shiftKey: true });
    click(rows(main)[2]);
    expect(selected(main)).toBe('starting point');
    expect(rows(main)[2]?.getAttribute('aria-selected')).toBe('true');
    expect(part(main, 'snapshots').getAttribute('aria-activedescendant')).toBe(rows(main)[2]?.id);
  });

  it('restores with Enter through the store, adds a snapshot, and the restore can be undone', async () => {
    const { main, store } = await start();
    await change(store, 's1');
    await change(store, 's2');
    await flush();
    press('R', { shiftKey: true });
    press('ArrowDown');
    const restore = vi.spyOn(store, 'restore');
    press('Enter');
    await flush();
    expect(restore).toHaveBeenCalledWith(1);
    expect(panelOpen(main)).toBe(false);
    expect(names(main)).toEqual(['Mail', 'News', 'Note']);
    const { snapshots } = (await store.load()).history;
    expect(snapshots.map((snapshot) => snapshot.cause)).toEqual(['restore', 'change', 'change', 'start']);
    expect(snapshots[0]?.summary).toBe('restored: +2 sites in Start');
    press('u');
    await flush();
    expect(names(main)).toEqual(['Note']);
  });

  it('restores with the button too', async () => {
    const { main, store } = await start();
    await change(store, 's1');
    await flush();
    press('R', { shiftKey: true });
    click(part(main, 'restore-submit'));
    await flush();
    expect(panelOpen(main)).toBe(false);
    expect(names(main)).toEqual(['Mail', 'News', 'Note']);
  });

  it('does not restore the library as it is', async () => {
    const { main, store } = await start();
    await change(store, 's1');
    await flush();
    press('R', { shiftKey: true });
    press('Home');
    const restore = vi.spyOn(store, 'restore');
    expect(part(main, 'restore-submit').hasAttribute('disabled')).toBe(true);
    press('Enter');
    await flush();
    expect(restore).not.toHaveBeenCalled();
    expect(panelOpen(main)).toBe(true);
  });

  it('says so when a snapshot reads like the library as it is now', async () => {
    const { main, store } = await start();
    await change(store, 's1');
    await store.undo();
    await flush();
    press('R', { shiftKey: true });
    // the snapshots: undone (now), change, start; the start is the library as it is, only the change differs
    press('End');
    expect(changes(main)).toEqual(['nothing: the library already reads like this.']);
    expect(part(main, 'restore-submit').hasAttribute('disabled')).toBe(true);
  });

  it('shows what a refused restore says, as text, and stays open', async () => {
    const { main, store } = await start();
    await change(store, 's1');
    await flush();
    press('R', { shiftKey: true });
    vi.spyOn(store, 'restore').mockRejectedValue(new Error('snapshot: no snapshot 1'));
    press('Enter');
    await flush();
    expect(panelOpen(main)).toBe(true);
    expect(text(part(main, 'restore-error'))).toBe('snapshot: no snapshot 1');
    expect(part(main, 'restore-error').hidden).toBe(false);
    press('ArrowDown');
    press('ArrowUp');
    expect(part(main, 'restore-error').hidden).toBe(true);
  });

  it('shows what a thrown thing that is no error says', async () => {
    const { main, store } = await start();
    await change(store, 's1');
    await flush();
    press('R', { shiftKey: true });
    vi.spyOn(store, 'restore').mockRejectedValue('no space');
    press('Enter');
    await flush();
    expect(text(part(main, 'restore-error'))).toBe('no space');
  });

  it('closes with Escape, shift r, the close button or a click outside the window', async () => {
    const { main, store } = await start();
    await change(store, 's1');
    await flush();
    for (const close of [() => press('Escape'), () => press('R', { shiftKey: true }), () => click(part(main, 'restore-close')), () => click(part(main, 'restore-scrim'))]) {
      press('R', { shiftKey: true });
      expect(panelOpen(main)).toBe(true);
      close();
      expect(panelOpen(main)).toBe(false);
    }
    // a click inside the window does not close it
    press('R', { shiftKey: true });
    click(part(main, 'restore'));
    expect(panelOpen(main)).toBe(true);
  });

  it('is the only part of the page that hears keys while it is open', async () => {
    const { main, store } = await start();
    await change(store, 's1');
    await flush();
    press('R', { shiftKey: true });
    for (const key of ['e', 'n', 'u', 'v', '/', 'f', '2', 'r']) press(key);
    expect(part(main, 'page').hasAttribute('data-edit')).toBe(false);
    expect(main.querySelector('[data-part="window"]')).toBeNull();
    expect(names(main)).toEqual(['News', 'Note']);
    expect(title(main)).toBe('1 Start 2 sites');
    expect(part(main, 'page').hasAttribute('data-codes')).toBe(false);
    expect(panelOpen(main)).toBe(true);
    expect([...part(main, 'restore').querySelectorAll('.ob-window-keys .ob-hint')].map((hint) => [...hint.children].map((node) => text(node)).join(' ')).join(' · ')).toBe('↑↓ choose · ↵ restore · esc close');
    press('Escape');
    expect(hints(main)).toBe('/ search · 1-3 group · f jump · e edit · n new site · t to-do · u undo');
  });

  it('does not take plain r, in or out of edit mode', async () => {
    const { main, store } = await start();
    await change(store, 's1');
    await flush();
    expect(press('r').defaultPrevented).toBe(false);
    expect(panelOpen(main)).toBe(false);
    press('e');
    press('r');
    expect(panelOpen(main)).toBe(false);
    expect(main.querySelector('[data-part="window"]')).not.toBeNull();
  });

  it('opens from edit mode with shift r, and edit mode is still on after it', async () => {
    const { main, store } = await start();
    await change(store, 's1');
    await flush();
    press('e');
    press('R', { shiftKey: true });
    expect(panelOpen(main)).toBe(true);
    press('Escape');
    expect(part(main, 'page').hasAttribute('data-edit')).toBe(true);
  });

  it('leaves shift r to a text field, a held modifier and a held key, and opens nothing in a site window', async () => {
    const { main } = await start();
    const field = document.createElement('input');
    main.append(field);
    expect(press('R', { shiftKey: true }, field).defaultPrevented).toBe(false);
    expect(press('R', { shiftKey: true, ctrlKey: true }).defaultPrevented).toBe(false);
    expect(press('R', { shiftKey: true, repeat: true }).defaultPrevented).toBe(false);
    press('n');
    press('R', { shiftKey: true });
    expect(panelOpen(main)).toBe(false);
  });

  it('follows the store while it is open: a change by an agent shows at once, the cursor stays', async () => {
    const { main, store } = await start();
    await change(store, 's1');
    await flush();
    press('R', { shiftKey: true });
    expect(rows(main)).toHaveLength(2);
    expect(selected(main)).toBe('starting point');
    await store.apply('site.update', { site: 's2', description: 'The news' }, { by: agent, alone: true });
    await flush();
    expect(rows(main)).toHaveLength(3);
    expect(selected(main)).toBe('starting point');
    expect(text(rows(main)[0]?.querySelector('.ob-snap-who'))).toBe('agent claude · change');
    expect(text(part(main, 'restore-count'))).toBe('3 snapshots');
  });

  it('moves the cursor when the snapshot under it is let go', async () => {
    const { main } = await start();
    const history = (n: number): History => {
      let kept = emptyHistory();
      let lib = library();
      for (let i = 0; i < n; i += 1) {
        lib = { ...lib, todos: [...lib.todos, { id: `t${i}`, text: `todo ${i}`, done: false }] };
        kept = record(kept, lib, { source: { kind: 'user' }, at: Date.now() + i * 10_000, alone: true });
      }
      return kept;
    };
    // a panel of its own on a history that later loses the snapshot under the cursor
    const { RestorePanel } = await import('../src/restore-panel');
    let done = 0;
    const panel = new RestorePanel({ doc: document, parent: main, history: history(3), restore: () => Promise.resolve(undefined), done: () => (done += 1) });
    expect(text(main.querySelector('[aria-selected="true"] .ob-snap-summary'))).toContain('+todo todo 1');
    panel.update({ ...history(3), snapshots: history(3).snapshots.slice(0, 1) });
    expect(main.querySelectorAll('.ob-snap')).toHaveLength(1);
    expect(text(main.querySelector('[aria-selected="true"] .ob-snap-summary'))).toContain('now');
    panel.update(emptyHistory());
    expect(text(main.querySelector('[data-part="restore-head"]'))).toBe('no snapshots yet.');
    expect(main.querySelector('[data-part="restore-submit"]')?.hasAttribute('disabled')).toBe(true);
    panel.close();
    panel.close();
    panel.update(history(2));
    expect(done).toBe(1);
    expect(main.querySelector('[data-part="restore"]')).toBeNull();
  });

  it('keeps Tab inside the panel and gives the focus back when it closes', async () => {
    const { main, store } = await start();
    await change(store, 's1');
    await flush();
    const before = document.createElement('button');
    main.append(before);
    before.focus();
    press('R', { shiftKey: true });
    const list = part(main, 'snapshots');
    const close = part(main, 'restore-close');
    const submit = part(main, 'restore-submit');
    expect(document.activeElement).toBe(list);
    submit.focus();
    expect(press('Tab', {}, submit).defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(close);
    expect(press('Tab', { shiftKey: true }, close).defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(submit);
    // Tab in the middle is the browser's
    list.focus();
    expect(press('Tab', {}, list).defaultPrevented).toBe(false);
    press('Escape');
    expect(document.activeElement).toBe(before);
  });

  it('lets Enter press the button that has the focus', async () => {
    const { main, store } = await start();
    await change(store, 's1');
    await flush();
    press('R', { shiftKey: true });
    const restore = vi.spyOn(store, 'restore');
    const target = part(main, 'restore-close');
    target.focus();
    expect(press('Enter', {}, target).defaultPrevented).toBe(false);
    expect(restore).not.toHaveBeenCalled();
    expect(press('Enter', { repeat: true }).defaultPrevented).toBe(false);
  });

  it('draws names from the library and from agents as text, never as markup', async () => {
    const { main, store } = await start();
    await store.apply('site.update', { site: 's1', name: '<b>bold</b>' }, { by: { kind: 'agent', key: '<i>key</i>', ownerScope: false }, alone: true });
    await flush();
    press('R', { shiftKey: true });
    expect(main.querySelector('.ob-restore b, .ob-restore i')).toBeNull();
    expect(text(rows(main)[0]?.querySelector('.ob-snap-who'))).toBe('agent <i>key</i> · change');
    expect(text(rows(main)[0]?.querySelector('.ob-snap-summary'))).toBe('now · edited <b>bold</b> in Start');
  });

  it('is not opened by a store that keeps no snapshot, and closes with the board', async () => {
    const { main, store, stop } = await start();
    await change(store, 's1');
    await flush();
    press('R', { shiftKey: true });
    stop();
    expect(panelOpen(main)).toBe(false);
  });
});

describe('when and who', () => {
  const now = at(14, 30, 0);

  it('reads the clock, with the date in front when it was not today', () => {
    expect(whenText(at(9, 5, 7), now).clock).toBe('09:05:07');
    expect(whenText(new Date(2026, 10, 30, 23, 59, 1).getTime(), now).clock).toBe('2026-11-30 23:59:01');
    expect(whenText(new Date(2025, 11, 1, 14, 30, 0).getTime(), now).clock).toBe('2025-12-01 14:30:00');
  });

  it('says how long ago, in the coarsest unit that is a whole one', () => {
    const ago = (seconds: number): string => whenText(now - seconds * 1000, now).ago;
    expect(ago(0)).toBe('just now');
    expect(ago(4)).toBe('just now');
    expect(ago(5)).toBe('5 s ago');
    expect(ago(59)).toBe('59 s ago');
    expect(ago(60)).toBe('1 min ago');
    expect(ago(3599)).toBe('59 min ago');
    expect(ago(3600)).toBe('1 h ago');
    expect(ago(86_399)).toBe('23 h ago');
    expect(ago(86_400)).toBe('1 d ago');
    expect(ago(5 * 86_400)).toBe('5 d ago');
    // a clock that runs behind the snapshot's is no negative time
    expect(whenText(now + 60_000, now).ago).toBe('just now');
  });

  it('names the user and an agent', () => {
    expect(sourceText({ kind: 'user' })).toBe('you');
    expect(sourceText({ kind: 'agent', key: 'claude' })).toBe('agent claude');
  });
});
