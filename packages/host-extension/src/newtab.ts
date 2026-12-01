// The new tab page: wiring only. It hands the tab over to board.html (see focus.ts), titled as a new tab (title.ts).
import { handOver } from './focus';
import type { TabsApi } from './focus';
import { localiseTitle } from './title';
import type { I18nApi } from './title';

const extension = (globalThis as { chrome?: { tabs?: TabsApi; i18n?: I18nApi } }).chrome;

localiseTitle(document, extension?.i18n);
void handOver(extension?.tabs, new URL('board.html', location.href).href, (url) => {
  location.replace(url);
});
