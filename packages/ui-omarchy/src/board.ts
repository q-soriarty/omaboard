/// <reference types="vite/client" />
import type { Group, History, ImportGroup, Layout, Library } from '@omaboard/core';
import type { State, Store } from '@omaboard/store';
import './board.css';
import { make } from './dom';
import { Drag } from './drag';
import { SiteEditor } from './edit';
import type { Hint } from './edit';
import { FaviconCache } from './favicons';
import { GroupEditor } from './group-edit';
import type { FaviconSource } from './favicons';
import { codeStep, keyAction } from './keys';
import type { KeyPress } from './keys';
import { Launcher } from './launcher';
import { applyPalette, clearPalette, defaultPalette, palette } from './palettes';
import type { Painting } from './palettes';
import { memoryPrefs } from './prefs';
import type { PagePrefs } from './prefs';
import { RestorePanel } from './restore-panel';
import { memoryHistory } from './search';
import type { SearchHistory } from './search';
import { SecondPane, ULTRAWIDE_QUERY } from './second';
import { SettingsWindow, saveFile } from './settings';
import { Side } from './side';
import { siteTiles } from './sites';
import { ThemeLink, applyFont } from './theme';
import type { ThemeHost } from './theme';
import { isWebAddress } from './tiles';
import { nextLayout, viewSwitch } from './views';

/** The part of a `MediaQueryList` the page needs to follow the system's colour scheme. */
export interface SchemeQuery {
  readonly matches: boolean;
  addEventListener(type: 'change', listener: () => void): void;
  removeEventListener(type: 'change', listener: () => void): void;
}

export interface BoardOptions {
  /** Opens an address the user chose. A new tab without access to this page when left out. */
  readonly open?: (url: string) => void;
  /** Opens an address in a tab behind this one, for Shift and a jump code. `open` when left out: a page cannot choose. */
  readonly openBehind?: (url: string) => void;
  /**
   * The favicons the browser has already stored, for the favicon icon mode. Without it that mode shows the sites'
   * Phosphor glyphs.
   */
  readonly favicons?: FaviconSource;
  /** Hears the id of the group in view, on the first drawing and on every change: the address bar's codes go there. */
  readonly onGroup?: (id: string) => void;
  /** Whether the system asks for a dark page, and when that changes. `(prefers-color-scheme: dark)` when left out. */
  readonly colorScheme?: SchemeQuery;
  /** Where the search launcher keeps its last searches. The page's memory when left out. */
  readonly searchHistory?: SearchHistory;
  /** Reads the browser's bookmarks, one group per folder. Taken now so the hosts need not change; the import uses it. */
  readonly bookmarks?: () => Promise<readonly ImportGroup[] | undefined>;
  /** Opens the page with its settings shown. Taken now so the hosts need not change; the settings window uses it. */
  readonly openSettings?: boolean;
  /** Hands the user a file the page made (the library export). A download made by the page when left out. */
  readonly save?: (filename: string, text: string) => void;
  /** Where this browser remembers the page-local preferences (prefs.ts). The page's memory when left out. */
  readonly prefs?: PagePrefs;
  /** Whether the page is 2800 CSS px wide or more, and when that changes: the second pane shows then while the split preference is `auto`. `(min-width: 2800px)` when left out. */
  readonly wide?: SchemeQuery;
  /** The time source of the clock pane, for tests. The system clock when left out. */
  readonly now?: () => Date;
  /**
   * Where the Omarchy theme comes from (theme.ts). With the palette preference `omarchy` the page asks it on load and
   * whenever the page is shown again, and paints the colours and the font it answers; without it, or without an
   * answer, the bundled palette of the colour scheme.
   */
  readonly theme?: ThemeHost;
}

/**
 * The start page on a store, in Omarchy's visual language: the group in view as a grid pane of tiles. It draws the
 * library and changes it only by running core commands through the store. Which group is in view is the page's own
 * state, remembered as a page-local preference, never a change of the library. Nothing on it moves.
 */
