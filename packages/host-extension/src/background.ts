// The service worker: wiring only. The toolbar button opens the settings, the toolbar icon is redrawn in the
// palette's colours whenever a page reports them (see toolbar.ts; the colours are kept for the next start), and the keyword h routes the address bar (see
// omnibox.ts).
import { sampleLibrary } from '@omaboard/core';
import { peekLibrary } from '@omaboard/store';
import type { LocalArea } from '@omaboard/store';
import { routeTyped, watchOmnibox } from './omnibox';
import type { OmniboxApi, OmniboxTabs } from './omnibox';
import { followColours, keepColours, restoreColours } from './toolbar';
import type { ActionApi } from './toolbar';

interface Event<T extends (...args: never[]) => unknown> {
  addListener(listener: T): void;
}

declare const chrome: {
  action: ActionApi & { onClicked: Event<() => void> };
  omnibox: OmniboxApi;
  tabs: OmniboxTabs;
  storage: { local: LocalArea };
  runtime: {
    getURL(path: string): string;
    openOptionsPage(): Promise<void>;
    onMessage: Event<(message: unknown) => void>;
    onStartup: Event<() => void>;
  };
};

chrome.action.onClicked.addListener(() => void chrome.runtime.openOptionsPage());
// A canvas that needs no page: the worker draws the icon on an OffscreenCanvas and hands its pixels to the browser.
const surface = (size: number) => {
  const context = new OffscreenCanvas(size, size).getContext('2d');
  if (!context) throw new Error('the icon cannot be drawn');
  return context;
};
// The colours of the last page are kept in local storage, so the icon is in the theme again after a restart of the
// browser, before any page has opened.
const colours = keepColours(chrome.storage.local);
chrome.runtime.onMessage.addListener((message) => void followColours(message, chrome.action, surface, colours));
chrome.runtime.onStartup.addListener(() => void restoreColours(chrome.storage.local, chrome.action, surface).catch(() => undefined));

// The worker only reads the library: a repair, and the notice that tells of it, belong to the board.
const area = chrome.storage.local;
watchOmnibox({
  omnibox: chrome.omnibox,
  tabs: chrome.tabs,
  board: chrome.runtime.getURL('newtab.html'),
  where: (text) => routeTyped(() => peekLibrary(area, { initial: sampleLibrary }), area, text),
});
