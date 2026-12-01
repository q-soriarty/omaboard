import {
  hostOf,
  jumpCode,
  nextEngine,
  remember,
  scopeByWord,
  scopedSuggestions,
  searchTarget,
  siteSearchOf,
  suggestions,
} from '@omaboard/core';
import type { Engine, Group, Library, Site, Suggestion } from '@omaboard/core';
import phosphor from '../assets/fonts/phosphor-map.json';
import './launcher.css';
import { make } from './dom';
import type { SearchHistory } from './search';
import { isWebAddress, siteIcon } from './tiles';

/** What the launcher needs from the page around it. */
export interface LauncherContext {
  readonly library: () => Library;
  /** The index of the group in view: its sites lead the sites found, and its jump codes are shown. */
  readonly active: () => number;
  /** Keeps the chosen engine in the settings, through the store. */
  readonly setEngine: (engine: Engine) => void;
  /** Opens an address the user chose. */
  readonly open: (url: string) => void;
  /** Opens an address in a tab behind this one. */
  readonly openBehind: (url: string) => void;
  readonly history: SearchHistory;
}

/** The kinds of row the results are sorted into, in the order the drawing shows them. */
type Section = 'sites' | 'scoped' | 'web' | 'history';

/** One row of the results. The site's own words are data: every one of them is shown as text. */
interface Row {
  readonly section: Section;
  readonly item: Suggestion;
  /** The site a `sites` or `scoped` row is about, with the group it sits in and its jump code in the group in view. */
  readonly site?: Site;
  readonly group?: Group;
  readonly code?: string;
}

const GLYPHS = new Map(Object.entries(phosphor.regular));

const SECTION_LABEL: Record<Section, string> = {
  sites: 'sites',
  scoped: 'search inside a site',
  web: 'web',
  history: 'history',
};

const PLACEHOLDER = 'search or address';

/** The hints under the results: the keys the launcher answers to. */
const HINTS: readonly (readonly [key: string, does: string])[] = [
  ['↑↓', 'move'],
  ['↵', 'open'],
  ['ctrl ↵', 'new tab'],
  ['tab', 'engine'],
  ['esc', 'close'],
];

const mod = (n: number, m: number): number => ((n % m) + m) % m;

/** A Phosphor glyph by name, as the icon cell of a row. */
function glyph(doc: Document, name: string): HTMLElement {
  const box = make(doc, 'span', 'ob-icon');
  box.setAttribute('aria-hidden', 'true');
  const code = GLYPHS.get(name);
  box.append(make(doc, 'span', 'ob-glyph', code ? String.fromCodePoint(parseInt(code, 16)) : '?'));
  return box;
}

/** The group and site of a suggestion of core, found again in the library: core's rows carry words, not the site. */
function locate(library: Library, active: number, item: Suggestion): { site: Site; group: Group; code?: string } | null {
  let fallback: { site: Site; group: Group; code?: string } | null = null;
  for (const [g, group] of library.groups.entries()) {
    const at = group.sites.findIndex((site) => site.name === item.text && site.url === item.url);
    const site = group.sites[at];
    if (!site) continue;
    const found = { site, group, ...(g === active ? { code: jumpCode(at, group.sites.length) } : {}) };
    if (item.meta.startsWith(group.name)) return found;
    fallback ??= found;
  }
  return fallback;
}

/** The site row for the site whose search alias is exactly what is typed, in the shape of core's own site rows. */
function aliased(library: Library, raw: string): Suggestion | null {
  const word = raw.trim().toLowerCase();
  if (!word || /\s/.test(word)) return null;
  for (const group of library.groups) {
    for (const site of group.sites) {
      if (siteSearchOf(site)?.alias !== word) continue;
      return { kind: 'site', text: site.name, meta: `${group.name} · own site`, icon: site.glyph, url: site.url, scope: site };
    }
  }
  return null;
}

/**
 * The rows for what is typed, in sections: the web, sites, the search inside a site, history. Core decides what is
 * found (`suggestions`, `scopedSuggestions`); here the rows are only sorted into sections. The web row, or the
 * address typed, goes first and is the one selected, so Enter searches the web (or opens the address) however much
 * the words look like a saved site, as the old h-board did; the arrow keys move down into the sites. A site that is
 * no web address is left out: the page opens nothing else. Inside a site (`scope`) the one row is its own search.
 */
