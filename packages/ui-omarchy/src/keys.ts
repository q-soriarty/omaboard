import { jumpCode } from '@omaboard/core';

/** The part of a key event that decides what it does. `typing`: the focus is in a text field. */
export interface KeyPress {
  readonly key: string;
  readonly ctrlKey: boolean;
  readonly metaKey: boolean;
  readonly altKey: boolean;
  readonly shiftKey: boolean;
  readonly typing: boolean;
  /** The key is held down and repeats. */
  readonly repeat: boolean;
}

/** What a key asks the page to do. */
export type KeyAction =
  | { readonly kind: 'group'; readonly index: number }
  | { readonly kind: 'codes' }
  /** The next view: grid, list, compact. */
  | { readonly kind: 'view' }
  /** The search launcher. */
  | { readonly kind: 'search' }
  /** Takes the last change back (`u`), or brings back what the last undo took (`shift u`). */
  | { readonly kind: 'undo' }
  | { readonly kind: 'redo' }
  /** The restore panel (`shift r`). */
  | { readonly kind: 'history' }
  /** The settings window. */
  | { readonly kind: 'settings' }
  /** The focus goes to the to-do pane. */
  | { readonly kind: 'todos' };

/** The page's action for a key, or `null` when the page leaves the key to the browser. */
export function keyAction(press: KeyPress, groups: number): KeyAction | null {
  const { key } = press;
  if (press.typing || press.altKey || press.ctrlKey || press.metaKey) return null;
  if (key === 'f' || key === 'F') return press.repeat ? null : { kind: 'codes' };
  if (key === '/') return press.repeat ? null : { kind: 'search' };
  if (key === 's' || key === 'S') return press.repeat ? null : { kind: 'settings' };
  if (key === 'v' || key === 'V') return press.repeat ? null : { kind: 'view' };
  if (key === 'u' || key === 'U') return press.repeat ? null : { kind: press.shiftKey ? 'redo' : 'undo' };
  // plain `r` is the editor's (edit mode)
  if ((key === 'r' || key === 'R') && press.shiftKey) return press.repeat ? null : { kind: 'history' };
  if (key === 't' || key === 'T') return press.repeat ? null : { kind: 'todos' };
  if (/^[1-9]$/.test(key) && Number(key) <= groups) return { kind: 'group', index: Number(key) - 1 };
  return null;
}

/** What a key does while the jump codes show. */
export type CodeStep =
  | { readonly kind: 'open'; readonly index: number; readonly background: boolean }
  | { readonly kind: 'narrow'; readonly typed: string }
  | { readonly kind: 'cancel' }
  | { readonly kind: 'hold' }
  /** The page's own keys take the key; `keep`: the codes stay, for the next group. */
  | { readonly kind: 'pass'; readonly keep: boolean };

/**
 * The step for a key while the codes of `count` tiles show and `typed` is typed so far: the codes of core's
 * `jumpCode`, in the key scheme of the first page (`f`, then the letters; Shift opens behind this tab).
 */
export function codeStep(typed: string, press: KeyPress, count: number): CodeStep {
  const { key } = press;
  if (key === 'Shift') return { kind: 'hold' };
  if (press.ctrlKey || press.metaKey || press.altKey) return { kind: 'pass', keep: false };
  if (/^[1-9]$/.test(key)) return { kind: 'pass', keep: true };
  const next = typed + (key.length === 1 ? key.toLowerCase() : '\0');
  let narrows = false;
  for (let i = 0; i < count; i += 1) {
    const code = jumpCode(i, count);
    if (code === next) return { kind: 'open', index: i, background: press.shiftKey };
    if (code.startsWith(next)) narrows = true;
  }
  // Escape, or a letter no tile has
  return narrows ? { kind: 'narrow', typed: next } : { kind: 'cancel' };
}