export class Board {
  private readonly doc: Document;
  private library: Library;
  /** The snapshots the store keeps, for the restore panel. */
  private history: History;
  private panel: RestorePanel | null = null;
  /** The id of the group chosen last on this page, or remembered from the last one; see `activeIndex`. */
  private activeId: string | null;
  private readonly prefs: PagePrefs;
  /** The group `onGroup` heard of last. */
  private toldGroup: string | null = null;
  /** The letters typed while the jump codes show, or `null` while they do not. */
  private codes: string | null = null;
  private readonly open: (url: string) => void;
  private readonly scheme: SchemeQuery;
  private readonly themeLink: ThemeLink;
  private readonly favicons: FaviconCache;
  private readonly launcher: Launcher;
  private readonly settings: SettingsWindow;
  /** How many snapshots the store keeps, for the settings window. */
  private snapshots: number;
  private readonly stops: (() => void)[] = [];
  private readonly drag = new Drag();
  private readonly editor: SiteEditor;
  private readonly groupEditor: GroupEditor;

  private readonly page: HTMLElement;
  private readonly pane: HTMLElement;
  private readonly title: HTMLElement;
  private readonly grid: HTMLElement;
  private readonly views: HTMLElement;
  private readonly empty: HTMLElement;
  private readonly keys: HTMLElement;
  private readonly side: Side;
  private readonly second: SecondPane;

