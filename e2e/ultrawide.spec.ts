import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';

// The second pane on an ultrawide screen: from 2800 CSS px the page shows two groups side by side, the frame of the
// drawing's "Start · two groups" at 3440 x 1440. The screenshot goes to test-results/screens/.

async function open(page: Page, w: number, h: number): Promise<void> {
  await page.setViewportSize({ width: w, height: h });
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.goto('/board.html');
  await expect(page.locator('[data-part="pane"] .ob-tile').first()).toBeVisible();
  await page.evaluate('document.fonts.ready');
}

const second = (page: Page) => page.locator('[data-part="pane-second"]');
const secondName = (page: Page) => page.locator('[data-part="pane-title-second"] .ob-title-name');

test('shows two groups side by side at 3440 x 1440, as the two-group frame has it', async ({ page }) => {
  await open(page, 3440, 1440);
  await expect(second(page)).toBeVisible();
  // nothing chosen yet: the pane says how to put a group in it
  await expect(page.locator('[data-part="empty-second"]')).toHaveText('Shift and a number key, a shift-click on a group, or a group dragged here, puts a group here.');
  await page.keyboard.press('Shift+Digit4');
  await expect(second(page).locator('.ob-tile').first()).toBeVisible();
  const groups = await page.locator('[data-part="group-list"] .ob-grow-name').allTextContents();
  await expect(secondName(page)).toHaveText(groups[3] as string);
  // the groups pane marks the second pane's group as well, apart from the group in view
  await expect(page.locator('[data-part="group-list"] [data-second] .ob-grow-name')).toHaveText(groups[3] as string);
  await expect(page.locator('[data-part="group-list"] [data-active] .ob-grow-name')).toHaveText((await page.locator('[data-part="pane-title"] .ob-title-name').textContent()) ?? '');
  expect(await page.locator('[data-part="group-list"] [data-second] .ob-grow-mark').count()).toBe(1);
  await page.mouse.move(0, 1439);
  await page.screenshot({ path: 'test-results/screens/omarchy-two-groups-3440x1440.png' });

  // two equal panes of 1480 px, 10 px apart, then the 440 px column (the frame's geometry)
  const [first, other, side] = await Promise.all([
    page.locator('[data-part="pane"]').boundingBox(),
    second(page).boundingBox(),
    page.locator('[data-part="side"]').boundingBox(),
  ]);
  expect(first && other && side && [first.x, first.width, other.x, other.width, side.x, side.width]).toEqual([10, 1480, 1500, 1480, 2990, 440]);
  expect(await page.evaluate('document.documentElement.scrollWidth - window.innerWidth')).toBeLessThanOrEqual(0);
});

test('draws the pane without the focus in the quiet colours, and tab moves the focus', async ({ page }) => {
  await open(page, 3440, 1440);
  await page.keyboard.press('Shift+Digit2');
  const border = (selector: string): Promise<string> =>
    page.evaluate(`getComputedStyle(document.querySelector('${selector}')).borderTopColor`) as Promise<string>;
  const accent = await border('[data-part="pane"]');
  expect(await border('[data-part="pane-second"]')).not.toBe(accent);
  await expect(page.locator('[data-part="pane-title-second"] .ob-count')).toContainText('tab to focus');
  await page.keyboard.press('Tab');
  expect(await border('[data-part="pane-second"]')).toBe(accent);
  expect(await border('[data-part="pane"]')).not.toBe(accent);
  await expect(page.locator('[data-part="pane-title"] .ob-count')).toContainText('tab to focus');
  // the jump codes show on the pane that has the focus
  await page.keyboard.press('f');
  await expect(second(page).locator('.ob-code').first()).toBeVisible();
  await expect(page.locator('[data-part="grid"] .ob-code').first()).toBeHidden();
  await page.keyboard.press('Escape');
});

test('shows one pane below 2800 px and two from 2800 px', async ({ page }) => {
  await open(page, 2799, 1440);
  await expect(second(page)).toHaveCount(0);
  await expect(page.locator('[data-part="keys"]')).not.toContainText('other pane');
  await page.setViewportSize({ width: 2800, height: 1440 });
  await expect(second(page)).toBeVisible();
  await expect(page.locator('[data-part="keys"]')).toContainText('other pane');
  await page.setViewportSize({ width: 1920, height: 1080 });
  await expect(second(page)).toHaveCount(0);
});

test('shows the same view in both panes', async ({ page }) => {
  await open(page, 3440, 1440);
  await page.keyboard.press('Shift+Digit2');
  for (const layout of ['list', 'compact', 'grid']) {
    await page.keyboard.press('v');
    await expect(page.locator('[data-part="grid"]')).toHaveAttribute('data-layout', layout);
    await expect(page.locator('[data-part="grid-second"]')).toHaveAttribute('data-layout', layout);
  }
});
