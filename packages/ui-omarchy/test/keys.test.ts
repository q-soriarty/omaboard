// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import { KEY_ROWS, KEY_SECTIONS, isKnownKey, keyAction } from '../src/keys';
import type { KeyAction, KeyPress } from '../src/keys';
import { library } from './library';
import { mount, part, press } from './mount';

// The one key table: keyAction reads it, the settings window lists it, and the status line and the window footers
// name nothing that is not in it. A key without a row fails here.

const press0: KeyPress = { key: '', ctrlKey: false, metaKey: false, altKey: false, shiftKey: false, typing: false, repeat: false };

/** The action of a key as the page gets it, with `shift` held or not. */
const action = (key: string, shiftKey = false): KeyAction | null => keyAction({ ...press0, key, shiftKey }, 9);

describe('the key table', () => {
  it('has a row for every key the page acts on: whatever keyAction answers, a row of the table says it', () => {
    const typed = [...'abcdefghijklmnopqrstuvwxyz0123456789/?.,;\'[]-=\\`'];
    const answered = new Set<string>();
    for (const key of typed) {
      for (const shiftKey of [false, true]) {
        for (const letter of shiftKey ? [key.toUpperCase()] : [key]) {
          const found = action(letter, shiftKey);
          if (!found) continue;
          answered.add(found.kind);
          // the row is the one whose binding made the answer
          const row = KEY_ROWS.find((entry) =>
            found.kind === 'group' ? entry.keys === '1-9' : entry.page?.kind === found.kind && entry.page.key === key.toLowerCase(),
          );
          expect(row, `${shiftKey ? 'shift ' : ''}${key} answers ${found.kind} and has no row`).toBeDefined();
        }
      }
    }
    // and every kind of action there is has a key: nothing in the table is dead
    expect([...answered].sort()).toEqual(['codes', 'group', 'history', 'redo', 'search', 'settings', 'split', 'todos', 'undo', 'view']);
    for (const row of KEY_ROWS.filter((entry) => entry.page)) {
      expect(action(row.page?.key ?? '', row.page?.shift ?? false)?.kind, row.keys).toBe(row.page?.kind);
    }
  });

  it('keeps the keys as they were: the same key for the same action, a held key does not repeat', () => {
    const kinds = ['f', '/', 's', 'v', 'u', 't'].map((key) => action(key)?.kind);
    expect(kinds).toEqual(['codes', 'search', 'settings', 'view', 'undo', 'todos']);
    expect(action('U', true)?.kind).toBe('redo');
    expect(action('R', true)?.kind).toBe('history');
    expect(action('r')).toBeNull();
    expect(action('4')).toEqual({ kind: 'group', index: 3 });
    expect(keyAction({ ...press0, key: 'u', repeat: true }, 3)).toBeNull();
    expect(keyAction({ ...press0, key: '4' }, 3)).toBeNull();
    expect(keyAction({ ...press0, key: 'u', ctrlKey: true }, 3)).toBeNull();
    expect(keyAction({ ...press0, key: 'u', typing: true }, 3)).toBeNull();
  });

  it('names a mouse path for every key, and a section for every row', () => {
    expect(KEY_ROWS.length).toBeGreaterThan(30);
    for (const row of KEY_ROWS) {
      expect(row.mouse.trim(), `${row.keys} has no mouse path`).not.toBe('');
      expect(row.does.trim(), `${row.keys} says nothing`).not.toBe('');
      expect(Object.keys(KEY_SECTIONS)).toContain(row.section);
    }
    // the state-dependent keys of one section are all there: the page's own, by name
    const page = KEY_ROWS.filter((row) => row.section === 'page').map((row) => row.keys);
    expect(page).toEqual(['/', '1-9', 'f', 'e', 'n', 't', 'v', 'u', 'shift u', 'shift r', 's']);
  });

  it('knows the labels the status line and the footers use, and none it has no row for', () => {
    for (const label of ['/', '1', '1-3', '1-9', 'f', 'e', 'n', 't', 'v', 'p', 'u', 'shift u', 'shift r', 's', 'tab', 'esc', '↵', '↑↓', '←↑↓→', '←→', 'ctrl ↵', 'x', 'm', 'r', 'i', 'a-z', 'letter', 'ab…', 'shift']) {
      expect(isKnownKey(label), label).toBe(true);
    }
    for (const label of ['q', 'w', 'ctrl x', 'f1', '10-12']) expect(isKnownKey(label), label).toBe(false);
  });
});

describe('the keys in the settings window', () => {
  it('lists every row of the table with its key and what it does, in the order of the table', async () => {
    const { main } = await mount(library());
    press('s');
    const list = part(main, 'settings-key-list');
    const rows = [...list.querySelectorAll<HTMLElement>('.ob-set-key')];
    expect(rows.map((node) => node.textContent)).toEqual(KEY_ROWS.map((row) => row.keys));
    expect(rows.map((node) => node.nextElementSibling?.textContent)).toEqual(KEY_ROWS.map((row) => row.does));
    // each section has its title, and the mouse's way is the tooltip of the line
    expect([...list.querySelectorAll('.ob-set-keys-title')].map((node) => node.textContent)).toEqual(Object.values(KEY_SECTIONS));
    expect(rows[0]?.nextElementSibling?.getAttribute('title')).toBe(`with the mouse: ${KEY_ROWS[0]?.mouse}`);
  });

  it('is the section after search, in the left column, as the drawing has it', async () => {
    const { main } = await mount(library());
    press('s');
    const section = part(main, 'settings-keys');
    expect(section.querySelector('.ob-set-section-title')?.textContent).toBe('keys');
    expect(section.previousElementSibling).toBe(part(main, 'settings-search'));
  });

});
