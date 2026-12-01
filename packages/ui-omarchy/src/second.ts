import type { Group, Layout, Library } from '@omaboard/core';
import './second.css';
import { make } from './dom';
import { markPane, overOf, placeOf } from './drag';
import type { Drag, Place } from './drag';
import type { FaviconCache } from './favicons';
import type { KeyPress } from './keys';
import { SPLIT_CHOICES } from './prefs';
import type { PagePrefs, SplitChoice } from './prefs';
import { siteTiles } from './sites';

/**
 * The second sites pane, the split view: the page shows two groups side by side, the group in view (board.ts) and
 * the one the page-local preference `secondGroup` names. The preference `split` decides whether it does: `auto`
 * (the default) from 2800 CSS px up, `on` at any width (the two panes share the space), `off` never. It draws through the same
 * tile and view code as the first pane, so both show the view the library holds. Which pane has the focus is page
 * state only: it is neither a library field nor a preference, and a reload starts on the first pane.
 *
 * Keys: `shift+1-8` puts a group in this pane, `tab` moves the focus between the two panes (not in edit mode, where
 * `tab` is the group editor's). The jump codes act on the focused pane (board.ts asks `focused()` and `group()`).
 */

/** The width, in CSS px, from which the second pane shows. */
export const ULTRAWIDE = 2800;

/** The media query the page follows by default. */
export const ULTRAWIDE_QUERY = `(min-width: ${ULTRAWIDE}px)`;

/** What the second pane needs of the board it sits in. */
export interface SecondHost {
  readonly doc: Document;
  readonly page: HTMLElement;
  /** The first sites pane: it loses its accent while the second pane has the focus. */
  readonly first: HTMLElement;
  /** The element the second pane is put in front of (the side column), so the panes sit in order. */
  readonly anchor: HTMLElement;
  readonly prefs: PagePrefs;
  readonly favicons: FaviconCache;
  /** Whether the page is ultrawide, and when that changes. */
  readonly wide: {
    readonly matches: boolean;
    addEventListener(type: 'change', listener: () => void): void;
    removeEventListener(type: 'change', listener: () => void): void;
  };
  readonly library: () => Library;
  /** Has the board draw itself again, which calls `draw()` here. */
  readonly redraw: () => void;
  /** Whether a site window is open or a tile is in the keyboard's hand: no tile is dragged then. */
  readonly busy: () => boolean;
  /** Moves a site to the place in the group of this pane: one command, one snapshot (the site editor's). */
  readonly move: (site: string, place: Place) => void;
  /** Shows the group in the first pane: page state, as a click on the group or its number does. */
  readonly show: (group: string) => void;
  /** The drag the mouse has in hand (drag.ts): a group dropped on a pane is the group it shows, a site goes to its group. */
  readonly drag: Drag;
}

export class SecondPane {
  readonly element: HTMLElement;
  private readonly title: HTMLElement;
  private readonly grid: HTMLElement;
  private readonly empty: HTMLElement;
  /** The focus is on this pane rather than the first. */
  private second = false;
  private readonly stops: (() => void)[] = [];

  constructor(private readonly host: SecondHost) {
    const doc = host.doc;
    this.element = make(doc, 'section', 'ob-pane ob-pane-second');
    this.element.dataset['part'] = 'pane-second';
    this.title = make(doc, 'h2', 'ob-pane-title');
    this.title.dataset['part'] = 'pane-title-second';
    this.title.id = 'ob-pane-title-second';
    this.element.setAttribute('aria-labelledby', this.title.id);
    this.grid = make(doc, 'div', 'ob-grid');
    this.grid.dataset['part'] = 'grid-second';
    this.empty = make(doc, 'p', 'ob-empty');
    this.empty.dataset['part'] = 'empty-second';
    this.element.append(this.title, this.grid, this.empty);

    const changed = (): void => host.redraw();
    host.wide.addEventListener('change', changed);
    this.stops.push(() => host.wide.removeEventListener('change', changed));

    // the mouse's `tab`: a click on the space of a pane gives it the focus (a tile or a button does its own thing)
    const listen = <E extends Event>(node: Element, type: string, handler: (event: E) => void): void => {
      node.addEventListener(type, handler as EventListener);
      this.stops.push(() => node.removeEventListener(type, handler as EventListener));
    };
    listen<MouseEvent>(this.element, 'click', (event) => this.focus(true, event));
    listen<MouseEvent>(host.first, 'click', (event) => this.focus(false, event));
    // in edit mode a tile of this pane is dragged, not followed (the first pane's tiles are the site window's there)
    listen<MouseEvent>(this.grid, 'click', (event) => {
      if (this.editing() && (event.target as Element).closest('.ob-tile')) event.preventDefault();
    });
    // the mouse's `shift 1-8` and `1-8`: a group dropped on a pane is the group it shows
    listen<DragEvent>(this.element, 'dragstart', (event) => this.onDragStart(event));
    for (const pane of [this.element, host.first]) {
      const second = pane === this.element;
      listen<DragEvent>(pane, 'dragover', (event) => this.onDragOver(event, pane, second));
      listen<DragEvent>(pane, 'drop', (event) => this.onDrop(event, pane, second));
      listen<DragEvent>(pane, 'dragleave', (event) => {
        if (!pane.contains(event.relatedTarget as Node | null)) markPane(pane, null);
      });
    }
    listen<DragEvent>(host.page, 'dragend', () => {
      host.drag.end();
      this.clearDrag();
    });
  }

