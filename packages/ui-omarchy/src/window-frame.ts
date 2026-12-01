import { CommandError } from '@omaboard/core';
import phosphor from '../assets/fonts/phosphor-map.json';
import { make } from './dom';
import './window.css';

/**
 * The one floating window of the page, as the drawing has it: a scrim over the board, a frame with a 2 px accent
 * border and its title cut into the top border, and the keys that work inside it. Every window is drawn by it: the
 * site and group windows (forms: labelled fields with a place for the problem core names for each, and the cancel and
 * submit buttons) and the settings and restore windows (large: a close button and the window's keys in a line at the
 * bottom). A window asks for the parts it has through the options; what it holds and which commands it runs is its own.
 *
 * Keys: the frame hears the document while it is open, so they work wherever the focus is. Escape cancels; where the
 * window has a submit, Ctrl or Meta and Enter submits and so does Enter in a text field; Tab and Shift+Tab stay inside
 * the frame, skipping what is disabled or out of the tab order. The window's own keys (arrows in a field) are its to
 * handle. When the window closes, the focus goes back to what had it.
 */

export interface WindowOptions {
  /** The name in the top border and the window's accessible name. */
  readonly title: string;
  /** The window's `data-part`, and the prefix of the parts inside it (`-scrim`, `-title`, `-in`, `-close`). `window` when left out. */
  readonly part?: string;
  /** `form` is a narrow window that grows with its fields; `large` is a fixed one the caller fills. `form` when left out. */
  readonly size?: 'form' | 'large';
  /** Dim text on the right of the top border: what the window is for (`in 1 Start`), or `saved at once`. */
  readonly aside?: string;
  /** Draws the close button at the top right (the large windows have it; the form windows have a cancel button). */
  readonly close?: boolean;
  /** The keys that work inside the window, as the status line shows keys: the key, and what it does. */
  readonly keys?: readonly (readonly [key: string, does: string, act?: () => void])[];
  /** Called when Escape, the close button, the cancel button or a click on the scrim asks to close the window. */
  readonly cancel: () => void;
  /** Called by Ctrl or Meta and Enter, Enter in a text field and the submit button; without it the window has no submit. */
  readonly submit?: () => void;
}

/** The focusable parts of a window, in the order Tab visits them. */
const FOCUSABLE = 'button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), a[href], [tabindex="0"]:not([disabled])';

/** The Phosphor glyph `name` as the font draws it, or `fallback` where the font lacks it. */
function glyph(doc: Document, name: string, fallback: string): HTMLElement {
  const code = (phosphor.regular as Record<string, string>)[name];
  const node = code ? make(doc, 'span', 'ob-glyph', String.fromCodePoint(parseInt(code, 16))) : make(doc, 'span', '', fallback);
  node.setAttribute('aria-hidden', 'true');
  return node;
}

export class WindowFrame {
  /** The scrim, the frame's parent. It is in the page while the window is open. */
  readonly scrim: HTMLElement;
  /** The frame itself. */
  readonly win: HTMLElement;
  /** Where the window's content goes. */
  readonly body: HTMLElement;
  /** The text in the top right of the border: what the window is for. */
  readonly aside: HTMLElement;
  private readonly errors = new Map<string, HTMLElement>();
  private readonly general: HTMLElement;
  private shown = false;
  private before: Element | null = null;