  constructor(
    private readonly root: HTMLElement,
    private readonly store: Store,
    state: State,
    private readonly options: BoardOptions = {},
  ) {
    const doc = root.ownerDocument;
    this.doc = doc;
    // a document in a page always has its window
    const win = doc.defaultView as Window;
    this.library = state.library;
    this.history = state.history;
    this.snapshots = state.history.snapshots.length;
    this.prefs = options.prefs ?? memoryPrefs();
    this.activeId = this.prefs.get('group') ?? null;
    this.themeLink = new ThemeLink(
      options.theme,
      () => this.wantsTheme(),
      () => {
        this.repaint();
        this.settings.refresh();
      },
      // the last answer is kept page-locally, never in the library, and painted first on the next load
      { get: () => this.prefs.get('theme'), set: (report) => this.prefs.set('theme', report) },
    );
    this.open = options.open ?? ((url) => void win.open(url, '_blank', 'noopener'));
    this.favicons = new FaviconCache(options.favicons, () => this.draw());

    this.page = make(doc, 'div', 'ob');
    this.page.dataset['part'] = 'page';
    this.pane = make(doc, 'section', 'ob-pane ob-sites');
    this.pane.dataset['part'] = 'pane';
    this.pane.dataset['active'] = '';
    this.title = make(doc, 'h2', 'ob-pane-title');
    this.title.dataset['part'] = 'pane-title';
    this.title.id = 'ob-pane-title';
    this.pane.setAttribute('aria-labelledby', this.title.id);
    this.grid = make(doc, 'div', 'ob-grid');
    this.grid.dataset['part'] = 'grid';
    this.views = make(doc, 'div', 'ob-views');
    this.views.dataset['part'] = 'views';
    this.empty = make(doc, 'div', 'ob-empty');
    this.empty.dataset['part'] = 'empty';
    this.pane.append(this.title, this.views, this.grid, this.empty);
    const status = make(doc, 'footer', 'ob-status');
    status.dataset['part'] = 'status';
    this.keys = make(doc, 'span', 'ob-keys');
    this.keys.dataset['part'] = 'keys';
    // the key hints; the groups are listed once, in the groups pane of the side column
    status.append(this.keys);
    if (state.notice) {
      // the store had to recover the library on this load: say what happened, as text
      const notice = make(doc, 'p', 'ob-notice', state.notice);
      notice.dataset['part'] = 'notice';
      notice.setAttribute('role', 'alert');
      status.prepend(notice);
    }
    this.launcher = new Launcher(doc, {
      library: () => this.library,
      active: () => this.activeIndex(),
      setEngine: (engine) => {
        this.store.apply('settings.set', { engine }).catch((error: unknown) => {
          console.error('omaboard: the engine did not change', error);
        });
      },
      open: this.open,
      openBehind: options.openBehind ?? this.open,
      history: options.searchHistory ?? memoryHistory(),
    });
    this.groupEditor = new GroupEditor({
      doc,
      page: this.page,
      pane: this.pane,
      empty: this.empty,
      store,
      favicons: options.favicons,
      library: () => this.library,
      group: () => this.activeGroup(),
      activeIndex: () => this.activeIndex(),
      secondGroup: () => (this.second.shown() ? (this.second.group()?.id ?? null) : null),
      choose: (index) => this.choose(index),
      bookmarks: options.bookmarks,
      editing: () => this.editor.editing,
      siteWindow: () => this.editor.busy,
      movingSite: () => this.editor.picking,
      addSite: () => this.editor.addSite(),
      redraw: () => this.draw(),
      drag: this.drag,
      leaveEdit: () => this.editor.setEditing(false),
      secondShown: () => this.second.shown(),
      setSecond: (id) => this.second.put(id),
    });
    this.side = new Side(doc, store, options.now ?? (() => new Date()), this.groupEditor.element);
    const favicons = options.favicons;
    this.settings = new SettingsWindow(doc, {
      store,
      prefs: this.prefs,
      state: () => ({
        library: this.library,
        group: this.activeGroup(),
        snapshots: this.snapshots,
        shown: this.shownPalette(),
        theme: this.themeLink.state(),
      }),
      setLayout: (layout) => this.setLayout(layout),
      setSplit: (split) => this.second.setSplit(split),
      repaint: () => {
        this.themeLink.ask();
        this.repaint();
      },
      ...(favicons && { allowFavicons: () => this.allowFavicons(favicons) }),
      save: options.save ?? ((filename, text) => saveFile(doc, filename, text)),
      openHistory: () => this.openHistory(),
    });
    this.second = new SecondPane({
      doc,
      page: this.page,
      first: this.pane,
      anchor: this.side.element,
      prefs: this.prefs,
      favicons: this.favicons,
      wide: options.wide ?? win.matchMedia(ULTRAWIDE_QUERY),
      library: () => this.library,
      redraw: () => this.draw(),
      busy: () => this.editor.holding,
      move: (site, place) => this.editor.moveSite(site, place),
      show: (id) => this.choose(this.library.groups.findIndex((group) => group.id === id)),
      drag: this.drag,
    });
    // the grid puts the search pane at the top; in the page's order it comes after the panes, so Tab reaches the
    // tiles first and the line opens the results only when it is asked for
    this.page.append(this.pane, this.side.element, status, this.launcher.search, this.launcher.root);
    root.replaceChildren(this.page);
    this.editor = new SiteEditor({
      doc,
      page: this.page,
      pane: this.pane,
      grid: this.grid,
      views: this.views,
      store,
      favicons: options.favicons,
      library: () => this.library,
      group: () => this.activeGroup(),
      choose: (index) => this.choose(index),
      redraw: () => this.draw(),
      drag: this.drag,
      focusSites: () => this.groupEditor.focusSites(),
      other: () => this.otherGroup(),
    });

    this.scheme = options.colorScheme ?? win.matchMedia('(prefers-color-scheme: dark)');
    const paint = (): void => this.repaint();
    paint();
    this.scheme.addEventListener('change', paint);
    this.stops.push(() => this.scheme.removeEventListener('change', paint));

    const onKey = (event: KeyboardEvent): void => this.onKey(event);
    doc.addEventListener('keydown', onKey);
    this.stops.push(() => doc.removeEventListener('keydown', onKey));
    const onView = (event: MouseEvent): void => {
      const button = (event.target as Element).closest<HTMLElement>('button[data-layout]');
      if (button) this.setLayout(button.dataset['layout'] as Layout);
    };
    this.views.addEventListener('click', onView);
    this.stops.push(() => this.views.removeEventListener('click', onView));
    this.stops.push(() => this.side.stop());
    // the theme can change while the page is in a background tab: ask again when it is shown
    const onShown = (): void => {
      if (doc.visibilityState === 'visible') this.themeLink.ask();
    };
    doc.addEventListener('visibilitychange', onShown);
    this.stops.push(() => doc.removeEventListener('visibilitychange', onShown));
    this.themeLink.ask();
    this.stops.push(() => this.second.stop());

    this.draw();
    if (options.openSettings) this.settings.open(root);
  }

