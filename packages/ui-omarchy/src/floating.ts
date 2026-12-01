import phosphor from '../assets/fonts/phosphor-map.json';
import { make } from './dom';
import './floating.css';

/**
 * A floating window over the page, as the drawing has it: a scrim over the board, a frame with a 2 px accent border
 * and its title cut into the top border, a close button, and the keys that work inside it in a line at the bottom.
 * It knows nothing of what the window holds: the caller fills `body`. Settings is the first user (settings.ts); the
 * New site window is meant to take the same frame.
 *
 * Keys: Escape closes (heard on the document, so it works wherever the focus is); Tab and Shift+Tab stay inside the
 * frame. The caller's own keys (arrows in a field) are its to handle.
 */

export interface FloatingOptions {
  /** The name in the top border and the window's accessible name. */
  readonly title: string;
  /** The frame's `data-part`, for the tests and the styles. */
  readonly part: string;
  /** Dim text on the right of the top border, `saved at once` in the settings frame. */
  readonly note?: string;
  /** The keys that work inside the window, as the status line shows keys: the key, and what it does. */
  readonly keys?: readonly (readonly [key: string, does: string])[];
  /** Called when Escape, the close button or a click on the scrim asks to close the window. */
  readonly onClose: () => void;
}

export interface Floating {
  /** The scrim, the frame's parent. It is in the page while the window is open. */
  readonly scrim: HTMLElement;
  /** The frame itself. */
  readonly frame: HTMLElement;
  /** Where the caller puts the content. */
  readonly body: HTMLElement;
  /** Shows the window in `into` and puts the focus in it, on `focus` or the first control. */
  open(into: HTMLElement, focus?: HTMLElement | null): void;
  /** Takes the window out and gives the focus back to what had it. Does not call `onClose`. */
  close(): void;
  isOpen(): boolean;
}

const FOCUSABLE = 'button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), a[href], [tabindex="0"]:not([disabled])';

/** The Phosphor glyph `name` as the font draws it, or `fallback` where the font lacks it. */
function glyph(doc: Document, name: string, fallback: string): HTMLElement {
  const code = (phosphor.regular as Record<string, string>)[name];
  const node = code ? make(doc, 'span', 'ob-glyph', String.fromCodePoint(parseInt(code, 16))) : make(doc, 'span', '', fallback);
  node.setAttribute('aria-hidden', 'true');
  return node;
}

export function floatingWindow(doc: Document, options: FloatingOptions): Floating {
  const scrim = make(doc, 'div', 'ob-float-scrim');
  scrim.dataset['part'] = `${options.part}-scrim`;
  const frame = make(doc, 'div', 'ob-float');
  frame.dataset['part'] = options.part;
  frame.setAttribute('role', 'dialog');
  frame.setAttribute('aria-modal', 'true');
  frame.tabIndex = -1;

  const title = make(doc, 'h2', 'ob-float-title', options.title);
  title.id = `ob-${options.part}-title`;
  frame.setAttribute('aria-labelledby', title.id);
  const note = make(doc, 'span', 'ob-float-note', options.note ?? '');
  note.hidden = !options.note;
  const close = make(doc, 'button', 'ob-float-close');
  close.type = 'button';
  close.dataset['part'] = `${options.part}-close`;
  close.setAttribute('aria-label', 'close');
  close.append(glyph(doc, 'x', '×'));
  const body = make(doc, 'div', 'ob-float-body');
  const footer = make(doc, 'footer', 'ob-float-keys');
  for (const [key, does] of options.keys ?? []) {
    const hint = make(doc, 'span', 'ob-hint');
    hint.append(make(doc, 'span', 'ob-key', key), make(doc, 'span', 'ob-does', does));
    footer.append(hint);
  }
  footer.hidden = footer.childElementCount === 0;
  frame.append(title, note, close, body, footer);
  scrim.append(frame);

  let before: Element | null = null;
  let shown = false;

  const onEscape = (event: KeyboardEvent): void => {
    if (event.key !== 'Escape' || event.defaultPrevented) return;
    event.preventDefault();
    options.onClose();
  };
  const onTab = (event: KeyboardEvent): void => {
    if (event.key !== 'Tab') return;
    const stops = [...frame.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((node) => node.tabIndex >= 0 && !node.closest('[hidden]'));
    const first = stops[0];
    const last = stops.at(-1);
    if (!first || !last) {
      event.preventDefault();
      return;
    }
    const at = doc.activeElement;
    // off either end, or from outside the frame, the focus wraps; inside, the browser's own order stands
    if (!frame.contains(at) || (event.shiftKey && (at === first || at === frame)) || (!event.shiftKey && at === last)) {
      event.preventDefault();
      (event.shiftKey ? last : first).focus();
    }
  };
  close.addEventListener('click', () => options.onClose());
  scrim.addEventListener('click', (event) => {
    if (event.target === scrim) options.onClose();
  });
  frame.addEventListener('keydown', onTab);

  return {
    scrim,
    frame,
    body,
    isOpen: () => shown,
    open(into, focus) {
      if (shown) return;
      shown = true;
      before = doc.activeElement;
      into.append(scrim);
      doc.addEventListener('keydown', onEscape);
      (focus ?? frame.querySelector<HTMLElement>(FOCUSABLE) ?? frame).focus();
    },
    close() {
      if (!shown) return;
      shown = false;
      doc.removeEventListener('keydown', onEscape);
      scrim.remove();
      if (before instanceof HTMLElement && before.isConnected) before.focus();
      before = null;
    },
  };
}
