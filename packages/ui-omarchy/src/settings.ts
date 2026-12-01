import { ENGINES, ICON_MODES, LAYOUTS, SEARCH_ENGINES, checkLibraryFile } from '@omaboard/core';
import type { Engine, Group, IconMode, Layout, Library } from '@omaboard/core';
import type { Store } from '@omaboard/store';
import { make } from './dom';
import { KEY_ROWS, KEY_SECTIONS } from './keys';
import type { KeySection } from './keys';
import { WindowFrame } from './window-frame';
import { PALETTES, PALETTE_IDS } from './palettes';
import type { Painting, Palette } from './palettes';
import { SPLIT_CHOICES } from './prefs';
import type { PaletteChoice, PagePrefs, SplitChoice } from './prefs';
import type { ThemeStatus } from './theme';
import './settings.css';

/**
 * The settings window, after the drawing's Settings frame: two columns, every change saved at once.
 *
 * Left: the view, the icon mode of the group in view, the search engine. Right: the library (export, import and restore) and
 * the appearance (the palette, and what the native theme host says). The view, the icon mode and the engine are
 * library fields and change through core commands; the split view and the palette are page-local preferences (prefs.ts) and never
 * enters the library, a snapshot or an export.
 */

/** What the window shows, read fresh every time it draws. */
export interface SettingsState {
  readonly library: Library;
  /** The group in view: the one whose icon mode the window sets. */
  readonly group: Group | undefined;
  /** How many snapshots the store keeps of the library. */
  readonly snapshots: number;
  /** What the page paints now: a bundled palette, or the theme the native host reported. */
  readonly shown: Painting;
  /** Whether the native theme host answered. */
  readonly theme: ThemeStatus;
}

/** What the window needs of the page around it. */
export interface SettingsHost {
  readonly store: Store;
  readonly prefs: PagePrefs;
  state(): SettingsState;
  /** The view changes as the `v` key changes it. */
  setLayout(layout: Layout): void;
  /** The split view changes as the `p` key changes it: a page-local preference. */
  setSplit(split: SplitChoice): void;
  /** The palette preference changed: paint the page again. */
  repaint(): void;
  /** Asks the browser for the favicon permission. Left out when the host has no favicon source. */
  readonly allowFavicons?: () => Promise<boolean>;
  /** Hands a file to the user. */
  save(filename: string, text: string): void;
  /** Opens the restore panel; the window has closed itself by then. */
  openHistory(): void;
}

interface Choice {
  readonly value: string;
  readonly label: string;
}

/** A line or more about one section: what an action did, or what went wrong, each as text. */
interface Note {
  readonly kind: 'ok' | 'problem';
  readonly lines: readonly string[];
}

const ENGINE_CHOICES: readonly Choice[] = ENGINES.map((value) => ({ value, label: SEARCH_ENGINES[value].name.toLowerCase() }));
const PALETTE_CHOICES: readonly Choice[] = [
  { value: 'omarchy', label: 'omarchy' },
  ...PALETTE_IDS.map((value) => ({ value, label: (PALETTES.find((entry) => entry.id === value) as Palette).name.toLowerCase() })),
];

/** What the theme host line says, what its help says, and for a host that did not answer, why. */
function hostLines(theme: ThemeStatus): [line: string, help: string, why?: string] {
  switch (theme.kind) {
    case 'connected':
      return [
        `answered · ${theme.name}`,
        'colours and font follow the Omarchy theme. switch it with omarchy theme set; the board follows when this tab is shown again.',
      ];
    case 'absent':
      return [
        'not answering',
        'the bundled palette of your light or dark preference is painted until the host answers. INSTALL.md says how to install it.',
        theme.why,
      ];
    case 'asking':
      return ['asking …', 'reads the active Omarchy theme through the native host.'];
    case 'idle':
      return ['not asked', 'the page keeps the palette chosen above; choose omarchy to ask the native host for the Omarchy theme.'];
    case 'none':
      return ['none in this page', 'this page has no native host (the preview, a plain browser tab): the bundled palette of your light or dark preference.'];
  }
}

