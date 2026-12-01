import type { Library } from '@omaboard/core';
import type { Store } from '@omaboard/store';
import { ClockPane } from './clock';
import { make } from './dom';
import { TodoPane } from './todos';
import './side.css';

/**
 * The column at the right of the page, as the drawing's Start frame has it: the clock pane, the groups pane (group-edit.ts)
 * and the to-do pane.
 */
export class Side {
  readonly element: HTMLElement;
  private readonly clock: ClockPane;
  private readonly todos: TodoPane;

  constructor(doc: Document, store: Store, now: () => Date, groups: HTMLElement) {
    this.element = make(doc, 'aside', 'ob-side');
    this.element.dataset['part'] = 'side';
    this.clock = new ClockPane(doc, now);
    this.todos = new TodoPane(doc, store);
    this.element.append(this.clock.element, groups, this.todos.element);
  }

  draw(library: Library): void {
    this.todos.draw(library.todos);
  }

  /** The `t` key. */
  focusTodos(): void {
    this.todos.focus();
  }

  stop(): void {
    this.clock.stop();
  }
}
