/**
 * Where the search launcher keeps its last searches. The launcher comes in its own change; the history is here
 * already because the hosts hand one to the page.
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
