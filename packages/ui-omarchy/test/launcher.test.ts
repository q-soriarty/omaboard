// @vitest-environment happy-dom
import { emptyLibrary, jumpCode } from '@omaboard/core';
import type { Library } from '@omaboard/core';
import { describe, expect, it } from 'vitest';
import { memoryHistory } from '../src/index';
import type { SearchHistory } from '../src/index';
import { site } from './library';
import { click, flush, mount, part, press } from './mount';

// The search launcher through the page: `/` opens it, typing fills the results, Enter opens, Escape closes. Every
// address goes to a recorded `open`, so no test leaves the computer.

/** Two groups: Dev (five sites, four of them about Rust) and Misc (a mail site and a note that is no web address). */
function searchLibrary(): Library {
  const dev = [
    site('d1', 'github', 'https://github.com/', 'github-logo'),
    site('d2', 'docs.rs', 'https://docs.rs/', 'book'),
    site('d3', 'crates.io', 'https://crates.io/', 'package'),
    site('d4', 'rust-lang', 'https://www.rust-lang.org/', 'gear'),
    site('d5', 'Mail', 'https://mail.example.com/', 'envelope-simple'),
  ].map((entry) => ({ ...entry, description: entry.name === 'github' ? 'Repos and CI' : `Rust ${entry.name}` }));
  const misc = [site('m1', 'Note', 'javascript:alert(1)', 'note'), site('m2', 'Wiki', 'https://wiki.example.com/', 'book')];
  const base = emptyLibrary();
  return {
    ...base,
    groups: [
      { id: 'g1', name: 'Dev', iconMode: 'phosphor', sites: dev },
      { id: 'g2', name: 'Misc', iconMode: 'phosphor', sites: misc },
    ],
    settings: { ...base.settings, activeGroup: 'g1' },
  };
}

interface Launched {
  main: HTMLElement;
  opened: string[];
  history: SearchHistory;
  input: HTMLInputElement;
  store: Awaited<ReturnType<typeof mount>>['store'];
}

async function launch(initial: string[] = [], library: Library = searchLibrary()): Promise<Launched> {
  const opened: string[] = [];
  const history = memoryHistory(initial);
  const { main, store } = await mount(library, {
    open: (url) => opened.push(`front ${url}`),
    openBehind: (url) => opened.push(`behind ${url}`),
    searchHistory: history,
  });
  return { main, opened, history, input: part(main, 'search-input') as HTMLInputElement, store };
}

const shown = (main: HTMLElement): boolean => !part(main, 'launcher').hidden;

/** What the user types into the line. */
function type(input: HTMLInputElement, value: string): void {
  input.value = value;
  input.dispatchEvent(new Event('input', { bubbles: true }));
}

/** The rows as they read: `section: name | what the row says`. */
const rows = (main: HTMLElement): string[] =>
  [...part(main, 'results-list').querySelectorAll<HTMLElement>('.ob-row')].map((row) => {
    const [, ...cells] = [...row.children].filter((cell) => !cell.classList.contains('ob-row-key'));
    return `${row.dataset['section']}: ${cells.map((cell) => cell.textContent).join(' | ')}`;
  });

const sections = (main: HTMLElement): string[] =>
  [...part(main, 'results-list').querySelectorAll('.ob-section')].map((head) => [...head.children].map((c) => c.textContent).join(' ').trim());

const selected = (main: HTMLElement): string | null | undefined =>
  part(main, 'results-list').querySelector('.ob-row[aria-selected="true"] .ob-row-name')?.textContent;

const keyOf = (main: HTMLElement, name: string): string | undefined =>
  [...part(main, 'results-list').querySelectorAll('.ob-row')].find((row) => row.querySelector('.ob-row-name')?.textContent === name)?.querySelector('.ob-row-key')
    ?.textContent;
const selectedKey = (main: HTMLElement): string | undefined =>
  part(main, 'results-list').querySelector('.ob-row[aria-selected="true"] .ob-row-key')?.textContent ?? undefined;

