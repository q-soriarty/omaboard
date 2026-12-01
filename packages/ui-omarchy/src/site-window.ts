import { CommandError, ICON_MODES, hostOf, jumpCode } from '@omaboard/core';
import type { IconMode, Library, Site } from '@omaboard/core';
import type { Store } from '@omaboard/store';
import { make } from './dom';
import type { Favicon, FaviconSource } from './favicons';
import { isWebAddress, siteIcon } from './tiles';

/**
 * The floating window that adds a site or edits one: address, name, description, group, icon mode. It draws the
 * "New site" frame of the drawing. Core checks every field: the window sends what the user typed through one
 * `store.apply` and shows each problem the command names next to its field.
 */

export interface SiteWindowOptions {
  readonly doc: Document;
  /** Where the window goes: the page. */
  readonly parent: HTMLElement;
  readonly store: Store;
  /** The browser's favicons; without it the favicon mode shows the glyph and asks for nothing. */
  readonly favicons: FaviconSource | undefined;
  /** The library as the window opens. */
  readonly library: Library;
  /** The id of the group the window opens on. */
  readonly group: string;
  /** The site to edit; a new site when left out. */
  readonly site?: Site;
  /** Called once the window is gone. `saved` names the site and its group when the change was kept, else `null`. */
  readonly done: (saved: Saved | null) => void;
}

export interface Saved {
  readonly site: string;
  readonly group: string;
}

type FieldName = 'url' | 'name' | 'description' | 'group' | 'icon';

const MODE_LABEL: Readonly<Record<IconMode, string>> = {
  brand: 'brand',
  favicon: 'favicon',
  phosphor: 'phosphor',
  initial: 'initial',
};

/** The focusable parts of the window, in the order Tab visits them. */
const FOCUSABLE = 'input, textarea, select, button:not([disabled])';

export class SiteWindow {
  private readonly doc: Document;
  private readonly editing: Site | undefined;
  private readonly scrim: HTMLElement;
  private readonly inGroup: HTMLElement;
  private readonly address: HTMLInputElement;
  private readonly name: HTMLInputElement;
  private readonly description: HTMLTextAreaElement;
  private readonly group: HTMLSelectElement;
  private readonly jump: HTMLInputElement;
  private readonly modes = new Map<IconMode, HTMLButtonElement>();
  private readonly note: HTMLElement;
  private readonly preview: HTMLElement;
  private readonly errors = new Map<string, HTMLElement>();
  private readonly general: HTMLElement;
  private readonly before: Element | null;
  private icon: IconMode | null;
  private favicon: Favicon | undefined;
  private refused = false;
  private asked = 0;
  private busy = false;
  private closed = false;

