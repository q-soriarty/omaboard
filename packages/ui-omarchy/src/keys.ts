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
  | { readonly kind: 'todos' }
  /** The next split view: auto, on, off. */
  | { readonly kind: 'split' };

/** The kinds of action a bare key asks of the page: every action but the group keys. */
type PageKind = Exclude<KeyAction['kind'], 'group'>;

/** Where a key works: the sections of the settings window's keys list, in its order. */
export type KeySection = 'page' | 'ultrawide' | 'edit' | 'groups' | 'launcher' | 'todo' | 'windows';

/** The titles of the sections, as the settings window shows them. */
export const KEY_SECTIONS: Readonly<Record<KeySection, string>> = {
  page: 'the page',
  ultrawide: 'two panes',
  edit: 'edit mode · sites',
  groups: 'edit mode · groups',
  launcher: 'the search',
  todo: 'the to-dos',
  windows: 'windows',
};

/** One key of the page: what it is called, what it does, and the mouse's way to the same thing. */
export interface KeyRow {
  readonly section: KeySection;
  /** As the status line and the settings window show it: `u`, `shift u`, `1-9`, `←↑↓→`. */
  readonly keys: string;
  readonly does: string;
  /** The mouse's way to the same thing ("keyboard first, never keyboard only"): every key has one. */
  readonly mouse: string;
  /** What a bare key does at the page (`keyAction` reads this). The other rows are keys of an editor or a window. */
  readonly page?: { readonly key: string; readonly shift?: boolean; readonly kind: PageKind };
  /** Other labels the status line and the window footers give this key (`←→` for the arrows of a field). */
  readonly also?: readonly string[];
}

/**
 * The one table of the page's keys. `keyAction` is read from the rows that have `page`, the settings window lists
 * every row, and a test holds that every key the status line and the window footers name has a row here, so the
 * three cannot drift apart. A key of an editor or a window is a row with no `page`: that editor or window handles
 * the key, and the row is there so that the list is whole.
 */
