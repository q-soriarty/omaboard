// @vitest-environment happy-dom
import type { Library, Todo } from '@omaboard/core';
import type { ApplyOptions, MemoryStore } from '@omaboard/store';
import { describe, expect, it } from 'vitest';
import { library } from './library';
import { click, flush, mount, part, press } from './mount';

// The to-do pane: the library's to-dos, changed only by the core commands through the store.

const todo = (id: string, text: string, done = false): Todo => ({ id, text, done });

/** The test library with the sample's three to-dos: two open, the last done. */
const withTodos = (todos: readonly Todo[] = [todo('t1', 'Client: review the quote'), todo('t2', 'Code review: PR #41'), todo('t3', 'Brand repo v2.3 tag', true)]): Library => ({
  ...library(),
  todos,
});

/** Writes down every command the page runs through the store. */
function commands(store: MemoryStore): [string, unknown][] {
  const calls: [string, unknown][] = [];
  const apply = store.apply.bind(store);
  store.apply = (id: string, params?: unknown, options?: ApplyOptions) => {
    calls.push([id, params]);
    return apply(id, params, options);
  };
  return calls;
}

const rows = (main: HTMLElement): HTMLElement[] => [...part(main, 'todo-list').querySelectorAll<HTMLElement>('.ob-todo-item')];
/** The rows as they read: `[ ] text` or `[x] text`. */
const shown = (main: HTMLElement): string[] => rows(main).map((row) => `${row.querySelector('.ob-box')?.textContent} ${row.querySelector('.ob-todo-text')?.textContent}`);
const count = (main: HTMLElement): string => part(main, 'todo-count').textContent ?? '';
const entry = (main: HTMLElement): HTMLInputElement => part(main, 'todo-entry') as HTMLInputElement;
const newLine = (main: HTMLElement): HTMLElement => part(main, 'todo-new');
const stored = async (store: MemoryStore): Promise<string[]> => (await store.load()).library.todos.map((entry) => `${entry.done ? 'x' : '-'} ${entry.text}`);

/** Types `text` into the entry and presses Enter in it. */
async function typeIn(main: HTMLElement, text: string): Promise<void> {
  const input = entry(main);
  input.value = text;
  press('Enter', {}, input);
  await flush();
}