  /** The store's library changed: here, in another page, or by an agent. */
  update(state: State): void {
    this.library = state.library;
    this.history = state.history;
    this.panel?.update(state.history);
    this.snapshots = state.history.snapshots.length;
    this.draw();
    this.launcher.update();
    this.settings.refresh();
  }

  stop(): void {
    this.panel?.close();
    this.editor.stop();
    this.groupEditor.stop();
    for (const stop of this.stops.splice(0)) stop();
    this.settings.close();
    clearPalette(this.doc.documentElement);
    applyFont(this.doc, null);
  }

  /**
   * The index of the group in view: the one chosen on this page or remembered from the last, while the library has
   * it; else the group the library opens on (`settings.activeGroup`); else the first; -1 without groups.
   */
  private activeIndex(): number {
    const { groups, settings } = this.library;
    for (const id of [this.activeId, settings.activeGroup]) {
      const index = groups.findIndex((group) => group.id === id);
      if (index >= 0) return index;
    }
    return groups.length > 0 ? 0 : -1;
  }

  private activeGroup(): Group | undefined {
    return this.library.groups[this.activeIndex()];
  }

  /** The group the jump codes act on: the one in the pane that has the focus (second.ts). */
  private focusedGroup(): Group | undefined {
    return this.second.focused() ? this.second.group() : this.activeGroup();
  }

  /** The group of the second pane while two panes show, unless it is the group in view: where `m` and `tab` send a site. */
  private otherGroup(): Group | undefined {
    const group = this.second.shown() ? this.second.group() : undefined;
    return group && group.id !== this.activeGroup()?.id ? group : undefined;
  }

  /** Puts group `index` in view and remembers it in the preferences. The library does not change: nothing to undo. */
  private choose(index: number): void {
    const group = this.library.groups[index];
    if (!group || index === this.activeIndex()) return;
    this.activeId = group.id;
    this.prefs.set('group', group.id);
    this.draw();
  }

  /** Whether the palette preference asks for the Omarchy theme. */
  private wantsTheme(): boolean {
    return (this.prefs.get('palette') ?? 'omarchy') === 'omarchy';
  }

  /**
   * What the page paints: with the preference `omarchy` the theme the host answered, else (no host, no answer) the
   * bundled palette of the colour scheme; with any other choice, that palette.
   */
  private shownPalette(): Painting {
    const choice = this.prefs.get('palette') ?? 'omarchy';
    return choice === 'omarchy' ? (this.themeLink.painting() ?? defaultPalette(this.scheme.matches)) : palette(choice);
  }

  private repaint(): void {
    applyPalette(this.doc.documentElement, this.shownPalette());
    applyFont(this.doc, this.themeLink.painting()?.font ?? null);
  }

  /** Asks for the favicon permission; once it is given, the sites the browser had no answer for are asked again. */
  private async allowFavicons(source: FaviconSource): Promise<boolean> {
    const allowed = await source.allow();
    if (allowed) this.favicons.retry();
    return allowed;
  }

  /** The view is a library field: changing it is the command `settings.set`, one snapshot, one undo. */
  private setLayout(layout: Layout): void {
    if (layout === this.library.settings.layout) return;
    void this.store.apply('settings.set', { layout });
  }

