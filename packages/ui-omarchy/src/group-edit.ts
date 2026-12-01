import phosphor from '../assets/fonts/phosphor-map.json';
import type { Group, ImportGroup, Library } from '@omaboard/core';
import type { Store } from '@omaboard/store';
import './group-edit.css';
import { make } from './dom';
import type { Hint } from './edit';
import type { FaviconSource } from './favicons';
import { GroupWindow } from './group-window';
import type { KeyPress } from './keys';

/**
 * The groups: the groups pane of the drawing's Start frame (in the side column, between the clock and the to-dos), the
 * edit mode of the groups (tab moves the focus between the sites and this list; a group is grabbed and moved, renamed,
 * added in the small window and deleted with an inline red confirmation), and the empty group's block with the
 * bookmark import. Every change is one `store.apply` of a core library command, the first of a change with `alone`
 * so that one undo takes the whole change back. Which group the cursor is on is the group in view: moving the cursor
 * puts the next group in view, and what only changes the view (the focus, a group in hand) is page state.
 */

/** What the editor needs of the board it works on. */
export interface GroupHost {
  readonly doc: Document;
  readonly page: HTMLElement;
  /** The pane of the sites; the problem line of a refused change goes in it. */
  readonly pane: HTMLElement;
  /** The empty group's block, which this editor fills. */
  readonly empty: HTMLElement;
  readonly store: Store;
  readonly favicons: FaviconSource | undefined;
  readonly library: () => Library;
  /** The group in view, or `undefined` without groups. */
  readonly group: () => Group | undefined;
  readonly activeIndex: () => number;
  /** The id of the group the second pane shows, or `null` while the page is too narrow for it or the pane has none. */
  readonly secondGroup: () => string | null;
  /** Puts the group at `index` in view. */
  readonly choose: (index: number) => void;
  /** Reads the browser's bookmarks; the import is off without it. Called in the click or the key that starts the import. */
  readonly bookmarks: (() => Promise<readonly ImportGroup[] | undefined>) | undefined;
  /** Whether edit mode is on. */
  readonly editing: () => boolean;
  /** Whether the site window is open: it takes every key. */
  readonly siteWindow: () => boolean;
  /** Opens the new site window. */
  readonly addSite: () => void;
  /** Has the board draw itself again, which calls `draw()` here. */
  readonly redraw: () => void;
}

/** The group in hand: moved with the arrows, dropped with Enter. `to` is the index it would land on. */
interface Grab {
  readonly group: string;
  readonly to: number;
}

const GLYPH = String.fromCodePoint(parseInt((phosphor.regular as Record<string, string>)['folder-dashed'] ?? 'e8f8', 16));

const plural = (count: number, one: string, many: string): string => `${count} ${count === 1 ? one : many}`;

export class GroupEditor {
  /** The groups pane: the host puts it into the side column. */
  readonly element: HTMLElement;
  private readonly title: HTMLElement;
  private readonly list: HTMLElement;
  private readonly problem: HTMLElement;
  /** Which list the editing keys act on. Only the groups can have it in a library without groups. */
  private focus: 'sites' | 'groups' = 'sites';
  private grab: Grab | null = null;
  /** The group that waits for a second `x`. */
  private confirm: string | null = null;
  /** `m` was pressed on the group that waits: the next number key names the group its sites go to. */
  private relocating = false;
  private window: GroupWindow | null = null;
  private importing = false;
  private readonly stops: (() => void)[] = [];

  constructor(private readonly host: GroupHost) {
    const doc = host.doc;
    this.element = make(doc, 'section', 'ob-pane ob-side-pane ob-gpane');
    this.element.dataset['part'] = 'groups-pane';
    this.title = make(doc, 'h2', 'ob-pane-title');
    this.title.id = 'ob-groups-title';
    this.element.setAttribute('aria-labelledby', this.title.id);
    this.list = make(doc, 'div', 'ob-glist');
    this.list.dataset['part'] = 'group-list';
    this.list.setAttribute('role', 'list');
    this.problem = make(doc, 'p', 'ob-edit-problem');
    this.problem.dataset['part'] = 'group-problem';
    this.problem.setAttribute('role', 'alert');
    this.problem.hidden = true;
    host.pane.append(this.problem);
    this.element.append(this.title, this.list);

    const onClick = (event: MouseEvent): void => this.onClick(event);
    this.element.addEventListener('click', onClick);
    host.empty.addEventListener('click', onClick);
    this.stops.push(
      () => this.element.removeEventListener('click', onClick),
      () => host.empty.removeEventListener('click', onClick),
    );
  }