  /** A tile of this pane is taken in hand: edit mode only, as in the first pane, and not while a window is open or a tile is in the keyboard's hand. */
  private onDragStart(event: DragEvent): void {
    const tile = (event.target as Element).closest<HTMLElement>('.ob-tile');
    if (!tile || !this.editing()) return;
    const site = this.group()?.sites[Number(tile.dataset['index'])];
    if (!site || this.host.busy()) {
      // an anchor drags its address by itself: in edit mode a tile that cannot be moved is not dragged at all
      event.preventDefault();
      return;
    }
    this.host.drag.start(event, { site: site.id }, site.name);
    tile.dataset['dragging'] = '';
  }

  /**
   * Over a pane (the first one or this): a group dragged here would be the group it shows; a site dragged here would
   * go to this pane's group, before the tile it is over, or to the end over the free space. Both panes take both.
   */
  private onDragOver(event: DragEvent, pane: HTMLElement, second: boolean): void {
    const { drag } = this.host;
    if (!this.shown()) return;
    let node: Element | null = pane;
    if (drag.site !== null) {
      // a site dropped on the first pane is the site editor's (edit.ts)
      if (!second) return;
      const found = overOf(event.target);
      if (!found.node && !placeOf(this.host.library(), drag.site, this.group(), null)) return;
      node = found.node ?? pane;
    } else if (drag.group === null) return;
    event.preventDefault();
    if (event.dataTransfer) event.dataTransfer.dropEffect = 'move';
    markPane(pane, node);
  }

  private onDrop(event: DragEvent, pane: HTMLElement, second: boolean): void {
    const { drag } = this.host;
    const { site, group } = drag;
    if (!this.shown() || (site === null && group === null)) return;
    // a site dropped on the first pane is the site editor's (edit.ts): leave the drag in hand for it
    if (site !== null && !second) return;
    event.preventDefault();
    const { over } = overOf(event.target);
    drag.end();
    this.clearDrag();
    if (group !== null) {
      if (second) this.put(group);
      else this.host.show(group);
    } else if (site !== null && second) {
      const place = placeOf(this.host.library(), site, this.group(), over);
      if (place) this.host.move(site, place);
    }
  }

  private clearDrag(): void {
    markPane(this.element, null);
    markPane(this.host.first, null);
    for (const tile of this.element.querySelectorAll('[data-dragging]')) tile.removeAttribute('data-dragging');
  }

  /** Puts the group in this pane: the page-local preference, never the library. */
  put(id: string): void {
    this.host.prefs.set('secondGroup', id);
    this.host.redraw();
  }

  /** A click on the space of a pane: the focus goes there. Not in edit mode (it works on the first pane only). */
  private focus(second: boolean, event: MouseEvent): void {
    if (!this.shown() || this.editing() || this.second === second) return;
    if ((event.target as Element).closest('a, button, input')) return;
    this.second = second;
    this.host.redraw();
  }

  stop(): void {
    for (const stop of this.stops.splice(0)) stop();
  }

  /** The split view the page keeps: `auto` until the preference says `on` or `off`. */
  split(): SplitChoice {
    return this.host.prefs.get('split') ?? 'auto';
  }

  /** Sets the split view: the page-local preference, never the library. */
  setSplit(choice: SplitChoice): void {
    if (choice === this.split()) return;
    this.host.prefs.set('split', choice);
    this.host.redraw();
  }

  /** The next split view: auto, on, off, auto (the `p` key). */
  cycleSplit(): void {
    this.setSplit(SPLIT_CHOICES[(SPLIT_CHOICES.indexOf(this.split()) + 1) % SPLIT_CHOICES.length] as SplitChoice);
  }