function rowsFor(library: Library, active: number, raw: string, history: readonly string[], scope: Site | null): Row[] {
  if (scope) return scopedSuggestions(scope, raw).map((item) => ({ section: 'scoped', item, site: scope }));
  const sites: Row[] = [];
  const scoped: Row[] = [];
  const web: Row[] = [];
  const earlier: Row[] = [];
  const found = suggestions(library, active, raw, history);
  // a site's alias finds the site too: `gh` is github.com. Core's suggestions know names, addresses and descriptions.
  const alias = aliased(library, raw);
  if (alias && !found.some((item) => item.kind === 'site' && item.url === alias.url && item.text === alias.text)) {
    found.splice(Math.max(0, found.findIndex((item) => item.kind !== 'web')), 0, alias);
  }
  for (const item of found) {
    if (item.kind === 'web') web.push({ section: 'web', item });
    else if (item.kind === 'history') earlier.push({ section: 'history', item });
    else if (item.url && isWebAddress(item.url)) {
      const found = locate(library, active, item);
      if (!found) continue;
      sites.push({ section: 'sites', item, ...found });
      const [own] = item.scope ? scopedSuggestions(item.scope, raw) : [];
      if (own) scoped.push({ section: 'scoped', item: own, site: item.scope as Site, group: found.group });
    }
  }
  return [...web, ...sites, ...scoped, ...earlier];
}

/**
 * The search launcher, as the drawing's Start and Search frames have it. The search pane (the prompt, what is typed,
 * the engine) is on the page at all times, fixed at the top (`search`, which the page places). Focusing it, with a
 * click or with `/`, opens the results pane under it with the page dimmed behind (`root`). Results come as you
 * type; Enter or a click opens a row, Ctrl or Cmd with Enter opens it in a tab behind, Tab turns the engine (on a
 * site that has a search of its own, Tab searches inside the site), Escape closes the results and gives the focus
 * back, and so does a click outside. Nothing is asked of the network: the rows are the library, the history and
 * the typed text, and only the address the user chose is opened.
 */
export class Launcher {
  /** The search pane: always on the page. */
  readonly search: HTMLElement;
  /** The scrim and the results pane: shown while the launcher is open. */
  readonly root: HTMLElement;
  private readonly doc: Document;
  private readonly input: HTMLInputElement;
  private readonly engine: HTMLButtonElement;
  private readonly resultsTitle: HTMLElement;
  private readonly list: HTMLElement;
  private rows: Row[] = [];
  private selected = -1;
  private scope: Site | null = null;
  private shown = false;
  /** What had the focus when the launcher opened, to give it back. */
  private returnTo: HTMLElement | null = null;

