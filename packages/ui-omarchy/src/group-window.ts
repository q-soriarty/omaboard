import { ICON_MODES } from '@omaboard/core';
import type { Group, IconMode, Library, Site } from '@omaboard/core';
import type { Store } from '@omaboard/store';
import { make } from './dom';
import type { FaviconSource } from './favicons';
import { siteIcon } from './tiles';
import { WindowFrame } from './window-frame';

/**
 * The small window that adds a group (the drawing's New group frame) or renames one: the name, where the group goes,
 * the key that opens it, and the icon mode its sites show. Core checks every field: the window sends what the user
 * typed through `store.apply` and shows each problem the command names next to its field.
 */

export interface GroupWindowOptions {
  readonly doc: Document;
  /** Where the window goes: the page. */
  readonly parent: HTMLElement;
  readonly store: Store;
  /** The browser's favicons; without it the favicon mode shows the glyph and asks for nothing. */
  readonly favicons: FaviconSource | undefined;
  /** The library as the window opens. */
  readonly library: Library;
  /** The group to rename; a new group when left out. */
  readonly group?: Group;
  /** The icon mode a new group starts with. */
  readonly iconMode: IconMode;
  /** Called once the window is gone. `saved` is the id of the group added or renamed, else `null`. */
  readonly done: (saved: string | null) => void;
}

/** The ordinal of a place: 1st, 2nd, 3rd, 4th, 11th, 21st. */
export function ordinal(place: number): string {
  const tens = place % 100;
  if (tens >= 11 && tens <= 13) return `${place}th`;
  return `${place}${(['th', 'st', 'nd', 'rd'] as const)[place % 10 > 3 ? 0 : place % 10] ?? 'th'}`;
}

/** The key that opens the group at `index`: 1 to 9, none after. */
const keyOf = (index: number): string => (index < 9 ? String(index + 1) : 'none');

/** A site the icon mode buttons draw: the name typed, so the initial mode shows its initial. */
const sample = (name: string): Site => ({ id: '', name, url: '', description: '', glyph: 'globe', brand: null, icon: null });

export class GroupWindow {
  private readonly frame: WindowFrame;
  private readonly editing: Group | undefined;
  private readonly before: Element | null;
  private readonly name: HTMLInputElement;
  private readonly position: HTMLSelectElement | undefined;
  private readonly key: HTMLInputElement | undefined;
  private readonly modes = new Map<IconMode, HTMLButtonElement>();
  private readonly note: HTMLElement;
  private icon: IconMode;
  private refused = false;
  private busy = false;
  private closed = false;

  constructor(private readonly options: GroupWindowOptions) {
    const doc = options.doc;
    this.editing = options.group;
    this.before = doc.activeElement;
    this.icon = options.iconMode;
    const groups = options.library.groups;
    const frame = new WindowFrame(doc, options.parent, this.editing ? 'rename group' : 'new group', () => this.close(null));
    this.frame = frame;
    const win = frame.win;
    win.dataset['kind'] = 'group';

    this.name = make(doc, 'input', 'ob-input');
    this.name.type = 'text';
    this.name.value = this.editing?.name ?? '';
    this.name.autocomplete = 'off';
    win.append(frame.field('name', 'name', this.name));

    this.note = make(doc, 'p', 'ob-note-line');
    this.note.dataset['part'] = 'favicon-note';
    this.note.setAttribute('role', 'status');
    if (!this.editing) {
      const position = make(doc, 'select', 'ob-input');
      this.position = position;
      const start = make(doc, 'option', '', 'at the start');
      start.value = '0';
      position.append(start);
      for (const [i, group] of groups.entries()) {
        const option = make(doc, 'option', '', `after  ${i + 1}  ${group.name}`);
        option.value = String(i + 1);
        position.append(option);
      }
      position.value = String(groups.length);
      this.key = make(doc, 'input', 'ob-input');
      this.key.type = 'text';
      this.key.readOnly = true;
      this.key.tabIndex = -1;
      const row = make(doc, 'div', 'ob-pair');
      row.append(frame.field(null, 'position', position), frame.field(null, 'number key', this.key));
      win.append(row);

      const modes = make(doc, 'div', 'ob-modes');
      modes.setAttribute('role', 'radiogroup');
      modes.setAttribute('aria-label', 'site icons in this group');
      for (const mode of ICON_MODES) {
        const button = make(doc, 'button', 'ob-mode');
        button.type = 'button';
        button.dataset['mode'] = mode;
        button.setAttribute('role', 'radio');
        this.modes.set(mode, button);
        // the click that picks the favicon mode is the one that asks for its permission
        button.addEventListener('click', () => this.pick(mode));
        modes.append(button);
      }
      win.append(frame.field('iconMode', 'site icons in this group', modes), this.note);
      position.addEventListener('change', () => this.refresh());
      this.name.addEventListener('input', () => this.refresh());
    }
    frame.actions(this.editing ? 'rename' : 'add group', () => this.close(null), () => void this.save());
    this.refresh();
    this.name.focus();
    this.name.select();
  }

