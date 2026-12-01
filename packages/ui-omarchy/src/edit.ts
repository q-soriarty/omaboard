import type { Group, Library, Site } from '@omaboard/core';
import type { Store } from '@omaboard/store';
import './edit.css';
import { make } from './dom';
import { markPane, overOf, placeOf } from './drag';
import type { Place } from './drag';
import type { Drag } from './drag';
import type { FaviconSource } from './favicons';
import type { KeyPress } from './keys';
import { SiteWindow } from './site-window';
import type { Saved } from './site-window';

/**
 * Editing sites: edit mode (the `e` key), the new site window (`n`), editing, moving and deleting a site. Every
 * change is one `store.apply` of a core library command, the first of an edit with `alone` so that one undo takes
 * the whole edit back. What only changes the view (edit mode itself, the cursor, a tile in hand) is page state.
 */

/** What the editor needs of the board it works on. */
export interface EditHost {
  readonly doc: Document;
  readonly page: HTMLElement;
  readonly pane: HTMLElement;
  readonly grid: HTMLElement;
  /** The names in the pane's top right (the view switch); "esc done" goes in front of them in edit mode. */
  readonly views: HTMLElement;
  readonly store: Store;
  readonly favicons: FaviconSource | undefined;
  readonly library: () => Library;
  /** The group in view, or `undefined` without groups. */
  readonly group: () => Group | undefined;
  /** Puts the group at `index` in view. */
  readonly choose: (index: number) => void;
  /** Has the board draw itself again, which calls `draw()` here. */
  readonly redraw: () => void;
  /** The drag the mouse has in hand (drag.ts), shared with the groups pane and the second pane. */
  readonly drag: Drag;
  /** The editing keys act on the sites again (a click on a site while they acted on the groups). */
  readonly focusSites: () => void;
  /** The group of the other pane while two panes show and it is not the group in view; `undefined` otherwise. */
  readonly other: () => Group | undefined;
}

/**
 * A key hint of the status line: the key and what it does. With a third part the hint is a button: a click does what
 * the key does ("keyboard first, never keyboard only").
 */
export type Hint = readonly [key: string, does: string, act?: () => void];

/** The tile that is in hand: moved with the arrows, dropped with Enter. `to` is the index it would land on. */
interface Grab {
  readonly site: string;
  readonly to: number;
}

const ARROWS = ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'];

/** The columns the grid draws, read from the browser's layout; one when it has none to give (no layout engine). */
function columnsOf(grid: HTMLElement): number {
  const tracks = grid.ownerDocument.defaultView?.getComputedStyle(grid).gridTemplateColumns ?? '';
  const sizes = tracks.split(/\s+/).filter((size) => /^[\d.]+px$/.test(size));
  return Math.max(1, sizes.length);
}

export class SiteEditor {
  private on = false;
  /** The site the cursor is on, and the index it was last seen at (for the site that takes its place after a delete). */
  private cursor: string | null = null;
  private cursorAt = 0;
  private grab: Grab | null = null;
  /** The site that waits for a second `x`. */
  private confirm: string | null = null;
  /** `m` was pressed: the next number key names the group the site goes to. */
  private moving = false;
  private window: SiteWindow | null = null;
  private readonly done: HTMLButtonElement;
  private readonly problem: HTMLElement;
  private readonly stops: (() => void)[] = [];

