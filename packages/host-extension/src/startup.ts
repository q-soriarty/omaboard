/** The part of a browser tab the start-up sweep reads: where it is, where it is going, and what it is called. */
export interface StartupTab {
  readonly id?: number | undefined;
  readonly url?: string | undefined;
  readonly pendingUrl?: string | undefined;
  readonly title?: string | undefined;
  readonly status?: string | undefined;
}

/** The part of `chrome.tabs` the start-up sweep needs. `query({})` is every tab of every window. */
export interface StartupTabs {
  query(info: Record<string, never>): Promise<StartupTab[]>;
  update(tabId: number, properties: { url: string }): Promise<unknown>;
}

/**
 * The browser's own new tab page, by the address the tabs API gives it: `chrome://newtab/` (Chromium 158 and Helium
 * 0.22 both report this one for a tab that opens on it, loading or loaded) and `chrome://new-tab-page/` (the page's
 * own WebUI address, which a tab may show once the page has taken over). Exactly these, with no path, query or
 * fragment: any other address, even one that merely contains the words, is somebody's page.
 */
const NEW_TAB_PAGES: ReadonlySet<string> = new Set(['chrome://newtab/', 'chrome://new-tab-page/']);

/** Whether `url` is the browser's own new tab page. A missing or unreadable address is not. */
export function isBrowserNewTab(url: string | undefined): boolean {
  return url !== undefined && NEW_TAB_PAGES.has(url);
}

/**
 * Whether the tab is one of this extension's own pages that the browser refused to open: a start page set to the
 * board is blocked (`ERR_BLOCKED_BY_CLIENT`) when the browser asks for it before the extension has loaded. The error
 * page keeps the address and is titled by it, where a page that loaded is titled by its own `<title>` (seen on a
 * minimal extension in Chromium 158; the board's own page loads in headless Chromium, so this has no end-to-end
 * test). That is the only sign the tabs API gives, so a page of this extension is taken for blocked only when its
 * title is its address and it has finished loading.
 */
function isBlockedOwnPage(tab: StartupTab, own: string): boolean {
  return tab.url !== undefined && tab.url.startsWith(own) && tab.title === tab.url && tab.status === 'complete';
}

/**
 * Sends every tab that shows, or is about to show, the browser's own new tab page, and every page of this extension
 * the browser blocked at start, to `board`, and tells how many it sent. `own` is the extension's address prefix
 * (`chrome.runtime.getURL('')`). This is the whole use of the `tabs` permission: the addresses and titles are
 * compared and dropped, never kept, logged or sent anywhere, and a tab that shows anything else (a link, a restored
 * page, `about:blank`) is not touched. A tab that closed in between, or one the browser refuses, is skipped.
 */
export async function replaceStartupTabs(tabs: StartupTabs, board: string, own: string): Promise<number> {
  let replaced = 0;
  for (const tab of await tabs.query({})) {
    if (tab.id === undefined) continue;
    if (!(isBrowserNewTab(tab.url) || isBrowserNewTab(tab.pendingUrl) || isBlockedOwnPage(tab, own))) continue;
    try {
      await tabs.update(tab.id, { url: board });
      replaced += 1;
    } catch {
      // the tab went away, or the browser keeps it: leave it
    }
  }
  return replaced;
}