const plural = (count: number, word: string): string => `${count} ${word}${count === 1 ? '' : 's'}`;
const messageOf = (error: unknown): string => (error instanceof Error ? error.message : String(error));

/**
 * A row of choices, one of them chosen: a radio group. Tab reaches the chosen one; the arrow keys choose the
 * neighbour and apply it at once. `chips` lay the choices out as separate boxes that wrap, for the palettes; else
 * they are one segmented box.
 */
function choices(
  doc: Document,
  field: string,
  label: string,
  options: readonly Choice[],
  current: string,
  pick: (value: string) => void,
  chips = false,
  disabled = false,
): HTMLElement {
  const group = make(doc, 'div', chips ? 'ob-set-chips' : 'ob-set-seg');
  group.dataset['field'] = field;
  group.setAttribute('role', 'radiogroup');
  group.setAttribute('aria-label', label);
  const stop = options.some((option) => option.value === current) ? current : options[0]?.value;
  for (const option of options) {
    const button = make(doc, 'button', 'ob-set-choice', option.label);
    button.type = 'button';
    button.dataset['value'] = option.value;
    button.dataset['focus'] = `${field}:${option.value}`;
    button.setAttribute('role', 'radio');
    button.setAttribute('aria-checked', String(option.value === current));
    button.tabIndex = option.value === stop ? 0 : -1;
    button.disabled = disabled;
    group.append(button);
  }
  group.addEventListener('click', (event) => {
    const button = (event.target as Element).closest<HTMLElement>('button[data-value]');
    if (button) pick(button.dataset['value'] as string);
  });
  group.addEventListener('keydown', (event) => {
    const step = event.key === 'ArrowRight' || event.key === 'ArrowDown' ? 1 : event.key === 'ArrowLeft' || event.key === 'ArrowUp' ? -1 : 0;
    const from = (event.target as Element).closest<HTMLElement>('button[data-value]');
    if (!step || !from || event.altKey || event.ctrlKey || event.metaKey) return;
    event.preventDefault();
    const at = options.findIndex((option) => option.value === from.dataset['value']);
    const next = options[(at + step + options.length) % options.length] as Choice;
    pick(next.value);
    // the change redraws the window; the focus follows the choice
    group.querySelector<HTMLElement>(`[data-value="${next.value}"]`)?.focus();
  });
  return group;
}