  /** Whether the second pane shows: `on` always, `off` never, `auto` from 2800 CSS px. */
  shown(): boolean {
    const split = this.split();
    return split === 'auto' ? this.host.wide.matches : split === 'on';
  }

  /** Whether the focus is on the second pane: only while it shows. */
  focused(): boolean {
    return this.second && this.shown();
  }

  /** The group the second pane shows: the one the preference names, while the library has it. */
  group(): Group | undefined {
    const id = this.host.prefs.get('secondGroup');
    return id ? this.host.library().groups.find((group) => group.id === id) : undefined;
  }

  /** Whether edit mode is on (edit.ts marks the page). */
  private editing(): boolean {
    return this.host.page.hasAttribute('data-edit');
  }

  /**
   * Draws the pane, or takes it from the page while the split view is off. Called after every drawing of the board. A group that
   * is gone from the library is dropped from the preference here, whether the pane shows or not.
   */
  draw(layout: Layout): void {
    const { doc, page, first, prefs } = this.host;
    const id = prefs.get('secondGroup');
    const group = this.group();
    if (id && !group) prefs.set('secondGroup', null);

    const wide = this.shown();
    page.toggleAttribute('data-second', wide);
    if (!wide) {
      this.second = false;
      this.element.remove();
      first.toggleAttribute('data-active', true);
      return;
    }
    // edit mode works on the first pane only, and `tab` is the group editor's there
    const editing = this.editing();
    if (editing) this.second = false;
    const focus = this.second;
    this.host.anchor.before(this.element);
    first.toggleAttribute('data-active', !focus);
    this.element.toggleAttribute('data-active', focus);
    this.element.dataset['layout'] = layout;
    this.grid.dataset['layout'] = layout;

    const index = group ? this.host.library().groups.indexOf(group) : -1;
    const sites = group?.sites ?? [];
    if (group) {
      this.title.replaceChildren(
        make(doc, 'span', 'ob-num', String(index + 1)),
        make(doc, 'span', 'ob-title-name', group.name),
        make(doc, 'span', 'ob-count', `${sites.length} ${sites.length === 1 ? 'site' : 'sites'}`),
      );
    } else this.title.replaceChildren(make(doc, 'span', 'ob-title-name', 'no group'));
    const tiles = siteTiles(doc, group, layout, this.host.favicons);
    // the mouse's way to move a tile, as in the first pane: edit mode only
    for (const tile of tiles) if (tile.classList.contains('ob-tile')) tile.draggable = editing;
    this.grid.replaceChildren(...tiles);
    this.grid.hidden = sites.length === 0;
    this.empty.hidden = sites.length > 0;
    this.empty.textContent = group ? 'No sites in this group yet.' : 'Shift and a number key, a shift-click on a group, or a group dragged here, puts a group here.';

    // the pane without the focus says how to get it, as the drawing's second pane does
    if (!editing) {
      const quiet = (focus ? first : this.element).querySelector('.ob-count');
      if (quiet) quiet.textContent = `${quiet.textContent ?? ''} · tab to focus`;
    }
  }

  /** The tiles the typed letters leave out, in the pane the codes act on. */
  drawCodes(typed: string | null): void {
    const live = this.focused();
    for (const node of this.grid.querySelectorAll<HTMLElement>('.ob-tile')) {
      node.classList.toggle('off', live && typed !== null && !(node.dataset['code'] ?? '').startsWith(typed));
    }
  }

  /** `shift+1-8` and `tab`. Returns whether the key was used up. */
  onKey(event: KeyboardEvent, press: KeyPress): boolean {
    if (!this.shown() || press.typing || press.altKey || press.ctrlKey || press.metaKey) return false;
    if (event.key === 'Tab' && !press.shiftKey) {
      // the to-do pane keeps its own tab order
      if (this.editing() || (event.target as Element | null)?.closest?.('.ob-side')) return false;
      event.preventDefault();
      if (!press.repeat) {
        this.second = !this.second;
        this.host.redraw();
      }
      return true;
    }
    // the physical key: with Shift held, `event.key` is the layout's symbol, not the digit
    const digit = /^Digit([1-8])$/.exec(event.code);
    if (!press.shiftKey || !digit) return false;
    const target = this.host.library().groups[Number(digit[1]) - 1];
    if (!target) return false;
    event.preventDefault();
    this.host.prefs.set('secondGroup', target.id);
    this.host.redraw();
    return true;
  }
}
