import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';

// Editing sites in the built extension's page: edit mode in the theme's yellow, the new site window, a tile in hand,
// the inline red confirmation. The screenshots go to test-results/screens/ for the comparison with the Edit and
// New site frames of the drawing's "Omarchy native" page (both 1920 x 1080).

async function open(page: Page, w = 1920, h = 1080): Promise<void> {
  await page.setViewportSize({ width: w, height: h });
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.goto('/board.html');
  await expect(page.locator('[data-part="pane"] .ob-tile').first()).toBeVisible();
  await page.evaluate('document.fonts.ready');
  await page.mouse.move(0, h - 1);
}

const tiles = (page: Page) => page.locator('[data-part="grid"] .ob-tile');
const names = (page: Page) => page.locator('[data-part="grid"] .ob-tile .ob-name').allTextContents();
/** A computed style of the first element of `selector`. */
const style = (page: Page, selector: string, property: string): Promise<string> =>
  page.evaluate(`getComputedStyle(document.querySelector('${selector}')).${property}`);
const paneBorder = (page: Page): Promise<string> => style(page, '[data-part="pane"]', 'borderTopColor');

// Tokyo Night, from the palette: yellow, red and accent
const YELLOW = 'rgb(224, 175, 104)';
const RED = 'rgb(247, 118, 142)';
const ACCENT = 'rgb(122, 162, 247)';

test('turns edit mode on with e: the pane is drawn in the yellow, and the keys change', async ({ page }) => {
  await open(page);
  expect(await paneBorder(page)).toBe(ACCENT);
  await page.keyboard.press('e');
  expect(await paneBorder(page)).toBe(YELLOW);
  await expect(page.locator('[data-part="pane-title"] .ob-count')).toContainText('edit mode');
  await expect(page.locator('[data-part="edit-done"]')).toBeVisible();
  await expect(page.locator('[data-part="keys"]')).toContainText('grab');
  const cursor = page.locator('[data-part="grid"] [data-cursor]');
  await expect(cursor).toHaveCount(1);
  expect(await style(page, '[data-part="grid"] [data-cursor]', 'borderTopColor')).toBe(YELLOW);
  await page.keyboard.press('ArrowDown');
  await expect(cursor).toHaveCount(1);
  await page.keyboard.press('Enter');
  await expect(page.locator('[data-part="grid"] [data-grab] .ob-tile-note')).toHaveText('←↑↓→ move   ↵ drop   esc cancel');
  await page.screenshot({ path: 'test-results/screens/omarchy-edit-1920x1080.png' });
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  expect(await paneBorder(page)).toBe(ACCENT);
});

test('moves a tile in hand by a row with the arrows and drops it where it lies', async ({ page }) => {
  await open(page);
  const before = await names(page);
  await page.keyboard.press('e');
  await page.keyboard.press('Enter');
  await page.keyboard.press('ArrowDown');
  const moved = await names(page);
  const columns = Number(
    await page.evaluate(`(() => {
      const first = document.querySelector('[data-part="grid"] .ob-tile').getBoundingClientRect().top;
      return [...document.querySelectorAll('[data-part="grid"] .ob-tile')].filter((node) => node.getBoundingClientRect().top === first).length;
    })()`),
  );
  expect(moved[columns]).toBe(before[0]);
  await page.keyboard.press('Enter');
  await expect.poll(() => names(page)).toEqual(moved);
});

test('asks inline in red before it deletes a site, and deletes on a second x', async ({ page }) => {
  await open(page);
  const before = await names(page);
  await page.keyboard.press('e');
  await page.keyboard.press('x');
  const asking = page.locator('[data-part="grid"] [data-confirm]');
  await expect(asking.locator('.ob-tile-note')).toHaveText('x again deletes');
  expect(await style(page, '[data-part="grid"] [data-confirm]', 'borderTopColor')).toBe(RED);
  await page.screenshot({ path: 'test-results/screens/omarchy-edit-delete-1920x1080.png' });
  await page.keyboard.press('x');
  await expect.poll(() => tiles(page).count()).toBe(before.length - 1);
  expect(await names(page)).toEqual(before.slice(1));
});

test('adds a site in the new site window: field-named errors first, then the site', async ({ page }) => {
  await open(page);
  const count = await tiles(page).count();
  await page.keyboard.press('n');
  const win = page.locator('[data-part="window"]');
  await expect(win).toBeVisible();
  await expect(page.locator('[data-part="window-title"]')).toHaveText('new site');
  expect(await style(page, '[data-part="window"]', 'borderTopColor')).toBe(ACCENT);
  const box = await win.boundingBox();
  // the drawing's window is 720 x 640, in the middle of the page
  expect(box && [Math.round(box.width), Math.round(box.x + box.width / 2)]).toEqual([720, 960]);
  await expect(page.locator('#ob-field-address')).toBeFocused();
  await page.keyboard.type('github.com/basecamp/omarchy');
  await page.locator('#ob-field-name').fill('omarchy');
  await page.locator('#ob-field-description').fill('The Omarchy source: issues, releases and themes.');
  await page.keyboard.press('Control+Enter');
  const problem = page.locator('p.ob-error[data-field="url"]');
  await expect(problem).toHaveText('url: must be an http or https address');
  expect(await style(page, 'p.ob-error[data-field="url"]', 'color')).toBe(RED);
  await page.locator('#ob-field-address').fill('https://github.com/basecamp/omarchy');
  await page.locator('.ob-mode[data-mode="favicon"]').click();
  await page.screenshot({ path: 'test-results/screens/omarchy-new-site-1920x1080.png' });
  await page.keyboard.press('Control+Enter');
  await expect(win).toHaveCount(0);
  await expect(page.locator('[data-part="grid"] .ob-tile .ob-name', { hasText: 'omarchy' })).toBeVisible();
  expect(await tiles(page).count()).toBe(count + 1);
});

test('moves nothing: the window and edit mode have no transition or animation', async ({ page }) => {
  await open(page);
  await page.keyboard.press('e');
  await page.keyboard.press('n');
  const moving = await page.evaluate(`[...document.querySelectorAll('*')]
    .filter((node) => {
      const css = getComputedStyle(node);
      const durations = (css.transitionDuration + ',' + css.animationDuration).split(',').map((value) => parseFloat(value));
      return css.animationName !== 'none' || durations.some((value) => value > 0);
    })
    .map((node) => node.tagName)`);
  expect(moving).toEqual([]);
});