  constructor(
    doc: Document,
    private readonly context: LauncherContext,
  ) {
    this.doc = doc;
    this.root = make(doc, 'div', 'ob-launcher');
    this.root.dataset['part'] = 'launcher';
    this.root.hidden = true;
    const scrim = make(doc, 'div', 'ob-scrim');
    scrim.dataset['part'] = 'scrim';

    const search = make(doc, 'section', 'ob-pane ob-search');
    this.search = search;
    search.dataset['part'] = 'search';
    search.setAttribute('role', 'search');
    const searchTitle = make(doc, 'h2', 'ob-pane-title');
    searchTitle.append(make(doc, 'span', 'ob-title-name', 'search'));
    const prompt = glyph(doc, 'caret-right');
    prompt.classList.add('ob-prompt');
    this.input = make(doc, 'input', 'ob-query');
    this.input.type = 'text';
    this.input.dataset['part'] = 'search-input';
    this.input.autocomplete = 'off';
    this.input.spellcheck = false;
    this.input.setAttribute('role', 'combobox');
    this.input.setAttribute('aria-label', 'Search or address');
    this.input.setAttribute('aria-autocomplete', 'list');
    this.input.setAttribute('aria-controls', 'ob-results-list');
    this.input.setAttribute('aria-expanded', 'false');
    this.engine = make(doc, 'button', 'ob-engine');
    this.engine.type = 'button';
    this.engine.dataset['part'] = 'engine';
    const slash = make(doc, 'span', 'ob-slash', '/');
    slash.setAttribute('aria-hidden', 'true');
    search.append(searchTitle, prompt, this.input, this.engine, slash);

    const results = make(doc, 'section', 'ob-pane ob-results');
    results.dataset['part'] = 'results';
    results.dataset['active'] = '';
    this.resultsTitle = make(doc, 'h2', 'ob-pane-title');
    this.list = make(doc, 'div', 'ob-list');
    this.list.id = 'ob-results-list';
    this.list.dataset['part'] = 'results-list';
    this.list.setAttribute('role', 'listbox');
    this.list.setAttribute('aria-label', 'Results');
    const keys = make(doc, 'div', 'ob-launcher-keys');
    keys.dataset['part'] = 'launcher-keys';
    keys.append(
      ...HINTS.map(([key, does]) => {
        const hint = make(doc, 'span', 'ob-hint');
        hint.append(make(doc, 'span', 'ob-key', key), make(doc, 'span', 'ob-does', does));
        return hint;
      }),
    );
    results.append(this.resultsTitle, this.list, keys);
    this.root.append(scrim, results);
    this.listen();
    // the pane is on the page before the results are: its placeholder and its engine chip show from the start
    this.setScope(null);
    this.refresh();
  }

  get isOpen(): boolean {
    return this.shown;
  }

  /** Shows the results and puts the cursor in the line, remembering what had the focus. */
  open(): void {
    if (this.shown) return;
    const focused = this.doc.activeElement;
    this.show(focused instanceof HTMLElement && focused !== this.doc.body ? focused : null);
    this.input.focus();
  }

  /** Opens the results. `from`: what had the focus before the line took it. */
  private show(from: HTMLElement | null): void {
    this.returnTo = from;
    this.shown = true;
    this.root.hidden = false;
    this.search.dataset['active'] = '';
    this.input.setAttribute('aria-expanded', 'true');
    this.setScope(null);
    this.refresh();
  }

  /**
   * Puts the results away. `restore`: the focus goes back to where it was, or the line lets go of it when it was
   * nowhere; without it a click or a tab elsewhere has taken the focus already.
   */
  close(restore: boolean): void {
    if (!this.shown) return;
    this.shown = false;
    this.root.hidden = true;
    delete this.search.dataset['active'];
    this.input.setAttribute('aria-expanded', 'false');
    this.input.removeAttribute('aria-activedescendant');
    this.input.value = '';
    this.scope = null;
    const back = this.returnTo;
    this.returnTo = null;
    if (!restore) return;
    if (!back) {
      this.input.blur();
      return;
    }
    // the drawing may have replaced a tile since: find the one at the same place
    const index = back.dataset['index'];
    const target = back.isConnected ? back : index === undefined ? null : this.doc.querySelector<HTMLElement>(`.ob-tile[data-index="${index}"]`);
    target?.focus();
  }

  /** The library changed (the engine, perhaps): the rows and the engine chip follow. */
  update(): void {
    this.refresh(true);
  }

  // ---------------------------------------------------------------- input

  private listen(): void {
    const { input, root, search } = this;
    // a click or a tab into the line opens the results, as `/` does; the event names what had the focus before
    input.addEventListener('focus', (event) => {
      if (!this.shown) this.show(event.relatedTarget instanceof HTMLElement ? event.relatedTarget : null);
    });
    input.addEventListener('input', () => {
      const site = this.scope ? null : scopeByWord(this.context.library(), input.value);
      if (site) {
        input.value = '';
        this.setScope(site);
      }
      this.refresh();
    });
    input.addEventListener('keydown', (event) => this.onKey(event));
    // the focus left the line (a click elsewhere, a tab out): the launcher goes, the focus stays where it went
    input.addEventListener('blur', () => this.close(false));
    // a click anywhere in the search pane puts the cursor in the line, and never takes it out again
    search.addEventListener('mousedown', (event) => {
      if (event.target === input) return;
      event.preventDefault();
      input.focus();
    });
    search.addEventListener('click', (event) => {
      if (!(event.target as Element).closest('.ob-engine')) return;
      if (this.scope) {
        this.setScope(null);
        this.refresh();
      } else this.turnEngine();
    });
    root.addEventListener('mousedown', (event) => {
      // keep the focus in the line; a click on the dimmed page closes
      event.preventDefault();
      if ((event.target as Element).closest('.ob-scrim')) this.close(true);
    });
    root.addEventListener('click', (event) => {
      const row = (event.target as Element).closest<HTMLElement>('.ob-row');
      if (row) this.run(this.rows[Number(row.dataset['i'])] ?? null, event.ctrlKey || event.metaKey);
    });
    root.addEventListener('mousemove', (event) => {
      const row = (event.target as Element).closest<HTMLElement>('.ob-row');
      const index = row ? Number(row.dataset['i']) : -1;
      if (index >= 0 && index !== this.selected) this.select(index);
    });
  }