  constructor(private readonly host: EditHost) {
    const doc = host.doc;
    // the marker in the pane's border is the mouse's way out of edit mode
    this.done = make(doc, 'button', 'ob-pane-right');
    this.done.type = 'button';
    this.done.dataset['part'] = 'edit-done';
    this.done.append(make(doc, 'span', 'ob-key', 'esc'), make(doc, 'span', '', 'done'));
    this.problem = make(doc, 'p', 'ob-edit-problem');
    this.problem.dataset['part'] = 'edit-problem';
    this.problem.setAttribute('role', 'alert');
    this.problem.hidden = true;
    host.pane.append(this.problem);
    const listen = <E extends Event>(node: EventTarget, type: string, handler: (event: E) => void): void => {
      node.addEventListener(type, handler as EventListener);
      this.stops.push(() => node.removeEventListener(type, handler as EventListener));
    };
    listen<MouseEvent>(host.grid, 'click', (event) => this.onClick(event));
    listen<MouseEvent>(this.done, 'click', () => this.toggle(false));
    listen<DragEvent>(host.grid, 'dragstart', (event) => this.onDragStart(event));
    // the pane, not the grid only: a site dropped on its free space goes to the end of its group
    listen<DragEvent>(host.pane, 'dragover', (event) => this.onDragOver(event));
    listen<DragEvent>(host.pane, 'drop', (event) => this.onDrop(event));
    listen<DragEvent>(host.pane, 'dragleave', (event) => this.onDragLeave(event));
    listen<DragEvent>(host.grid, 'dragend', () => this.endDrag());
  }

  /** Whether edit mode is on. */
  get editing(): boolean {
    return this.on;
  }

  /** Turns edit mode on or off: the `e` key, and the mouse's `e edit` hint and `esc done` marker. */
  setEditing(on: boolean): void {
    if (on !== this.on) this.toggle(on);
  }

  /** Whether `m` waits for the group the site goes to: `tab` names the other pane's group then, not the groups pane. */
  get picking(): boolean {
    return this.moving;
  }

  /** Whether the site window is open: it takes every key. */
  get busy(): boolean {
    return this.window !== null;
  }

  /** Whether no tile may be dragged: the window is open, or a tile is in the keyboard's hand. */
  get holding(): boolean {
    return this.window !== null || this.grab !== null;
  }

  /** Opens the new site window in the group in view. */
  addSite(): void {
    if (!this.window) this.openWindow();
  }

  stop(): void {
    this.window?.close(null);
    for (const stop of this.stops.splice(0)) stop();
  }

  /** The sites of the group in view. */
  private sites(): readonly Site[] {
    return this.host.group()?.sites ?? [];
  }

  /** The index of the site the cursor is on, or -1 in a group without sites. */
  private cursorIndex(): number {
    const sites = this.sites();
    const found = sites.findIndex((site) => site.id === this.cursor);
    if (found >= 0) return found;
    return sites.length === 0 ? -1 : Math.min(this.cursorAt, sites.length - 1);
  }

  private setCursor(index: number): void {
    const site = this.sites()[index];
    if (!site) return;
    this.cursor = site.id;
    this.cursorAt = index;
  }

  /** The status line's key hints while edit mode is on, or `null` while it is off. */
  hints(): readonly Hint[] | null {
    if (!this.on) return null;
    // a click on a hint does what its key does: the same code path, so the two cannot differ
    const press = (key: string) => (): void => void this.editKey(key, false);
    if (this.grab) {
      return [
        ['←↑↓→', 'move'],
        ['↵', 'drop', press('Enter')],
        ['esc', 'cancel', press('Escape')],
      ];
    }
    if (this.moving) {
      const count = Math.min(9, this.host.library().groups.length);
      return [
        [count > 1 ? `1-${count}` : '1', 'to group'],
        ...(this.host.other() ? [['tab', 'other pane', press('Tab')] as Hint] : []),
        ['esc', 'cancel', press('Escape')],
      ];
    }
    if (this.confirm) {
      return [
        ['x', 'again deletes', press('x')],
        ['esc', 'cancel', press('Escape')],
      ];
    }
    return [
      ['↵', 'grab'],
      ['←↑↓→', 'move'],
      ['m', 'to group'],
      ['r', 'edit site', press('r')],
      ['x', 'delete', press('x')],
      ['esc', 'done', () => this.toggle(false)],
    ];
  }

