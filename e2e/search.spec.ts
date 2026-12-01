import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';

// The search launcher as the extension builds it: `/` opens it, results come as you type, Enter opens, Escape
// closes. `window.open` only writes the address down here, so no test leaves the computer.

/** Every request to a host other than the preview server. The launcher must make none. */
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
  `);
  await page.setViewportSize({ width: 1920, height: 1080 });
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.goto('/board.html');
  await expect(page.locator('[data-part="grid"] .ob-tile').first()).toBeVisible();
  return away;
}

const opened = (page: Page): Promise<string[]> => page.evaluate('window.__opened') as Promise<string[]>;
const launcher = (page: Page) => page.locator('[data-part="launcher"]');
const input = (page: Page) => page.locator('[data-part="search-input"]');
const rows = (page: Page) => page.locator('[data-part="results-list"] .ob-row');

test('draws the search frame at 1920 x 1080 and opens a site found', async ({ page }) => {
  const away = await open(page);
  await expect(launcher(page)).toBeHidden();
  await page.keyboard.press('/');
  await expect(launcher(page)).toBeVisible();
  await expect(input(page)).toBeFocused();
  await input(page).fill('rust');
  await expect(rows(page).first()).toBeVisible();
  await page.evaluate('document.fonts.ready');
  await page.mouse.move(0, 1079);
  await page.screenshot({ path: 'test-results/screens/omarchy-search-1920x1080.png' });

  // the search pane is 72 px high at the page's edge, the results pane 10 px under it, both in the accent
  const search = await page.locator('[data-part="search"]').boundingBox();
  const results = await page.locator('[data-part="results"]').boundingBox();
  expect(search && [search.x, search.y, search.height]).toEqual([10, 10, 72]);
  expect(search && results && results.y - (search.y + search.height)).toBe(10);
  const style = await page.evaluate(`(() => {
    const css = getComputedStyle(document.querySelector('[data-part="search"]'));
    return [css.borderTopWidth, css.borderTopLeftRadius, css.borderTopColor];
  })()`);
  expect(style).toEqual(['2px', '0px', 'rgb(122, 162, 247)']);

  await expect(rows(page).first()).toHaveAttribute('aria-selected', 'true');
  const target = await rows(page).first().locator('.ob-row-host').textContent();
  await page.keyboard.press('Enter');
  const [front] = await opened(page);
  expect(front).toContain(`${target}`);
  await expect(launcher(page)).toBeHidden();
  expect(away).toEqual([]);
});

test('searches the web for words that are no site, and Escape gives the focus back', async ({ page }) => {
  const away = await open(page);
  await page.locator('[data-part="grid"] .ob-tile').nth(1).focus();
  await page.keyboard.press('/');
  await page.keyboard.type('qwzxv plugh');
  await expect(rows(page)).toHaveCount(1);
  await expect(rows(page).first()).toContainText('search the web for “qwzxv plugh”');
  await page.keyboard.press('Escape');
  await expect(launcher(page)).toBeHidden();
  await expect(page.locator('[data-part="grid"] .ob-tile').nth(1)).toBeFocused();
  await page.keyboard.press('/');
  await page.keyboard.type('qwzxv plugh');
  await page.keyboard.press('Enter');
  expect(await opened(page)).toEqual(['front https://duckduckgo.com/?q=qwzxv%20plugh']);
  // the search is kept for the next time
  await page.keyboard.press('/');
  await expect(rows(page).first()).toContainText('qwzxv plugh');
  expect(away).toEqual([]);
});