  private onKey(event: KeyboardEvent): void {
    const { key } = event;
    if (key === 'ArrowDown' || key === 'ArrowUp') {
      event.preventDefault();
      const n = this.rows.length;
      if (n) this.select(mod(this.selected < 0 && key === 'ArrowUp' ? 0 : this.selected + (key === 'ArrowDown' ? 1 : -1), n));
    } else if (key === 'Enter') {
      event.preventDefault();
      this.run(this.rows[this.selected] ?? null, event.ctrlKey || event.metaKey);
    } else if (key === 'Escape') {
      event.preventDefault();
      if (this.scope) {
        // first back to the general search, with what was typed
        this.setScope(null);
        this.refresh();
      } else this.close(true);
    } else if (key === 'Backspace' && this.scope && !this.input.value) {
      event.preventDefault();
      this.setScope(null);
      this.refresh();
    } else if (key === 'Tab' && !event.shiftKey) {
      // Shift and Tab still leave the line, and so the launcher
      event.preventDefault();
      const row = this.rows[this.selected];
      if (row?.site && !this.scope) {
        this.input.value = '';
        this.setScope(row.site);
        this.refresh();
      } else if (!this.scope) this.turnEngine();
    }
  }

  private turnEngine(): void {
    this.context.setEngine(nextEngine(this.context.library().settings.engine));
  }

  /** Opens the row, or what is typed when no row is selected, and remembers a web search. `behind`: in a tab behind. */
  private run(row: Row | null, behind: boolean): void {
    const { library, history } = this.context;
    const item = row?.item;
    let url = item?.url;
    if (!url) {
      const text = item ? item.text : this.input.value;
      const target = searchTarget(text, library().settings.engine, this.scope, { address: item?.kind !== 'history' });
      if (!target) return;
      if (target.remember) history.save(remember(history.load(), target.remember));
      url = target.url;
    }
    (behind ? this.context.openBehind : this.context.open)(url);
    this.close(true);
  }

  // ---------------------------------------------------------------- drawing

  private setScope(site: Site | null): void {
    this.scope = site;
    this.input.placeholder = site ? 'search here' : PLACEHOLDER;
  }

  /**
   * Builds the rows for what is typed and draws them: the first is selected as soon as something is typed. With
   * `keep` (the library changed under the user's hand) the row that was selected stays selected while it is there.
   */
  private refresh(keep = false): void {
    const { library, active, history } = this.context;
    const raw = this.input.value;
    const before = this.rows[this.selected]?.item;
    this.rows = rowsFor(library(), active(), raw, history.load(), this.scope);
    const same = before ? this.rows.findIndex(({ item }) => item.kind === before.kind && item.text === before.text && item.url === before.url) : -1;
    this.selected = keep && same >= 0 ? same : raw.trim() && this.rows.length ? 0 : -1;
    const engine = this.scope ? this.scope.name : library().settings.engine;
    this.engine.textContent = engine;
    this.engine.setAttribute('aria-label', this.scope ? `Search on ${this.scope.name}. Back to the general search` : 'Next search engine');
    this.draw(raw);
  }

