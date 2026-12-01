// @vitest-environment happy-dom
import { emptyLibrary } from '@omaboard/core';
import { describe, expect, it } from 'vitest';
import { KEY_ROWS, isKnownKey } from '../src/keys';
import { library } from './library';
import { fakeScheme, hints, mount, part, press } from './mount';

// The keys the status line and the window footers name: every one has a row in the key table (src/keys.ts), and a
// hint that is no button names a thing the mouse does by direct manipulation.

/** The labels of the hints in the status line, as keys. */
const shown = (main: HTMLElement): string[] =>
  [...part(main, 'keys').querySelectorAll('.ob-hint .ob-key')].map((node) => node.textContent ?? '');

/** The keys of hints that stay text: the group keys, the jump codes, and what a drag does (grab, move, to group). */
const PLAIN = /^(\d(-\d)?|.+…|letter)$/;
const PLAIN_KEYS = ['f', 'tab', 'shift', '↵', '←↑↓→', '↑↓', 'm'];

describe('the keys the page names', () => {
  /** Every state of the status line the keys lead to, each reached by keys on a fresh page. */
  const states: readonly (readonly [name: string, keys: readonly (readonly [string, KeyboardEventInit?])[], wide?: boolean])[] = [
    ['the page', []],
    ['the page on an ultrawide screen', [], true],
    ['the jump codes', [['f']]],
    ['the jump codes, narrowed', [['2'], ['f'], ['a']]],
    ['edit mode', [['e']]],
    ['a site in hand', [['e'], ['Enter']]],
    ['a site sent to another group', [['e'], ['m']]],
    ['a site that asks to be deleted', [['e'], ['x']]],
    ['the groups in edit mode', [['e'], ['Tab']]],
    ['a group in hand', [['e'], ['Tab'], ['Enter']]],
    ['a group that asks to be deleted', [['e'], ['Tab'], ['x']]],
    ['the sites of a group that move before it goes', [['e'], ['Tab'], ['x'], ['m']]],
  ];

  it.each(states)('names in %s only keys that have a row in the table', async (...row) => {
    const keys = row[1] as readonly (readonly [string, KeyboardEventInit?])[];
    const wide = row[2] as boolean | undefined;
    const { main } = await mount(library(), wide ? { wide: fakeScheme(true) } : {});
    press('1');
    for (const [key, init] of keys) press(key, init);
    const labels = shown(main);
    expect(labels.length).toBeGreaterThan(0);
    for (const label of labels) expect(isKnownKey(label), `${label} in ${hints(main)}`).toBe(true);
    // a hint that is no button names a thing the mouse does by direct manipulation (a click on a group, a site or a
    // pane, a drag): a new hint of that kind has to be named here, with its row's mouse path, or be a button
    for (const node of part(main, 'keys').querySelectorAll('span.ob-hint')) {
      const label = node.querySelector('.ob-key')?.textContent ?? '';
      expect(PLAIN.test(label) || PLAIN_KEYS.includes(label), `${label} is a hint with no button in ${hints(main)}`).toBe(true);
      const name = /…$|^letter$/.test(label) ? 'a-z' : /^\d(-\d)?$/.test(label) ? '1-9' : label;
      const row = KEY_ROWS.find((entry) => entry.keys === name || entry.also?.includes(name));
      expect(row?.mouse, label).toBeTruthy();
    }
  });

  it('names only keys with a row on a page without groups, in edit mode too', async () => {
    const { main } = await mount(emptyLibrary());
    for (const label of shown(main)) expect(isKnownKey(label), label).toBe(true);
    press('e');
    for (const label of shown(main)) expect(isKnownKey(label), label).toBe(true);
  });

  it('names only keys with a row in the footers of the settings and the search', async () => {
    const { main } = await mount(library());
    press('s');
    const settings = [...part(main, 'settings').querySelectorAll('.ob-window-keys .ob-key')].map((node) => node.textContent ?? '');
    expect(settings.length).toBe(3);
    press('Escape');
    for (const label of [...settings, ...[...part(main, 'launcher-keys').querySelectorAll('.ob-key')].map((node) => node.textContent ?? '')]) {
      expect(isKnownKey(label), label).toBe(true);
    }
  });

  it('names only keys with a row in the footer of the restore panel', async () => {
    const { main } = await mount(library());
    press('v');
    await new Promise((resolve) => setTimeout(resolve, 0));
    press('R', { shiftKey: true });
    const footer = [...part(main, 'restore').querySelectorAll('.ob-window-keys .ob-key')].map((node) => node.textContent ?? '');
    expect(footer).toEqual(['↑↓', '↵', 'esc']);
    for (const label of footer) expect(isKnownKey(label), label).toBe(true);
  });
});