describe('the to-do pane', () => {
  it('shows the to-dos as [ ] and [x] rows under a title with the done count', async () => {
    const { main } = await mount(withTodos());
    expect(shown(main)).toEqual(['[ ] Client: review the quote', '[ ] Code review: PR #41', '[x] Brand repo v2.3 tag']);
    expect(count(main)).toBe('1/3');
    expect(part(main, 'todo').querySelector('.ob-todo-name')?.textContent).toBe('to-do');
    expect(rows(main).map((row) => row.getAttribute('aria-checked'))).toEqual(['false', 'false', 'true']);
    expect(rows(main)[2]?.parentElement?.hasAttribute('data-done')).toBe(true);
    expect(newLine(main).textContent).toBe('+ new to-do');
    expect(part(main, 'todo-empty').hidden).toBe(true);
  });

  it('shows the sample library as the drawing has it', async () => {
    const { sampleLibrary } = await import('@omaboard/core');
    const { main } = await mount(sampleLibrary());
    expect(shown(main)).toEqual(['[ ] Client: review the quote', '[ ] Code review: PR #41', '[x] Brand repo v2.3 tag']);
    expect(count(main)).toBe('1/3');
  });

  it('says so when there are none, and keeps the new to-do line', async () => {
    const { main } = await mount(library());
    expect(rows(main)).toEqual([]);
    expect(count(main)).toBe('0/0');
    expect(part(main, 'todo-empty').hidden).toBe(false);
    expect(part(main, 'todo-list').hidden).toBe(true);
    expect(newLine(main).hidden).toBe(false);
  });

  it('shows a to-do as text, never as markup', async () => {
    const markup = '<img src=x onerror=alert(1)> <b>bold</b>';
    const { main } = await mount(withTodos([todo('t1', markup)]));
    expect(rows(main)[0]?.querySelector('.ob-todo-text')?.textContent).toBe(markup);
    expect(part(main, 'todo').querySelector('img, b')).toBeNull();
  });

  it('toggles a to-do with todo.toggle, one snapshot, and undo takes it back', async () => {
    const { main, store } = await mount(withTodos());
    const calls = commands(store);
    const before = (await store.load()).history.snapshots.length;
    click(rows(main)[0]);
    await flush();
    expect(calls).toEqual([['todo.toggle', { todo: 't1', done: true }]]);
    expect(shown(main)[0]).toBe('[x] Client: review the quote');
    expect(count(main)).toBe('2/3');
    expect((await store.load()).history.snapshots).toHaveLength(before + 1);
    click(rows(main)[2]);
    await flush();
    expect(calls[1]).toEqual(['todo.toggle', { todo: 't3', done: false }]);
    expect(shown(main)[2]).toBe('[ ] Brand repo v2.3 tag');
    await store.undo();
    await flush();
    expect(shown(main)[2]).toBe('[x] Brand repo v2.3 tag');
  });

  it('removes a to-do with todo.remove from the mouse button of its row', async () => {
    const { main, store } = await mount(withTodos());
    const calls = commands(store);
    click(part(main, 'todo-list').querySelectorAll('[data-remove]')[1]);
    await flush();
    expect(calls).toEqual([['todo.remove', { todo: 't2' }]]);
    expect(shown(main)).toEqual(['[ ] Client: review the quote', '[x] Brand repo v2.3 tag']);
    expect(count(main)).toBe('1/2');
    expect(await stored(store)).toEqual(['- Client: review the quote', 'x Brand repo v2.3 tag']);
  });

  it('names each remove button after its to-do and keeps it out of the tab order', async () => {
    const { main } = await mount(withTodos());
    const remove = part(main, 'todo-list').querySelector<HTMLButtonElement>('[data-remove]');
    expect(remove?.getAttribute('aria-label')).toBe('Remove Client: review the quote');
    expect(remove?.tabIndex).toBe(-1);
  });

  it('follows a change made elsewhere: an agent, another page', async () => {
    const { main, store } = await mount(withTodos());
    await store.apply('todo.add', { text: 'From an agent' }, { by: { kind: 'agent', key: 'k', ownerScope: false } });
    await flush();
    expect(shown(main).at(-1)).toBe('[ ] From an agent');
    expect(count(main)).toBe('1/4');
  });
});

