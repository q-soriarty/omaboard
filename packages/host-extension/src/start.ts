import { sampleLibrary } from '@omaboard/core';
import { ExtStore, MemoryStore } from '@omaboard/store';
import type { LocalArea } from '@omaboard/store';
import { mountBoard } from '@omaboard/ui-omarchy';
import type { BoardOptions } from '@omaboard/ui-omarchy';
import { readBookmarks } from './bookmarks';
import type { BookmarkNode } from './bookmarks';
import { browserFavicons } from './favicons';
import { imagePixels } from './pixels';
import { lastGroup } from './omnibox';
import { storedPrefs } from './prefs';
import { storedSearches } from './searches';
import { nativeTheme } from './theme-host';
import type { NativeApi } from './theme-host';
import { followTabIcon, pageSurface } from './tab-icon';
import { reportColours } from './toolbar';
import type { ColoursMessage } from './toolbar';

/**
 * The part of `chrome` the pages use. Outside the extension (the preview of the build) none of it is
 * there, and the page runs on a store in memory. Only the local storage area: nothing syncs to an account.
 */
export interface ExtensionApi {
  storage?: { local: LocalArea };
  tabs?: { create(properties: { url: string; active: boolean }): Promise<unknown> };
  permissions?: {
    request(permissions: { permissions: string[] }): Promise<boolean>;
    contains(permissions: { permissions: string[] }): Promise<boolean>;
  };
  /**
   * The extension's own addresses (its `_favicon` address reads the browser's stored favicons), and the way to tell the
   * service worker the page's colours, which it draws the toolbar icon in.
   */
  runtime?: {
    getURL(path: string): string;
    sendMessage?(message: ColoursMessage): Promise<unknown>;
    /** The native messaging host that reports the Omarchy theme; there with the `nativeMessaging` permission. */
    sendNativeMessage?: NativeApi['sendNativeMessage'];
  };
  /** There only once the user allowed the optional `bookmarks` permission. */
  bookmarks?: { getTree(): Promise<BookmarkNode[]> };
}

export interface StartOptions {
  /** The settings page: the board with its settings shown. */
  readonly settings?: boolean;
  /** For tests: the pixels of an image, which a canvas reads in the browser. */
  readonly pixels?: (url: string) => Promise<Uint8ClampedArray | undefined>;
  /** For tests: the board's clock, size and so on. */
  readonly options?: BoardOptions;
}

/**
 * Shows the board in `root` on the extension's local storage, the sample library on the first start.
 * Returns the function that stops it.
 */
export async function startBoard(
  root: HTMLElement,
  chrome: ExtensionApi | undefined,
  { settings = false, pixels = (url) => imagePixels(root.ownerDocument, url), options = {} }: StartOptions = {},
): Promise<() => void> {
  const area = chrome?.storage?.local;
  const tabs = chrome?.tabs;
  const permissions = chrome?.permissions;
  const runtime = chrome?.runtime;
  const store = area ? new ExtStore(area, { initial: sampleLibrary }) : new MemoryStore({ initial: sampleLibrary });
  const stop = await mountBoard(root, store, {
    ...(area && {
      searchHistory: await storedSearches(area),
      prefs: await storedPrefs(area),
      onGroup: (id: string) => void lastGroup(area)(id).catch(() => undefined),
    }),
    ...(tabs && { openBehind: (url: string) => void tabs.create({ url, active: false }) }),
    ...(permissions && {
      bookmarks: () =>
        readBookmarks({
          request: (asked) => permissions.request(asked),
          tree: () => (chrome.bookmarks ? chrome.bookmarks.getTree() : Promise.reject(new Error('the bookmarks cannot be read'))),
        }),
    }),
    ...(permissions &&
      runtime && {
        favicons: browserFavicons(runtime.getURL(''), {
          request: (asked) => permissions.request(asked),
          contains: (asked) => permissions.contains(asked),
          pixels,
        }),
      }),
    ...(runtime?.sendNativeMessage && { theme: nativeTheme({ sendNativeMessage: runtime.sendNativeMessage.bind(runtime) }) }),
    openSettings: settings,
    ...options,
  });
  // the board has painted its palette by now: the toolbar icon follows it, now and on every change
  // and so does the tab icon of the board page, drawn on the page itself at the same moment (the settings page keeps its own)
  const doc = root.ownerDocument;
  const send = runtime?.sendMessage?.bind(runtime);
  const tabIcon = settings ? undefined : followTabIcon(doc, pageSurface(doc));
  const stopReporting =
    send || tabIcon
      ? reportColours(doc, (message) => {
          tabIcon?.(message);
          return send ? send(message) : Promise.resolve();
        })
      : () => undefined;
  return () => {
    stopReporting();
    stop();
  };
}
