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

  // the web row is selected first, so Enter searches the web; a step down selects the first site
  await expect(rows(page).first()).toHaveAttribute('aria-selected', 'true');
  await expect(rows(page).first()).toContainText('search the web for “rust”');
  await page.keyboard.press('ArrowDown');
  await expect(rows(page).nth(1)).toHaveAttribute('aria-selected', 'true');
  const target = await rows(page).nth(1).locator('.ob-row-host').textContent();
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

/** The border colour of a part, as the browser computes it. */
const border = (page: Page, part: string): Promise<string> =>
  page.evaluate(`getComputedStyle(document.querySelector('[data-part="${part}"]')).borderTopColor`) as Promise<string>;

/** The bounding box of a part, which must be on the page. */
const box = async (page: Page, part: string) => {
  const found = await page.locator(`[data-part="${part}"]`).boundingBox();
  if (!found) throw new Error(`no ${part}`);
  return found;
};

test('has the search pane on the page from the start, at the Start frame place and size', async ({ page }) => {
  await open(page);
  await expect(page.locator('[data-part="search"]')).toBeVisible();
  await expect(launcher(page)).toBeHidden();
  await page.evaluate('document.fonts.ready');
  await page.mouse.move(0, 1079);
  await page.screenshot({ path: 'test-results/screens/omarchy-start-search-1920x1080.png' });
  // the frame: search pane (10, 10) 1450 x 72, the sites pane 10 px under it, the column at the right beside both
  const [search, sites, side] = await Promise.all([box(page, 'search'), box(page, 'pane'), box(page, 'side')]);
  expect([search.x, search.y, search.width, search.height]).toEqual([10, 10, 1450, 72]);
  expect([sites.x, sites.y, sites.width]).toEqual([10, 92, 1450]);
  expect([side.x, side.y, side.width]).toEqual([1470, 10, 440]);
  // quiet at rest, in the accent once it has the focus
  expect(await border(page, 'search')).toBe('rgb(65, 72, 104)');
  expect(await border(page, 'pane')).toBe('rgb(122, 162, 247)');
  await input(page).focus();
  await expect(launcher(page)).toBeVisible();
  expect(await border(page, 'search')).toBe('rgb(122, 162, 247)');
  // the 3440 x 1440 frame: the search pane runs over both sites panes, 2970 wide
  await page.keyboard.press('Escape');
  await page.setViewportSize({ width: 3440, height: 1440 });
  await expect(page.locator('[data-part="pane-second"]')).toBeVisible();
  const wide = await Promise.all([box(page, 'search'), box(page, 'pane'), box(page, 'pane-second'), box(page, 'side')]);
  expect(wide.map((b) => [b.x, b.y, b.width])).toEqual([
    [10, 10, 2970],
    [10, 92, 1480],
    [1500, 92, 1480],
    [2990, 10, 440],
  ]);
  expect(wide[0]?.height).toBe(72);
  await page.mouse.move(0, 1439);
  await page.screenshot({ path: 'test-results/screens/omarchy-start-search-3440x1440.png' });
});

test('works with the mouse alone: click to focus, type for results, click a result, click outside to close', async ({ page }) => {
  const away = await open(page);
  // a click in the pane, away from the line, puts the cursor in the line and opens the results
  const search = await box(page, 'search');
  await page.mouse.click(search.x + search.width / 2, search.y + search.height - 6);
  await expect(input(page)).toBeFocused();
  await expect(launcher(page)).toBeVisible();
  await input(page).pressSequentially('rust');
  await expect(rows(page).first()).toBeVisible();
  // the results pane lies over the sites pane, under the search pane, in the same columns
  const [results, sites] = await Promise.all([box(page, 'results'), box(page, 'pane')]);
  expect([results.x, results.y, results.width]).toEqual([10, 92, 1450]);
  expect(results.y).toBe(sites.y);
  await page.mouse.move(0, 1079);
  await page.screenshot({ path: 'test-results/screens/omarchy-search-mouse-1920x1080.png' });

  // a click on a result opens it and closes the results
  const second = rows(page).nth(1);
  const host = await second.locator('.ob-row-host').textContent();
  await second.click();
  expect((await opened(page))[0]).toContain(`${host}`);
  await expect(launcher(page)).toBeHidden();
  await expect(input(page)).not.toBeFocused();
  expect(await input(page).inputValue()).toBe('');

  // a click outside closes the results and lets go of the line, whatever was typed; the click opens nothing
  await input(page).click();
  await input(page).pressSequentially('wiki');
  await expect(launcher(page)).toBeVisible();
  await page.mouse.click(700, 600);
  await expect(launcher(page)).toBeHidden();
  await expect(input(page)).not.toBeFocused();
  expect(await input(page).inputValue()).toBe('');
  expect(await opened(page)).toHaveLength(1);

  // Escape lets go of the line too, and `/` takes it again, with the pane in the accent
  await input(page).click();
  await page.keyboard.press('Escape');
  await expect(launcher(page)).toBeHidden();
  await expect(input(page)).not.toBeFocused();
  await page.keyboard.press('/');
  await expect(input(page)).toBeFocused();
  expect(await border(page, 'search')).toBe('rgb(122, 162, 247)');
  expect(away).toEqual([]);
});
