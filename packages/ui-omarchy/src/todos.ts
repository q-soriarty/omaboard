import type { Todo } from '@omaboard/core';
import type { Store } from '@omaboard/store';
import { make } from './dom';

/**
 * The to-do pane: the library's to-dos as `[ ]` and `[x]` rows, in the pane style of the clock and the sites. Every
 * change is a core command through the store (`todo.add`, `todo.toggle`, `todo.remove`); the pane keeps no copy of
 * the list, it draws what the store holds. A to-do's text is data: it goes in as text and is never followed.
 *
 * Keys, with the focus in the pane: Up and Down (Home, End) move between the rows and the new to-do line, Enter or
 * Space toggles a row, Delete or Backspace removes it, Escape leaves the pane. On the new to-do line Enter opens the
 * entry; there Enter adds the to-do and keeps the entry open for the next one, Escape closes it.
 */

/** The longest to-do the commands take (core's `MAX_NAME`); the entry stops there. */
const MAX_TEXT = 200;

export class TodoPane {
  readonly element: HTMLElement;
  private readonly count: HTMLElement;
  private readonly list: HTMLUListElement;
  private readonly empty: HTMLElement;
  private readonly add: HTMLButtonElement;
  private readonly entry: HTMLInputElement;
  private readonly send: HTMLButtonElement;
  private readonly note: HTMLElement;
  private readonly doc: Document;
  private shown: readonly Todo[] | undefined;
  /** The to-do (or `add`) that takes the focus on the next drawing: the neighbour of one just removed. */
  private focusNext: string | undefined;

  constructor(
    doc: Document,
    private readonly store: Store,
  ) {
    this.doc = doc;
    this.element = make(doc, 'section', 'ob-pane ob-side-pane ob-todo');
    this.element.dataset['part'] = 'todo';
    const title = make(doc, 'h2', 'ob-pane-title');
    title.id = 'ob-todo-title';
    this.element.setAttribute('aria-labelledby', title.id);
    this.count = make(doc, 'span', 'ob-count');
    this.count.dataset['part'] = 'todo-count';
    title.append(make(doc, 'span', 'ob-todo-name', 'to-do'), this.count);

    this.list = make(doc, 'ul', 'ob-todos');
    this.list.dataset['part'] = 'todo-list';
    this.empty = make(doc, 'p', 'ob-todo-empty', 'No to-dos yet.');
    this.empty.dataset['part'] = 'todo-empty';

    const line = make(doc, 'div', 'ob-todo-line');
    this.add = make(doc, 'button', 'ob-todo-new', '+ new to-do');
    this.add.type = 'button';
    this.add.dataset['part'] = 'todo-new';
    this.entry = make(doc, 'input', 'ob-todo-input');
    this.entry.type = 'text';
    this.entry.maxLength = MAX_TEXT;
    this.entry.hidden = true;
    this.entry.dataset['part'] = 'todo-entry';
    this.entry.setAttribute('aria-label', 'New to-do');
    this.entry.placeholder = 'new to-do';
    this.entry.autocomplete = 'off';
    this.entry.spellcheck = false;
    // the mouse's Enter: adds what is typed and keeps the entry open for the next one
    this.send = make(doc, 'button', 'ob-todo-send');
    this.send.type = 'button';
    this.send.hidden = true;
    this.send.dataset['part'] = 'todo-send';
    this.send.setAttribute('aria-label', 'Add the to-do');
    this.send.append(make(doc, 'span', 'ob-key', '↵'), make(doc, 'span', '', 'add'));
    // a press on it must not take the focus out of the entry, which would close an empty one
    this.send.addEventListener('mousedown', (event) => event.preventDefault());
    line.append(this.add, this.entry, this.send);
    this.note = make(doc, 'p', 'ob-todo-note');
    this.note.dataset['part'] = 'todo-note';
    this.note.setAttribute('role', 'alert');
    this.note.hidden = true;
    this.element.append(title, this.list, this.empty, line, this.note);

    this.element.addEventListener('click', (event) => this.onClick(event));
    this.element.addEventListener('keydown', (event) => this.onKey(event));
    // leaving the entry empty closes it; what was typed stays, so a switch to another window loses nothing
    this.entry.addEventListener('focusout', () => {
      if (this.entry.value === '') this.closeEntry(false);
    });
  }

  /** Draws the to-dos the library holds now. */
  draw(todos: readonly Todo[]): void {
    if (todos === this.shown) return;
    this.shown = todos;
    const active = this.doc.activeElement;
    const had = active !== null && this.list.contains(active);
    const keep = this.focusNext ?? (had ? active.closest<HTMLElement>('li')?.dataset['todo'] : undefined);
    this.focusNext = undefined;

    this.count.textContent = `${todos.filter((todo) => todo.done).length}/${todos.length}`;
    this.list.replaceChildren(...todos.map((todo) => this.row(todo)));
    this.list.hidden = todos.length === 0;
    this.empty.hidden = todos.length > 0;
    if (keep === undefined && !had) return;
    // the same to-do keeps the focus; a removed one hands it to the neighbour chosen then, else to the new to-do line
    const row = keep === undefined ? undefined : this.items().find((item) => item.parentElement?.dataset['todo'] === keep);
    (row ?? this.add).focus();
  }