describe('opening the launcher', () => {
  it('opens on / with the cursor in the line, and shows the key in the status line', async () => {
    const { main, input } = await launch();
    expect(shown(main)).toBe(false);
    expect(main.querySelector('[data-part="keys"] .ob-key')?.textContent).toBe('/');
    expect(press('/').defaultPrevented).toBe(true);
    expect(shown(main)).toBe(true);
    expect(document.activeElement).toBe(input);
    expect(input.getAttribute('aria-expanded')).toBe('true');
    expect(part(main, 'engine').textContent).toBe('ddg');
    const hints = [...part(main, 'launcher-keys').querySelectorAll('.ob-hint')].map((hint) => (hint.textContent ?? '').trim());
    expect(hints).toEqual(['↑↓move', '↵open', 'ctrl ↵new tab', 'tabengine', 'escclose']);
  });

  it('leaves / to a text field, and a held / to the browser', async () => {
    const { main, input } = await launch();
    press('/');
    expect(press('/', {}, input).defaultPrevented).toBe(false);
    press('Escape', {}, input);
    expect(shown(main)).toBe(false);
    press('/', { repeat: true });
    expect(shown(main)).toBe(false);
  });

  it('is open to search the web even when the library has no groups', async () => {
    const { main, input, opened } = await launch([], emptyLibrary());
    press('/');
    type(input, 'beckhoff ethercat');
    expect(rows(main)).toEqual(['web: ddg | search the web for “beckhoff ethercat”']);
    press('Enter', {}, input);
    expect(opened).toEqual(['front https://duckduckgo.com/?q=beckhoff%20ethercat']);
  });
});

describe('results as you type', () => {
  it('shows the recent searches before anything is typed, with nothing selected', async () => {
    const { main } = await launch(['rust async book', 'ethercat distributed clocks']);
    press('/');
    expect(rows(main)).toEqual(['history: rust async book', 'history: ethercat distributed clocks']);
    expect(sections(main)).toEqual(['history']);
    expect(selected(main)).toBeUndefined();
  });

  it('says what to do when there are no recent searches either', async () => {
    const { main } = await launch();
    press('/');
    expect(rows(main)).toEqual([]);
    expect(part(main, 'results-list').textContent).toBe('no recent searches · type a search or an address');
  });

  it('sorts what is typed into sites, the search inside a site, the web and history', async () => {
    const { main, input } = await launch(['rust async book', 'ethercat']);
    press('/');
    type(input, 'rust');
    expect(rows(main)).toEqual([
      'sites: rust-lang | rust-lang.org | Rust rust-lang | Dev',
      'sites: docs.rs | docs.rs | Rust docs.rs | Dev',
      'sites: crates.io | crates.io | Rust crates.io | Dev',
      'scoped: docs.rs | search docs.rs for “rust”',
      'scoped: crates.io | search crates.io for “rust”',
      'web: ddg | search the web for “rust”',
      'history: rust async book',
    ]);
    expect(sections(main)).toEqual(['sites 3', 'search inside a site tab', 'web', 'history']);
    expect(part(main, 'results').querySelector('.ob-count')?.textContent).toBe('7');
  });

  it('finds a site by its name, its alias or its address, a word at a time', async () => {
    const { main, input } = await launch();
    press('/');
    type(input, 'mail');
    expect(rows(main)[0]).toBe('sites: Mail | mail.example.com | Rust Mail | Dev');
    type(input, 'github');
    expect(rows(main)[0]).toBe('sites: github | github.com | Repos and CI | Dev');
    type(input, 'gh');
    expect(rows(main)[0]).toBe('sites: github | github.com | Repos and CI | Dev');
    type(input, 'rs');
    expect(rows(main)[0]).toBe('sites: docs.rs | docs.rs | Rust docs.rs | Dev');
    type(input, 'example.com');
    expect(rows(main)).toContain('sites: Wiki | wiki.example.com | Wiki description | Misc');
    type(input, 'nothing like this');
    expect(rows(main)).toEqual(['web: ddg | search the web for “nothing like this”']);
  });

  it('shows the jump code of the sites in the group in view, and the selected row says Enter', async () => {
    const { main, input } = await launch();
    press('/');
    type(input, 'rust');
    expect(selected(main)).toBe('rust-lang');
    expect(keyOf(main, 'rust-lang')).toBe(`↵ ${jumpCode(3, 5)}`);
    expect(keyOf(main, 'crates.io')).toBe(jumpCode(2, 5));
    type(input, 'wiki');
    expect(keyOf(main, 'Wiki')).toBe('↵');
  });

  it('puts an address typed first, so Enter opens it', async () => {
    const { main, input, opened } = await launch();
    press('/');
    type(input, 'docs.rs');
    expect(rows(main)[0]).toBe('web: address | open docs.rs');
    expect(sections(main).slice(0, 2)).toEqual(['web', 'sites 1']);
    press('Enter', {}, input);
    expect(opened).toEqual(['front https://docs.rs']);
  });

  it('never lists a site that is no web address, and shows every word as text', async () => {
    const lib = searchLibrary();
    const marked: Library = {
      ...lib,
      groups: lib.groups.map((group, g) =>
        g === 1 ? { ...group, sites: [...group.sites, { ...site('m3', '<img src=x onerror=alert(1)>', 'https://marked.example.com/'), description: '<b>bold</b>' }] } : group,
      ),
    };
    const { main, input } = await launch([], marked);
    press('/');
    type(input, 'note');
    expect(rows(main)).toEqual(['web: ddg | search the web for “note”']);
    type(input, 'marked');
    expect(rows(main)[0]).toBe('sites: <img src=x onerror=alert(1)> | marked.example.com | <b>bold</b> | Misc');
    expect(main.querySelector('b, img[src="x"]')).toBeNull();
  });
});