  private onKey(event: KeyboardEvent): void {
    const target = event.target as Element | null;
    const press: KeyPress = {
      key: event.key,
      ctrlKey: event.ctrlKey,
      metaKey: event.metaKey,
      altKey: event.altKey,
      shiftKey: event.shiftKey,
      typing: Boolean(target?.closest?.('input, textarea, select, [contenteditable]')),
      repeat: event.repeat,
    };
    // the settings window holds the keys while it is open: its own handle them
    if (this.settings.isOpen()) return;
    if (this.panel) {
      this.panel.key(event);
      return;
    }
    if (this.codes !== null && this.onCodeKey(event, press, this.codes)) return;
    if (this.groupEditor.onKey(event, press)) return;
    if (this.editor.onKey(event, press)) return;
    if (this.second.onKey(event, press)) return;
    const action = keyAction(press, this.library.groups.length);
    if (!action) return;
    event.preventDefault();
    if (action.kind === 'group') this.choose(action.index);
    else if (action.kind === 'settings') this.settings.open(this.root);
    else if (action.kind === 'search') this.launcher.open();
    else if (action.kind === 'view') this.setLayout(nextLayout(this.library.settings.layout));
    else if (action.kind === 'split') this.second.cycleSplit();
    else if (action.kind === 'undo') this.step(this.store.undo());
    else if (action.kind === 'redo') this.step(this.store.redo());
    else if (action.kind === 'history') this.openHistory();
    else if (action.kind === 'todos') this.side.focusTodos();
    else if (this.focusedGroup()?.sites.length) this.setCodes('');
  }

  /**
   * A key while the jump codes show: a letter opens or narrows, a group key goes through with the codes kept.
   * Returns whether the key was used up.
   */
  private onCodeKey(event: KeyboardEvent, press: KeyPress, typed: string): boolean {
    // the codes show only on a group with sites (draw)
    const sites = (this.focusedGroup() as Group).sites;
    const step = codeStep(typed, press, sites.length);
    if (step.kind === 'pass') {
      this.setCodes(step.keep ? '' : null);
      return false;
    }
    event.preventDefault();
    if (step.kind === 'narrow') this.setCodes(step.typed);
    else if (step.kind !== 'hold') this.setCodes(null);
    if (step.kind !== 'open') return true;
    const { url } = sites[step.index] as Group['sites'][number];
    if (isWebAddress(url)) (step.background ? (this.options.openBehind ?? this.open) : this.open)(url);
    return true;
  }

  /** An undo or a redo: the store tells the page of the new library, so only a failure is handled here. */
  private step(done: Promise<unknown>): void {
    done.catch((error: unknown) => {
      console.error('omaboard: the step did not run', error);
    });
  }

  /** Opens the restore panel. Nothing happens while it is open or the store keeps no snapshot. */
  openHistory(): void {
    if (this.panel || this.history.snapshots.length === 0) return;
    this.setCodes(null);
    this.panel = new RestorePanel({
      doc: this.doc,
      parent: this.page,
      history: this.history,
      restore: (id) => this.store.restore(id),
      now: () => (this.options.now?.() ?? new Date()).getTime(),
      done: () => {
        this.panel = null;
        this.drawCodes();
      },
    });
    this.drawCodes();
  }

  private setCodes(typed: string | null): void {
    this.codes = typed;
    this.drawCodes();
  }

  private draw(): void {
    const doc = this.doc;
    const groups = this.library.groups;
    const index = this.activeIndex();
    const group = groups[index];

    if (group) {
      this.title.replaceChildren(
        make(doc, 'span', 'ob-num', String(index + 1)),
        make(doc, 'span', 'ob-title-name', group.name),
        make(doc, 'span', 'ob-count', `${group.sites.length} ${group.sites.length === 1 ? 'site' : 'sites'}`),
      );
    } else this.title.replaceChildren(make(doc, 'span', 'ob-title-name', 'no groups'));
    const layout = this.library.settings.layout;
    this.grid.dataset['layout'] = layout;
    this.pane.dataset['layout'] = layout;
    this.views.replaceChildren(...viewSwitch(doc, layout));
    this.grid.replaceChildren(...siteTiles(doc, group, layout, this.favicons));
    this.grid.hidden = !group;
    this.editor.draw();
    this.groupEditor.draw();
    this.second.draw(layout);
    if (!this.focusedGroup()?.sites.length) this.codes = null;

    this.drawCodes();
    this.side.draw(this.library);

    if (group && group.id !== this.toldGroup) {
      this.toldGroup = group.id;
      this.options.onGroup?.(group.id);
    }
  }