  /**
   * The editing keys. Returns whether the key was used up: the window takes every key while it is open, and edit mode
   * takes its own.
   */
  onKey(event: KeyboardEvent, press: KeyPress): boolean {
    // the window hears the keys itself (window-frame.ts); the page behind it hears none
    if (this.window) return true;
    if (press.typing || press.altKey || press.ctrlKey || press.metaKey) return false;
    const { key } = press;
    if (key === 'n') {
      if (press.repeat || !this.host.group()) return false;
      event.preventDefault();
      this.openWindow();
      return true;
    }
    if (key === 'e' && !press.repeat) {
      event.preventDefault();
      this.toggle(!this.on);
      return true;
    }
    if (!this.on) return false;
    // Enter on a focused button presses the button
    if (key === 'Enter' && (event.target as Element | null)?.closest?.('button')) return false;
    this.problem.hidden = true;
    const used = this.editKey(key, press.repeat);
    if (used) event.preventDefault();
    return used;
  }

  private toggle(on: boolean): void {
    this.on = on;
    this.grab = null;
    this.confirm = null;
    this.moving = false;
    this.problem.hidden = true;
    if (on && this.cursorIndex() < 0) this.setCursor(0);
    this.host.redraw();
  }

  /** A key in edit mode; `false` leaves it to the page (the group keys). */
  private editKey(key: string, repeat: boolean): boolean {
    const site = this.sites()[this.cursorIndex()];
    if (this.moving) {
      if (key === 'Escape') this.moving = false;
      else if (/^[1-9]$/.test(key) && site) this.moveToGroup(site, this.host.library().groups[Number(key) - 1]);
      else if (key === 'Tab' && site && this.host.other()) this.moveToGroup(site, this.host.other());
      else return false;
      this.host.redraw();
      return true;
    }
    if (this.confirm !== null) {
      const waiting = this.confirm;
      this.confirm = null;
      if (key === 'x' && site?.id === waiting && !repeat) this.remove(site);
      if (key === 'x' || key === 'Escape') {
        this.host.redraw();
        return true;
      }
    }
    if (key === 'Escape') {
      if (this.grab) this.grab = null;
      else this.toggle(false);
      this.host.redraw();
      return true;
    }
    if (key === 'f' || key === 'F') return true;
    if (ARROWS.includes(key)) {
      this.arrow(key);
      return true;
    }
    if (repeat || !site) return key === 'Enter';
    if (key === 'Enter') this.enter(site);
    else if (key === 'r') this.openWindow(site);
    else if (key === 'x') this.confirm = site.id;
    else if (key === 'm') {
      if (this.host.library().groups.length < 2) return true;
      this.moving = true;
    } else return false;
    this.host.redraw();
    return true;
  }

  /** Moves the cursor, or the tile in hand: a step sideways, or a row up or down. */
  private arrow(key: string): void {
    const count = this.sites().length;
    const from = this.grab ? this.grab.to : this.cursorIndex();
    if (count === 0 || from < 0) return;
    const columns = columnsOf(this.host.grid);
    const step = key === 'ArrowLeft' ? -1 : key === 'ArrowRight' ? 1 : key === 'ArrowUp' ? -columns : columns;
    const to = Math.min(count - 1, Math.max(0, from + step));
    if (this.grab) this.grab = { site: this.grab.site, to };
    else this.setCursor(to);
    this.host.redraw();
  }

  /** Enter takes the tile under the cursor in hand, or drops the tile in hand where it lies. */
  private enter(site: Site): void {
    const grab = this.grab;
    if (!grab) {
      this.grab = { site: site.id, to: this.cursorIndex() };
      return;
    }
    this.grab = null;
    if (grab.to === this.cursorIndex()) return;
    this.cursorAt = grab.to;
    this.run('site.move', { site: grab.site, to: grab.to });
  }

  /** Sends the site to the end of `target`, as `m` and the group's number do; the group in view is no target. */
  private moveToGroup(site: Site, target: Group | undefined): void {
    this.moving = false;
    if (!target || target.id === this.host.group()?.id) return;
    this.run('site.move', { site: site.id, group: target.id, to: target.sites.length });
  }

  private remove(site: Site): void {
    this.run('site.remove', { site: site.id });
  }