  /** The place the new group would take: 0 to the number of groups. */
  private place(): number {
    return Number(this.position?.value ?? 0);
  }

  private refresh(): void {
    if (this.closed) return;
    if (this.editing) {
      const at = this.options.library.groups.findIndex((group) => group.id === this.editing?.id);
      this.frame.aside.replaceChildren(make(this.options.doc, 'span', 'ob-dim', 'group'), make(this.options.doc, 'span', '', String(at + 1)));
      return;
    }
    const place = this.place();
    this.frame.aside.replaceChildren(
      make(this.options.doc, 'span', 'ob-dim', 'as'),
      make(this.options.doc, 'span', '', `${ordinal(place + 1)} group`),
    );
    if (this.key) this.key.value = keyOf(place);
    const draft = sample(this.name.value);
    for (const [mode, button] of this.modes) {
      button.setAttribute('aria-checked', String(mode === this.icon));
      button.replaceChildren(siteIcon(this.options.doc, draft, mode, undefined), make(this.options.doc, 'span', 'ob-mode-name', mode));
    }
    this.drawNote();
  }

  private drawNote(): void {
    const note = this.note;
    note.hidden = this.icon !== 'favicon' && !this.refused;
    delete note.dataset['state'];
    if (note.hidden) return;
    if (this.refused) {
      note.dataset['state'] = 'refused';
      note.textContent = 'the browser did not allow favicons. nothing changed.';
    } else if (!this.options.favicons) {
      note.textContent = 'this browser page cannot read favicons. the glyph shows instead.';
    } else {
      note.dataset['state'] = 'found';
      note.textContent = 'sites show what the browser already stored. nothing is downloaded.';
    }
  }

  /** The click on an icon mode; the favicon mode asks the browser for its permission here, in the click. */
  private pick(mode: IconMode): void {
    this.refused = false;
    const source = this.options.favicons;
    if (mode !== 'favicon' || !source || this.icon === 'favicon') {
      this.icon = mode;
      this.refresh();
      return;
    }
    source.allow().then(
      (given) => this.choose(mode, given),
      () => this.choose(mode, false),
    );
  }

  private choose(mode: IconMode, given: boolean): void {
    if (this.closed) return;
    if (given) this.icon = mode;
    else this.refused = true;
    this.refresh();
  }

  /** Handles a key while the window is open. Every key is the window's: the page behind it does not hear them. */
  keydown(event: KeyboardEvent): void {
    this.frame.key(event, () => this.close(null), () => void this.save());
  }

  /** The commands a save runs; the first is `alone`, so one undo takes the whole change back. */
  private async run(): Promise<string | null> {
    const { store, library } = this.options;
    const group = this.editing;
    if (group) {
      if (this.name.value === group.name) return null;
      await store.apply('group.rename', { group: group.id, name: this.name.value }, { alone: true });
      return group.id;
    }
    const outcome = await store.apply('group.add', { name: this.name.value, iconMode: this.icon }, { alone: true });
    const id = String(outcome.value);
    const to = this.place();
    if (to < library.groups.length) await store.apply('group.move', { group: id, to });
    return id;
  }

  private async save(): Promise<void> {
    if (this.busy || this.closed) return;
    this.busy = true;
    this.frame.clearProblems();
    try {
      this.close(await this.run());
    } catch (error) {
      this.frame.showProblems(error);
    } finally {
      this.busy = false;
    }
  }

  close(saved: string | null): void {
    if (this.closed) return;
    this.closed = true;
    this.frame.remove();
    if (this.before instanceof HTMLElement && this.before.isConnected) this.before.focus();
    this.options.done(saved);
  }
}
