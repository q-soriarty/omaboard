import { CommandError } from '@omaboard/core';
import { make } from './dom';

/**
 * The floating window's chrome, shared by the windows that edit the library (the site window, the group window): the
 * scrim, the bordered window with its title cut into the top border, labelled fields with a place for the problem
 * core names for each, the cancel and submit buttons, the Tab trap and the display of what a command refused. What a
 * window asks for and which commands it runs is the window's own.
 */

/** The focusable parts of a window, in the order Tab visits them. */
const FOCUSABLE = 'input, textarea, select, button:not([disabled])';

export class WindowFrame {
  readonly scrim: HTMLElement;
  readonly win: HTMLElement;
  /** The line in the top right of the border: what the window is for (`in 1 Start`, `as 9th group`). */
  readonly aside: HTMLElement;
  private readonly errors = new Map<string, HTMLElement>();
  private readonly general: HTMLElement;

  constructor(
    private readonly doc: Document,
    parent: HTMLElement,
    title: string,
    cancel: () => void,
  ) {
    this.scrim = make(doc, 'div', 'ob-window-scrim');
    this.scrim.dataset['part'] = 'window-scrim';
    this.win = make(doc, 'div', 'ob-window');
    this.win.dataset['part'] = 'window';
    this.win.setAttribute('role', 'dialog');
    this.win.setAttribute('aria-modal', 'true');
    const heading = make(doc, 'h2', 'ob-window-title', title);
    heading.dataset['part'] = 'window-title';
    heading.id = 'ob-window-title';
    this.win.setAttribute('aria-labelledby', heading.id);
    this.aside = make(doc, 'span', 'ob-window-in');
    this.aside.dataset['part'] = 'window-in';
    this.win.append(heading, this.aside);
    this.general = make(doc, 'p', 'ob-error');
    this.general.dataset['part'] = 'window-error';
    this.general.setAttribute('role', 'alert');
    this.general.hidden = true;
    this.scrim.append(this.win);
    this.scrim.addEventListener('click', (event) => {
      if (event.target === this.scrim) cancel();
    });
    parent.append(this.scrim);
  }

  /** A labelled field with room for its problem under it. `field` is the command's name for it, or `null`. */
  field(field: string | null, label: string, input: HTMLElement): HTMLElement {
    const box = make(this.doc, 'div', 'ob-field');
    const text = make(this.doc, 'label', 'ob-label', label);
    if (!(input instanceof HTMLDivElement)) {
      input.id = `ob-field-${label.replace(/\s+/g, '-')}`;
      text.htmlFor = input.id;
    }
    box.append(text, input);
    if (field) {
      input.dataset['field'] = field;
      const problem = make(this.doc, 'p', 'ob-error');
      problem.dataset['field'] = field;
      problem.id = `ob-error-${field}`;
      problem.hidden = true;
      this.errors.set(field, problem);
      box.append(problem);
    }
    return box;
  }

  /** The window's last row: the place for a problem no field owns, then cancel and the submit button. */
  actions(submit: string, onCancel: () => void, onSubmit: () => void): void {
    const doc = this.doc;
    const actions = make(doc, 'div', 'ob-actions');
    const cancel = make(doc, 'button', 'ob-button');
    cancel.type = 'button';
    cancel.dataset['part'] = 'cancel';
    cancel.append(make(doc, 'span', 'ob-key', 'esc'), make(doc, 'span', '', 'cancel'));
    cancel.addEventListener('click', onCancel);
    const button = make(doc, 'button', 'ob-button ob-primary');
    button.type = 'button';
    button.dataset['part'] = 'submit';
    button.append(make(doc, 'span', 'ob-key', 'ctrl ↵'), make(doc, 'span', '', submit));
    button.addEventListener('click', onSubmit);
    actions.append(cancel, button);
    this.win.append(this.general, actions);
  }

  /**
   * The keys every window has: Escape cancels, Ctrl or Meta and Enter submits, Enter in a text field submits, Tab stays
   * inside. Returns nothing: the window is modal and uses up every key.
   */
  key(event: KeyboardEvent, cancel: () => void, submit: () => void): void {
    const target = event.target as Element | null;
    if (event.key === 'Escape') {
      event.preventDefault();
      cancel();
    } else if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
      event.preventDefault();
      submit();
    } else if (event.key === 'Enter' && target instanceof HTMLInputElement && !target.readOnly) {
      event.preventDefault();
      submit();
    } else if (event.key === 'Tab') this.tab(event);
  }

  /** Keeps Tab inside the window. */
  private tab(event: KeyboardEvent): void {
    const items = [...this.scrim.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((node) => node.tabIndex >= 0);
    const first = items[0];
    const last = items[items.length - 1];
    const here = this.doc.activeElement;
    if (!first || !last) return;
    if (event.shiftKey && (here === first || !this.scrim.contains(here))) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && (here === last || !this.scrim.contains(here))) {
      event.preventDefault();
      first.focus();
    }
  }

  clearProblems(): void {
    for (const [field, problem] of this.errors) {
      problem.hidden = true;
      problem.textContent = '';
      this.scrim.querySelector(`[data-field="${field}"]:not(p)`)?.removeAttribute('aria-invalid');
      this.scrim.querySelector(`[data-field="${field}"]:not(p)`)?.removeAttribute('aria-describedby');
    }
    this.general.hidden = true;
    this.general.textContent = '';
  }

  /** Shows what a command refused: one line per problem, `field: what is wrong`, each under its field. */
  showProblems(error: unknown): void {
    this.clearProblems();
    const lines = error instanceof Error ? error.message.split('\n') : [String(error)];
    const unplaced: string[] = [];
    for (const line of lines) {
      const field = /^([a-zA-Z]+)(?:\[\d+\])?(?:\.[\w.[\]]+)?: /.exec(line)?.[1];
      const problem = field && error instanceof CommandError ? this.errors.get(field) : undefined;
      if (!problem) {
        unplaced.push(line);
        continue;
      }
      problem.textContent = problem.textContent ? `${problem.textContent}\n${line}` : line;
      problem.hidden = false;
      const input = this.scrim.querySelector(`[data-field="${field ?? ''}"]:not(p)`);
      input?.setAttribute('aria-invalid', 'true');
      input?.setAttribute('aria-describedby', problem.id);
    }
    if (unplaced.length > 0) {
      this.general.textContent = unplaced.join('\n');
      this.general.hidden = false;
    }
  }

  remove(): void {
    this.scrim.remove();
  }
}