  /** One command, as its own snapshot. A refusal is shown, as text, under the pane. */
  private run(id: string, params: unknown): void {
    this.problem.hidden = true;
    this.host.store.apply(id, params, { alone: true }).then(undefined, (error: unknown) => {
      this.problem.textContent = error instanceof Error ? error.message : String(error);
      this.problem.hidden = false;
    });
  }

  private openWindow(site?: Site): void {
    const group = this.host.group();
    if (!group) return;
    this.problem.hidden = true;
    const options = {
      doc: this.host.doc,
      parent: this.host.page,
      store: this.host.store,
      favicons: this.host.favicons,
      library: this.host.library(),
      group: group.id,
      done: (saved: Saved | null) => this.closed(saved, site === undefined),
      ...(site && { site }),
    };
    this.window = new SiteWindow(options);
  }

  /** The window is gone: a site added is shown, in the group it went to, with the cursor on it. */
  private closed(saved: Saved | null, added: boolean): void {
    this.window = null;
    if (saved) {
      this.cursor = saved.site;
      const index = this.host.library().groups.findIndex((group) => group.id === saved.group);
      if (added && index >= 0) this.host.choose(index);
    }
    this.host.redraw();
  }

  /**
   * A click on the grid: the new site tile opens the window. In edit mode a tile is the mouse's `r`: it takes the cursor
   * and opens the site's window, and its controls are the mouse's `x`: the × asks, `delete` in red deletes, `cancel` does not.
   */
  private onClick(event: MouseEvent): void {
    const target = event.target as Element;
    if (target.closest('.ob-add')) {
      event.preventDefault();
      if (!this.window) this.openWindow();
      return;
    }
    if (!this.on) return;
    const tile = target.closest<HTMLElement>('.ob-tile');
    if (!tile) return;
    event.preventDefault();
    if (this.grab || this.window) return;
    const index = Number(tile.dataset['index']);
    const site = this.sites()[index];
    if (!site) return;
    const act = target.closest<HTMLElement>('[data-act]')?.dataset['act'];
    this.host.focusSites();
    this.moving = false;
    if (act === 'confirm') {
      this.confirm = null;
      this.remove(site);
    } else if (act === 'cancel') this.confirm = null;
    else if (act === 'delete') {
      this.setCursor(index);
      this.confirm = site.id;
    } else {
      this.confirm = null;
      this.setCursor(index);
      this.openWindow(site);
    }
    this.host.redraw();
  }

  // ---------------------------------------------------------------- drag and drop

  /** The mouse takes a tile in hand: edit mode only, and not while a window is open or a tile is in the keyboard's hand. */
  private onDragStart(event: DragEvent): void {
    const tile = (event.target as Element).closest<HTMLElement>('.ob-tile');
    if (!tile || !this.on) return;
    const site = this.sites()[Number(tile.dataset['index'])];
    if (!site || this.window || this.grab) {
      // an anchor drags its address by itself: in edit mode a tile that cannot be moved is not dragged at all
      event.preventDefault();
      return;
    }
    this.host.drag.start(event, { site: site.id }, site.name);
    tile.dataset['dragging'] = '';
  }

  /**
   * A tile or the new site tile under a site in hand is where it would drop; so is the free space of the pane, for a site
   * of the other pane (it goes to the end of this group). A site over its own group's free space has no place to go.
   */
  private onDragOver(event: DragEvent): void {
    const id = this.host.drag.site;
    if (id === null) return;
    const { node } = overOf(event.target);
    if (!node && !placeOf(this.host.library(), id, this.host.group(), null)) return;
    event.preventDefault();
    if (event.dataTransfer) event.dataTransfer.dropEffect = 'move';
    markPane(this.host.pane, node ?? this.host.pane);
  }

  /**
   * The drop: one `site.move` to the place of the tile it fell on (the end for the new site tile or, for a site of the
   * other pane, the free space), one snapshot.
   */
  private onDrop(event: DragEvent): void {
    const id = this.host.drag.site;
    if (id === null) return;
    event.preventDefault();
    const { over } = overOf(event.target);
    this.endDrag();
    const place = placeOf(this.host.library(), id, this.host.group(), over);
    if (place) this.moveSite(id, place);
  }