/** Hands `text` to the user as a downloaded file `filename`: the page's own way, with no host involved. */
export function saveFile(doc: Document, filename: string, text: string): void {
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  const link = make(doc, 'a');
  link.href = url;
  link.download = filename;
  doc.body.append(link);
  link.click();
  link.remove();
  // the download has started by the click; the address may go a moment later
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export class SettingsWindow {
  private readonly window: WindowFrame;
  /** What the last action of a section said, by section; shown until the next action or the next opening. */
  private readonly notes = new Map<string, Note>();

  constructor(
    private readonly doc: Document,
    private readonly host: SettingsHost,
  ) {
    this.window = new WindowFrame(doc, {
      title: 'settings',
      part: 'settings',
      size: 'large',
      close: true,
      aside: 'saved at once',
      keys: [
        ['tab', 'next field'],
        ['←→', 'change'],
        ['esc', 'close', () => this.close()],
      ],
      cancel: () => this.close(),
    });
  }

  isOpen(): boolean {
    return this.window.isOpen();
  }

  /** Opens the window over the page in `into`, on the first field. */
  open(into: HTMLElement): void {
    if (this.window.isOpen()) return;
    this.notes.clear();
    this.draw();
    this.window.open(into);
  }

  close(): void {
    this.window.close();
  }

  /** The page's state changed: draw what the window shows again, keeping the focus on its field. */
  refresh(): void {
    if (this.window.isOpen()) this.draw();
  }

  private note(section: string, note: Note | undefined): void {
    if (note) this.notes.set(section, note);
    else this.notes.delete(section);
    this.refresh();
  }

  /** Runs a store action for `section`; a refusal is the section's note, in red. */
  private run(section: string, action: Promise<unknown>, done?: () => Note | undefined): void {
    this.notes.delete(section);
    action.then(
      () => this.note(section, done?.()),
      (error: unknown) => this.note(section, { kind: 'problem', lines: messageOf(error).split('\n') }),
    );
  }

  private noteOf(doc: Document, section: string): HTMLElement | undefined {
    const note = this.notes.get(section);
    if (!note) return undefined;
    const list = make(doc, 'ul', 'ob-set-notes');
    list.dataset['part'] = `settings-${section}-notes`;
    list.dataset['kind'] = note.kind;
    list.setAttribute('role', note.kind === 'problem' ? 'alert' : 'status');
    for (const line of note.lines) list.append(make(doc, 'li', '', line));
    return list;
  }

  private draw(): void {
    const doc = this.doc;
    const { library, group, snapshots, shown, theme } = this.host.state();
    const frame = this.window.win;
    const focus = frame.contains(doc.activeElement) ? ((doc.activeElement as HTMLElement).dataset['focus'] ?? null) : null;

    const left = make(doc, 'div', 'ob-set-column');
    left.append(this.viewSection(doc, library), this.iconSection(doc, group), this.searchSection(doc, library), this.keysSection(doc));
    const right = make(doc, 'div', 'ob-set-column');
    right.append(this.librarySection(doc, snapshots), this.appearanceSection(doc, shown, theme));
    this.window.body.replaceChildren(left, right);

    if (focus !== null) {
      const again = [...this.window.body.querySelectorAll<HTMLElement>('[data-focus]')].find((node) => node.dataset['focus'] === focus);
      again?.focus();
    }
  }

  // ---------------------------------------------------------------- left column

  private viewSection(doc: Document, library: Library): HTMLElement {
    const section = this.section(doc, 'view', 'view');
    const control = choices(
      doc,
      'layout',
      'view',
      LAYOUTS.map((value) => ({ value, label: value })),
      library.settings.layout,
      (value) => this.host.setLayout(value as Layout),
    );
    section.append(this.row(doc, 'layout', control));
    // the split view is this browser's own: a page-local preference, not a field of the library
    const split: SplitChoice = this.host.prefs.get('split') ?? 'auto';
    section.append(
      this.row(
        doc,
        'split',
        choices(doc, 'split', 'split view', SPLIT_CHOICES.map((value) => ({ value, label: value })), split, (value) => {
          this.host.setSplit(value as SplitChoice);
          this.refresh();
        }),
      ),
      make(
        doc,
        'p',
        'ob-set-help',
        'two sites panes side by side. auto shows them from 2800 px wide; on shows them at any width, sharing the space; off keeps one.',
      ),
    );
    return section;
  }

  private iconSection(doc: Document, group: Group | undefined): HTMLElement {
    const section = this.section(doc, 'icons', group ? `icons · ${group.name}` : 'icons');
    if (!group) {
      section.append(make(doc, 'p', 'ob-set-help', 'No groups yet.'));
      return section;
    }
    const control = choices(
      doc,
      'icons',
      `icon mode of ${group.name}`,
      ICON_MODES.map((value) => ({ value, label: value })),
      group.iconMode,
      (value) => this.pickIconMode(group, value as IconMode),
    );
    section.append(this.row(doc, 'mode', control));
    if (group.iconMode === 'favicon') {
      section.append(
        make(
          doc,
          'p',
          'ob-set-help',
          'the board shows only icons the browser has already stored; a site without one shows its phosphor glyph.',
        ),
      );
    }
    const note = this.noteOf(doc, 'icons');
    if (note) section.append(note);
    return section;
  }

  /** Sets the icon mode of `group`. Favicons need the browser's permission, asked in this click; a refusal leaves the mode. */
  private pickIconMode(group: Group, iconMode: IconMode): void {
    if (iconMode === group.iconMode) return;
    const set = (): void =>
      this.run('icons', this.host.store.apply('group.setIconMode', { group: group.id, iconMode }, { alone: true }));
    const allow = this.host.allowFavicons;
    if (iconMode !== 'favicon' || !allow) return set();
    const refuse = (why: string): void =>
      this.note('icons', { kind: 'problem', lines: [`favicons not shown: ${why}, ${group.name} stays on ${group.iconMode}`] });
    allow().then(
      (allowed) => (allowed ? set() : refuse('the browser did not allow it')),
      (error: unknown) => refuse(messageOf(error)),
    );
  }

  private searchSection(doc: Document, library: Library): HTMLElement {
    const section = this.section(doc, 'search', 'search');
    const control = choices(doc, 'engine', 'search engine', ENGINE_CHOICES, library.settings.engine, (value) =>
      this.run('search', this.host.store.apply('settings.set', { engine: value as Engine }, { alone: true })),
    );
    section.append(
      this.row(doc, 'engine', control),
      make(
        doc,
        'p',
        'ob-set-help',
        'in the address bar, h and a space hand the rest to the board: h gh opens a site, h 4a a card of group 4, h docs tokio searches inside docs.rs.',
      ),
    );
    const note = this.noteOf(doc, 'search');
    if (note) section.append(note);
    return section;
  }

  /**
   * Every key of the page and what it does, as the drawing's Settings frame has it: the key in the accent, what it does
   * dim. The rows are `KEY_ROWS`, the one table `keyAction` and the status line read, so the list cannot drift from the
   * keys. The mouse's way to the same thing is the row's tooltip.
   */
  private keysSection(doc: Document): HTMLElement {
    const section = this.section(doc, 'keys', 'keys');
    const list = make(doc, 'div', 'ob-set-keys');
    list.dataset['part'] = 'settings-key-list';
    for (const [id, title] of Object.entries(KEY_SECTIONS) as [KeySection, string][]) {
      const rows = KEY_ROWS.filter((row) => row.section === id);
      if (rows.length === 0) continue;
      list.append(make(doc, 'span', 'ob-set-keys-title', title));
      for (const row of rows) {
        const key = make(doc, 'span', 'ob-set-key', row.keys);
        key.dataset['key'] = row.keys;
        key.dataset['section'] = id;
        const does = make(doc, 'span', 'ob-set-does', row.does);
        does.title = `with the mouse: ${row.mouse}`;
        list.append(key, does);
      }
    }
    section.append(list, make(doc, 'p', 'ob-set-help', 'every key has a mouse path too: point at a line to read it.'));
    return section;
  }

  // ---------------------------------------------------------------- right column

  private librarySection(doc: Document, snapshots: number): HTMLElement {
    const section = this.section(doc, 'library', 'library');
    section.append(make(doc, 'p', 'ob-set-line', plural(snapshots, 'snapshot')));
    const actions = make(doc, 'div', 'ob-set-actions');
    const exportButton = this.button(doc, 'export', () => this.exportLibrary());
    const input = make(doc, 'input');
    input.type = 'file';
    input.accept = 'application/json,.json';
    input.hidden = true;
    input.dataset['part'] = 'settings-import-file';
    input.addEventListener('change', () => {
      const file = input.files?.[0];
      input.value = '';
      if (file) void this.importFile(file);
    });
    const importButton = this.button(doc, 'import', () => input.click());
    const restoreButton = this.button(doc, 'restore…', () => {
      this.close();
      this.host.openHistory();
    });
    actions.append(exportButton, importButton, restoreButton, input);
    section.append(
      actions,
      make(doc, 'p', 'ob-set-help', 'export saves the library as a JSON file; import replaces it with one. undo takes an import back. restore… lists the snapshots.'),
    );
    const note = this.noteOf(doc, 'library');
    if (note) section.append(note);
    return section;
  }

  private button(doc: Document, label: string, click: () => void): HTMLButtonElement {
    const button = make(doc, 'button', 'ob-set-button', label);
    button.type = 'button';
    button.dataset['focus'] = `button:${label}`;
    button.addEventListener('click', click);
    return button;
  }

  private exportLibrary(): void {
    const name = `omaboard-${new Date().toISOString().slice(0, 10)}.json`;
    this.notes.delete('library');
    this.host.store.apply('library.export').then(
      (outcome) => {
        this.host.save(name, outcome.value as string);
        this.note('library', { kind: 'ok', lines: [`exported ${name}`] });
      },
      (error: unknown) => this.note('library', { kind: 'problem', lines: messageOf(error).split('\n') }),
    );
  }

  /** Reads the file, shows every problem it has by field, and only a file without any replaces the library. */
  private async importFile(file: File): Promise<void> {
    let text: string;
    try {
      text = await file.text();
    } catch (error) {
      return this.note('library', { kind: 'problem', lines: [`${file.name}: ${messageOf(error)}`] });
    }
    const problems = checkLibraryFile(text);
    if (problems.length > 0) {
      return this.note('library', { kind: 'problem', lines: [`${file.name} was not imported:`, ...problems] });
    }
    this.notes.delete('library');
    this.host.store.apply('library.import', { text }, { alone: true }).then(
      (outcome) => {
        const { groups, sites, todos } = outcome.value as { groups: number; sites: number; todos: number };
        this.note('library', {
          kind: 'ok',
          lines: [`imported ${[plural(groups, 'group'), plural(sites, 'site'), plural(todos, 'to-do')].join(', ')}`],
        });
      },
      (error: unknown) => this.note('library', { kind: 'problem', lines: [`${file.name} was not imported:`, ...messageOf(error).split('\n')] }),
    );
  }

  private appearanceSection(doc: Document, shown: Painting, theme: ThemeStatus): HTMLElement {
    const section = this.section(doc, 'appearance', 'appearance');
    const chosen: PaletteChoice = this.host.prefs.get('palette') ?? 'omarchy';
    section.append(
      this.row(
        doc,
        'palette',
        choices(doc, 'palette', 'palette', PALETTE_CHOICES, chosen, (value) => this.pickPalette(value as PaletteChoice), true),
      ),
      make(
        doc,
        'p',
        'ob-set-help',
        chosen === 'omarchy'
          ? 'omarchy follows the Omarchy theme through the native host; without its answer, the bundled palette of your light or dark preference.'
          : `the page keeps ${shown.name.toLowerCase()}, whatever the Omarchy theme is.`,
      ),
    );
    const colors = shown.colors;
    const swatches = make(doc, 'div', 'ob-set-swatches');
    swatches.dataset['part'] = 'settings-swatches';
    swatches.setAttribute('aria-hidden', 'true');
    for (const key of ['background', 'lighter_background', 'selection', 'foreground', 'accent', 'green', 'yellow', 'red'] as const) {
      const swatch = make(doc, 'span', 'ob-set-swatch');
      swatch.style.background = colors[key];
      swatches.append(swatch);
    }
    section.append(swatches, make(doc, 'p', 'ob-set-line', `${shown.name.toLowerCase()} · ${shown.mode}`));

    // The native host is a required permission of the extension: nothing to switch, only to say whether it answered.
    const [line, help, why] = hostLines(theme);
    const status = make(doc, 'span', 'ob-set-status', line);
    status.setAttribute('role', 'status');
    status.dataset['state'] = theme.kind;
    const host = this.row(doc, 'theme host', status);
    host.dataset['part'] = 'settings-native-host';
    section.append(host, make(doc, 'p', 'ob-set-help', help));
    if (why) section.append(make(doc, 'p', 'ob-set-help', why));
    return section;
  }

  private pickPalette(choice: PaletteChoice): void {
    if (choice === (this.host.prefs.get('palette') ?? 'omarchy')) return;
    this.host.prefs.set('palette', choice);
    this.host.repaint();
    this.refresh();
  }

  // ---------------------------------------------------------------- pieces

  private section(doc: Document, key: string, title: string): HTMLElement {
    const section = make(doc, 'section', 'ob-set-section');
    section.dataset['part'] = `settings-${key}`;
    section.append(make(doc, 'h3', 'ob-set-section-title', title));
    return section;
  }

  private row(doc: Document, label: string, control: HTMLElement): HTMLElement {
    const row = make(doc, 'div', 'ob-set-row');
    row.append(make(doc, 'span', 'ob-set-label', label), control);
    return row;
  }
}