describe('opening a result', () => {
  it('opens the selected site on Enter and puts the launcher away', async () => {
    const { main, input, opened, history } = await launch();
    press('/');
    type(input, 'rust');
    press('Enter', {}, input);
    expect(opened).toEqual(['front https://www.rust-lang.org/']);
    expect(shown(main)).toBe(false);
    expect(history.load()).toEqual([]);
  });

  it('moves with the arrows, around the ends, and opens the row it stops on', async () => {
    const { main, input, opened } = await launch();
    press('/');
    type(input, 'rust');
    press('ArrowUp', {}, input);
    expect(selected(main)).toBe('ddg');
    press('ArrowDown', {}, input);
    expect(selected(main)).toBe('rust-lang');
    press('ArrowDown', {}, input);
    press('ArrowDown', {}, input);
    expect(selected(main)).toBe('crates.io');
    press('Enter', {}, input);
    expect(opened).toEqual(['front https://crates.io/']);
  });

  it('searches the web for the typed words and remembers them, once, newest first', async () => {
    const { input, opened, history } = await launch(['older', 'rust']);
    press('/');
    type(input, 'rust');
    press('ArrowUp', {}, input);
    press('Enter', {}, input);
    expect(opened).toEqual(['front https://duckduckgo.com/?q=rust']);
    expect(history.load()).toEqual(['rust', 'older']);
  });

  it('opens the row in a tab behind with Ctrl or Cmd and Enter', async () => {
    const { input, opened } = await launch();
    press('/');
    type(input, 'rust');
    press('Enter', { ctrlKey: true }, input);
    press('/');
    type(input, 'wiki');
    press('Enter', { metaKey: true }, input);
    expect(opened).toEqual(['behind https://www.rust-lang.org/', 'behind https://wiki.example.com/']);
  });

  it('searches again with a row of the history, even when it is an address', async () => {
    const { main, input, opened } = await launch(['docs.rs']);
    press('/');
    press('ArrowDown', {}, input);
    expect(selected(main)).toBe('docs.rs');
    press('Enter', {}, input);
    expect(opened).toEqual(['front https://duckduckgo.com/?q=docs.rs']);
  });

  it('does nothing on Enter with nothing typed and nothing selected', async () => {
    const { main, input, opened } = await launch(['rust']);
    press('/');
    press('Enter', {}, input);
    expect(opened).toEqual([]);
    expect(shown(main)).toBe(true);
  });

  it('opens a row that is clicked, and a click with Ctrl behind', async () => {
    const { main, input, opened } = await launch();
    press('/');
    type(input, 'rust');
    const second = part(main, 'results-list').querySelectorAll('.ob-row')[1] as HTMLElement;
    second.dispatchEvent(new MouseEvent('mousemove', { bubbles: true }));
    expect(selected(main)).toBe('docs.rs');
    click(second);
    press('/');
    type(input, 'rust');
    (part(main, 'results-list').querySelectorAll('.ob-row')[2] as HTMLElement).dispatchEvent(
      new MouseEvent('click', { bubbles: true, ctrlKey: true }),
    );
    expect(opened).toEqual(['front https://docs.rs/', 'behind https://crates.io/']);
  });

  it('refuses to open anything but a web address typed as one', async () => {
    const { main, input, opened } = await launch();
    press('/');
    type(input, 'javascript://alert(1)');
    expect(rows(main)).toEqual([]);
    press('Enter', {}, input);
    expect(opened).toEqual([]);
  });
});

