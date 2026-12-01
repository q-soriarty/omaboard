import { describe, expect, it } from 'vitest';
import { isBrowserNewTab, replaceStartupTabs } from '../src/index';
import type { StartupTab, StartupTabs } from '../src/index';

const OWN = 'chrome-extension://abcdefabcdefabcdefabcdefabcdefab/';
const BOARD = `${OWN}newtab.html`;

/** A stand-in for `chrome.tabs`: it holds the open tabs and notes every address it was told to go to. */
function fakeTabs(open: StartupTab[], refuse: readonly number[] = []): { tabs: StartupTabs; updates: [number, string][] } {
  const updates: [number, string][] = [];
  return {
    updates,
    tabs: {
      query: () => Promise.resolve(open),
      update: (tabId, properties) => {
        if (refuse.includes(tabId)) return Promise.reject(new Error(`No tab with id: ${tabId}.`));
        updates.push([tabId, properties.url]);
        return Promise.resolve({});
      },
    },
  };
}

describe('isBrowserNewTab', () => {
  it('knows the two addresses of the browser new tab page', () => {
    expect(isBrowserNewTab('chrome://newtab/')).toBe(true);
    expect(isBrowserNewTab('chrome://new-tab-page/')).toBe(true);
  });

  it('knows nothing else, not even an address that holds those words', () => {
    for (const url of [
      undefined,
      '',
      'about:blank',
      'chrome://newtab',
      'chrome://newtab/?x=1',
      'chrome://newtab/#a',
      'chrome://new-tab-page/one-google-bar',
      'chrome://settings/',
      'chrome-untrusted://new-tab-page/one-google-bar',
      'https://newtab/',
      'https://example.com/chrome://newtab/',
      'https://example.com/?next=chrome://newtab/',
      OWN + 'newtab.html',
    ]) {
      expect(isBrowserNewTab(url), String(url)).toBe(false);
    }
  });
});

describe('replaceStartupTabs', () => {
  it('sends the tab that shows the browser new tab page to the board', async () => {
    const { tabs, updates } = fakeTabs([{ id: 1, url: 'chrome://newtab/', title: 'New Tab', status: 'loading' }]);
    expect(await replaceStartupTabs(tabs, BOARD, OWN)).toBe(1);
    expect(updates).toEqual([[1, BOARD]]);
  });

  it('sends a tab that is still on its way to the new tab page, whatever it shows now', async () => {
    const { tabs, updates } = fakeTabs([
      { id: 4, url: '', pendingUrl: 'chrome://newtab/' },
      { id: 5, pendingUrl: 'chrome://new-tab-page/' },
      { id: 6, url: 'about:blank', pendingUrl: 'chrome://newtab/' },
    ]);
    expect(await replaceStartupTabs(tabs, BOARD, OWN)).toBe(3);
    expect(updates).toEqual([
      [4, BOARD],
      [5, BOARD],
      [6, BOARD],
    ]);
  });

  it('sends every new tab page of every window, and only those', async () => {
    const { tabs, updates } = fakeTabs([
      { id: 1, url: 'chrome://newtab/' },
      { id: 2, url: 'https://example.com/' },
      { id: 3, url: 'chrome://new-tab-page/' },
    ]);
    expect(await replaceStartupTabs(tabs, BOARD, OWN)).toBe(2);
    expect(updates).toEqual([
      [1, BOARD],
      [3, BOARD],
    ]);
  });

  it('leaves every other tab alone: a link, a restored page, a blank tab, the browser pages, the board itself', async () => {
    const { tabs, updates } = fakeTabs([
      { id: 1, url: 'https://example.com/', title: 'Example', status: 'complete' },
      { id: 2, url: 'https://example.com/chrome://newtab/', title: 'chrome://newtab/', status: 'complete' },
      { id: 3, url: 'about:blank', status: 'complete' },
      { id: 4, url: 'https://example.com/a', pendingUrl: 'https://example.com/b' },
      { id: 5, url: 'chrome://settings/', title: 'Settings', status: 'complete' },
      { id: 6, url: `${OWN}board.html`, title: 'omaboard', status: 'complete' },
      { id: 7, url: `${OWN}board.html`, title: `${OWN}board.html`, status: 'loading' },
      { id: 8, url: 'https://example.com/', title: 'https://example.com/', status: 'complete' },
      { url: 'chrome://newtab/' },
      { id: 9 },
    ]);
    expect(await replaceStartupTabs(tabs, BOARD, OWN)).toBe(0);
    expect(updates).toEqual([]);
  });

  it('sends a page of the extension the browser blocked, which the error page titles by its address', async () => {
    const { tabs, updates } = fakeTabs([{ id: 2, url: `${OWN}board.html`, title: `${OWN}board.html`, status: 'complete' }]);
    expect(await replaceStartupTabs(tabs, BOARD, OWN)).toBe(1);
    expect(updates).toEqual([[2, BOARD]]);
  });

  it('keeps going past a tab the browser refuses, and does not count it', async () => {
    const { tabs, updates } = fakeTabs(
      [
        { id: 1, url: 'chrome://newtab/' },
        { id: 2, url: 'chrome://newtab/' },
      ],
      [1],
    );
    expect(await replaceStartupTabs(tabs, BOARD, OWN)).toBe(1);
    expect(updates).toEqual([[2, BOARD]]);
  });

  it('does nothing when there are no tabs, and fails only when the tabs cannot be listed', async () => {
    expect(await replaceStartupTabs(fakeTabs([]).tabs, BOARD, OWN)).toBe(0);
    const broken: StartupTabs = { query: () => Promise.reject(new Error('no tabs')), update: () => Promise.resolve() };
    await expect(replaceStartupTabs(broken, BOARD, OWN)).rejects.toThrow('no tabs');
  });
});
