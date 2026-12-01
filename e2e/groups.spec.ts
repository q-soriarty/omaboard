import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';

// Editing groups in the built extension's page: the groups pane between the clock and the to-dos, tab between the
// sites and the groups, a group in hand, the inline red confirmation, the new group window and the empty group. The
// screenshots go to test-results/screens/ for the comparison with the Edit groups, New group and Empty group frames of
// the drawing's "Omarchy native" page (all 1920 x 1080).

async function open(page: Page, w = 1920, h = 1080): Promise<void> {
  await page.clock.install({ time: new Date('2026-11-23T14:32:00+01:00') });
  await page.setViewportSize({ width: w, height: h });
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.goto('/board.html');
  await expect(page.locator('[data-part="pane"] .ob-tile').first()).toBeVisible();
  await page.evaluate('document.fonts.ready');
  await page.mouse.move(0, h - 1);
}

/** A computed style of the first element of `selector`. */
const style = (page: Page, selector: string, property: string): Promise<string> =>
  page.evaluate(`getComputedStyle(document.querySelector(${JSON.stringify(selector)})).${property}`);
const rows = (page: Page) => page.locator('[data-part="group-list"] .ob-grow');
const rowNames = (page: Page) => page.locator('[data-part="group-list"] .ob-grow .ob-grow-name').allTextContents();

// Tokyo Night, from the palette: yellow, red and accent
const YELLOW = 'rgb(224, 175, 104)';
const RED = 'rgb(247, 118, 142)';
const ACCENT = 'rgb(122, 162, 247)';

test('draws the groups pane between the clock and the to-dos, with the group in view marked', async ({ page }) => {
  await open(page);
  const tops = await Promise.all(
    ['clock', 'groups-pane', 'todo'].map(async (part) => (await page.locator(`[data-part="${part}"]`).boundingBox())?.y ?? -1),
  );
  expect(tops[0]).toBeLessThan(tops[1] as number);
  expect(tops[1]).toBeLessThan(tops[2] as number);
  await expect(rows(page).first()).toBeVisible();
  await expect(page.locator('[data-part="group-list"] [data-active] .ob-grow-name')).toHaveText('Development');
  await page.screenshot({ path: 'test-results/screens/omarchy-groups-1920x1080.png' });
});

test('moves the focus to the groups with tab in edit mode, and shows the group keys', async ({ page }) => {
  await open(page);
  await page.keyboard.press('Tab');
  await expect(page.locator('[data-part="page"]')).not.toHaveAttribute('data-groups-focus');
  await page.keyboard.press('e');
  await page.keyboard.press('Tab');
  const pane = '[data-part="groups-pane"]';
  expect(await style(page, pane, 'borderTopColor')).toBe(YELLOW);
  expect(await style(page, '[data-part="pane"]', 'borderTopColor')).not.toBe(YELLOW);
  await expect(page.locator(`${pane} .ob-pane-title`)).toContainText('groups · edit mode');
  await expect(page.locator('[data-part="keys"]')).toContainText('rename');
  await expect(page.locator('[data-part="keys"]')).toContainText('new group');
  await page.keyboard.press('Tab');
  expect(await style(page, '[data-part="pane"]', 'borderTopColor')).toBe(YELLOW);
});

test('moves a group in hand and asks inline in red before it deletes one', async ({ page }) => {
  await open(page);
  await page.keyboard.press('e');
  await page.keyboard.press('Tab');
  const before = await rowNames(page);
  await page.keyboard.press('Enter');
  await page.keyboard.press('ArrowDown');
  await expect(page.locator('[data-part="group-list"] [data-grab] .ob-grow-note')).toHaveText('↑↓ move   ↵ drop');
  expect(await rowNames(page)).toEqual([before[0], before[2], before[1], ...before.slice(3)]);
  await page.keyboard.press('Enter');
  await expect.poll(() => rowNames(page)).toEqual([before[0], before[2], before[1], ...before.slice(3)]);
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('x');
  const asking = page.locator('[data-part="group-list"] [data-confirm]');
  await expect(asking.locator('.ob-grow-note')).toContainText('x again deletes');
  expect(await style(page, '[data-part="group-list"] [data-confirm] .ob-grow-name', 'color')).toBe(RED);
  await page.screenshot({ path: 'test-results/screens/omarchy-edit-groups-1920x1080.png' });
  await page.keyboard.press('x');
  await expect.poll(() => rows(page).count()).toBe(before.length - 1);
});

test('adds a group in the new group window, at the place it names', async ({ page }) => {
  await open(page);
  const before = await rowNames(page);
  await page.keyboard.press('e');
  await page.keyboard.press('Tab');
  await page.keyboard.press('n');
  const win = page.locator('[data-part="window"]');
  await expect(win).toBeVisible();
  await expect(page.locator('[data-part="window-title"]')).toHaveText('new group');
  await expect(page.locator('[data-part="window-in"]')).toHaveText(`as${before.length + 1}th group`);
  expect(await style(page, '[data-part="window"]', 'borderTopColor')).toBe(ACCENT);
  await page.locator('#ob-field-name').fill('Infra');
  await page.screenshot({ path: 'test-results/screens/omarchy-new-group-1920x1080.png' });
  await page.locator('#ob-field-position').selectOption('1');
  await page.keyboard.press('Control+Enter');
  await expect(win).toHaveCount(0);
  await expect.poll(() => rowNames(page)).toEqual([before[0], 'Infra', ...before.slice(1)]);
  await expect(page.locator('[data-part="group-list"] [data-cursor] .ob-grow-name')).toHaveText('Infra');
});

test('says how to add sites in an empty group, and offers the other groups', async ({ page }) => {
  await open(page);
  await page.locator('[data-part="group-list"] .ob-grow', { hasText: 'Media' }).click();
  const empty = page.locator('[data-part="empty"]');
  await expect(empty.locator('.ob-empty-title')).toHaveText('Media is empty');
  await expect(empty.locator('.ob-empty-body')).toContainText('add a site by hand');
  await expect(empty.locator('.ob-empty-key', { hasText: 'new site' })).toBeVisible();
  // the plain preview page has no bookmarks to read: the import is not offered
  await expect(empty.locator('[data-act="import"]')).toHaveCount(0);
  await expect(page.locator('[data-part="add-site"]')).toBeVisible();
  await page.mouse.move(0, 1079);
  await page.screenshot({ path: 'test-results/screens/omarchy-empty-group-1920x1080.png' });
  await empty.locator('.ob-empty-key', { hasText: 'new site' }).click();
  await expect(page.locator('[data-part="window-title"]')).toHaveText('new site');
});
