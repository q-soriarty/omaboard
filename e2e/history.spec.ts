import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';

// Undo, redo and the restore panel in the built extension's page. The screenshot goes to test-results/screens/; no
// drawing frame exists for the panel, so it is compared with the New site window's (the floating-window style).

async function open(page: Page, w = 1920, h = 1080): Promise<void> {
  await page.setViewportSize({ width: w, height: h });
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.goto('/board.html');
  await expect(page.locator('[data-part="pane"] .ob-tile').first()).toBeVisible();
  await page.evaluate('document.fonts.ready');
  await page.mouse.move(0, h - 1);
}

const names = (page: Page) => page.locator('[data-part="grid"] .ob-tile .ob-name').allTextContents();

/** Deletes the site under the edit cursor (e, x, x) and leaves edit mode. */
async function deleteFirst(page: Page): Promise<void> {
  await page.keyboard.press('e');
  await page.keyboard.press('x');
  await page.keyboard.press('x');
  await page.keyboard.press('Escape');
}

test('undoes with u, redoes with shift u, and names u in the status line', async ({ page }) => {
  await open(page);
  await expect(page.locator('[data-part="keys"]')).toContainText('undo');
  const before = await names(page);
  await deleteFirst(page);
  await expect.poll(() => names(page)).toEqual(before.slice(1));
  await page.keyboard.press('u');
  await expect.poll(() => names(page)).toEqual(before);
  await page.keyboard.press('Shift+U');
  await expect.poll(() => names(page)).toEqual(before.slice(1));
});

test('lists the snapshots in the restore panel, previews one and restores it', async ({ page }) => {
  await open(page);
  const before = await names(page);
  await deleteFirst(page);
  await expect.poll(() => names(page)).toEqual(before.slice(1));
  await page.keyboard.press('Shift+R');
  const panel = page.locator('[data-part="restore"]');
  await expect(panel).toBeVisible();
  await expect(page.locator('[data-part="restore-count"]')).toHaveText('2 snapshots');
  await expect(page.locator('[data-part="snapshots"] .ob-snap')).toHaveCount(2);
  await expect(page.locator('[data-part="snapshots"] .ob-snap-who').first()).toHaveText('you · change');
  await expect(page.locator('[data-part="restore-changes"] li')).toHaveText([/^\+.* in /]);
  // the window frame is the accent, as the site window's
  expect(await page.evaluate("getComputedStyle(document.querySelector('[data-part=\"restore\"]')).borderTopColor")).toBe('rgb(122, 162, 247)');
  await page.screenshot({ path: 'test-results/screens/omarchy-restore-1920x1080.png' });
  await page.keyboard.press('Enter');
  await expect(panel).toHaveCount(0);
  await expect.poll(() => names(page)).toEqual(before);
  // the restore is a snapshot of its own: it opens as the newest, and u takes it back
  await page.keyboard.press('Shift+R');
  await expect(page.locator('[data-part="snapshots"] .ob-snap-who').first()).toHaveText('you · restore');
  await page.keyboard.press('Escape');
  await page.keyboard.press('u');
  await expect.poll(() => names(page)).toEqual(before.slice(1));
});
