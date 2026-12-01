// The service worker: wiring only. The toolbar button opens the settings, the toolbar icon
// follows the colour scheme the offscreen page reports (see toolbar.ts), and the keyword h routes
// the address bar (see omnibox.ts).
import { sampleLibrary } from '@omaboard/core';
import { peekLibrary } from '@omaboard/store';
import type { LocalArea } from '@omaboard/store';
import { routeTyped, watchOmnibox } from './omnibox';
import type { OmniboxApi, OmniboxTabs } from './omnibox';
import { followScheme, watchScheme } from './toolbar';
import type { ActionApi, OffscreenApi } from './toolbar';

interface Event<T extends (...args: never[]) => unknown> {
  addListener(listener: T): void;
}

declare const chrome: {
  action: ActionApi & { onClicked: Event<() => void> };
  offscreen: OffscreenApi;
  omnibox: OmniboxApi;
  tabs: OmniboxTabs;
  storage: { local: LocalArea };
  runtime: {
    getURL(path: string): string;
    openOptionsPage(): Promise<void>;
    onMessage: Event<(message: unknown) => void>;
    onStartup: Event<() => void>;
    onInstalled: Event<() => void>;
  };
};

chrome.action.onClicked.addListener(() => void chrome.runtime.openOptionsPage());
chrome.runtime.onMessage.addListener((message) => void followScheme(message, chrome.action));
const watch = (): void => void watchScheme(chrome.offscreen);
chrome.runtime.onStartup.addListener(watch);
chrome.runtime.onInstalled.addListener(watch);
watch();

// The worker only reads the library: a repair, and the notice that tells of it, belong to the board.
const area = chrome.storage.local;
watchOmnibox({
  omnibox: chrome.omnibox,
  tabs: chrome.tabs,
  board: chrome.runtime.getURL('newtab.html'),
  where: (text) => routeTyped(() => peekLibrary(area, { initial: sampleLibrary }), area, text),
});
