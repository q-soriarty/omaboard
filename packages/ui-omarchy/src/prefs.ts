import { PALETTE_IDS } from './palettes';
import type { PaletteId } from './palettes';
import { reportOf, themeFromReport } from './theme';
import type { ThemeReport } from './theme';

/**
 * The page-local preferences: what one browser remembers about how it shows the board. They are not library fields:
 * they never go through the Store, never enter a snapshot or an export, and undo never touches them. The host
 * chooses where they live (the extension's local storage); the page reads them synchronously, so the host loads
 * them before it mounts the page.
 *
 * `group` is the group shown last, `palette` the palette the settings window chose, `secondGroup` the group of the
 * second pane (`null` or absent: none), `split` whether the page shows that pane (`auto`, `on` or `off`), `theme` the last theme the Omarchy theme host
 * answered, which the page paints first on the next load (`null` or absent: none).
 */
export interface PrefValues {
  /** The id of the group shown last; the page opens on it while the library still has it. */
  readonly group?: string;
  /** `omarchy` (the Omarchy theme; without it the bundled palette of the colour scheme) or the id of a bundled palette. */
  readonly palette?: PaletteChoice;
  /** The id of the group the second pane shows, when it shows; `null` once that group is gone. */
  readonly secondGroup?: string | null;
  /** The split view: `auto` (two panes from 2800 CSS px, the default), `on` (two panes at any width) or `off` (one pane). */
  readonly split?: SplitChoice;
  /** The last theme the host answered (theme.ts), painted before the host answers again; `null` once the host fails. */
  readonly theme?: ThemeReport | null;
}

export type PrefName = keyof PrefValues;

/** What the palette preference holds: `omarchy` follows the theme, a palette id keeps that palette. */
export type PaletteChoice = 'omarchy' | PaletteId;

/** What the split preference holds. */
export type SplitChoice = 'auto' | 'on' | 'off';

/** The choices of the split preference, in the order the `p` key and the settings window go through them. */
export const SPLIT_CHOICES: readonly SplitChoice[] = ['auto', 'on', 'off'];

/** Whether `value` is a split choice. */
export function isSplitChoice(value: unknown): value is SplitChoice {
  return (SPLIT_CHOICES as readonly unknown[]).includes(value);
}

/** Whether `value` is a palette choice: `omarchy` or the id of a bundled palette. */
export function isPaletteChoice(value: unknown): value is PaletteChoice {
  return value === 'omarchy' || (PALETTE_IDS as readonly unknown[]).includes(value);
}

export interface PagePrefs {
  get<K extends PrefName>(name: K): PrefValues[K];
  set<K extends PrefName>(name: K, value: PrefValues[K]): void;
}

/**
 * Reads what a host kept for the preferences, field by field: anything that is not a preference of the right type is
 * left out, so a damaged or older record never reaches the page.
 */
export function readPrefs(kept: unknown): PrefValues {
  if (typeof kept !== 'object' || kept === null) return {};
  const { group, palette, secondGroup, split, theme } = kept as Record<string, unknown>;
  // a kept theme is checked as a host's answer is, and rebuilt from the fields the page uses
  const checked = themeFromReport(theme);
  return {
    ...(typeof group === 'string' && group !== '' && { group }),
    ...(isPaletteChoice(palette) && { palette }),
    ...(typeof secondGroup === 'string' && secondGroup !== '' && { secondGroup }),
    ...(isSplitChoice(split) && { split }),
    ...(checked && { theme: reportOf(checked) }),
  };
}

/**
 * Preferences in memory, starting from `initial`; `changed` hears every change, with all the values, so a host can
 * keep them. The page's own when the host gives none (tests, the dev server): they last as long as the page.
 */
export function memoryPrefs(initial: PrefValues = {}, changed?: (values: PrefValues) => void): PagePrefs {
  let values: PrefValues = readPrefs(initial);
  return {
    get: (name) => values[name],
    set: (name, value) => {
      values = { ...values, [name]: value };
      changed?.(values);
    },
  };
}