  /** The codes on the tiles, the tiles the typed letters leave out, and the keys in the status line. */
  private drawCodes(): void {
    const typed = this.codes;
    if (typed === null) delete this.page.dataset['codes'];
    else this.page.dataset['codes'] = '';
    for (const node of this.grid.querySelectorAll<HTMLElement>('.ob-tile')) {
      node.classList.toggle('off', typed !== null && !this.second.focused() && !(node.dataset['code'] ?? '').startsWith(typed));
    }
    this.second.drawCodes(typed);
    const hints: readonly Hint[] =
      typed === null
        ? this.editHints(this.groupEditor.hints(this.editor.hints())) ?? this.pageHints()
        : [
            [typed ? `${typed}…` : 'letter', 'open'],
            ['shift', 'behind'],
            ['esc', 'cancel', () => this.setCodes(null)],
          ];
    this.keys.replaceChildren(
      ...hints.map(([key, does, act]) => {
        // a hint with an action is a button: a click does what the key does
        const hint = act ? make(this.doc, 'button', 'ob-hint') : make(this.doc, 'span', 'ob-hint');
        if (hint instanceof HTMLButtonElement && act) {
          hint.type = 'button';
          // the keys are the keyboard's way: Tab does not stop here, so its order is what it was
          hint.tabIndex = -1;
          hint.addEventListener('click', act);
        }
        hint.append(make(this.doc, 'span', 'ob-key', key), make(this.doc, 'span', 'ob-does', does));
        return hint;
      }),
    );
  }

  /**
   * The hints of edit mode, with undo and redo in them while nothing is in hand: `u` works in edit mode, and so must
   * its mouse path (a drag, a rename or a deletion is taken back without leaving it). They go before `tab` and `esc
   * done`, which end the line. `null` when edit mode is off.
   */
  private editHints(hints: readonly Hint[] | null): readonly Hint[] | null {
    const last = hints?.at(-1);
    if (!hints || last?.[0] !== 'esc' || last[1] !== 'done') return hints;
    const at = hints.at(-2)?.[0] === 'tab' ? hints.length - 2 : hints.length - 1;
    return [
      ...hints.slice(0, at),
      ['u', 'undo', () => this.step(this.store.undo())],
      ['shift u', 'redo', () => this.step(this.store.redo())],
      ...hints.slice(at),
    ];
  }

  /**
   * The key hints of the page itself, as the status line shows them when no editor has its own. Every hint that names
   * an action is a button ("keyboard first, never keyboard only"); `1-3 group`, `f jump` and `tab other pane` name
   * what a click on a group, a site or a pane already does.
   */
  private pageHints(): readonly Hint[] {
    const count = this.library.groups.length;
    const search: Hint = ['/', 'search', () => this.launcher.open()];
    const todos: Hint = ['t', 'to-do', () => this.side.focusTodos()];
    const history: readonly Hint[] = [
      ['u', 'undo', () => this.step(this.store.undo())],
      ['shift u', 'redo', () => this.step(this.store.redo())],
      ['shift r', 'restore', () => this.openHistory()],
      ['s', 'settings', () => this.settings.open(this.root)],
    ];
    if (count === 0) return [search, todos, ...history];
    return [
      search,
      [count > 1 ? `1-${Math.min(9, count)}` : '1', 'group'],
      ['f', 'jump'],
      ['e', 'edit', () => this.editor.setEditing(true)],
      ...(this.second.shown() ? [['tab', 'other pane'] as Hint] : []),
      ['n', 'new site', () => this.editor.addSite()],
      todos,
      ['v', 'view', () => this.setLayout(nextLayout(this.library.settings.layout))],
      ['p', `split ${this.second.split()}`, () => this.second.cycleSplit()],
      ...history,
    ];
  }
}