describe('searching inside a site', () => {
  it('turns the line into the site search on its alias and a space, for one search', async () => {
    const { main, input, opened, history } = await launch();
    press('/');
    type(input, 'github ');
    expect(part(main, 'engine').textContent).toBe('github');
    expect(input.value).toBe('');
    expect(input.placeholder).toBe('search here');
    expect(part(main, 'results-list').textContent).toBe('type what you are looking for on github.com');
    type(input, 'rust tokio');
    expect(rows(main)).toEqual(['scoped: github | search github.com for “rust tokio”']);
    press('Enter', {}, input);
    expect(opened).toEqual(['front https://github.com/search?q=rust%20tokio']);
    expect(history.load()).toEqual([]);
    press('/');
    expect(part(main, 'engine').textContent).toBe('ddg');
    expect(input.placeholder).toBe('search or address');
  });

  it('opens the search of a site found, from its row', async () => {
    const { main, input, opened } = await launch();
    press('/');
    type(input, 'rust');
    press('ArrowDown', {}, input);
    press('ArrowDown', {}, input);
    press('ArrowDown', {}, input);
    expect(selected(main)).toBe('docs.rs');
    expect(selectedKey(main)).toBe('↵ rs rust');
    press('Enter', {}, input);
    expect(opened).toEqual(['front https://docs.rs/releases/search?query=rust']);
  });

  it('takes Tab on a site that has a search into it, and Escape and Backspace out of it', async () => {
    const { main, input } = await launch();
    press('/');
    type(input, 'rust');
    press('ArrowDown', {}, input);
    expect(selected(main)).toBe('docs.rs');
    expect(press('Tab', {}, input).defaultPrevented).toBe(true);
    expect(part(main, 'engine').textContent).toBe('docs.rs');
    expect(input.value).toBe('');
    press('Escape', {}, input);
    expect(shown(main)).toBe(true);
    expect(part(main, 'engine').textContent).toBe('ddg');
    press('Tab', {}, input);
    press('Tab', {}, input);
    expect(part(main, 'engine').textContent).toBe('ddg');
    type(input, 'rust');
    press('ArrowDown', {}, input);
    press('Tab', {}, input);
    expect(part(main, 'engine').textContent).toBe('docs.rs');
    press('Backspace', {}, input);
    expect(part(main, 'engine').textContent).toBe('ddg');
  });

  it('leaves the site search when the engine chip is clicked', async () => {
    const { main, input } = await launch();
    press('/');
    type(input, 'gh ');
    expect(part(main, 'engine').textContent).toBe('github');
    click(part(main, 'engine'));
    expect(part(main, 'engine').textContent).toBe('ddg');
  });
});