export const KEY_ROWS: readonly KeyRow[] = [
  { section: 'page', keys: '/', does: 'search the web, or open an address or a site', mouse: 'click the search pane, or the / hint', page: { key: '/', kind: 'search' } },
  { section: 'page', keys: '1-9', does: 'show that group', mouse: 'click a group in the groups pane' },
  { section: 'page', keys: 'f', does: 'show the jump codes, then type a code to open a site (shift opens it behind)', mouse: 'click the site (ctrl or middle click opens it behind)', page: { key: 'f', kind: 'codes' }, also: ['a-z', 'shift'] },
  { section: 'page', keys: 'e', does: 'edit mode on or off', mouse: 'the e hint; the esc done marker in the pane leaves it' },
  { section: 'page', keys: 'n', does: 'a new site (a new group while there is none)', mouse: 'the + new site tile, or the n hint' },
  { section: 'page', keys: 't', does: 'go to the to-do pane', mouse: 'click a to-do, or the t hint', page: { key: 't', kind: 'todos' } },
  { section: 'page', keys: 'v', does: 'the next view: grid, list, compact', mouse: 'click a view name in the pane, or the v hint', page: { key: 'v', kind: 'view' } },
  { section: 'page', keys: 'u', does: 'undo the last change', mouse: 'the u hint', page: { key: 'u', shift: false, kind: 'undo' } },
  { section: 'page', keys: 'shift u', does: 'redo what the last undo took back', mouse: 'the shift u hint', page: { key: 'u', shift: true, kind: 'redo' } },
  { section: 'page', keys: 'shift r', does: 'the restore panel: every snapshot, and what restoring it changes', mouse: 'the shift r hint, or restore… in settings', page: { key: 'r', shift: true, kind: 'history' } },
  { section: 'page', keys: 's', does: 'the settings window', mouse: 'the s hint, or the toolbar button', page: { key: 's', kind: 'settings' } },
  { section: 'ultrawide', keys: 'p', does: 'the split view: auto (two panes from 2800 px), on (two panes at any width), off (one pane)', mouse: 'the p hint, or split in settings', page: { key: 'p', kind: 'split' } },
  { section: 'ultrawide', keys: 'tab', does: 'move the focus to the other sites pane', mouse: 'click a pane' },
  { section: 'ultrawide', keys: 'shift 1-8', does: 'put that group in the second pane', mouse: 'shift-click the group, its ◨ button, or drag the group onto the second pane' },
  { section: 'edit', keys: '↵', does: 'take the site in hand, or drop it where it lies', mouse: 'drag the site' },
  { section: 'edit', keys: '←↑↓→', does: 'move the cursor, or the site in hand', mouse: 'drag the site to the place it goes' },
  { section: 'edit', keys: 'm', does: 'send the site to another group: then the number of the group', mouse: 'drag the site onto a group in the groups pane' },
  { section: 'edit', keys: 'm tab', does: 'send the site to the group of the other pane (two panes): m, then tab', mouse: 'drag the site onto the other pane' },
  { section: 'edit', keys: 'r', does: 'edit the site', mouse: 'click the site' },
  { section: 'edit', keys: 'x', does: 'delete the site: x again confirms', mouse: 'the × on the site, then delete in red' },
  { section: 'edit', keys: 'tab', does: 'switch between the sites and the groups', mouse: 'click a site or a group' },
  { section: 'edit', keys: 'esc', does: 'put a site back, or leave edit mode', mouse: 'cancel or done in the status line, or the esc done marker' },
  { section: 'groups', keys: '↑↓', does: 'move the cursor (that group shows), or the group in hand', mouse: 'drag the group onto another group' },
  { section: 'groups', keys: 'r', does: 'rename the group', mouse: 'the rename control on the group' },
  { section: 'groups', keys: 'x', does: 'delete the group and its sites: x again confirms, m moves its sites first', mouse: 'the × on the group, then delete in red, or move the sites…' },
  { section: 'groups', keys: 'n', does: 'a new group', mouse: 'the + new group row' },
  { section: 'groups', keys: 'i', does: 'import the browser’s bookmark folders as groups', mouse: 'the import bookmarks button of the empty group' },
  { section: 'launcher', keys: '↑↓', does: 'move through the results', mouse: 'point at a result' },
  { section: 'launcher', keys: '↵', does: 'open the result', mouse: 'click the result' },
  { section: 'launcher', keys: 'ctrl ↵', does: 'open it in a tab behind', mouse: 'ctrl or cmd click the result' },
  { section: 'launcher', keys: 'tab', does: 'the next search engine, or search inside the site', mouse: 'click the engine in the search pane' },
  { section: 'launcher', keys: 'esc', does: 'close the results', mouse: 'click the dimmed page' },
  { section: 'todo', keys: '↵', does: 'tick a to-do (space too); on the new line, add the typed one', mouse: 'click the to-do; the add button on the new line', also: ['space'] },
  { section: 'todo', keys: 'del', does: 'delete the to-do (backspace too)', mouse: 'the × on the to-do', also: ['backspace'] },
  { section: 'windows', keys: 'esc', does: 'close the window', mouse: 'the close button, cancel, or click the dimmed page' },
  { section: 'windows', keys: 'ctrl ↵', does: 'save what the window holds (↵ in a field too)', mouse: 'the save button' },
  { section: 'windows', keys: 'tab', does: 'the next field (←→ changes a choice)', mouse: 'click the field or the choice', also: ['←→'] },
];

/** Whether `label`, as the status line or a window footer shows a key, has a row in `KEY_ROWS`. */
export function isKnownKey(label: string): boolean {
  const names = new Set(KEY_ROWS.flatMap((row) => [row.keys, ...(row.also ?? [])]));
  // the group keys come as the range there is (`1-3`), and the jump code typed so far as `s…` or `letter`
  if (/^\d(-\d)?$/.test(label)) return names.has('1-9');
  if (label === 'letter' || label.endsWith('…')) return names.has('a-z');
  return names.has(label);
}

/** The page's action for a key, or `null` when the page leaves the key to the browser. */
export function keyAction(press: KeyPress, groups: number): KeyAction | null {
  const { key } = press;
  if (press.typing || press.altKey || press.ctrlKey || press.metaKey) return null;
  if (/^[1-9]$/.test(key)) return Number(key) <= groups ? { kind: 'group', index: Number(key) - 1 } : null;
  const lower = key.toLowerCase();
  for (const { page } of KEY_ROWS) {
    if (page?.key !== lower || (page.shift !== undefined && page.shift !== press.shiftKey)) continue;
    // a held key does not repeat an action
    return press.repeat ? null : { kind: page.kind };
  }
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