describe('adding a to-do', () => {
  it('opens the entry on the new to-do line, and Enter adds with todo.add and keeps it open', async () => {
    const { main, store } = await mount(withTodos());
    const calls = commands(store);
    click(newLine(main));
    expect(entry(main).hidden).toBe(false);
    expect(newLine(main).hidden).toBe(true);
    expect(document.activeElement).toBe(entry(main));
    await typeIn(main, '  Water the plants  ');
    expect(calls).toEqual([['todo.add', { text: 'Water the plants' }]]);
    expect(shown(main).at(-1)).toBe('[ ] Water the plants');
    expect(entry(main).value).toBe('');
    expect(entry(main).hidden).toBe(false);
    await typeIn(main, 'And another');
    expect(await stored(store)).toEqual(['- Client: review the quote', '- Code review: PR #41', 'x Brand repo v2.3 tag', '- Water the plants', '- And another']);
  });

  it('adds nothing for an empty entry', async () => {
    const { main, store } = await mount(withTodos());
    const calls = commands(store);
    click(newLine(main));
    await typeIn(main, '   ');
    expect(calls).toEqual([]);
  });

  it('closes the entry on Escape, dropping what was typed, and puts the focus back on the line', async () => {
    const { main, store } = await mount(withTodos());
    const calls = commands(store);
    click(newLine(main));
    entry(main).value = 'half a thought';
    const escape = press('Escape', {}, entry(main));
    expect(escape.defaultPrevented).toBe(true);
    expect(entry(main).hidden).toBe(true);
    expect(entry(main).value).toBe('');
    expect(newLine(main).hidden).toBe(false);
    expect(document.activeElement).toBe(newLine(main));
    expect(calls).toEqual([]);
  });

  it('closes an empty entry when the focus leaves it, and keeps one with text in it', async () => {
    const { main } = await mount(withTodos());
    click(newLine(main));
    entry(main).dispatchEvent(new FocusEvent('focusout'));
    expect(entry(main).hidden).toBe(true);
    click(newLine(main));
    entry(main).value = 'keep me';
    entry(main).dispatchEvent(new FocusEvent('focusout'));
    expect(entry(main).hidden).toBe(false);
    expect(entry(main).value).toBe('keep me');
  });

  it('keeps the entry and what is typed in it when the library changes under it', async () => {
    const { main, store } = await mount(withTodos());
    click(newLine(main));
    entry(main).value = 'half way';
    await store.apply('todo.add', { text: 'From elsewhere' });
    await flush();
    expect(entry(main).value).toBe('half way');
    expect(entry(main).hidden).toBe(false);
    expect(document.activeElement).toBe(entry(main));
  });

  it('shows a refusal of the command as text and gives the typed text back', async () => {
    const { main, store } = await mount(withTodos());
    click(newLine(main));
    await typeIn(main, 'x'.repeat(201));
    const note = part(main, 'todo-note');
    expect(note.hidden).toBe(false);
    expect(note.textContent).toContain('at most 200 characters');
    expect(entry(main).value).toBe('x'.repeat(201));
    expect(await stored(store)).toHaveLength(3);
    // the next command that works clears the note
    entry(main).value = 'short';
    press('Enter', {}, entry(main));
    await flush();
    expect(note.hidden).toBe(true);
  });

  it('leaves the page keys to the entry while typing', async () => {
    const { main, store } = await mount(withTodos());
    click(newLine(main));
    const calls = commands(store);
    for (const key of ['t', 'v', 'f', '1']) expect(press(key, {}, entry(main)).defaultPrevented).toBe(false);
    expect(calls).toEqual([]);
  });
});