  constructor(private readonly options: SiteWindowOptions) {
    const doc = options.doc;
    this.doc = doc;
    this.editing = options.site;
    this.before = doc.activeElement;
    this.icon = options.site?.icon ?? null;
    const groups = options.library.groups;

    this.scrim = make(doc, 'div', 'ob-window-scrim');
    this.scrim.dataset['part'] = 'window-scrim';
    const win = make(doc, 'div', 'ob-window');
    win.dataset['part'] = 'window';
    win.setAttribute('role', 'dialog');
    win.setAttribute('aria-modal', 'true');
    const heading = make(doc, 'h2', 'ob-window-title');
    heading.dataset['part'] = 'window-title';
    heading.id = 'ob-window-title';
    heading.textContent = this.editing ? 'edit site' : 'new site';
    win.setAttribute('aria-labelledby', heading.id);
    this.inGroup = make(doc, 'span', 'ob-window-in');
    this.inGroup.dataset['part'] = 'window-in';

    this.address = make(doc, 'input', 'ob-input');
    this.address.type = 'text';
    this.address.value = this.editing?.url ?? '';
    this.address.placeholder = 'https://';
    this.address.autocomplete = 'off';
    this.address.spellcheck = false;
    this.name = make(doc, 'input', 'ob-input');
    this.name.type = 'text';
    this.name.value = this.editing?.name ?? '';
    this.name.autocomplete = 'off';
    this.description = make(doc, 'textarea', 'ob-input');
    this.description.rows = 2;
    this.description.value = this.editing?.description ?? '';
    this.group = make(doc, 'select', 'ob-input');
    for (const [i, group] of groups.entries()) {
      const option = make(doc, 'option', '', `${i + 1}  ${group.name}`);
      option.value = group.id;
      this.group.append(option);
    }
    this.group.value = this.groupOf(options.group);
    this.jump = make(doc, 'input', 'ob-input');
    this.jump.type = 'text';
    this.jump.readOnly = true;
    this.jump.tabIndex = -1;

    const fields: readonly (readonly [FieldName, string, HTMLElement])[] = [
      ['url', 'address', this.address],
      ['name', 'name', this.name],
      ['description', 'description', this.description],
    ];
    for (const [field, label, input] of fields) win.append(this.field(field, label, input));
    const row = make(doc, 'div', 'ob-pair');
    row.append(this.field('group', 'group', this.group), this.field(null, 'jump code', this.jump));
    win.append(row);

    const modes = make(doc, 'div', 'ob-modes');
    modes.setAttribute('role', 'radiogroup');
    modes.setAttribute('aria-label', 'icon');
    for (const mode of ICON_MODES) {
      const button = make(doc, 'button', 'ob-mode');
      button.type = 'button';
      button.dataset['mode'] = mode;
      button.setAttribute('role', 'radio');
      this.modes.set(mode, button);
      // the click that selects the favicon mode is the one that asks for its permission, so it is asked here and not
      // after anything has waited
      button.addEventListener('click', () => this.pick(mode));
      modes.append(button);
    }
    win.append(this.field('icon', 'icon', modes));
    this.note = make(doc, 'p', 'ob-note-line');
    this.note.dataset['part'] = 'favicon-note';
    this.note.setAttribute('role', 'status');
    win.append(this.note);

    const previewLabel = make(doc, 'span', 'ob-label', 'preview');
    this.preview = make(doc, 'div', 'ob-preview');
    this.preview.dataset['part'] = 'preview';
    win.append(previewLabel, this.preview);

    this.general = make(doc, 'p', 'ob-error');
    this.general.dataset['part'] = 'window-error';
    this.general.setAttribute('role', 'alert');
    this.general.hidden = true;
    const actions = make(doc, 'div', 'ob-actions');
    const cancel = make(doc, 'button', 'ob-button');
    cancel.type = 'button';
    cancel.dataset['part'] = 'cancel';
    cancel.append(make(doc, 'span', 'ob-key', 'esc'), make(doc, 'span', '', 'cancel'));
    cancel.addEventListener('click', () => this.close(null));
    const submit = make(doc, 'button', 'ob-button ob-primary');
    submit.type = 'button';
    submit.dataset['part'] = 'submit';
    submit.append(make(doc, 'span', 'ob-key', 'ctrl ↵'), make(doc, 'span', '', this.editing ? 'save' : 'add site'));
    submit.addEventListener('click', () => void this.save());
    actions.append(cancel, submit);
    win.append(this.general, actions);
    win.prepend(heading, this.inGroup);

    this.scrim.append(win);
    this.scrim.addEventListener('click', (event) => {
      if (event.target === this.scrim) this.close(null);
    });
    this.address.addEventListener('change', () => this.lookup());
    for (const input of [this.address, this.name, this.description]) input.addEventListener('input', () => this.refresh());
    this.group.addEventListener('change', () => this.refresh());

    options.parent.append(this.scrim);
    this.refresh();
    this.lookup();
    this.address.focus();
  }

  /** A labelled field with room for its problem under it. `field` is the command's name for it, or `null`. */
  private field(field: FieldName | null, label: string, input: HTMLElement): HTMLElement {
    const box = make(this.doc, 'div', 'ob-field');
    const text = make(this.doc, 'label', 'ob-label', label);
    if (!(input instanceof HTMLDivElement)) {
      input.id = `ob-field-${label.replace(/\s+/g, '-')}`;
      text.htmlFor = input.id;
    }
    box.append(text, input);
    if (field) {
      input.dataset['field'] = field;
      const problem = make(this.doc, 'p', 'ob-error');
      problem.dataset['field'] = field;
      problem.id = `ob-error-${field}`;
      problem.hidden = true;
      this.errors.set(field, problem);
      box.append(problem);
    }
    return box;
  }

  /** The id of the group `id`, or of the first when the library no longer has it. */
  private groupOf(id: string): string {
    const groups = this.options.library.groups;
    return (groups.find((group) => group.id === id) ?? groups[0])?.id ?? '';
  }

  /** The icon mode the site is drawn in: its own, else its group's. */
  private mode(): IconMode {
    const group = this.options.library.groups.find((entry) => entry.id === this.group.value);
    return this.icon ?? group?.iconMode ?? 'phosphor';
  }