  stop(): void {
    this.window?.close(null);
    for (const stop of this.stops.splice(0)) stop();
  }

  private get groups(): readonly Group[] {
    return this.host.library().groups;
  }

  /** Whether the editing keys act on the groups. */
  private get onGroups(): boolean {
    return this.host.editing() && (this.focus === 'groups' || this.groups.length === 0);
  }

  /** The status line's key hints: the group editing keys while the groups have the focus, else `base` with tab added. */
  hints(base: readonly Hint[] | null): readonly Hint[] | null {
    if (!this.host.editing()) return base;
    if (this.onGroups) {
      if (this.grab) {
        return [
          ['↑↓', 'move'],
          ['↵', 'drop'],
          ['esc', 'cancel'],
        ];
      }
      if (this.relocating) {
        return [
          [`1-${Math.min(9, this.groups.length)}`, 'to group'],
          ['esc', 'cancel'],
        ];
      }
      if (this.confirm !== null) {
        const group = this.groups.find((entry) => entry.id === this.confirm);
        return [
          ['x', 'again deletes'],
          ...(group && this.canRelocate(group) ? ([['m', 'moves the sites']] as const) : []),
          ['esc', 'cancel'],
        ];
      }
      if (this.groups.length === 0) {
        return [
          ['n', 'new group'],
          ...(this.host.bookmarks ? ([['i', 'import bookmarks']] as const) : []),
          ['esc', 'done'],
        ];
      }
      return [
        ['↵', 'grab'],
        ['↑↓', 'move'],
        ['r', 'rename'],
        ['x', 'delete'],
        ['n', 'new group'],
        ['tab', 'sites'],
        ['esc', 'done'],
      ];
    }
    // the sites' own hints get tab in front of the last: esc done
    const last = base?.at(-1);
    if (base && last?.[0] === 'esc' && last[1] === 'done' && this.groups.length > 0) return [...base.slice(0, -1), ['tab', 'groups'], last];
    return base;
  }

  /** A group whose sites can move to another group when it is deleted. */
  private canRelocate(group: Group): boolean {
    return group.sites.length > 0 && this.groups.length > 1;
  }

  /**
   * The group keys. Returns whether the key was used up: the window takes every key while it is open, `tab` moves the
   * focus in edit mode, and the keys of the groups are theirs while the groups have the focus.
   */
  onKey(event: KeyboardEvent, press: KeyPress): boolean {
    // the window hears the keys itself (window-frame.ts); the page behind it hears none
    if (this.window) return true;
    if (press.typing || press.altKey || press.ctrlKey || press.metaKey || this.host.siteWindow()) return false;
    const { key, repeat } = press;
    // the import: the key is a user gesture, so the browser may ask for its permission here
    if (key === 'i' && !repeat && this.host.bookmarks && !this.host.group()?.sites.length) {
      event.preventDefault();
      this.importBookmarks();
      return true;
    }
    // without groups there is nothing else to add
    if (key === 'n' && this.groups.length === 0) {
      if (repeat) return false;
      event.preventDefault();
      this.openWindow();
      return true;
    }
    if (!this.host.editing()) return false;
    if (key === 'Tab') {
      if (this.groups.length === 0) return false;
      event.preventDefault();
      this.focus = this.focus === 'groups' ? 'sites' : 'groups';
      this.clearState();
      this.host.redraw();
      return true;
    }
    if (!this.onGroups) return false;
    // Enter on a focused button presses the button
    if (key === 'Enter' && (event.target as Element | null)?.closest?.('button')) return false;
    this.problem.hidden = true;
    const used = this.groupKey(key, repeat);
    if (used) event.preventDefault();
    return used;
  }

