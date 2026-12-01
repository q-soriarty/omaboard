import { chromium, expect, test } from '@playwright/test';
import type { BrowserContext, Page, Worker } from '@playwright/test';
import { chmodSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

// The unpacked build, loaded into headless Chromium as a user would load it from chrome://extensions.
const dist = fileURLToPath(new URL('../packages/host-extension/dist', import.meta.url));

// The native theme host of the repository, and the extension id the manifest `key` fixes (INSTALL.md names it too).
const hostScript = fileURLToPath(new URL('../packages/host-native/bin/omaboard-theme-host', import.meta.url));
const EXTENSION_ID = 'licldddiohffdlaabippnmkflcbgihmi';

/** A theme as Omarchy writes it: `colors.toml` and its name beside it, and the font `omarchy-font-set` records. */
interface FakeTheme {
  readonly name: string;
  readonly mode: 'dark' | 'light';
  readonly colors: Readonly<Record<string, string>>;
  readonly font: string;
}

const NIGHT: FakeTheme = {
  name: 'e2e-night',
  mode: 'dark',
  font: 'DejaVu Sans Mono',
  colors: {
    background: '#101820',
    lighter_background: '#182430',
    selection: '#223344',
    muted: '#3a4a5a',
    dark_foreground: '#5a6a7a',
    foreground: '#d8e0ea',
    bright_foreground: '#ffffff',
    accent: '#ff5fa2',
    red: '#e5484d',
    yellow: '#f5d90a',
    green: '#30a46c',
  },
};

const PAPER: FakeTheme = {
  name: 'e2e-paper',
  mode: 'light',
  font: 'DejaVu Sans Mono',
  colors: { ...NIGHT.colors, background: '#f6f1e7', foreground: '#2b2b2b', accent: '#0a7d5a' },
};

/** Writes the theme into a home folder, where the host reads it. Only ever a temporary home, never the real one. */
function writeTheme(home: string, theme: FakeTheme): void {
  const current = join(home, '.local', 'state', 'omarchy', 'current');
  const colors = Object.entries(theme.colors)
    .map(([key, value]) => `${key} = "${value}"\n`)
    .join('');
  const files: Record<string, string> = {
    [join(current, 'theme.name')]: `${theme.name}\n`,
    [join(current, 'theme', 'colors.toml')]: `mode = "${theme.mode}"\n${colors}`,
    [join(home, '.config', 'fontconfig', 'fonts.conf')]:
      '<?xml version="1.0"?>\n<fontconfig>\n  <match target="pattern">\n' +
      '    <test name="family" qual="any"><string>monospace</string></test>\n' +
      `    <edit name="family" mode="prepend_first" binding="strong"><string>${theme.font}</string></edit>\n` +
      '  </match>\n</fontconfig>\n',
  };
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, text);
  }
}

interface Launched {
  context: BrowserContext;
  worker: Worker;
  profile: string;
  home: string;
}

/**
 * A fresh profile with the extension loaded, in the browser language `locale` (`en_US`, `hu_HU`). On Linux Chromium
 * takes its interface language from the environment, so the language goes there as well as to `--lang`.
 *
 * The browser gets a home folder of its own, so it never sees the real one (nor a theme host the owner installed in
 * it). With a `theme` that folder holds the Omarchy theme and the profile holds the manifest of the native theme host,
 * which is where a browser looks for one; without a theme there is no host, and the page must fall back.
 */
async function launch(locale: string, theme?: FakeTheme): Promise<Launched> {
  const profile = mkdtempSync(join(tmpdir(), 'omaboard-'));
  const home = mkdtempSync(join(tmpdir(), 'omaboard-home-'));
  if (theme) {
    writeTheme(home, theme);
    chmodSync(hostScript, 0o755);
    const hosts = join(profile, 'NativeMessagingHosts');
    mkdirSync(hosts, { recursive: true });
    writeFileSync(
      join(hosts, 'com.omaboard.theme.json'),
      JSON.stringify({
        name: 'com.omaboard.theme',
        description: 'omaboard end-to-end test theme host',
        path: hostScript,
        type: 'stdio',
        allowed_origins: [`chrome-extension://${EXTENSION_ID}/`],
      }),
    );
  }
  const language = locale.split('_')[0] as string;
  const context = await chromium.launchPersistentContext(profile, {
    channel: 'chromium',
    headless: true,
    locale: locale.replace('_', '-'),
    env: {
      ...process.env,
      HOME: home,
      XDG_CONFIG_HOME: join(home, '.config'),
      XDG_CACHE_HOME: join(home, '.cache'),
      XDG_DATA_HOME: join(home, '.local', 'share'),
      XDG_STATE_HOME: join(home, '.local', 'state'),
      LANGUAGE: language,
      LC_ALL: `${locale}.UTF-8`,
      LANG: `${locale}.UTF-8`,
    },
    viewport: { width: 1440, height: 900 },
    args: [`--disable-extensions-except=${dist}`, `--load-extension=${dist}`, `--lang=${language}`],
  });
  const worker = context.serviceWorkers()[0] ?? (await context.waitForEvent('serviceworker'));
  return { context, worker, profile, home };
}

/** Closes a launched browser and removes its folders. */
async function close(launched: Launched): Promise<void> {
  await launched.context.close();
  rmSync(launched.profile, { recursive: true, force: true });
  rmSync(launched.home, { recursive: true, force: true });
}

