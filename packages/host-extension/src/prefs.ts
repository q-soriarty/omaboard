import type { LocalArea } from '@omaboard/store';
import { memoryPrefs, readPrefs } from '@omaboard/ui-omarchy';
import type { PagePrefs } from '@omaboard/ui-omarchy';

const KEY = 'prefs';

/**
 * The page-local preferences (the group shown last, later the palette and the second group), kept in the extension's
 * local storage on this computer under `prefs`, beside the library but never in it. Read once when the page starts;
 * every change writes them back. A write the area refuses is lost, and the page goes on.
 */
export async function storedPrefs(area: Pick<LocalArea, 'get' | 'set'>): Promise<PagePrefs> {
  const { [KEY]: kept } = await area.get([KEY]);
  return memoryPrefs(readPrefs(kept), (values) => {
    area.set({ [KEY]: values }).catch(() => undefined);
  });
}