describe('the engine', () => {
  it('turns on Tab and on a click on the chip, through the settings command, and shows in the web row', async () => {
    const { main, input, store, opened } = await launch();
    press('/');
    type(input, 'wiki');
    press('ArrowUp', {}, input);
    press('Tab', {}, input);
    await flush();
    expect((await store.load()).library.settings.engine).toBe('google');
    expect(part(main, 'engine').textContent).toBe('google');
    expect(rows(main).at(-1)).toBe('web: google | search the web for “wiki”');
    click(part(main, 'engine'));
    await flush();
    expect(part(main, 'engine').textContent).toBe('startpage');
    press('Enter', {}, input);
    expect(opened).toEqual(['front https://www.startpage.com/do/search?q=wiki']);
    expect(shown(main)).toBe(false);
  });
});

describe('closing the launcher', () => {
  it('closes on Escape and gives the focus back to what had it', async () => {
    const { main, input } = await launch();
    const tile = part(main, 'grid').querySelectorAll<HTMLElement>('.ob-tile')[2] as HTMLElement;
    tile.focus();
    expect(document.activeElement).toBe(tile);
    press('/');
    expect(document.activeElement).toBe(input);
    type(input, 'rust');
    press('Escape', {}, input);
    expect(shown(main)).toBe(false);
    expect(document.activeElement).toBe(tile);
    expect(input.value).toBe('');
    press('/');
    expect(rows(main)).toEqual([]);
  });

  it('finds the tile again when the drawing replaced it while the launcher was open', async () => {
    const { main, input } = await launch();
    (part(main, 'grid').querySelectorAll<HTMLElement>('.ob-tile')[1] as HTMLElement).focus();
    press('/');
    press('Tab', {}, input);
    await flush();
    expect(part(main, 'engine').textContent).toBe('google');
    press('Escape', {}, input);
    const now = part(main, 'grid').querySelectorAll<HTMLElement>('.ob-tile')[1];
    expect(document.activeElement).toBe(now);
  });

  it('closes when the dimmed page is clicked, and gives the focus back', async () => {
    const { main } = await launch();
    const tile = part(main, 'grid').querySelector<HTMLElement>('.ob-tile') as HTMLElement;
    tile.focus();
    press('/');
    const down = new MouseEvent('mousedown', { bubbles: true, cancelable: true });
    part(main, 'scrim').dispatchEvent(down);
    expect(down.defaultPrevented).toBe(true);
    expect(shown(main)).toBe(false);
    expect(document.activeElement).toBe(tile);
  });

  it('keeps the focus in the line when the panes are clicked, and closes when the focus leaves for good', async () => {
    const { main, input } = await launch();
    press('/');
    const down = new MouseEvent('mousedown', { bubbles: true, cancelable: true });
    part(main, 'results').dispatchEvent(down);
    expect(down.defaultPrevented).toBe(true);
    expect(shown(main)).toBe(true);
    const other = document.createElement('button');
    document.body.append(other);
    other.focus();
    expect(shown(main)).toBe(false);
    expect(document.activeElement).toBe(other);
    press('/');
    expect(document.activeElement).toBe(input);
  });

  it('opens twice without doubling anything, and stays shut for a library change while closed', async () => {
    const { main, store } = await launch();
    press('/');
    press('/');
    expect(shown(main)).toBe(true);
    press('Escape', {}, part(main, 'search-input'));
    await store.apply('settings.set', { engine: 'google' });
    await flush();
    expect(shown(main)).toBe(false);
    press('/');
    expect(part(main, 'engine').textContent).toBe('google');
  });
});