  /** The `t` key: the focus goes to the first to-do, or to the new to-do line when there is none. */
  focus(): void {
    (this.items()[0] ?? this.add).focus();
  }

  private row(todo: Todo): HTMLElement {
    const doc = this.doc;
    const row = make(doc, 'li', 'ob-todo-row');
    row.dataset['todo'] = todo.id;
    if (todo.done) row.dataset['done'] = '';
    const item = make(doc, 'button', 'ob-todo-item');
    item.type = 'button';
    item.setAttribute('role', 'checkbox');
    item.setAttribute('aria-checked', String(todo.done));
    const box = make(doc, 'span', 'ob-box', todo.done ? '[x]' : '[ ]');
    box.setAttribute('aria-hidden', 'true');
    item.append(box, make(doc, 'span', 'ob-todo-text', todo.text));
    // the mouse's way to remove; the keyboard's is Delete. Out of the tab order so Tab does not stop twice per row.
    const remove = make(doc, 'button', 'ob-todo-remove', '×');
    remove.type = 'button';
    remove.tabIndex = -1;
    remove.dataset['remove'] = '';
    remove.setAttribute('aria-label', `Remove ${todo.text}`);
    row.append(item, remove);
    return row;
  }

  /** The to-do buttons in order. */
  private items(): HTMLElement[] {
    return [...this.list.querySelectorAll<HTMLElement>('.ob-todo-item')];
  }

  private onClick(event: MouseEvent): void {
    const target = event.target as Element;
    const row = target.closest<HTMLElement>('li[data-todo]');
    if (row && target.closest('[data-remove]')) return this.remove(row);
    if (row && target.closest('.ob-todo-item')) return this.toggle(row);
    if (target.closest('.ob-todo-new')) this.openEntry();
    else if (target.closest('.ob-todo-send')) {
      this.submit();
      this.entry.focus();
    }
  }

  private onKey(event: KeyboardEvent): void {
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    const target = event.target as HTMLElement;
    if (target === this.entry) {
      if (event.key === 'Enter') this.submit();
      else if (event.key === 'Escape') this.closeEntry(true);
      else return;
      event.preventDefault();
      event.stopPropagation();
      return;
    }
    const stops = [...this.items(), this.add];
    const at = stops.indexOf(target);
    if (at < 0) return;
    const move = (to: number): void => {
      event.preventDefault();
      stops[Math.max(0, Math.min(stops.length - 1, to))]?.focus();
    };
    if (event.key === 'ArrowDown') move(at + 1);
    else if (event.key === 'ArrowUp') move(at - 1);
    else if (event.key === 'Home') move(0);
    else if (event.key === 'End') move(stops.length - 1);
    else if (event.key === 'Escape') {
      event.preventDefault();
      target.blur();
    } else if ((event.key === 'Delete' || event.key === 'Backspace') && at < stops.length - 1) {
      event.preventDefault();
      this.remove(target.parentElement as HTMLElement);
    }
  }

  private toggle(row: HTMLElement): void {
    const todo = this.shown?.find((entry) => entry.id === row.dataset['todo']);
    if (todo) this.run('todo.toggle', { todo: todo.id, done: !todo.done });
  }

  /** Removes a to-do; the focus, when it is in the list, goes to the next to-do, else the one before, else the new to-do line. */
  private remove(row: HTMLElement): void {
    const items = this.items();
    const here = items.indexOf(row.firstElementChild as HTMLElement);
    const beside = items[here + 1] ?? items[here - 1];
    const held = this.list.contains(this.doc.activeElement);
    this.focusNext = held ? (beside?.parentElement?.dataset['todo'] ?? '') : undefined;
    this.run('todo.remove', { todo: row.dataset['todo'] });
  }

  private openEntry(): void {
    this.add.hidden = true;
    this.entry.hidden = false;
    this.send.hidden = false;
    this.entry.focus();
  }

  /** Closes the entry and drops what was typed; `refocus` puts the focus back on the new to-do line. */
  private closeEntry(refocus: boolean): void {
    if (this.entry.hidden) return;
    this.entry.value = '';
    this.entry.hidden = true;
    this.send.hidden = true;
    this.add.hidden = false;
    if (refocus) this.add.focus();
  }

  private submit(): void {
    const text = this.entry.value.trim();
    if (text === '') return;
    this.entry.value = '';
    this.run('todo.add', { text }, text);
  }

  /** Runs a command; a refusal is shown as text under the list, and what was typed goes back into the entry. */
  private run(id: string, params: unknown, typed?: string): void {
    this.store.apply(id, params).then(
      () => {
        this.note.hidden = true;
      },
      (error: unknown) => {
        this.focusNext = undefined;
        this.note.textContent = error instanceof Error ? error.message : String(error);
        this.note.hidden = false;
        if (typed !== undefined && this.entry.value === '') this.entry.value = typed;
      },
    );
  }
}