  private draw(raw: string): void {
    const doc = this.doc;
    this.resultsTitle.replaceChildren(make(doc, 'span', 'ob-title-name', 'results'), make(doc, 'span', 'ob-count', String(this.rows.length)));
    if (this.rows.length === 0) {
      const text = this.scope ? `type what you are looking for on ${hostOf(this.scope.url)}` : 'no recent searches · type a search or an address';
      this.list.replaceChildren(make(doc, 'p', 'ob-none', text));
      this.select(-1);
      return;
    }
    const nodes: HTMLElement[] = [];
    let last: Section | null = null;
    this.rows.forEach((row, i) => {
      if (row.section !== last) {
        last = row.section;
        const count = this.rows.filter((other) => other.section === row.section).length;
        const head = make(doc, 'div', 'ob-section');
        head.setAttribute('role', 'presentation');
        const label = this.scope ? row.item.meta : SECTION_LABEL[row.section];
        head.append(make(doc, 'span', 'ob-section-name', label), make(doc, 'span', 'ob-section-note', row.section === 'sites' ? String(count) : row.section === 'scoped' && !this.scope ? 'tab' : ''));
        nodes.push(head);
      }
      nodes.push(this.rowNode(row, i, raw));
    });
    this.list.replaceChildren(...nodes);
    this.select(this.selected);
  }

  private rowNode(row: Row, i: number, raw: string): HTMLElement {
    const doc = this.doc;
    const { item, site, group } = row;
    const library = this.context.library();
    const node = make(doc, 'div', 'ob-row');
    node.id = `ob-row-${i}`;
    node.dataset['i'] = String(i);
    node.dataset['section'] = row.section;
    node.setAttribute('role', 'option');
    node.setAttribute('aria-selected', 'false');
    const text = raw.trim();
    if (row.section === 'sites' && site && group) {
      node.append(
        siteIcon(doc, site, group.iconMode, undefined),
        make(doc, 'span', 'ob-row-name', site.name),
        make(doc, 'span', 'ob-row-host', hostOf(site.url)),
        make(doc, 'span', 'ob-row-desc', site.description),
        make(doc, 'span', 'ob-row-group', group.name),
      );
    } else if (row.section === 'scoped' && site) {
      node.append(
        siteIcon(doc, site, 'phosphor', undefined),
        make(doc, 'span', 'ob-row-name', site.name),
        make(doc, 'span', 'ob-row-sub', `search ${hostOf(site.url)} for “${item.text}”`),
      );
    } else if (row.section === 'web') {
      const address = item.meta === 'open address';
      node.append(
        glyph(doc, item.icon),
        make(doc, 'span', 'ob-row-name', address ? 'address' : library.settings.engine),
        make(doc, 'span', 'ob-row-sub', address ? `open ${item.text}` : `search the web for “${item.text}”`),
      );
    } else node.append(glyph(doc, item.icon), make(doc, 'span', 'ob-row-name', item.text));
    // what to type to get this row: the alias of a site that has a search, or its address, then the words
    const typed = row.section === 'scoped' && site ? `${siteAlias(site)} ${text}` : (row.code ?? '');
    const key = make(doc, 'span', 'ob-row-key');
    key.dataset['typed'] = typed;
    key.setAttribute('aria-hidden', 'true');
    node.append(key);
    return node;
  }

  private select(index: number): void {
    this.selected = index;
    this.list.querySelectorAll<HTMLElement>('.ob-row').forEach((node, i) => {
      const on = i === index;
      node.setAttribute('aria-selected', String(on));
      // the selected row names its key: Enter, and the code to type for it
      const key = node.querySelector<HTMLElement>('.ob-row-key');
      const typed = key?.dataset['typed'] ?? '';
      if (key) key.textContent = on ? `↵${typed ? ` ${typed}` : ''}` : typed;
    });
    if (index >= 0) {
      this.input.setAttribute('aria-activedescendant', `ob-row-${index}`);
      this.list.querySelector<HTMLElement>(`#ob-row-${index}`)?.scrollIntoView?.({ block: 'nearest' });
    } else this.input.removeAttribute('aria-activedescendant');
  }
}

/** What to type, then a space, to search inside a site: its alias, else its address. */
function siteAlias(site: Site): string {
  return siteSearchOf(site)?.alias ?? hostOf(site.url);
}
