/**
 * The page-local preferences: what one browser remembers about how it shows the board. They are not library fields:
 * they never go through the Store, never enter a snapshot or an export, and undo never touches them. The host
 * chooses where they live (the extension's local storage); the page reads them synchronously, so the host loads
 * them before it mounts the page.
 *
 * `group` is the group shown last. The settings (`palette`) and the second pane (`secondGroup`) add their own keys.
 */
export interface PrefValues {
  /** The id of the group shown last; the page opens on it while the library still has it. */
  readonly group?: string;
}

export type PrefName = keyof PrefValues;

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
  const { group } = kept as Record<string, unknown>;
  return typeof group === 'string' && group !== '' ? { group } : {};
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
