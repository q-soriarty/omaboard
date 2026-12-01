/**
 * Where the search launcher (launcher.ts) keeps its last searches. They are page-local: the library never holds
 * them, and the host chooses where they live (the extension's local storage).
 */
export interface SearchHistory {
  load(): readonly string[];
  save(history: readonly string[]): void;
}

/** A history that lives as long as the page. */
export function memoryHistory(initial: readonly string[] = []): SearchHistory {
  let kept = [...initial];
  return {
    load: () => kept,
    save: (history) => {
      kept = [...history];
    },
  };
}
