import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';

// Jump codes: f shows a letter on every tile, the letter opens it. `window.open` and the extension's
// `chrome.tabs.create` only write the address down here, so no test leaves the computer.

/** Every request to a host other than the preview server. The codes must make none. */
async function open(page: Page): Promise<string[]> {
  const away: string[] = [];
  const host = new URL(String(test.info().project.use.baseURL)).host;
  await page.route(
    (url) => url.host !== host,
    (route) => {
      away.push(route.request().url());
      return route.abort();
    },
  );
  await page.addInitScript(`
    window.__opened = [];
    window.open = (url) => { window.__opened.push('front ' + url); return null; };
    window.chrome = { tabs: { create: (p) => { window.__opened.push((p.active ? 'front ' : 'behind ') + p.url); return Promise.resolve(); } } };
  `);
  await page.setViewportSize({ width: 1920, height: 1080 });
  await page.goto('/board.html');
  await expect(page.locator('[data-part="grid"] .ob-tile').first()).toBeVisible();
  return away;
}

const opened = (page: Page): Promise<string[]> => page.evaluate('window.__opened') as Promise<string[]>;
const codes = (page: Page) => page.locator('[data-part="grid"] .ob-tile .ob-code');
const tile = (page: Page, index: number) => page.locator(`[data-part="grid"] .ob-tile[data-index="${index}"]`);
/** The keys the status line names, in order. */
const keys = (page: Page) => page.locator('[data-part="keys"] .ob-key');

/** Goes to the first group with 3 to 25 tiles: one-letter codes, and m, the last letter, left over. */
async function smallGroup(page: Page): Promise<void> {
  const count = await page.locator('[data-part="group-list"] .ob-grow').count();
  for (let i = 0; i < count; i += 1) {
    await page.keyboard.press(String(i + 1));
    const tiles = await page.locator('[data-part="grid"] .ob-tile').count();
    if (tiles >= 3 && tiles <= 25) return;
  }
  throw new Error('the sample library has no group of 3 to 25 sites');
}

test('f and a letter open a tile of the group in view', async ({ page }) => {
  const away = await open(page);
  await smallGroup(page);
  await expect(codes(page).first()).toBeHidden();
  await page.keyboard.press('f');
  await expect(codes(page).first()).toHaveText('a');
  await expect(codes(page).first()).toBeVisible();
  await expect(keys(page)).toHaveText(['letter', 'shift', 'esc']);
  await page.evaluate('document.fonts.ready');
  await page.screenshot({ path: 'test-results/screens/omarchy-jump-codes.png' });
  await page.keyboard.press('s');
  expect(await opened(page)).toEqual([`front ${await tile(page, 1).getAttribute('href')}`]);
  await expect(codes(page).first()).toBeHidden();
  await expect(keys(page)).toHaveText(['/', /^1-[2-9]$/, 'f', 'e', 'n', 't', 'v', 'p', 'u', 'shift u', 'shift r', 's']);
  expect(away).toEqual([]);
});

test('f and two letters open a tile of a group with more tiles than letters', async ({ page }) => {
  await open(page);
  const count = await page.locator('[data-part="group-list"] .ob-grow').count();
  let found = false;
  for (let i = 0; i < count && !found; i += 1) {
    await page.keyboard.press(String(i + 1));
    found = (await page.locator('[data-part="grid"] .ob-tile').count()) > 28;
  }
  test.skip(!found, 'the sample library has no group of more than 28 sites');
  await page.keyboard.press('f');
  await expect(codes(page).first()).toHaveText('aa');
  await page.keyboard.press('s');
  await expect(keys(page).first()).toHaveText('s…');
  await expect(page.locator('[data-part="grid"] .ob-tile.off')).toHaveCount(26);
  await page.keyboard.press('d');
  expect(await opened(page)).toEqual([`front ${await tile(page, 28).getAttribute('href')}`]);
});

test('Shift with the letter opens the tile in a tab behind this one', async ({ page }) => {
  await open(page);
  await smallGroup(page);
  await page.keyboard.press('f');
  await page.keyboard.press('Shift+D');
  expect(await opened(page)).toEqual([`behind ${await tile(page, 2).getAttribute('href')}`]);
});

test('Escape and a letter no tile has put the codes away and open nothing', async ({ page }) => {
  await open(page);
  await smallGroup(page);
  await page.keyboard.press('f');
  await expect(codes(page).first()).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(codes(page).first()).toBeHidden();
  await page.keyboard.press('f');
  await page.keyboard.press('m');
  await expect(codes(page).first()).toBeHidden();
  expect(await opened(page)).toEqual([]);
});