  constructor(
    private readonly doc: Document,
    private readonly options: WindowOptions,
  ) {
    const part = options.part ?? 'window';
    const size = options.size ?? 'form';
    this.scrim = make(doc, 'div', 'ob-window-scrim');
    this.scrim.dataset['part'] = `${part}-scrim`;
    this.scrim.dataset['size'] = size;
    this.win = make(doc, 'div', 'ob-window');
    this.win.dataset['part'] = part;
    this.win.dataset['size'] = size;
    this.win.setAttribute('role', 'dialog');
    this.win.setAttribute('aria-modal', 'true');
    this.win.tabIndex = -1;
    const heading = make(doc, 'h2', 'ob-window-title', options.title);
    heading.dataset['part'] = `${part}-title`;
    heading.id = `ob-${part}-title`;
    this.win.setAttribute('aria-labelledby', heading.id);
    this.aside = make(doc, 'span', 'ob-window-in', options.aside ?? '');
    this.aside.dataset['part'] = `${part}-in`;
    this.aside.hidden = !options.aside;
    this.win.append(heading, this.aside);
    if (options.close) {
      const close = make(doc, 'button', 'ob-window-close');
      close.type = 'button';
      close.dataset['part'] = `${part}-close`;
      close.setAttribute('aria-label', 'close');
      close.append(glyph(doc, 'x', '×'));
      close.addEventListener('click', () => options.cancel());
      this.win.append(close);
    }
    this.body = make(doc, 'div', 'ob-window-body');
    this.general = make(doc, 'p', 'ob-error');
    this.general.dataset['part'] = `${part}-error`;
    this.general.setAttribute('role', 'alert');
    this.general.hidden = true;
    this.win.append(this.body, this.general);
    if (options.keys) {
      const footer = make(doc, 'footer', 'ob-window-keys');
      for (const [key, does, act] of options.keys) {
        // a hint with an action is a button: a click does what its key does
        const hint = act ? make(doc, 'button', 'ob-hint') : make(doc, 'span', 'ob-hint');
        if (hint instanceof HTMLButtonElement && act) {
          hint.type = 'button';
          // the keys are the keyboard's way: Tab does not stop here
          hint.tabIndex = -1;
          hint.addEventListener('click', act);
        }
        hint.append(make(doc, 'span', 'ob-key', key), make(doc, 'span', 'ob-does', does));
        footer.append(hint);
      }
      footer.hidden = footer.childElementCount === 0;
      this.win.append(footer);
    }
    this.scrim.append(this.win);
    this.scrim.addEventListener('click', (event) => {
      if (event.target === this.scrim) options.cancel();
    });
  }

  /** Sets the text in the top right of the border, and hides it while it is empty. */
  setAside(...nodes: readonly (Node | string)[]): void {
    this.aside.replaceChildren(...nodes);
    this.aside.hidden = nodes.length === 0;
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

  /** The form window's last row: cancel and the submit button, after the place for a problem no field owns. */
  actions(submit: string): void {
    const doc = this.doc;
    const actions = make(doc, 'div', 'ob-actions');
    const cancel = make(doc, 'button', 'ob-button');
    cancel.type = 'button';
    cancel.dataset['part'] = 'cancel';
    cancel.append(make(doc, 'span', 'ob-key', 'esc'), make(doc, 'span', '', 'cancel'));
    cancel.addEventListener('click', () => this.options.cancel());
    const button = make(doc, 'button', 'ob-button ob-primary');
    button.type = 'button';
    button.dataset['part'] = 'submit';
    button.append(make(doc, 'span', 'ob-key', 'ctrl ↵'), make(doc, 'span', '', submit));
    button.addEventListener('click', () => this.options.submit?.());
    actions.append(cancel, button);
    this.win.append(actions);
  }

  isOpen(): boolean {
    return this.shown;
  }

  /** Shows the window in `into` and puts the focus in it, on `focus` or the first control. */
  open(into: HTMLElement, focus?: HTMLElement | null): void {
    if (this.shown) return;
    this.shown = true;
    this.before = this.doc.activeElement;
    into.append(this.scrim);
    this.doc.addEventListener('keydown', this.onKey);
    (focus ?? this.win.querySelector<HTMLElement>(FOCUSABLE) ?? this.win).focus();
  }

  /** Takes the window out and gives the focus back to what had it. Does not call `cancel`. */
  close(): void {
    if (!this.shown) return;
    this.shown = false;
    this.doc.removeEventListener('keydown', this.onKey);
    this.scrim.remove();
    const before = this.before;
    this.before = null;
    if (before instanceof HTMLElement && before.isConnected) before.focus();
  }

  private readonly onKey = (event: KeyboardEvent): void => {
    const target = event.target as Element | null;
    if (event.key === 'Escape') {
      if (event.defaultPrevented) return;
      event.preventDefault();
      this.options.cancel();
    } else if (event.key === 'Enter' && this.options.submit && (event.ctrlKey || event.metaKey)) {
      event.preventDefault();
      this.options.submit();
    } else if (event.key === 'Enter' && this.options.submit && target instanceof HTMLInputElement && !target.readOnly) {
      event.preventDefault();
      this.options.submit();
    } else if (event.key === 'Tab') this.tab(event);
  };

  /** Keeps Tab inside the window. */
  private tab(event: KeyboardEvent): void {
    const stops = [...this.win.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((node) => node.tabIndex >= 0 && !node.closest('[hidden]'));
    const first = stops[0];
    const last = stops.at(-1);
    if (!first || !last) {
      event.preventDefault();
      return;
    }
    const at = this.doc.activeElement;
    // off either end, or from outside the window, the focus wraps; inside, the browser's own order stands
    if (!this.win.contains(at) || (event.shiftKey && (at === first || at === this.win)) || (!event.shiftKey && at === last)) {
      event.preventDefault();
      (event.shiftKey ? last : first).focus();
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
}