describe('the keys', () => {
  it('t puts the focus on the first to-do, and on the new to-do line when there is none', async () => {
    const { main } = await mount(withTodos());
    expect(press('t').defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(rows(main)[0]);
    const bare = await mount(library());
    press('t');
    expect(document.activeElement).toBe(newLine(bare.main));
  });

  it('t does nothing held down, with a modifier, or in a text field', async () => {
    const { main } = await mount(withTodos());
    expect(press('t', { repeat: true }).defaultPrevented).toBe(false);
    expect(press('t', { ctrlKey: true }).defaultPrevented).toBe(false);
    const field = document.createElement('input');
    main.append(field);
    expect(press('t', {}, field).defaultPrevented).toBe(false);
    expect(document.activeElement).not.toBe(rows(main)[0]);
  });

  it('moves the focus with the arrows, Home and End, and stops at the ends, the new to-do line last', async () => {
    const { main } = await mount(withTodos());
    press('t');
    const stops = [...rows(main), newLine(main)];
    const focused = (): number => stops.indexOf(document.activeElement as HTMLElement);
    press('ArrowUp', {}, document.activeElement as HTMLElement);
    expect(focused()).toBe(0);
    press('ArrowDown', {}, document.activeElement as HTMLElement);
    expect(focused()).toBe(1);
    press('End', {}, document.activeElement as HTMLElement);
    expect(focused()).toBe(3);
    press('ArrowDown', {}, document.activeElement as HTMLElement);
    expect(focused()).toBe(3);
    press('Home', {}, document.activeElement as HTMLElement);
    expect(focused()).toBe(0);
    expect(press('x', {}, document.activeElement as HTMLElement).defaultPrevented).toBe(false);
  });

  it('Escape leaves the pane', async () => {
    const { main } = await mount(withTodos());
    press('t');
    press('Escape', {}, rows(main)[0] as HTMLElement);
    expect(document.activeElement).toBe(document.body);
  });

  it('Delete removes the focused to-do and moves the focus to the next, else the one before, else the new line', async () => {
    const { main, store } = await mount(withTodos());
    const calls = commands(store);
    press('t');
    press('Delete', {}, rows(main)[0] as HTMLElement);
    await flush();
    expect(shown(main)).toEqual(['[ ] Code review: PR #41', '[x] Brand repo v2.3 tag']);
    expect(document.activeElement).toBe(rows(main)[0]);
    press('End', {}, document.activeElement as HTMLElement);
    press('ArrowUp', {}, newLine(main));
    expect(document.activeElement).toBe(rows(main)[1]);
    press('Backspace', {}, rows(main)[1] as HTMLElement);
    await flush();
    expect(document.activeElement).toBe(rows(main)[0]);
    press('Delete', {}, rows(main)[0] as HTMLElement);
    await flush();
    expect(rows(main)).toEqual([]);
    expect(document.activeElement).toBe(newLine(main));
    expect(calls.map(([id]) => id)).toEqual(['todo.remove', 'todo.remove', 'todo.remove']);
    // Delete on the new to-do line removes nothing
    expect(press('Delete', {}, newLine(main)).defaultPrevented).toBe(false);
  });

  it('keeps the focus on a to-do after it is toggled with the keyboard', async () => {
    const { main } = await mount(withTodos());
    press('t');
    press('ArrowDown', {}, document.activeElement as HTMLElement);
    click(document.activeElement);
    await flush();
    expect(shown(main)[1]).toBe('[x] Code review: PR #41');
    expect(document.activeElement).toBe(rows(main)[1]);
  });

  it('does not move the focus into the pane when another change redraws it', async () => {
    const { main, store } = await mount(withTodos());
    await store.apply('todo.add', { text: 'Elsewhere' });
    await flush();
    expect(document.activeElement).toBe(document.body);
    expect(rows(main)).toHaveLength(4);
  });

  it('shows the key in the status line', async () => {
    const { main } = await mount(withTodos());
    expect(part(main, 'keys').textContent).toContain('to-do');
  });
});

describe('the to-do pane by mouse', () => {
  it('adds a to-do with the add button next to the entry, and keeps the entry open for the next one', async () => {
    const { main, store } = await mount({ ...library(), todos: [] });
    const calls = commands(store);
    expect(part(main, 'todo-send').hidden).toBe(true);
    click(newLine(main));
    expect(part(main, 'todo-send').hidden).toBe(false);
    entry(main).value = 'call the plumber';
    click(part(main, 'todo-send'));
    await flush();
    expect(calls).toEqual([['todo.add', { text: 'call the plumber' }]]);
    expect(entry(main).value).toBe('');
    expect(entry(main).hidden).toBe(false);
    entry(main).value = '   ';
    click(part(main, 'todo-send'));
    await flush();
    expect(calls.length).toBe(1);
    expect(await stored(store)).toEqual(['- call the plumber']);
  });

  it('hides the add button with the entry, ticks with a click and removes with the ×', async () => {
    const { main, store } = await mount(withTodos([todo('t1', 'one')]));
    click(newLine(main));
    press('Escape', {}, entry(main));
    expect(part(main, 'todo-send').hidden).toBe(true);
    click(rows(main)[0]);
    await flush();
    expect(await stored(store)).toEqual(['x one']);
    click(part(main, 'todo').querySelector('[data-remove]'));
    await flush();
    expect(await stored(store)).toEqual([]);
  });
});
