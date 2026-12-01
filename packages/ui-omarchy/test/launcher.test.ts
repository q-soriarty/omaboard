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

describe('the search pane on the page', () => {
  const mouseDown = (node: Element): MouseEvent => {
    const event = new MouseEvent('mousedown', { bubbles: true, cancelable: true });
    node.dispatchEvent(event);
    return event;
  };

  it('is on the page from the start, before the sites, with the results shut', async () => {
    const { main } = await launch();
    const search = part(main, 'search');
    expect(search.hidden).toBe(false);
    expect(search.parentElement).toBe(part(main, 'page'));
    expect(part(main, 'results').closest('[data-part="launcher"]')).not.toBeNull();
    expect(search.contains(part(main, 'search-input'))).toBe(true);
    expect(search.contains(part(main, 'engine'))).toBe(true);
    // the placeholder and the engine are there before the first key
    expect((part(main, 'search-input') as HTMLInputElement).placeholder).toBe('search or address');
    expect(part(main, 'engine').textContent).toBe('ddg');
    expect(shown(main)).toBe(false);
    // it is lit only while the results are open
    expect(search.hasAttribute('data-active')).toBe(false);
    press('/');
    expect(search.hasAttribute('data-active')).toBe(true);
    press('Escape', {}, part(main, 'search-input'));
    expect(search.hasAttribute('data-active')).toBe(false);
  });

  it('opens the results when the line takes the focus, with a click or a tab', async () => {
    const { main, input } = await launch(['rust async book']);
    const tile = part(main, 'grid').querySelector<HTMLElement>('.ob-tile') as HTMLElement;
    tile.focus();
    expect(mouseDown(input).defaultPrevented).toBe(false);
    input.focus();
    expect(shown(main)).toBe(true);
    expect(input.getAttribute('aria-expanded')).toBe('true');
    expect(rows(main)).toEqual(['history: rust async book']);
    // what had the focus before gets it back on Escape
    press('Escape', {}, input);
    expect(shown(main)).toBe(false);
    expect(document.activeElement).toBe(tile);
  });

  it('takes a click in the pane outside the line as a click in the line, and keeps the focus there', async () => {
    const { main, input } = await launch();
    const down = mouseDown(part(main, 'search'));
    expect(down.defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(input);
    expect(shown(main)).toBe(true);
    // again with the results open: nothing closes, nothing moves
    expect(mouseDown(part(main, 'search')).defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(input);
    expect(shown(main)).toBe(true);
  });

  it('opens a result with a click, as Enter does, and a click on the engine turns it', async () => {
    const { main, input, opened, history } = await launch();
    input.focus();
    type(input, 'rust');
    const second = part(main, 'results-list').querySelectorAll<HTMLElement>('.ob-row')[2] as HTMLElement;
    mouseDown(second);
    expect(shown(main)).toBe(true);
    click(second);
    expect(opened).toEqual(['front https://docs.rs/']);
    expect(shown(main)).toBe(false);
    expect(history.load()).toEqual([]);
    expect(document.activeElement).not.toBe(input);

    input.focus();
    mouseDown(part(main, 'engine'));
    click(part(main, 'engine'));
    await flush();
    expect(part(main, 'engine').textContent).toBe('google');
    expect(shown(main)).toBe(true);
  });

  it('opens a result in a tab behind with Ctrl and a click', async () => {
    const { main, input, opened } = await launch();
    input.focus();
    type(input, 'rust');
    (part(main, 'results-list').querySelectorAll('.ob-row')[1] as HTMLElement).dispatchEvent(new MouseEvent('click', { bubbles: true, ctrlKey: true }));
    expect(opened).toEqual(['behind https://www.rust-lang.org/']);
  });

  it('closes the results and lets go of the line on Escape and on a click outside', async () => {
    const { main, input } = await launch();
    input.focus();
    type(input, 'rust');
    press('Escape', {}, input);
    expect(shown(main)).toBe(false);
    expect(document.activeElement).not.toBe(input);
    expect(input.value).toBe('');

    input.focus();
    type(input, 'rust');
    expect(mouseDown(part(main, 'scrim')).defaultPrevented).toBe(true);
    expect(shown(main)).toBe(false);
    expect(document.activeElement).not.toBe(input);
    // the line opens again, empty
    input.focus();
    expect(shown(main)).toBe(true);
    expect(input.value).toBe('');
  });

  it('closes when the focus leaves for another control, with a typed word left behind', async () => {
    const { main, input } = await launch();
    input.focus();
    type(input, 'rust');
    const other = document.createElement('button');
    document.body.append(other);
    other.focus();
    expect(shown(main)).toBe(false);
    expect(document.activeElement).toBe(other);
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

  it('sorts what is typed into the web, sites, the search inside a site and history', async () => {
    const { main, input } = await launch(['rust async book', 'ethercat']);
    press('/');
    type(input, 'rust');
    expect(rows(main)).toEqual([
      'web: ddg | search the web for “rust”',
      'sites: rust-lang | rust-lang.org | Rust rust-lang | Dev',
      'sites: docs.rs | docs.rs | Rust docs.rs | Dev',
      'sites: crates.io | crates.io | Rust crates.io | Dev',
      'scoped: docs.rs | search docs.rs for “rust”',
      'scoped: crates.io | search crates.io for “rust”',
      'history: rust async book',
    ]);
    expect(sections(main)).toEqual(['web', 'sites 3', 'search inside a site tab', 'history']);
    expect(part(main, 'results').querySelector('.ob-count')?.textContent).toBe('7');
  });

  it('finds a site by its name, its alias or its address, a word at a time', async () => {
    const { main, input } = await launch();
    press('/');
    type(input, 'mail');
    expect(rows(main)[1]).toBe('sites: Mail | mail.example.com | Rust Mail | Dev');
    type(input, 'github');
    expect(rows(main)[1]).toBe('sites: github | github.com | Repos and CI | Dev');
    type(input, 'gh');
    expect(rows(main)[1]).toBe('sites: github | github.com | Repos and CI | Dev');
    type(input, 'rs');
    expect(rows(main)[1]).toBe('sites: docs.rs | docs.rs | Rust docs.rs | Dev');
    type(input, 'example.com');
    expect(rows(main)).toContain('sites: Wiki | wiki.example.com | Wiki description | Misc');
    type(input, 'nothing like this');
    expect(rows(main)).toEqual(['web: ddg | search the web for “nothing like this”']);
  });

  it('shows the jump code of the sites in the group in view, and the selected row says Enter', async () => {
    const { main, input } = await launch();
    press('/');
    type(input, 'rust');
    expect(selected(main)).toBe('ddg');
    expect(keyOf(main, 'rust-lang')).toBe(jumpCode(3, 5));
    press('ArrowDown', {}, input);
    expect(keyOf(main, 'rust-lang')).toBe(`↵ ${jumpCode(3, 5)}`);
    expect(keyOf(main, 'crates.io')).toBe(jumpCode(2, 5));
    type(input, 'wiki');
    press('ArrowDown', {}, input);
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
    expect(rows(main)[1]).toBe('sites: <img src=x onerror=alert(1)> | marked.example.com | <b>bold</b> | Misc');
    expect(main.querySelector('b, img[src="x"]')).toBeNull();
  });
});

describe('opening a result', () => {
  it('searches the web on Enter, selected first, and a site only when the arrow moved to it', async () => {
    const { main, input, opened, history } = await launch();
    press('/');
    type(input, 'rust');
    expect(selected(main)).toBe('ddg');
    press('ArrowDown', {}, input);
    expect(selected(main)).toBe('rust-lang');
    press('Enter', {}, input);
    expect(opened).toEqual(['front https://www.rust-lang.org/']);
    expect(shown(main)).toBe(false);
    expect(history.load()).toEqual([]);
  });

  it('searches the web for words that start like a saved site, and opens the site after a step down', async () => {
    const lib = searchLibrary();
    const calendar = { ...site('d6', 'Google Calendar', 'https://calendar.google.com/', 'calendar'), description: 'Events' };
    const withCalendar: Library = { ...lib, groups: lib.groups.map((group, g) => (g === 0 ? { ...group, sites: [...group.sites, calendar] } : group)) };
    const { main, input, opened } = await launch([], withCalendar);
    press('/');
    type(input, 'cal');
    expect(rows(main)[1]).toContain('sites: Google Calendar');
    expect(selected(main)).toBe('ddg');
    press('Enter', {}, input);
    expect(opened).toEqual(['front https://duckduckgo.com/?q=cal']);
    press('/');
    type(input, 'cal');
    press('ArrowDown', {}, input);
    expect(selected(main)).toBe('Google Calendar');
    press('Enter', {}, input);
    expect(opened).toEqual(['front https://duckduckgo.com/?q=cal', 'front https://calendar.google.com/']);
  });

  it('moves with the arrows, around the ends, and opens the row it stops on', async () => {
    const { main, input, opened } = await launch();
    press('/');
    type(input, 'rust');
    press('ArrowUp', {}, input);
    expect(selected(main)).toBe('crates.io');
    press('ArrowDown', {}, input);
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
    const { main, input, opened, history } = await launch(['older', 'rust']);
    press('/');
    type(input, 'rust');
    expect(selected(main)).toBe('ddg');
    press('Enter', {}, input);
    expect(opened).toEqual(['front https://duckduckgo.com/?q=rust']);
    expect(history.load()).toEqual(['rust', 'older']);
  });

  it('opens the row in a tab behind with Ctrl or Cmd and Enter', async () => {
    const { input, opened } = await launch();
    press('/');
    type(input, 'rust');
    press('ArrowDown', {}, input);
    press('Enter', { ctrlKey: true }, input);
    press('/');
    type(input, 'wiki');
    press('ArrowDown', {}, input);
    press('Enter', { metaKey: true }, input);
    press('/');
    type(input, 'wiki');
    press('Enter', { ctrlKey: true }, input);
    expect(opened).toEqual(['behind https://www.rust-lang.org/', 'behind https://wiki.example.com/', 'behind https://duckduckgo.com/?q=wiki']);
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
    const second = part(main, 'results-list').querySelectorAll('.ob-row')[2] as HTMLElement;
    second.dispatchEvent(new MouseEvent('mousemove', { bubbles: true }));
    expect(selected(main)).toBe('docs.rs');
    click(second);
    press('/');
    type(input, 'rust');
    (part(main, 'results-list').querySelectorAll('.ob-row')[3] as HTMLElement).dispatchEvent(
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
    for (let i = 0; i < 4; i += 1) press('ArrowDown', {}, input);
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
    press('Tab', {}, input);
    await flush();
    expect((await store.load()).library.settings.engine).toBe('google');
    expect(part(main, 'engine').textContent).toBe('google');
    expect(rows(main)[0]).toBe('web: google | search the web for “wiki”');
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