  /** What the site would be as the fields read now: the preview and the mode buttons draw it. */
  private draft(): Site {
    const base: Site = this.editing ?? { id: '', name: '', url: '', description: '', glyph: 'globe', brand: null, icon: null };
    return { ...base, name: this.name.value, url: this.address.value.trim(), description: this.description.value, icon: this.icon };
  }

  /** The jump code the site would have in the group chosen. */
  private code(): string {
    const group = this.options.library.groups.find((entry) => entry.id === this.group.value);
    const count = group?.sites.length ?? 0;
    const at = group?.sites.findIndex((site) => site.id === this.editing?.id) ?? -1;
    return at >= 0 ? jumpCode(at, count) : jumpCode(count, count + 1);
  }

  private refresh(): void {
    if (this.closed) return;
    const doc = this.doc;
    const groups = this.options.library.groups;
    const at = groups.findIndex((group) => group.id === this.group.value);
    this.inGroup.replaceChildren(make(doc, 'span', 'ob-dim', 'in'), make(doc, 'span', '', at >= 0 ? `${at + 1} ${groups[at]?.name ?? ''}` : ''));
    this.jump.value = this.code();

    const mode = this.mode();
    // the icon mode is passed on its own below: a site's own mode would win over it
    const draft: Site = { ...this.draft(), icon: null };
    for (const [which, button] of this.modes) {
      const on = which === mode;
      button.setAttribute('aria-checked', String(on));
      const image = which === 'favicon' ? this.favicon : undefined;
      button.replaceChildren(siteIcon(doc, draft, which, image), make(doc, 'span', 'ob-mode-name', MODE_LABEL[which]));
    }
    this.drawNote(mode);

    const host = hostOf(draft.url);
    const shown = draft.description.length > 60 ? `${draft.description.slice(0, 59)}…` : draft.description;
    const lines = [
      make(doc, 'span', 'ob-name', draft.name.trim() || 'name'),
      make(doc, 'span', 'ob-dim', host),
      make(doc, 'span', 'ob-dim', shown),
    ];
    const code = make(doc, 'span', 'ob-dim', this.code());
    code.setAttribute('aria-hidden', 'true');
    const text = make(doc, 'span', 'ob-preview-text');
    text.append(...lines);
    this.preview.replaceChildren(siteIcon(doc, draft, mode, mode === 'favicon' ? this.favicon : undefined), text, code);
  }

  private drawNote(mode: IconMode): void {
    const note = this.note;
    note.hidden = mode !== 'favicon';
    delete note.dataset['state'];
    if (mode !== 'favicon') return;
    if (this.refused) {
      note.dataset['state'] = 'refused';
      note.textContent = 'the browser did not allow favicons. nothing changed.';
    } else if (!this.options.favicons) {
      note.textContent = 'this browser page cannot read favicons. the glyph shows instead.';
    } else if (this.favicon) {
      note.dataset['state'] = 'found';
      note.textContent = 'the browser has this favicon stored. nothing is downloaded.';
    } else {
      note.textContent = 'the browser has no favicon stored for this address yet. the glyph shows until it has.';
    }
  }

  /** Asks the favicon source for the favicon of the address as it reads now, when the mode shows one. */
  private lookup(): void {
    const source = this.options.favicons;
    const url = this.address.value.trim();
    const asked = ++this.asked;
    if (!source || this.mode() !== 'favicon' || !isWebAddress(url)) {
      this.favicon = undefined;
      this.refresh();
      return;
    }
    source.find(url).then(
      (found) => {
        if (asked !== this.asked || this.closed) return;
        this.favicon = found;
        this.refresh();
      },
      () => undefined,
    );
  }

  /**
   * The click on an icon mode. The favicon mode asks the browser for its optional permission here, in the click, and
   * is chosen only when it is given; every other mode is chosen at once.
   */
  private pick(mode: IconMode): void {
    this.refused = false;
    const source = this.options.favicons;
    if (mode !== 'favicon' || !source || this.mode() === 'favicon') {
      this.icon = mode;
      this.lookup();
      return;
    }
    source.allow().then(
      (given) => this.choose(mode, given),
      () => this.choose(mode, false),
    );
  }

  private choose(mode: IconMode, given: boolean): void {
    if (this.closed) return;
    if (given) {
      this.icon = mode;
      this.lookup();
      return;
    }
    // the permission was not given: the mode stays what it was, and the note says so
    this.refused = true;
    this.note.hidden = false;
    this.note.dataset['state'] = 'refused';
    this.note.textContent = 'the browser did not allow favicons. nothing changed.';
  }