  private clearState(): void {
    this.grab = null;
    this.confirm = null;
    this.relocating = false;
  }

  /** A key with the groups in focus; `false` leaves it to the page (the group keys, esc). */
  private groupKey(key: string, repeat: boolean): boolean {
    const groups = this.groups;
    const index = this.host.activeIndex();
    const group = groups[index];
    if (this.relocating) {
      if (key === 'Escape') this.clearState();
      else if (/^[1-9]$/.test(key) && group) void this.relocate(group, Number(key) - 1);
      else return false;
      this.host.redraw();
      return true;
    }
    if (this.confirm !== null) {
      const waiting = this.confirm;
      this.confirm = null;
      if (key === 'x' && group?.id === waiting && !repeat) void this.remove(group, index);
      else if (key === 'm' && group?.id === waiting && !repeat && this.canRelocate(group)) {
        this.confirm = waiting;
        this.relocating = true;
      }
      if (key === 'x' || key === 'm' || key === 'Escape') {
        this.host.redraw();
        return true;
      }
    }
    if (key === 'Escape') {
      if (!this.grab) return false;
      this.grab = null;
      this.host.redraw();
      return true;
    }
    if (key === 'ArrowUp' || key === 'ArrowDown') {
      this.arrow(key === 'ArrowUp' ? -1 : 1);
      return true;
    }
    // the keys of the sites do nothing here
    if (key === 'ArrowLeft' || key === 'ArrowRight' || key === 'm' || key === 'f' || key === 'F') return true;
    // a group in hand stays in view: the number keys wait until it is dropped
    if (this.grab && /^[1-9]$/.test(key)) return true;
    if (repeat) return key === 'Enter';
    if (key === 'n') this.openWindow();
    else if (!group) return false;
    else if (key === 'Enter') this.enter(group, index);
    else if (key === 'r') this.openWindow(group);
    else if (key === 'x') this.confirm = group.id;
    else return false;
    this.host.redraw();
    return true;
  }

  /** Moves the cursor, which puts the next group in view, or the group in hand by a place. */
  private arrow(step: number): void {
    const count = this.groups.length;
    const from = this.grab ? this.grab.to : this.host.activeIndex();
    if (count === 0 || from < 0) return;
    const to = Math.min(count - 1, Math.max(0, from + step));
    if (this.grab) this.grab = { group: this.grab.group, to };
    else this.host.choose(to);
    this.host.redraw();
  }

  /** Enter takes the group under the cursor in hand, or drops the group in hand where it lies. */
  private enter(group: Group, index: number): void {
    const grab = this.grab;
    if (!grab) {
      this.grab = { group: group.id, to: index };
      return;
    }
    this.grab = null;
    if (grab.to !== index) this.run('group.move', { group: grab.group, to: grab.to });
  }

  /** One command, as its own snapshot. A refusal is shown, as text, under the sites' pane. */
  private async run(id: string, params: unknown): Promise<boolean> {
    this.problem.hidden = true;
    try {
      await this.host.store.apply(id, params, { alone: true });
      return true;
    } catch (error) {
      this.fail(error);
      return false;
    }
  }

  private fail(error: unknown): void {
    this.problem.textContent = error instanceof Error ? error.message : String(error);
    this.problem.hidden = false;
  }

  /** Deletes the group and its sites; the group that takes its place is in view. */
  private async remove(group: Group, index: number): Promise<void> {
    if (!(await this.run('group.remove', { group: group.id }))) return;
    this.host.choose(Math.min(index, this.groups.length - 1));
    this.host.redraw();
  }

