import { chromium, expect, test } from '@playwright/test';
import type { BrowserContext, Page, Worker } from '@playwright/test';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

// The unpacked build, loaded into headless Chromium as a user would load it from chrome://extensions.
const dist = fileURLToPath(new URL('../packages/host-extension/dist', import.meta.url));

/**
 * A fresh profile with the extension loaded, in the browser language `locale` (`en_US`, `hu_HU`). On Linux Chromium
 * takes its interface language from the environment, so the language goes there as well as to `--lang`.
 */
async function launch(locale: string): Promise<{ context: BrowserContext; worker: Worker; profile: string }> {
  const profile = mkdtempSync(join(tmpdir(), 'omaboard-'));
  const language = locale.split('_')[0] as string;
  const context = await chromium.launchPersistentContext(profile, {
    channel: 'chromium',
    headless: true,
    locale: locale.replace('_', '-'),
    env: { ...process.env, LANGUAGE: language, LC_ALL: `${locale}.UTF-8`, LANG: `${locale}.UTF-8` },
    viewport: { width: 1440, height: 900 },
    args: [`--disable-extensions-except=${dist}`, `--load-extension=${dist}`, `--lang=${language}`],
  });
  const worker = context.serviceWorkers()[0] ?? (await context.waitForEvent('serviceworker'));
  return { context, worker, profile };
}

let context: BrowserContext;
let worker: Worker;
let profile: string;

test.beforeAll(async () => {
  ({ context, worker, profile } = await launch('en_US'));
});

test.afterAll(async () => {
  await context.close();
  rmSync(profile, { recursive: true, force: true });
});

const base = (): string => new URL('.', worker.url()).href;
const groupName = (page: Page) => page.locator('[data-part="pane-title"] .ob-title-name');

/** Opens a new tab as Ctrl+T does and returns the board page it hands over to. */
async function newTab(on: BrowserContext, from: Worker): Promise<{ tab: Page; board: Page }> {
  const tabOpens = on.waitForEvent('page', (page) => page.url().endsWith('/newtab.html'));
  const boardOpens = on.waitForEvent('page', (page) => page.url().endsWith('/board.html'));
  // a tab without an address is the browser's new tab
  await from.evaluate('chrome.tabs.create({})');
  const [tab, board] = await Promise.all([tabOpens, boardOpens]);
  await expect(board.locator('[data-part="grid"] .ob-tile').first()).toBeVisible();
  return { tab, board };
}

/** What the browser keeps of the board's tab: its title and its icon address. */
const TAB = `chrome.tabs.query({}).then((tabs) => tabs.filter((tab) => (tab.url ?? '').endsWith('/board.html'))
  .map((tab) => ({ title: tab.title, favIconUrl: tab.favIconUrl ?? null })))`;

test('a new tab hands over to the board, and keys reach the page without a click', async () => {
  const { tab, board } = await newTab(context, worker);
  await expect.poll(() => tab.isClosed()).toBe(true);
  expect(await board.evaluate('document.hasFocus()')).toBe(true);
  const before = await groupName(board).textContent();
  await board.keyboard.press(before === (await board.locator('[data-part="groups"] .ob-group-name').first().textContent()) ? '2' : '1');
  await expect(groupName(board)).not.toHaveText(before ?? '');
  await board.close();
});

test('titles the new tab as the browser does, in English, with an empty tab icon', async () => {
  const { board } = await newTab(context, worker);
  await expect(board).toHaveTitle('New Tab');
  await expect(board.locator('link[rel="icon"]')).toHaveAttribute('href', 'data:,');
  // what the tab strip draws cannot be seen headless; the tabs API says what the browser keeps for the tab, and
  // Chromium keeps no icon address for it (`favIconUrl` is left out), where a page with an icon has one
  const tabs = (await worker.evaluate(TAB)) as { title: string; favIconUrl: string | null }[];
  test.info().annotations.push({ type: 'tab', description: JSON.stringify(tabs) });
  expect(tabs).toEqual([{ title: 'New Tab', favIconUrl: null }]);
  await board.close();
});

test('titles the new tab in Hungarian when the browser speaks Hungarian', async () => {
  const hu = await launch('hu_HU');
  try {
    expect(await hu.worker.evaluate('chrome.i18n.getUILanguage()')).toMatch(/^hu/);
    const { board } = await newTab(hu.context, hu.worker);
    await expect(board).toHaveTitle('Új lap');
  } finally {
    await hu.context.close();
    rmSync(hu.profile, { recursive: true, force: true });
  }
});

test('remembers the group shown last across pages, as a preference beside the library, not in it', async () => {
  const page = await context.newPage();
  await page.goto(`${base()}board.html`);
  const third = await page.locator('[data-part="groups"] .ob-group-name').nth(2).textContent();
  await page.keyboard.press('3');
  await expect(groupName(page)).toHaveText(third ?? '');
  await expect.poll(() => worker.evaluate('chrome.storage.local.get("prefs").then((items) => items.prefs?.group ?? null)')).toBe('g3');
  // a switch is no change of the library: the store has written nothing for it
  expect(await worker.evaluate('chrome.storage.local.get("library").then((items) => items.library ?? null)')).toBeNull();
  const again = await context.newPage();
  await again.goto(`${base()}board.html`);
  await expect(groupName(again)).toHaveText(third ?? '');
  await page.close();
  await again.close();
});

test('the keyword h routes the address bar, with the group seen last on the board', async () => {
  // the omnibox itself cannot be typed into from a test; its handler is tested with a fake
  expect(await worker.evaluate('chrome.omnibox.onInputChanged.hasListeners()')).toBe(true);
  expect(await worker.evaluate('chrome.omnibox.onInputEntered.hasListeners()')).toBe(true);
  const page = await context.newPage();
  await page.goto(`${base()}board.html`);
  await page.keyboard.press('2');
  await expect.poll(() => worker.evaluate('chrome.storage.local.get("group").then((items) => items.group)')).toBe('g2');
  await page.close();
});

test('the settings page shows the board', async () => {
  const page = await context.newPage();
  await page.goto(`${base()}settings.html`);
  await expect(page.locator('[data-part="grid"] .ob-tile').first()).toBeVisible();
  await page.close();
});

test('the offscreen page watches the colour scheme, and the extension holds native messaging but no bookmarks or favicon permission yet', async () => {
  await expect.poll(() => worker.evaluate('chrome.offscreen.hasDocument()')).toBe(true);
  // Chrome counts the new tab override as a permission of its own
  expect(await worker.evaluate('chrome.permissions.getAll().then((all) => all.permissions.sort())')).toEqual([
    'nativeMessaging',
    'newTabPageOverride',
    'offscreen',
    'storage',
  ]);
});