  /** Handles a key while the window is open. Every key is the window's: the page behind it does not hear them. */
  key(event: KeyboardEvent): void {
    const target = event.target as Element | null;
    if (event.key === 'Escape') {
      event.preventDefault();
      this.close(null);
    } else if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
      event.preventDefault();
      void this.save();
    } else if (event.key === 'Enter' && target instanceof HTMLInputElement && !target.readOnly) {
      event.preventDefault();
      void this.save();
    } else if (event.key === 'Tab') this.tab(event);
  }

  /** Keeps Tab inside the window. */
  private tab(event: KeyboardEvent): void {
    const items = [...this.scrim.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((node) => node.tabIndex >= 0);
    const first = items[0];
    const last = items[items.length - 1];
    const here = this.doc.activeElement;
    if (!first || !last) return;
    if (event.shiftKey && (here === first || !this.scrim.contains(here))) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && (here === last || !this.scrim.contains(here))) {
      event.preventDefault();
      first.focus();
    }
  }

  private clearProblems(): void {
    for (const [field, problem] of this.errors) {
      problem.hidden = true;
      problem.textContent = '';
      this.scrim.querySelector(`[data-field="${field}"]:not(p)`)?.removeAttribute('aria-invalid');
      this.scrim.querySelector(`[data-field="${field}"]:not(p)`)?.removeAttribute('aria-describedby');
    }
    this.general.hidden = true;
    this.general.textContent = '';
  }

  /** Shows what a command refused: one line per problem, `field: what is wrong`, each under its field. */
  private showProblems(error: unknown): void {
    this.clearProblems();
    const lines = error instanceof Error ? error.message.split('\n') : [String(error)];
    const unplaced: string[] = [];
    for (const line of lines) {
      const field = /^([a-zA-Z]+)(?:\[\d+\])?(?:\.[\w.[\]]+)?: /.exec(line)?.[1];
      const problem = field && error instanceof CommandError ? this.errors.get(field) : undefined;
      if (!problem) {
        unplaced.push(line);
        continue;
      }
      problem.textContent = problem.textContent ? `${problem.textContent}\n${line}` : line;
      problem.hidden = false;
      const input = this.scrim.querySelector(`[data-field="${field ?? ''}"]:not(p)`);
      input?.setAttribute('aria-invalid', 'true');
      input?.setAttribute('aria-describedby', problem.id);
    }
    if (unplaced.length > 0) {
      this.general.textContent = unplaced.join('\n');
      this.general.hidden = false;
    }
  }

  /** The commands a save runs; the first is `alone`, so one undo takes the whole edit back. */
  private async run(): Promise<Saved> {
    const { store } = this.options;
    const group = this.group.value;
    const site = this.editing;
    if (!site) {
      const params = { group, name: this.name.value, url: this.address.value, description: this.description.value, icon: this.icon };
      const outcome = await store.apply('site.add', params, { alone: true });
      return { site: String(outcome.value), group };
    }
    const change: Record<string, unknown> = {};
    if (this.name.value !== site.name) change['name'] = this.name.value;
    if (this.address.value !== site.url) change['url'] = this.address.value;
    if (this.description.value !== site.description) change['description'] = this.description.value;
    if (this.icon !== site.icon) change['icon'] = this.icon;
    const from = this.options.library.groups.find((entry) => entry.sites.some((s) => s.id === site.id));
    const to = this.options.library.groups.find((entry) => entry.id === group);
    // the first command starts a snapshot of its own; the second joins it, so one undo takes both back
    let first = true;
    if (Object.keys(change).length > 0) {
      await store.apply('site.update', { site: site.id, ...change }, { alone: true });
      first = false;
    }
    if (from && to && from.id !== to.id) {
      await store.apply('site.move', { site: site.id, group: to.id, to: to.sites.length }, first ? { alone: true } : undefined);
    }
    return { site: site.id, group };
  }

  private async save(): Promise<void> {
    if (this.busy || this.closed) return;
    this.busy = true;
    this.clearProblems();
    try {
      const saved = await this.run();
      this.close(saved);
    } catch (error) {
      this.showProblems(error);
    } finally {
      this.busy = false;
    }
  }

  close(saved: Saved | null): void {
    if (this.closed) return;
    this.closed = true;
    this.scrim.remove();
    if (this.before instanceof HTMLElement && this.before.isConnected) this.before.focus();
    this.options.done(saved);
  }
}