  private onDragLeave(event: DragEvent): void {
    if (!this.host.pane.contains(event.relatedTarget as Node | null)) markPane(this.host.pane, null);
  }

  /**
   * Moves a site to `place`: within its group, or to another group (`site.move`), one snapshot. The second pane drops
   * its sites here too. The cursor follows a site that lands in the group in view.
   */
  moveSite(id: string, place: Place): void {
    if (place.group === null || place.group === this.host.group()?.id) {
      this.cursor = id;
      this.cursorAt = place.to;
    }
    this.run('site.move', place.group === null ? { site: id, to: place.to } : { site: id, group: place.group, to: place.to });
  }

  private endDrag(): void {
    this.host.drag.end();
    markPane(this.host.pane, null);
    for (const tile of this.host.grid.querySelectorAll('[data-dragging]')) tile.removeAttribute('data-dragging');
  }

  /** Draws edit mode on what the board just drew: the pane, the tiles, the new site tile. Called after every drawing. */
  draw(): void {
    const { page, pane, grid, views } = this.host;
    const sites = this.sites();
    if (this.on && sites.length > 0) this.setCursor(this.cursorIndex());
    page.toggleAttribute('data-edit', this.on);
    pane.toggleAttribute('data-edit', this.on);
    if (this.on) views.prepend(this.done);
    else this.done.remove();
    const count = pane.querySelector('.ob-count');
    if (this.on && count) count.textContent = `${count.textContent ?? ''} · edit mode`;

    const tiles = [...grid.querySelectorAll<HTMLElement>('.ob-tile')];
    if (this.on) {
      const grab = this.grab;
      for (const tile of tiles) {
        const site = sites[Number(tile.dataset['index'])];
        if (!site) continue;
        if (site.id === this.cursor) tile.dataset['cursor'] = '';
        // the mouse's way to move a tile, and the × that is its `x`
        tile.draggable = true;
        tile.append(this.control('×', 'delete', `Delete ${site.name}`, 'ob-tile-x'));
        if (grab?.site === site.id) {
          tile.dataset['grab'] = '';
          tile.append(this.line('←↑↓→ move   ↵ drop   esc cancel'));
        } else if (this.confirm === site.id) {
          tile.dataset['confirm'] = '';
          const ask = make(this.host.doc, 'span', 'ob-tile-ask');
          ask.append(
            this.line('x again deletes'),
            this.control('delete', 'confirm', `Delete ${site.name} for good`, 'ob-tile-do'),
            this.control('cancel', 'cancel', 'Keep the site', 'ob-tile-do'),
          );
          tile.append(ask);
        }
      }
      if (grab) {
        const held = tiles.find((tile) => tile.dataset['grab'] !== undefined);
        const others = tiles.filter((tile) => tile !== held);
        const before = others[grab.to];
        if (held && before) before.before(held);
        else if (held) others.at(-1)?.after(held);
      }
    }
    if (this.host.group()) grid.append(this.addTile());
  }

  private line(text: string): HTMLElement {
    return make(this.host.doc, 'span', 'ob-tile-note', text);
  }

  /** A control on a tile (a button's role on a span: the tile is a link, and a link holds no button). */
  private control(text: string, act: string, label: string, className: string): HTMLElement {
    const node = make(this.host.doc, 'span', className, text);
    node.setAttribute('role', 'button');
    node.setAttribute('aria-label', label);
    node.dataset['act'] = act;
    return node;
  }

  /** The last tile of a pane that has sites: `+ new site` and its key. */
  private addTile(): HTMLElement {
    const tile = make(this.host.doc, 'button', 'ob-add');
    tile.type = 'button';
    tile.dataset['part'] = 'add-site';
    tile.append(make(this.host.doc, 'span', '', '+ new site'), make(this.host.doc, 'span', 'ob-key', 'n'));
    return tile;
  }
}