  /** Moves the sites of the group to the end of another one, then deletes the group: one snapshot, one undo. */
  private async relocate(group: Group, to: number): Promise<void> {
    this.clearState();
    const target = this.groups[to];
    if (!target || target.id === group.id) return;
    this.problem.hidden = true;
    const { store } = this.host;
    try {
      let first = true;
      let at = target.sites.length;
      for (const site of group.sites) {
        await store.apply('site.move', { site: site.id, group: target.id, to: at }, first ? { alone: true } : undefined);
        first = false;
        at += 1;
      }
      await store.apply('group.remove', { group: group.id }, first ? { alone: true } : undefined);
    } catch (error) {
      this.fail(error);
      return;
    }
    this.host.choose(this.groups.findIndex((entry) => entry.id === target.id));
    this.host.redraw();
  }

  private openWindow(group?: Group): void {
    this.problem.hidden = true;
    const options = {
      doc: this.host.doc,
      parent: this.host.page,
      store: this.host.store,
      favicons: this.host.favicons,
      library: this.host.library(),
      iconMode: this.host.group()?.iconMode ?? 'brand',
      done: (saved: string | null) => this.closed(saved, group === undefined),
      ...(group && { group }),
    };
    this.window = new GroupWindow(options);
  }

  /** The window is gone: a group added is in view. */
  private closed(saved: string | null, added: boolean): void {
    this.window = null;
    if (saved && added) {
      const index = this.groups.findIndex((group) => group.id === saved);
      if (index >= 0) this.host.choose(index);
    }
    this.host.redraw();
  }

  /**
   * Adds a group for every folder of the browser's bookmarks, in one change that one undo takes back, and shows the
   * first. The host asks the browser for the permission in this call, so nothing waits before it.
   */
  private importBookmarks(): void {
    const read = this.host.bookmarks;
    if (!read || this.importing) return;
    this.importing = true;
    this.problem.hidden = true;
    const failed = (why: string): void => {
      this.importing = false;
      this.fail(new Error(`bookmarks not imported: ${why}`));
    };
    read().then(
      (groups) => {
        if (!groups) return failed('the browser did not allow it');
        if (groups.length === 0) return failed('no folder holds a web address');
        const before = this.groups.length;
        this.host.store.apply('group.import', { groups }, { alone: true }).then(
          () => {
            this.importing = false;
            const first = this.groups[before] ? before : -1;
            if (first >= 0) this.host.choose(first);
            this.host.redraw();
          },
          (error: unknown) => failed(error instanceof Error ? error.message : String(error)),
        );
      },
      (error: unknown) => failed(error instanceof Error ? error.message : String(error)),
    );
  }

  /** A click: a group takes the cursor, the new group row opens the window, the empty group's block acts. */
  private onClick(event: MouseEvent): void {
    const target = event.target as Element;
    const act = target.closest<HTMLElement>('[data-act]')?.dataset['act'];
    if (act === 'add-group') {
      event.preventDefault();
      if (!this.window) this.openWindow();
    } else if (act === 'add-site') {
      event.preventDefault();
      this.host.addSite();
    } else if (act === 'import') {
      event.preventDefault();
      this.importBookmarks();
    } else if (act === 'group') {
      const row = target.closest<HTMLElement>('[data-index]');
      if (this.window || !row) return;
      event.preventDefault();
      this.clearState();
      if (this.host.editing()) this.focus = 'groups';
      this.host.choose(Number(row.dataset['index']));
      this.host.redraw();
    }
  }