let context: BrowserContext;
let worker: Worker;
let shared: Launched;

test.beforeAll(async () => {
  shared = await launch('en_US');
  ({ context, worker } = shared);
});

test.afterAll(async () => {
  await close(shared);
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
  await board.keyboard.press(before === (await board.locator('[data-part="group-list"] .ob-grow-name').first().textContent()) ? '2' : '1');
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
    await close(hu);
  }
});

test('remembers the group shown last across pages, as a preference beside the library, not in it', async () => {
  const page = await context.newPage();
  await page.goto(`${base()}board.html`);
  const third = await page.locator('[data-part="group-list"] .ob-grow-name').nth(2).textContent();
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

test('the extension holds native messaging but no bookmarks or favicon permission yet, and no offscreen permission', async () => {
  // the toolbar icon is drawn by the worker on an OffscreenCanvas, which needs no permission and no page
  expect(await worker.evaluate('typeof chrome.offscreen')).toBe('undefined');
  // Chrome counts the new tab override as a permission of its own
  expect(await worker.evaluate('chrome.permissions.getAll().then((all) => all.permissions.sort())')).toEqual([
    'nativeMessaging',
    'newTabPageOverride',
    'storage',
  ]);
});

const cssProperty = (page: Page, name: string): Promise<string> =>
  page.evaluate(`getComputedStyle(document.documentElement).getPropertyValue(${JSON.stringify(name)}).trim()`);

test('without the theme host the board keeps a bundled palette, says the host does not answer, and uses the bundled font', async () => {
  const page = await context.newPage();
  await page.setViewportSize({ width: 1920, height: 1080 });
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.goto(`${base()}board.html`);
  await expect(page.locator('[data-part="grid"] .ob-tile').first()).toBeVisible();
  await page.keyboard.press('s');
  const status = page.locator('[data-part="settings-native-host"] [role="status"]');
  await expect(status).toHaveText('not answering');
  await expect(status).toHaveAttribute('data-state', 'absent');
  // the browser's own reason, shown as text
  await expect(page.locator('[data-part="settings-appearance"] .ob-set-help').last()).toContainText('native messaging host');
  await expect(page.locator('html')).toHaveAttribute('data-palette', 'tokyo-night');
  expect(await cssProperty(page, '--accent')).toBe('#7aa2f7');
  expect(await cssProperty(page, '--font')).toBe('');
  // the fallback typeface is part of the build: the browser loads both weights from the extension
  await page.evaluate('document.fonts.load("14px \\"JetBrains Mono\\"")');
  await page.evaluate('document.fonts.load("700 14px \\"JetBrains Mono\\"")');
  expect(await page.evaluate('[...document.fonts].filter((face) => face.family.includes("JetBrains Mono") && face.status === "loaded").length')).toBe(2);
  await page.screenshot({ path: 'test-results/screens/omarchy-theme-fallback-1920x1080.png' });
  await page.close();
});

test('with the theme host the board paints the Omarchy theme and font, follows a change when shown again, and the toolbar icon is kept in it', async () => {
  const live = await launch('en_US', NIGHT);
  try {
    const page = await live.context.newPage();
    await page.setViewportSize({ width: 1920, height: 1080 });
    await page.emulateMedia({ colorScheme: 'dark' });
    await page.goto(`${new URL('.', live.worker.url()).href}board.html`);
    await expect(page.locator('html')).toHaveAttribute('data-palette', 'omarchy');
    expect(await cssProperty(page, '--accent')).toBe('#ff5fa2');
    expect(await cssProperty(page, '--bg')).toBe('#101820');
    expect(await cssProperty(page, '--font')).toContain('DejaVu Sans Mono');
    await page.keyboard.press('s');
    const status = page.locator('[data-part="settings-native-host"] [role="status"]');
    await expect(status).toHaveText('answered · e2e-night');
    await expect(status).toHaveAttribute('data-state', 'connected');
    await page.screenshot({ path: 'test-results/screens/omarchy-theme-live-1920x1080.png' });
    await page.keyboard.press('Escape');

    // the worker kept the colours it drew the toolbar icon in, for the next start of the browser
    await expect
      .poll(() => live.worker.evaluate('chrome.storage.local.get("toolbarColours").then((items) => items.toolbarColours ?? null)'))
      .toEqual({ accent: '#ff5fa2', bg: '#101820', text: '#d8e0ea' });

    // `omarchy theme set` writes another theme; the page asks again when it is shown
    writeTheme(live.home, PAPER);
    await page.evaluate('document.dispatchEvent(new Event("visibilitychange"))');
    await expect.poll(() => cssProperty(page, '--accent')).toBe('#0a7d5a');
    await expect(page.locator('html')).toHaveAttribute('data-mode', 'light');
    await expect
      .poll(() => live.worker.evaluate('chrome.storage.local.get("toolbarColours").then((items) => items.toolbarColours.accent)'))
      .toBe('#0a7d5a');

    // a bundled palette chosen in the settings takes the theme away, and the host is no longer asked
    await page.keyboard.press('s');
    await page.locator('[data-field="palette"] [data-value="gruvbox"]').click();
    await expect(page.locator('html')).toHaveAttribute('data-palette', 'gruvbox');
    await expect(status).toHaveText('not asked');
    expect(await cssProperty(page, '--font')).toBe('');
    await page.close();
  } finally {
    await close(live);
  }
});