  /** Draws the groups pane and the focus on what the board just drew. Called after every drawing. */
  draw(): void {
    const { page, doc } = this.host;
    const editing = this.host.editing();
    if (!editing) {
      this.focus = 'sites';
      this.clearState();
    }
    const groups = this.groups;
    const onGroups = this.onGroups;
    const view = this.host.activeIndex();
    const second = this.host.secondGroup();
    page.toggleAttribute('data-groups-focus', onGroups);
    this.element.toggleAttribute('data-edit', editing);
    this.element.toggleAttribute('data-focus', onGroups);

    const name = make(doc, 'span', 'ob-gp-name', editing ? 'groups · edit mode' : 'groups');
    this.title.replaceChildren(name, make(doc, 'span', 'ob-count', String(groups.length)));

    // the order as it would be after the drop: the group in hand lies where the arrows put it
    const order = groups.map((group, i) => ({ group, i }));
    const grab = this.grab;
    if (grab) {
      const from = order.findIndex((entry) => entry.group.id === grab.group);
      const held = from >= 0 ? order.splice(from, 1)[0] : undefined;
      if (held) order.splice(grab.to, 0, held);
    }
    const rows = order.map(({ group, i }, place) => {
      const row = make(doc, 'div', 'ob-grow');
      row.setAttribute('role', 'listitem');
      row.dataset['act'] = 'group';
      row.dataset['index'] = String(i);
      const state = (flag: string): void => row.setAttribute(`data-${flag}`, '');
      if (i === view) state('active');
      if (i === view && onGroups) state('cursor');
      const count = group.sites.length;
      const size = make(doc, 'span', 'ob-grow-count', count === 0 ? 'empty' : String(count));
      if (group.id === second) {
        // the group of the second pane: its number in the accent and a half-filled box after the count, as the two-group frame has it
        state('second');
        const mark = make(doc, 'span', 'ob-grow-mark', '◨');
        mark.title = 'in the second pane';
        size.append(' ', mark);
      }
      row.append(make(doc, 'span', 'ob-num', String(place + 1)), make(doc, 'span', 'ob-grow-name', group.name), size);
      let note: string | undefined;
      if (grab?.group === group.id) {
        state('grab');
        note = '↑↓ move   ↵ drop';
      } else if (this.confirm === group.id) {
        state('confirm');
        if (this.relocating) note = `1-${Math.min(9, groups.length)} moves the sites there`;
        else note = count > 0 ? `x again deletes ${plural(count, 'site', 'sites')}${this.canRelocate(group) ? ' · m moves them' : ''}` : 'x again deletes';
      }
      if (note) row.append(make(doc, 'span', 'ob-grow-note', note));
      return row;
    });
    const add = make(doc, 'button', 'ob-gp-add');
    add.type = 'button';
    add.dataset['part'] = 'add-group';
    add.dataset['act'] = 'add-group';
    add.textContent = '+ new group';
    this.list.replaceChildren(...rows, add);
    if (onGroups) this.list.querySelector('[data-cursor]')?.scrollIntoView?.({ block: 'nearest' });
    this.drawEmpty();
  }

  /** The block of a group without sites (or of a library without groups): what to do next, as the drawing has it. */
  private drawEmpty(): void {
    const { doc, empty } = this.host;
    const group = this.host.group();
    if (group && group.sites.length > 0) {
      empty.hidden = true;
      empty.replaceChildren();
      return;
    }
    empty.hidden = false;
    const glyph = make(doc, 'span', 'ob-glyph ob-empty-glyph', GLYPH);
    glyph.setAttribute('aria-hidden', 'true');
    const headline = make(doc, 'p', 'ob-empty-title', group ? `${group.name} is empty` : 'no groups yet');
    const body = make(
      doc,
      'p',
      'ob-empty-body',
      group
        ? 'add a site by hand, or pull in a bookmarks folder from the browser.'
        : 'add a group, or pull in the browser’s bookmark folders as groups.',
    );
    const keys = make(doc, 'div', 'ob-empty-keys');
    const key = (act: string, letter: string, text: string): HTMLElement => {
      const button = make(doc, 'button', 'ob-empty-key');
      button.type = 'button';
      button.dataset['act'] = act;
      button.append(make(doc, 'span', 'ob-key', letter), make(doc, 'span', '', text));
      return button;
    };
    keys.append(group ? key('add-site', 'n', 'new site') : key('add-group', 'n', 'new group'));
    if (this.host.bookmarks) keys.append(key('import', 'i', 'import bookmarks'));
    const count = this.groups.length;
    if (group && count > 1) {
      const others = make(doc, 'span', 'ob-empty-key');
      others.append(make(doc, 'span', 'ob-key', `1-${Math.min(9, count)}`), make(doc, 'span', '', 'other group'));
      keys.append(others);
    }
    empty.replaceChildren(glyph, headline, body, keys);
  }
}
